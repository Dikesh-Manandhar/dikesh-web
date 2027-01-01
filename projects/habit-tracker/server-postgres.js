const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const cookieParser = require('cookie-parser');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { Pool } = require('pg');
const { OAuth2Client } = require('google-auth-library');
const { randomBytes } = require('node:crypto');

const app = express();
const PORT = process.env.PORT || 3000;
const JWT_SECRET = process.env.JWT_SECRET;
const googleClientId = process.env.GOOGLE_CLIENT_ID?.trim();
const googleClient = googleClientId ? new OAuth2Client(googleClientId) : null;

if (!JWT_SECRET) throw new Error('JWT_SECRET is required');
if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');

const DEFAULT_ORIGINS = ['http://localhost:3000', 'http://localhost:8000'];
const ALLOWED_ORIGINS = (process.env.ALLOWED_ORIGINS || '')
  .split(',')
  .map(o => o.trim())
  .filter(Boolean);
const SAFE_ORIGINS = ALLOWED_ORIGINS.length ? ALLOWED_ORIGINS : DEFAULT_ORIGINS;
const isProduction = process.env.NODE_ENV === 'production';
const cookieSecure = isProduction || process.env.COOKIE_SECURE === 'true';

// PostgreSQL Connection Pool
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  idleTimeoutMillis: 10000,
  connectionTimeoutMillis: 10000,
  allowExitOnIdle: true
});

pool.on('error', (err) => {
  console.error('Unexpected error on idle client', err);
});

const corsOptions = {
  origin: (origin, callback) => {
    if (!origin) return callback(null, true);
    if (SAFE_ORIGINS.includes(origin)) return callback(null, true);
    return callback(new Error('Not allowed by CORS'));
  },
  credentials: true
};

app.use(cors(corsOptions));
app.use(express.json());
app.use(cookieParser());
if (require.main === module) app.use(express.static(__dirname));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false
});
app.use('/api/login', authLimiter);
app.use('/api/register', authLimiter);

const setAuthCookie = (res, token) => {
  res.cookie('token', token, {
    httpOnly: true,
    maxAge: 7 * 24 * 60 * 60 * 1000,
    sameSite: 'lax',
    secure: cookieSecure
  });
};

const authenticateToken = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1] || req.cookies.token;

  if (!token) {
    return res.status(401).json({ error: 'Authentication required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET);
    if (!Number.isSafeInteger(decoded.userId)) {
      return res.status(403).json({ error: 'Invalid or expired token' });
    }
    req.userId = decoded.userId;
    next();
  } catch (error) {
    return res.status(403).json({ error: 'Invalid or expired token' });
  }
};

function sendSession(res, user, message) {
  const token = jwt.sign({ userId: user.id }, JWT_SECRET, { expiresIn: '7d' });
  setAuthCookie(res, token);
  res.json({
    message,
    token,
    user: { id: user.id, username: user.username, email: user.email }
  });
}

app.get('/api/auth/google', (req, res) => {
  res.json({ clientId: googleClientId || null });
});

app.post('/api/auth/google', authLimiter, async (req, res) => {
  if (!googleClient) return res.status(503).json({ error: 'Google sign-in is not configured.' });
  const { credential } = req.body;
  if (!req.is('application/json') || typeof credential !== 'string' || !credential) {
    return res.status(400).json({ error: 'A Google credential is required.' });
  }

  let profile;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken: credential, audience: googleClientId });
    profile = ticket.getPayload();
  } catch (error) {
    console.warn('Google verification failed:', error.name);
    return res.status(401).json({ error: 'Could not verify your Google sign-in. Please try again.' });
  }
  if (!profile?.sub || !profile.email || profile.email_verified !== true) {
    return res.status(401).json({ error: 'Choose a Google account with a verified email address.' });
  }

  try {
    const findAccount = () => pool.query(
      'SELECT id, username, email FROM users WHERE google_sub = $1', [profile.sub]
    );
    let { rows: [user] } = await findAccount();
    if (!user) {
      const name = profile.given_name?.trim() || profile.email.split('@')[0];
      const username = `${name.slice(0, 40)}-${randomBytes(4).toString('hex')}`;
      const result = await pool.query(
        `INSERT INTO users (username, email, google_sub) VALUES ($1, $2, $3)
         ON CONFLICT DO NOTHING RETURNING id, username, email`,
        [username, profile.email, profile.sub]
      );
      user = result.rows[0];
      if (!user) {
        const { rows: [existingUser] } = await pool.query(
          'SELECT id, username, email, google_sub FROM users WHERE lower(email) = lower($1)',
          [profile.email]
        );
        if (existingUser && (!existingUser.google_sub || existingUser.google_sub === profile.sub)) {
          if (existingUser.google_sub === profile.sub) {
            user = existingUser;
          } else {
            const { rows: [linkedUser] } = await pool.query(
              `UPDATE users SET google_sub = $1
               WHERE id = $2 AND google_sub IS NULL
               RETURNING id, username, email`,
              [profile.sub, existingUser.id]
            );
            user = linkedUser || (await findAccount()).rows[0];
          }
        } else {
          user = (await findAccount()).rows[0];
        }
      }
      if (!user) {
        return res.status(409).json({ error: 'This email is linked to another Google account. Sign in with that Google account.' });
      }
    }
    sendSession(res, user, 'Google sign-in successful');
  } catch (error) {
    console.error('Google account lookup failed:', error.code);
    res.status(500).json({ error: 'Google sign-in failed. Please try again later.' });
  }
});

