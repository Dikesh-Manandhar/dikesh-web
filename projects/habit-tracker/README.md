# Habit Tracker - Multi-User Application

A full-stack habit tracking application with user authentication and PostgreSQL database.

## Features

- ✅ User registration and login
- ✅ Secure authentication with JWT tokens
- ✅ Personal habit tracking for each user
- ✅ Daily tracking with GitHub-style calendar
- ✅ Streak counting and statistics
- ✅ Data persistence across sessions
- ✅ Multi-user support with isolated data
- ✅ Production-ready PostgreSQL integration

## Technology Stack

- **Frontend**: HTML, CSS, JavaScript
- **Backend**: Node.js, Express
- **Authentication**: JWT, bcryptjs
- **Database**: PostgreSQL with connection pooling
- **Security**: Rate limiting, CORS, secure cookies

## Getting Started

### Neon database and Vercel API for the portfolio

1. Create a fresh PostgreSQL project at [Neon](https://console.neon.tech/).
   Under **Connect**, enable connection pooling and copy the full connection string,
   including the SSL options. Existing MongoDB accounts and history are not imported.
2. Import this repository in Vercel. Set **Root Directory** to `projects/habit-tracker`,
   **Framework Preset** to **Other**, and leave the output directory at its default.
3. Set these production environment variables in Vercel before deploying:
   - `DATABASE_URL`: the pooled Neon connection string.
   - `JWT_SECRET`: a new random value generated locally with
     `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`.
   - `ALLOWED_ORIGINS`: `https://dikeshmanandhar.com.np,https://www.dikeshmanandhar.com.np`
     (origins only, no trailing slash or path).
   - `COOKIE_SECURE`: `true`.
4. Set the Vercel **Output Directory** to `public` and use this **Build Command**:

   ```sh
   npm run db:init && mkdir -p public && cp index.html login.html signup.html tracker.html styles.css config.js google-sign-in.js app-backend.js public/
   ```

   This creates missing tables and indexes without clearing data and publishes
   only the frontend assets as static files. Use a separate database and
   secret for preview deployments, or disable previews.
5. Copy the stable production URL, not a preview URL. In [config.js](./config.js)
   set `PRODUCTION_API_URL` to `https://YOUR-PROJECT.vercel.app/api` using the actual
   hostname. Only this public URL belongs in browser code. Publish the updated
   portfolio. A blank value targets the frontend's own origin, which only works
   when that origin also serves the API.
6. Open the portfolio tracker, sign up for a new account, create a habit, then
   sign out and sign back in to check persistence.

### Optional Google sign-in

1. In [Google Auth Platform](https://console.cloud.google.com/auth/clients),
   configure Branding and Audience. For an external app in testing, add your
   Google account as a test user. Create a **Web application** OAuth client.
2. Under **Authorized JavaScript origins**, add `https://dikeshmanandhar.com.np`
   and each other origin that actually serves the login and signup pages, such
   as `https://dikesh-web-sigma.vercel.app` for the hosted login page and
   `http://localhost:3000` for development. Do not include a path or trailing
   slash. The separate API host is not a frontend origin. This popup flow needs
   neither a redirect URI nor a client secret.
3. Set `GOOGLE_CLIENT_ID` to the web client ID in Vercel and redeploy with
   the build command above. For local testing set it in `.env`
   and repeat the database setup below. Leave it blank to hide the buttons.
4. Choose **Continue with Google** on Login or Sign Up. Sign out, then use
   the same Google account again to check that your habits reappear.

The API verifies the Google ID token and identifies linked accounts by Google's
subject identifier. A verified Google email can link to an existing account
with the same email when it is not already linked to a different Google
account. This keeps the existing account and its data; it does not replace its
password. The schema requires case-insensitive email uniqueness; if an older
database contains case-only duplicates, resolve them before migrating. The
setup script does not merge accounts.

The Google button uses browser-mediated FedCM sign-in in supported Chrome
versions, instead of relying on a popup. Other browsers may still use a popup.
If a popup-based sign-in opens nothing, allow popups for the login page's
origin in your browser. Verify that this exact origin is in
the OAuth client's **Authorized JavaScript origins**, and in the API's
`ALLOWED_ORIGINS`. These are separate settings. The button displays guidance
when clicked, and an API request that does not complete times out after
20 seconds so it can be retried.

### Local development

Use Node.js 22+ and a separate development database. From the repository root:

```bash
cd projects/habit-tracker
npm ci
cp .env.example .env
# Fill in DATABASE_URL and a fresh JWT_SECRET in .env. Never commit it.
node --env-file=.env scripts/init-db.js
npm run dev
```

Open http://localhost:3000/login.html or use the portfolio at
http://localhost:8000/projects/habit-tracker/login.html. `npm start` expects
environment variables to be supplied by the host.

### Usage

1. **Sign Up**: Create a new account with username, email, and password
2. **Login**: Access your personal habit dashboard
3. **Add Habits**: Create habits you want to track
4. **Track Progress**: Mark habits as complete each day
5. **View Statistics**: See your streaks and completion rates

## API Endpoints

### Authentication
- `POST /api/register` - Create new user account
- `POST /api/login` - Login user
- `GET /api/auth/google` - Get the public Google client ID or `null`
- `POST /api/auth/google` - Verify a Google credential and start an app session
- `POST /api/logout` - Logout user
- `GET /api/user` - Get current user info

### Habits
- `GET /api/habits` - Get all habits for logged-in user
- `POST /api/habits` - Create a new habit
- `DELETE /api/habits/:id` - Delete a habit
- `POST /api/habits/:id/toggle` - Toggle habit completion for a date

### To-dos
- `GET /api/todos` and `POST /api/todos` - List or create personal tasks
- `PUT /api/todos/:id` and `DELETE /api/todos/:id` - Change completion or remove a task

## Database

All data is stored in PostgreSQL with connection pooling:
- **Users table**: username, email, hashed password or Google subject ID
- **Habits table**: habit name, user reference, creation date
- **Completions table**: tracks daily habit completions by date
- **Todos table**: task text, completion status and user reference

Foreign keys ensure referential integrity; cascading deletes remove habits when a user is deleted.

## Security & Deployment Notes

**Required environment variables** (set before running):
- `JWT_SECRET` (required, use `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` to generate)
- `DATABASE_URL` (PostgreSQL connection string)
- `NODE_ENV` (development or production)
- `ALLOWED_ORIGINS` (comma-separated list, e.g., `https://yourdomain.com`)
- `COOKIE_SECURE` (set to `true` when using HTTPS in production)

**Security features**:
- Passwords are hashed with bcryptjs (10 salt rounds)
- The portfolio sends a bearer token from browser storage; the API also sets an HTTP-only cookie.
- Auth endpoints rate-limited (20 requests / 15 minutes)
- CORS restricted to allowed origins
- Prepared statements prevent SQL injection
- Referential integrity enforced via foreign keys

**Production checklist**:
- ✅ Use a managed PostgreSQL service (Heroku Postgres, AWS RDS, Render, etc.)
- ✅ Generate a strong JWT_SECRET and keep it in your hosting environment
- ✅ Set `NODE_ENV=production` and `COOKIE_SECURE=true` when serving over HTTPS
- ✅ Configure `ALLOWED_ORIGINS` to your production domain
- ✅ Run `node scripts/init-db.js` once to initialize the schema
- ✅ Enable automatic backups on your PostgreSQL database
- ✅ Keep logs (excluding passwords/tokens) for auditing
- ✅ Use HTTPS for all traffic

## Files Structure

```
habit-tracker/
├── server-postgres.js      # PostgreSQL-based production server
├── server.js               # Legacy JSON server (for reference)
├── package.json            # Dependencies
├── .env.example            # Example environment variables
├── login.html              # Login page
├── signup.html             # Registration page
├── tracker.html            # Main habit tracker interface
├── app-backend.js          # Frontend logic with API integration
├── styles.css              # Styling
├── scripts/
│   └── init-db.js         # Database initialization script
└── README.md              # This file
```
