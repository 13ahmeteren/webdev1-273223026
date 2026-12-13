import db from '../src/data/db.js';

try {
  await db.migrate();
  console.log('Migrations applied successfully.');
  await db.close();
} catch (err) {
  console.error('Migration failed:', err.message);
  process.exit(1);
}
