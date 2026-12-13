import test from 'node:test';
import assert from 'node:assert';
import app from '../src/app.js';
import db from '../src/data/db.js';
import { validateConfig, getConfig } from '../src/config.js';
import {
  hashPassword,
  verifyPassword,
  signSession,
  verifySession,
  registerLocal,
  loginLocal,
  generateOAuthState,
  generatePKCE,
  exchangeOAuthCode,
  handleOAuthCallback,
  AuthError,
} from '../src/services/auth.js';
import { createUser } from '../src/data/users.js';

let server;
let baseUrl;

test.before(async () => {
  await db.migrate();
  server = app.listen(0);
  const addr = server.address();
  baseUrl = `http://localhost:${addr.port}`;
});

test.after(async () => {
  server?.close();
  await db.close();
});

test('config validation rejects missing required variables and accepts complete config', () => {
  assert.throws(() => validateConfig({}), /missing DATABASE_URL, SESSION_SECRET/);
  assert.throws(() => validateConfig({ DATABASE_URL: ':memory:', SESSION_SECRET: '  ' }), /missing SESSION_SECRET/);
  assert.doesNotThrow(() => validateConfig({ DATABASE_URL: ':memory:', SESSION_SECRET: 'abc' }));
  const cfg = getConfig({ PORT: '4000', PUBLIC_BASE_URL: 'https://example.com/' });
  assert.strictEqual(cfg.port, 4000);
  assert.strictEqual(cfg.publicBaseUrl, 'https://example.com');
});

test('scrypt hash verification succeeds for correct password and rejects invalid inputs', () => {
  const password = 'SecretPassword123';
  const hashed = hashPassword(password);
  const [salt] = hashed.split(':');

  assert.strictEqual(verifyPassword(password, hashed), true);
  assert.strictEqual(verifyPassword('WrongPassword', hashed), false);
  assert.strictEqual(verifyPassword('', hashed), false);
  assert.strictEqual(verifyPassword(password, null), false);
  assert.strictEqual(verifyPassword(password, 'nocolon'), false);
  assert.strictEqual(verifyPassword(password, `${salt}:1234`), false);
});

test('session signing and verification cover valid, malformed, wrong-length, and forged HMAC', () => {
  const token = signSession(42);
  assert.strictEqual(verifySession(token), 42);
  assert.strictEqual(verifySession(null), null);
  assert.strictEqual(verifySession('nodot'), null);
  assert.strictEqual(verifySession('42.abcd'), null);
  assert.strictEqual(verifySession(`42.${'0'.repeat(64)}`), null);
});

test('local registration, duplicate rejection, login, /me, and logout flow work end-to-end', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM users;');

  await assert.rejects(() => registerLocal({ email: '', password: 'abc' }), AuthError);
  await assert.rejects(() => registerLocal({ email: 'a@b.com', password: '' }), AuthError);
  await assert.rejects(() => loginLocal({ email: '', password: 'abc' }), AuthError);
  await assert.rejects(() => loginLocal({ email: 'a@b.com', password: '' }), AuthError);
  await assert.rejects(() => loginLocal({ email: 'missing@example.com', password: 'abc' }), AuthError);

  const regRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@example.com', password: 'securepassword123' }),
  });
  assert.strictEqual(regRes.status, 201);
  const cookie = regRes.headers.get('set-cookie');
  assert.ok(cookie.includes('session='));
  assert.ok(cookie.includes('HttpOnly'));
  assert.ok(cookie.includes('SameSite=Lax'));

  // Duplicate email returns 409
  const dupRes = await fetch(`${baseUrl}/api/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@example.com', password: 'securepassword123' }),
  });
  assert.strictEqual(dupRes.status, 409);

  // Wrong password returns 401
  const wrongRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@example.com', password: 'wrong' }),
  });
  assert.strictEqual(wrongRes.status, 401);

  // Valid login returns 200
  const okRes = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'test@example.com', password: 'securepassword123' }),
  });
  assert.strictEqual(okRes.status, 200);

  // /me unauthenticated returns 401; authenticated returns 200
  const meUnauth = await fetch(`${baseUrl}/api/auth/me`);
  assert.strictEqual(meUnauth.status, 401);

  const meRes = await fetch(`${baseUrl}/api/auth/me`, {
    headers: { Cookie: cookie.split(';')[0] },
  });
  assert.strictEqual(meRes.status, 200);
  const meData = await meRes.json();
  assert.strictEqual(meData.email, 'test@example.com');

  // Logout clears session cookie with Max-Age=0
  const logoutRes = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Cookie: cookie.split(';')[0] },
  });
  assert.strictEqual(logoutRes.status, 200);
  assert.ok(logoutRes.headers.get('set-cookie').includes('Max-Age=0'));
});

test('health endpoint returns 200 when DB answers and 503 when DB fails', async () => {
  const okRes = await fetch(`${baseUrl}/health`);
  assert.strictEqual(okRes.status, 200);
  assert.deepStrictEqual(await okRes.json(), { status: 'ok', db: 'ok' });

  const originalPing = db.ping;
  db.ping = async () => {
    throw new Error('simulated db outage');
  };
  try {
    const downRes = await fetch(`${baseUrl}/health`);
    assert.strictEqual(downRes.status, 503);
    assert.deepStrictEqual(await downRes.json(), { status: 'error', db: 'down' });
  } finally {
    db.ping = originalPing;
  }
});

test('404 handler and malformed JSON error handler return clean readable messages without stack traces', async () => {
  const notFound = await fetch(`${baseUrl}/no-such-page`);
  assert.strictEqual(notFound.status, 404);
  assert.deepStrictEqual(await notFound.json(), { error: 'Not found' });

  const badJson = await fetch(`${baseUrl}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: '{ broken json',
  });
  assert.strictEqual(badJson.status, 400);
  const body = await badJson.json();
  assert.ok(body.error && !body.error.includes('SyntaxError'));
});

