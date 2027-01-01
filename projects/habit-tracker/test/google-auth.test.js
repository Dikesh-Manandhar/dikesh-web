const assert = require('node:assert/strict');
const { after, before, test } = require('node:test');
const { Pool } = require('pg');
const { OAuth2Client } = require('google-auth-library');

process.env.JWT_SECRET = 'google-auth-test-secret';
process.env.DATABASE_URL = 'postgres://test:test@localhost/test';
process.env.GOOGLE_CLIENT_ID = 'google-client-id';

const profile = {
  sub: 'google-subject-123',
  email: 'habit-user@example.com',
  email_verified: true,
  given_name: 'Habit User'
};
const existingUser = {
  id: 42,
  username: 'existing-habit-user',
  email: profile.email
};

let scenario;
const originalQuery = Pool.prototype.query;
const originalVerifyIdToken = OAuth2Client.prototype.verifyIdToken;

Pool.prototype.query = async function (query, values) {
  if (query.includes('WHERE google_sub = $1')) {
    return { rows: [] };
  }
  if (query.startsWith('INSERT INTO users')) {
    return scenario === 'new-account' ? { rows: [{ id: 7, username: 'habit-user', email: profile.email }] } : { rows: [] };
  }
  if (query.includes('WHERE lower(email) = lower($1)')) {
    assert.deepEqual(values, [profile.email]);
    const googleSub = scenario === 'conflicting-google-account' ? 'different-google-subject' : null;
    return { rows: [{ ...existingUser, google_sub: googleSub }] };
  }
  if (query.startsWith('UPDATE users SET google_sub')) {
    assert.deepEqual(values, [profile.sub, existingUser.id]);
    return { rows: [{ ...existingUser }] };
  }
  throw new Error(`Unexpected database query: ${query}`);
};

OAuth2Client.prototype.verifyIdToken = async () => ({
  getPayload: () => profile
});

const { app } = require('../server-postgres');
let server;
let baseUrl;

before(async () => {
  server = app.listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
  Pool.prototype.query = originalQuery;
  OAuth2Client.prototype.verifyIdToken = originalVerifyIdToken;
});

async function signIn() {
  return fetch(`${baseUrl}/api/auth/google`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ credential: 'valid-google-credential' })
  });
}

test('links a verified Google email to its existing account', async () => {
  scenario = 'link-existing-account';
  const response = await signIn();
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.user.id, existingUser.id);
  assert.equal(data.user.email, existingUser.email);
});

test('creates a new account when the email is unused', async () => {
  scenario = 'new-account';
  const response = await signIn();
  const data = await response.json();

  assert.equal(response.status, 200);
  assert.equal(data.user.id, 7);
});

test('does not link an email already assigned to a different Google account', async () => {
  scenario = 'conflicting-google-account';
  const response = await signIn();
  const data = await response.json();

  assert.equal(response.status, 409);
  assert.match(data.error, /another Google account/);
});