app.post('/api/register', async (req, res) => {
  const { username, email, password } = req.body;

  if (!username || !email || !password) {
    return res.status(400).json({ error: 'All fields are required' });
  }

  if (password.length < 6) {
    return res.status(400).json({ error: 'Password must be at least 6 characters' });
  }

  try {
    const userExists = await pool.query(
      'SELECT id FROM users WHERE lower(email) = lower($1) OR username = $2',
      [email, username]
    );

    if (userExists.rows.length > 0) {
      return res.status(409).json({ error: 'Username or email already exists' });
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const result = await pool.query(
      'INSERT INTO users (username, email, password) VALUES ($1, $2, $3) RETURNING id, username, email',
      [username, email, hashedPassword]
    );

    sendSession(res, result.rows[0], 'User registered successfully');
  } catch (error) {
    if (error.code === '23505') return res.status(409).json({ error: 'Username or email already exists' });
    console.error('Registration error:', error.message);
    res.status(500).json({ error: 'Registration failed' });
  }
});

app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;

  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required' });
  }

  try {
    const result = await pool.query('SELECT * FROM users WHERE lower(email) = lower($1)', [email]);

    if (result.rows.length === 0) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    const user = result.rows[0];
    if (!user.password) {
      return res.status(401).json({ error: 'Use Google to sign in to this account.' });
    }
    const validPassword = await bcrypt.compare(password, user.password);

    if (!validPassword) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    sendSession(res, user, 'Login successful');
  } catch (error) {
    console.error('Login error:', error.message);
    res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/logout', (req, res) => {
  res.clearCookie('token', { sameSite: 'lax', secure: cookieSecure });
  res.json({ message: 'Logged out successfully' });
});

app.get('/api/user', authenticateToken, async (req, res) => {
  try {
    const result = await pool.query('SELECT id, username, email FROM users WHERE id = $1', [req.userId]);

    if (result.rows.length === 0) {
      return res.status(404).json({ error: 'User not found' });
    }

    res.json({ user: result.rows[0] });
  } catch (error) {
    res.status(500).json({ error: 'Failed to fetch user' });
  }
});

app.get('/api/habits', authenticateToken, async (req, res) => {
  try {
    const { rows: habits } = await pool.query(
      `SELECT h.id::text AS id, h.name, h.created_at,
              COALESCE(array_agg(to_char(c.date, 'YYYY-MM-DD') ORDER BY c.date DESC)
                FILTER (WHERE c.date IS NOT NULL), '{}') AS "completedDates"
       FROM habits h LEFT JOIN completions c ON c.habit_id = h.id
       WHERE h.user_id = $1 GROUP BY h.id ORDER BY h.created_at DESC`,
      [req.userId]
    );
    res.json({ habits });
  } catch (error) {
    console.error('Get habits error:', error.message);
    res.status(500).json({ error: 'Failed to fetch habits' });
  }
});

app.post('/api/habits', authenticateToken, async (req, res) => {
  const { name } = req.body;

  if (!name || !name.trim()) {
    return res.status(400).json({ error: 'Habit name is required' });
  }

  try {
    const result = await pool.query(
      'INSERT INTO habits (user_id, name) VALUES ($1, $2) RETURNING id, name, created_at',
      [req.userId, name.trim()]
    );

    const habit = result.rows[0];
    res.json({
      message: 'Habit created',
      habit: {
        id: String(habit.id),
        name: habit.name,
        created_at: habit.created_at,
        completedDates: []
      }
    });
  } catch (error) {
    console.error('Create habit error:', error.message);
    res.status(500).json({ error: 'Failed to create habit' });
  }
});

