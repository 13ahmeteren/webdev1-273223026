import db from './db.js';

export async function getNodeById(id) {
  return db.get('SELECT * FROM nodes WHERE id = ?', id);
}

export async function listNodes({ activeOnly = true } = {}) {
  if (activeOnly) {
    return db.all('SELECT * FROM nodes WHERE active = 1 ORDER BY id ASC');
  }
  return db.all('SELECT * FROM nodes ORDER BY id ASC');
}