test('OAuth state, PKCE, Google/GitHub code exchange, and verified-email account linking', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM users;');

  const state = generateOAuthState();
  assert.strictEqual(state.length, 64);
  const pkce = generatePKCE();
  assert.ok(pkce.codeVerifier && pkce.codeChallenge);

  // Google exchange success
  const googleOkFetch = async (url) => {
    if (url.includes('oauth2.googleapis.com')) {
      return { ok: true, json: async () => ({ access_token: 'g_tok' }) };
    }
    return { ok: true, json: async () => ({ sub: 'sub_1', email: 'g@example.com', email_verified: true }) };
  };
  const gProfile = await exchangeOAuthCode({
    provider: 'google',
    code: 'abc',
    codeVerifier: pkce.codeVerifier,
    redirectUri: 'http://localhost/cb',
    clientId: 'cid',
    clientSecret: 'csec',
    fetchClient: googleOkFetch,
  });
  assert.deepStrictEqual(gProfile, { email: 'g@example.com', emailVerified: true, providerId: 'sub_1' });

  // Google token failure and userinfo failure
  await assert.rejects(
    () =>
      exchangeOAuthCode({
        provider: 'google',
        code: 'abc',
        codeVerifier: 'v',
        redirectUri: 'http://localhost/cb',
        clientId: 'cid',
        clientSecret: 'csec',
        fetchClient: async () => ({ ok: false }),
      }),
    AuthError
  );
  await assert.rejects(
    () =>
      exchangeOAuthCode({
        provider: 'google',
        code: 'abc',
        codeVerifier: 'v',
        redirectUri: 'http://localhost/cb',
        clientId: 'cid',
        clientSecret: 'csec',
        fetchClient: async (url) =>
          url.includes('token') ? { ok: true, json: async () => ({ access_token: 't' }) } : { ok: false },
      }),
    AuthError
  );

  // GitHub exchange success (with primary verified email) and unverified fallback
  const ghFetch = (emails) => async (url) => {
    if (url.includes('access_token')) return { ok: true, json: async () => ({ access_token: 'gh_tok' }) };
    if (url.endsWith('/user')) return { ok: true, json: async () => ({ id: 777 }) };
    return { ok: true, json: async () => emails };
  };
  const ghProfile = await exchangeOAuthCode({
    provider: 'github',
    code: 'abc',
    codeVerifier: '',
    redirectUri: 'http://localhost/cb',
    clientId: 'cid',
    clientSecret: 'csec',
    fetchClient: ghFetch([
      { email: 'alt@example.com', primary: false, verified: true },
      { email: 'gh@example.com', primary: true, verified: true },
    ]),
  });
  assert.deepStrictEqual(ghProfile, { email: 'gh@example.com', emailVerified: true, providerId: '777' });

  const ghUnverified = await exchangeOAuthCode({
    provider: 'github',
    code: 'abc',
    codeVerifier: '',
    redirectUri: 'http://localhost/cb',
    clientId: 'cid',
    clientSecret: 'csec',
    fetchClient: ghFetch([{ email: 'u@example.com', primary: true, verified: false }]),
  });
  assert.strictEqual(ghUnverified.emailVerified, false);

  // GitHub failure branches
  await assert.rejects(
    () =>
      exchangeOAuthCode({
        provider: 'github',
        code: 'abc',
        codeVerifier: '',
        redirectUri: 'http://localhost/cb',
        clientId: 'cid',
        clientSecret: 'csec',
        fetchClient: async () => ({ ok: false }),
      }),
    AuthError
  );
  await assert.rejects(
    () =>
      exchangeOAuthCode({
        provider: 'github',
        code: 'abc',
        codeVerifier: '',
        redirectUri: 'http://localhost/cb',
        clientId: 'cid',
        clientSecret: 'csec',
        fetchClient: async (url) =>
          url.includes('access_token') ? { ok: true, json: async () => ({ access_token: 't' }) } : { ok: false },
      }),
    AuthError
  );
  await assert.rejects(
    () =>
      exchangeOAuthCode({
        provider: 'github',
        code: 'abc',
        codeVerifier: '',
        redirectUri: 'http://localhost/cb',
        clientId: 'cid',
        clientSecret: 'csec',
        fetchClient: async (url) => {
          if (url.includes('access_token')) return { ok: true, json: async () => ({ access_token: 't' }) };
          if (url.endsWith('/user')) return { ok: true, json: async () => ({ id: 1 }) };
          return { ok: false };
        },
      }),
    AuthError
  );

  // handleOAuthCallback: unverified email rejected with 403
  await assert.rejects(
    () => handleOAuthCallback({ provider: 'google', email: 'u@example.com', emailVerified: false, providerId: '1' }),
    (err) => err instanceof AuthError && err.status === 403
  );
  await assert.rejects(
    () => handleOAuthCallback({ provider: 'google', email: '', emailVerified: true, providerId: '1' }),
    (err) => err instanceof AuthError && err.status === 403
  );

  // Link to existing local user without duplicating
  const localUser = await createUser({
    email: 'link@example.com',
    passwordHash: hashPassword('password123'),
    provider: 'local',
  });
  const linked = await handleOAuthCallback({
    provider: 'google',
    email: 'link@example.com',
    emailVerified: true,
    providerId: 'google_123',
  });
  assert.strictEqual(linked.id, localUser.id);
  assert.strictEqual(linked.provider_id, 'google_123');

  // Repeat login for already linked user
  const linkedAgain = await handleOAuthCallback({
    provider: 'google',
    email: 'link@example.com',
    emailVerified: true,
    providerId: 'google_123',
  });
  assert.strictEqual(linkedAgain.id, localUser.id);

  // Brand new OAuth user
  const created = await handleOAuthCallback({
    provider: 'github',
    email: 'brandnew@example.com',
    emailVerified: true,
    providerId: 'gh_999',
  });
  assert.strictEqual(created.email, 'brandnew@example.com');
  assert.strictEqual(created.provider, 'github');
});

