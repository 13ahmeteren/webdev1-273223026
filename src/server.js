import { validateConfig, getConfig } from './config.js';
import db from './data/db.js';
import app from './app.js';

try {
  validateConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const config = getConfig();

try {
  await db.migrate();
} catch (err) {
  console.error('Database migration failed on startup:', err.message);
}

app.listen(config.port, () => {
  console.log(`KernelPulse listening on port ${config.port}`);
});
