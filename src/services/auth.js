import crypto from 'node:crypto';
import { getConfig } from '../config.js';
import { getUserByEmail, createUser, linkUserOAuth } from '../data/users.js';

export class AuthError extends Error {
  constructor(message, status) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
  }
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

export function verifyPassword(password, stored) {
  if (!password || !stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  const keyBuffer = Buffer.from(keyHex, 'hex');
  if (derivedKey.length !== keyBuffer.length) return false;
  return crypto.timingSafeEqual(derivedKey, keyBuffer);
}

export function signSession(userId) {
  const { sessionSecret } = getConfig();
  const payload = String(userId);
  const hmac = crypto.createHmac('sha256', sessionSecret).update(payload).digest('hex');
  return `${payload}.${hmac}`;
}

export function verifySession(cookieValue) {
  if (!cookieValue || !cookieValue.includes('.')) return null;
  const { sessionSecret } = getConfig();
  const [payload, hmac] = cookieValue.split('.');
  const expectedHmac = crypto.createHmac('sha256', sessionSecret).update(payload).digest('hex');
  const providedBuf = Buffer.from(hmac, 'hex');
  const expectedBuf = Buffer.from(expectedHmac, 'hex');
  if (providedBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(providedBuf, expectedBuf)) return null;
  return Number(payload);
}

export async function registerLocal({ email, password }) {
  if (!email || !password) {
    throw new AuthError('Email and password are required.', 400);
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  const existing = await getUserByEmail(normalizedEmail);
  if (existing) {
    throw new AuthError('An account with that email already exists.', 409);
  }
  const passwordHash = hashPassword(password);
  return createUser({
    email: normalizedEmail,
    passwordHash,
    role: 'engineer',
    provider: 'local',
  });
}

export async function loginLocal({ email, password }) {
  if (!email || !password) {
    throw new AuthError('Email and password are required.', 400);
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  const user = await getUserByEmail(normalizedEmail);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new AuthError('Invalid email or password.', 401);
  }
  return user;
}

export function generateOAuthState() {
  return crypto.randomBytes(32).toString('hex');
}

export function generatePKCE() {
  const codeVerifier = crypto.randomBytes(32).toString('base64url');
  const codeChallenge = crypto.createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export async function exchangeOAuthCode({
  provider,
  code,
  codeVerifier,
  redirectUri,
  clientId,
  clientSecret,
  fetchClient,
}) {
  if (provider === 'google') {
    const tokenRes = await fetchClient('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
        code_verifier: codeVerifier,
      }).toString(),
    });
    if (!tokenRes.ok) {
      throw new AuthError('Failed to exchange Google authorization code.', 502);
    }
    const tokens = await tokenRes.json();
    const userRes = await fetchClient('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    if (!userRes.ok) {
      throw new AuthError('Failed to fetch Google user profile.', 502);
    }
    const profile = await userRes.json();
    return {
      email: profile.email,
      emailVerified: Boolean(profile.email_verified),
      providerId: String(profile.sub),
    };
  }

  const tokenRes = await fetchClient('https://github.com/login/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      client_id: clientId,
      client_secret: clientSecret,
      code,
      redirect_uri: redirectUri,
    }),
  });
  if (!tokenRes.ok) {
    throw new AuthError('Failed to exchange GitHub authorization code.', 502);
  }
  const tokens = await tokenRes.json();
  const authHeaders = { Authorization: `Bearer ${tokens.access_token}`, 'User-Agent': 'KernelPulse' };
  const userRes = await fetchClient('https://api.github.com/user', { headers: authHeaders });
  if (!userRes.ok) {
    throw new AuthError('Failed to fetch GitHub user profile.', 502);
  }
  const profile = await userRes.json();
  const emailsRes = await fetchClient('https://api.github.com/user/emails', { headers: authHeaders });
  if (!emailsRes.ok) {
    throw new AuthError('Failed to fetch GitHub email list.', 502);
  }
  const emails = await emailsRes.json();
  const primary = emails.find((e) => e.primary && e.verified);
  return {
    email: primary ? primary.email : '',
    emailVerified: Boolean(primary),
    providerId: String(profile.id),
  };
}

export async function handleOAuthCallback({ provider, email, emailVerified, providerId }) {
  if (!emailVerified || !email) {
    throw new AuthError('Your provider email address is not verified.', 403);
  }
  const normalizedEmail = String(email).trim().toLowerCase();
  let user = await getUserByEmail(normalizedEmail);
  if (user) {
    if (!user.provider_id) {
      user = await linkUserOAuth(user.id, { provider, providerId });
    }
    return user;
  }
  return createUser({
    email: normalizedEmail,
    passwordHash: null,
    role: 'engineer',
    provider,
    providerId,
  });
}