app.delete('/api/habits/:id', authenticateToken, async (req, res) => {
  const habitId = parseInt(req.params.id, 10);

  try {
    const verifyResult = await pool.query(
      'SELECT user_id FROM habits WHERE id = $1',
      [habitId]
    );

    if (verifyResult.rows.length === 0 || verifyResult.rows[0].user_id !== req.userId) {
      return res.status(404).json({ error: 'Habit not found' });
    }

    await pool.query('DELETE FROM habits WHERE id = $1', [habitId]);
    res.json({ message: 'Habit deleted' });
  } catch (error) {
    console.error('Delete habit error:', error.message);
    res.status(500).json({ error: 'Failed to delete habit' });
  }
});

app.post('/api/habits/:id/toggle', authenticateToken, async (req, res) => {
  const habitId = parseInt(req.params.id, 10);
  const { date } = req.body;

  try {
    const verifyResult = await pool.query(
      'SELECT user_id FROM habits WHERE id = $1',
      [habitId]
    );

    if (verifyResult.rows.length === 0 || verifyResult.rows[0].user_id !== req.userId) {
      return res.status(404).json({ error: 'Habit not found' });
    }

    const completionResult = await pool.query(
      'SELECT id FROM completions WHERE habit_id = $1 AND date = $2',
      [habitId, date]
    );

    if (completionResult.rows.length > 0) {
      await pool.query(
        'DELETE FROM completions WHERE habit_id = $1 AND date = $2',
        [habitId, date]
      );
      return res.json({ message: 'Completion removed', completed: false });
    }

    await pool.query(
      'INSERT INTO completions (habit_id, date) VALUES ($1, $2)',
      [habitId, date]
    );
    res.json({ message: 'Completion added', completed: true });
  } catch (error) {
    console.error('Toggle completion error:', error.message);
    res.status(500).json({ error: 'Failed to toggle completion' });
  }
});

app.get('/api/todos', authenticateToken, async (req, res) => {
  try {
    const { rows } = await pool.query(
      'SELECT id, text, completed, created_at FROM todos WHERE user_id = $1 ORDER BY created_at DESC',
      [req.userId]
    );
    res.json({ todos: rows });
  } catch (error) {
    console.error('Load todos error:', error.message);
    res.status(500).json({ error: 'Failed to load todos' });
  }
});

app.post('/api/todos', authenticateToken, async (req, res) => {
  const { text, completed = false } = req.body;
  if (typeof text !== 'string' || !text.trim() || typeof completed !== 'boolean') {
    return res.status(400).json({ error: 'Invalid todo' });
  }
  try {
    const { rows } = await pool.query(
      `INSERT INTO todos (user_id, text, completed) VALUES ($1, $2, $3)
       RETURNING id, text, completed, created_at`,
      [req.userId, text.trim(), completed]
    );
    res.json({ message: 'Todo created', todo: rows[0] });
  } catch (error) {
    console.error('Create todo error:', error.message);
    res.status(500).json({ error: 'Failed to create todo' });
  }
});

app.put('/api/todos/:id', authenticateToken, async (req, res) => {
  if (typeof req.body.completed !== 'boolean' || !/^\d+$/.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid todo update' });
  }
  try {
    const { rows } = await pool.query(
      `UPDATE todos SET completed = $1 WHERE id = $2 AND user_id = $3
       RETURNING id, text, completed, created_at`,
      [req.body.completed, req.params.id, req.userId]
    );
    if (!rows.length) return res.status(404).json({ error: 'Todo not found' });
    res.json({ message: 'Todo updated', todo: rows[0] });
  } catch (error) {
    console.error('Update todo error:', error.message);
    res.status(500).json({ error: 'Failed to update todo' });
  }
});

app.delete('/api/todos/:id', authenticateToken, async (req, res) => {
  if (!/^\d+$/.test(req.params.id)) return res.status(400).json({ error: 'Invalid todo ID' });
  try {
    const { rowCount } = await pool.query(
      'DELETE FROM todos WHERE id = $1 AND user_id = $2',
      [req.params.id, req.userId]
    );
    if (!rowCount) return res.status(404).json({ error: 'Todo not found' });
    res.json({ message: 'Todo deleted' });
  } catch (error) {
    console.error('Delete todo error:', error.message);
    res.status(500).json({ error: 'Failed to delete todo' });
  }
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`Habit Tracker running on http://localhost:${PORT}`));
}

module.exports = { app };
