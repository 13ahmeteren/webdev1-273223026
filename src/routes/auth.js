import { Router } from 'express';
import {
  registerLocal,
  loginLocal,
  generateOAuthState,
  generatePKCE,
  exchangeOAuthCode,
  handleOAuthCallback,
  signSession,
  AuthError,
} from '../services/auth.js';
import { getConfig } from '../config.js';

const router = Router();

function cookieBaseOptions() {
  const { nodeEnv } = getConfig();
  return {
    httpOnly: true,
    sameSite: 'Lax',
    secure: nodeEnv === 'production',
    path: '/',
  };
}

function setSessionCookie(res, userId) {
  res.cookie('session', signSession(userId), {
    ...cookieBaseOptions(),
    maxAge: 60 * 60 * 24 * 7,
  });
}

router.post('/register', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const user = await registerLocal({ email, password });
    setSessionCookie(res, user.id);
    return res.status(201).json({ id: user.id, email: user.email, role: user.role });
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

router.post('/login', async (req, res, next) => {
  try {
    const { email, password } = req.body || {};
    const user = await loginLocal({ email, password });
    setSessionCookie(res, user.id);
    return res.status(200).json({ id: user.id, email: user.email, role: user.role });
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

router.get('/me', (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  return res.status(200).json({
    id: req.user.id,
    email: req.user.email,
    role: req.user.role,
    provider: req.user.provider,
  });
});

router.post('/logout', (req, res) => {
  res.clearCookie('session', cookieBaseOptions());
  return res.status(200).json({ status: 'logged out' });
});

router.get('/:provider/callback', async (req, res, next) => {
  try {
    const { provider } = req.params;
    if (!['google', 'github'].includes(provider)) {
      return res.status(404).json({ error: 'Provider not supported.' });
    }

    const { code, state } = req.query;
    const storedState = req.cookies?.[`oauth_state_${provider}`];
    const codeVerifier = req.cookies?.[`oauth_verifier_${provider}`] || '';

    res.clearCookie(`oauth_state_${provider}`, cookieBaseOptions());
    res.clearCookie(`oauth_verifier_${provider}`, cookieBaseOptions());

    if (!state || !storedState || state !== storedState) {
      return res.status(400).json({ error: 'Invalid OAuth state. Please try signing in again.' });
    }
    if (!code) {
      return res.status(400).json({ error: 'Missing authorization code from provider.' });
    }

    const config = getConfig();
    const clientId = provider === 'google' ? config.googleClientId : config.githubClientId;
    const clientSecret = provider === 'google' ? config.googleClientSecret : config.githubClientSecret;
    const redirectUri = `${config.publicBaseUrl}/api/auth/${provider}/callback`;
    const fetchClient = req.app.locals.oauthFetch || fetch;

    const profile = await exchangeOAuthCode({
      provider,
      code: String(code),
      codeVerifier,
      redirectUri,
      clientId,
      clientSecret,
      fetchClient,
    });

    const user = await handleOAuthCallback({
      provider,
      email: profile.email,
      emailVerified: profile.emailVerified,
      providerId: profile.providerId,
    });

    setSessionCookie(res, user.id);
    return res.redirect(302, '/nodes');
  } catch (err) {
    if (err instanceof AuthError) {
      return res.status(err.status).json({ error: err.message });
    }
    return next(err);
  }
});

router.get('/:provider', (req, res) => {
  const { provider } = req.params;
  if (!['google', 'github'].includes(provider)) {
    return res.status(404).json({ error: 'Provider not supported.' });
  }

  const config = getConfig();
  const clientId = provider === 'google' ? config.googleClientId : config.githubClientId;
  if (!clientId) {
    return res.redirect(302, `/login?error=${encodeURIComponent(`${provider} sign-in is not configured on this server.`)}`);
  }

  const state = generateOAuthState();
  const { codeVerifier, codeChallenge } = generatePKCE();
  const tempOpts = { ...cookieBaseOptions(), maxAge: 600 };

  res.cookie(`oauth_state_${provider}`, state, tempOpts);
  res.cookie(`oauth_verifier_${provider}`, codeVerifier, tempOpts);

  const redirectUri = `${config.publicBaseUrl}/api/auth/${provider}/callback`;
  const authUrl =
    provider === 'google'
      ? `https://accounts.google.com/o/oauth2/v2/auth?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&response_type=code&scope=openid%20email%20profile&state=${encodeURIComponent(state)}&code_challenge=${encodeURIComponent(codeChallenge)}&code_challenge_method=S256`
      : `https://github.com/login/oauth/authorize?client_id=${encodeURIComponent(clientId)}&redirect_uri=${encodeURIComponent(redirectUri)}&state=${encodeURIComponent(state)}&scope=user:email`;

  return res.redirect(302, authUrl);
});

export default router;