test('OAuth callback route rejects mismatched state and links verified user via server-side exchange', async () => {
  await db.exec('DELETE FROM runs; DELETE FROM users;');
  process.env.GOOGLE_CLIENT_ID = 'test-google-id';
  process.env.GOOGLE_CLIENT_SECRET = 'test-google-secret';

  const initRes = await fetch(`${baseUrl}/api/auth/google`, { redirect: 'manual' });
  assert.strictEqual(initRes.status, 302);
  const cookies = initRes.headers.getSetCookie ? initRes.headers.getSetCookie() : [initRes.headers.get('set-cookie')];
  const cookieHeader = cookies.map((c) => c.split(';')[0]).join('; ');
  const stateMatch = cookieHeader.match(/oauth_state_google=([^;]+)/);
  const state = stateMatch[1];

  // Mismatched state -> 400
  const badState = await fetch(`${baseUrl}/api/auth/google/callback?state=wrong&code=123`, {
    headers: { Cookie: cookieHeader },
    redirect: 'manual',
  });
  assert.strictEqual(badState.status, 400);

  // Valid state + mocked Google exchange -> 302 to /nodes with session cookie
  app.locals.oauthFetch = async (url) => {
    if (url.includes('oauth2.googleapis.com')) {
      return { ok: true, json: async () => ({ access_token: 'mock_tok' }) };
    }
    return { ok: true, json: async () => ({ sub: 'g_77', email: 'oauthroute@example.com', email_verified: true }) };
  };
  try {
    const okCb = await fetch(`${baseUrl}/api/auth/google/callback?state=${state}&code=real_code`, {
      headers: { Cookie: cookieHeader },
      redirect: 'manual',
    });
    assert.strictEqual(okCb.status, 302);
    assert.strictEqual(okCb.headers.get('location'), '/nodes');
    const sessionCookies = okCb.headers.getSetCookie ? okCb.headers.getSetCookie().join('; ') : okCb.headers.get('set-cookie');
    assert.ok(sessionCookies.includes('session='));
  } finally {
    delete app.locals.oauthFetch;
    delete process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_SECRET;
  }
});
