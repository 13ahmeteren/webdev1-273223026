export function validateConfig(env = process.env) {
  const required = ['DATABASE_URL', 'SESSION_SECRET'];
  const missing = required.filter((name) => !env[name] || !String(env[name]).trim());
  if (missing.length > 0) {
    throw new Error(`missing ${missing.join(', ')}: see .env.example`);
  }
}

export function getConfig(env = process.env) {
  const port = Number(env.PORT || 3000);
  return {
    port,
    nodeEnv: env.NODE_ENV || 'development',
    databaseUrl: env.DATABASE_URL || 'data/database.sqlite',
    sessionSecret: env.SESSION_SECRET || 'dev-fallback-secret',
    publicBaseUrl: (env.PUBLIC_BASE_URL || `http://localhost:${port}`).replace(/\/$/, ''),
    geminiApiKey: env.GEMINI_API_KEY || '',
    googleClientId: env.GOOGLE_CLIENT_ID || '',
    googleClientSecret: env.GOOGLE_CLIENT_SECRET || '',
    githubClientId: env.GITHUB_CLIENT_ID || '',
    githubClientSecret: env.GITHUB_CLIENT_SECRET || '',
  };
}

export default getConfig();
