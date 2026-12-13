import { validateConfig, getConfig } from './config.js';
import db from './data/db.js';
import app from './app.js';

console.log('Starting KernelPulse boot sequence...');

try {
  validateConfig();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}

const config = getConfig();

app.listen(config.port, '0.0.0.0', () => {
  console.log(`KernelPulse listening on 0.0.0.0:${config.port}`);
  db.migrate()
    .then(() => console.log('Database migrations complete.'))
    .catch((err) => console.error('Database migration failed on startup:', err.message));
});