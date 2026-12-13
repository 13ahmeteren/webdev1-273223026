import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import runsRouter from './routes/runs.js';
import authRouter from './routes/auth.js';
import nodesRouter from './routes/nodes.js';
import { verifySession } from './services/auth.js';
import { getUserById } from './data/users.js';
import db from './data/db.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const publicDir = path.join(__dirname, '../public');

const app = express();
app.set('trust proxy', 1);

app.use(express.json());

// Cookie parser and helper middleware
app.use((req, res, next) => {
  req.cookies = {};
  const cookieHeader = req.headers.cookie;
  if (cookieHeader) {
    for (const part of cookieHeader.split(';')) {
      const idx = part.indexOf('=');
      if (idx > 0) {
        const name = part.slice(0, idx).trim();
        const val = part.slice(idx + 1).trim();
        try {
          req.cookies[name] = decodeURIComponent(val);
        } catch {
          req.cookies[name] = val;
        }
      }
    }
  }

  res.cookie = (name, val, options = {}) => {
    let cookieStr = `${name}=${encodeURIComponent(val)}`;
    if (options.maxAge !== undefined) cookieStr += `; Max-Age=${options.maxAge}`;
    if (options.expires instanceof Date) cookieStr += `; Expires=${options.expires.toUTCString()}`;
    if (options.httpOnly) cookieStr += '; HttpOnly';
    if (options.secure) cookieStr += '; Secure';
    if (options.sameSite) cookieStr += `; SameSite=${options.sameSite}`;
    cookieStr += `; Path=${options.path || '/'}`;
    const existing = res.getHeader('Set-Cookie');
    const arr = !existing ? [] : Array.isArray(existing) ? existing : [existing];
    res.setHeader('Set-Cookie', [...arr, cookieStr]);
  };

  res.clearCookie = (name, options = {}) => {
    res.cookie(name, '', { ...options, maxAge: 0, expires: new Date(0) });
  };

  next();
});

// Session lookup middleware (signed HttpOnly cookie only)
app.use(async (req, res, next) => {
  try {
    const token = req.cookies?.session;
    const userId = verifySession(token);
    if (userId) {
      const user = await getUserById(userId);
      if (user) {
        req.user = { id: user.id, email: user.email, role: user.role, provider: user.provider };
      }
    }
    return next();
  } catch (err) {
    return next(err);
  }
});

// Health check endpoint
app.get('/health', async (req, res) => {
  try {
    const ok = await db.ping();
    if (ok) {
      return res.status(200).json({ status: 'ok', db: 'ok' });
    }
    return res.status(503).json({ status: 'error', db: 'down' });
  } catch (err) {
    console.error('Health check failed:', err.message);
    return res.status(503).json({ status: 'error', db: 'down' });
  }
});

app.use('/api/auth', authRouter);
app.use('/api/runs', runsRouter);
app.use('/api/nodes', nodesRouter);

app.use(express.static(publicDir));

// Protected UI routes redirect unauthenticated visitors to /login
app.get(['/nodes', '/runs', '/runs/new'], (req, res) => {
  if (!req.user) {
    return res.redirect(302, '/login');
  }
  return res.sendFile(path.join(publicDir, 'index.html'));
});

app.get(['/', '/login'], (req, res) => {
  return res.sendFile(path.join(publicDir, 'index.html'));
});

// Unknown routes return 404 with a single readable line
app.use((req, res) => {
  return res.status(404).json({ error: 'Not found' });
});

// Global error handler: full stack to server log, one readable sentence to client
app.use((err, req, res, next) => {
  console.error(err);
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({ error: 'That request body is not valid JSON.' });
  }
  return res.status(500).json({ error: 'Something went wrong on our side. Please try again.' });
});

export default app;
