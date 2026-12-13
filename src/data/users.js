import db from './db.js';

export async function createUser({ email, passwordHash = null, role = 'engineer', provider = 'local', providerId = null }) {
  const result = await db.run(
    `INSERT INTO users (email, password_hash, role, provider, provider_id)
     VALUES (?, ?, ?, ?, ?)`,
    email,
    passwordHash,
    role,
    provider,
    providerId
  );
  return {
    id: result.lastInsertRowid,
    email,
    role,
    provider,
    provider_id: providerId,
  };
}

export async function getUserByEmail(email) {
  return db.get('SELECT * FROM users WHERE email = ?', email);
}

export async function getUserById(id) {
  return db.get('SELECT * FROM users WHERE id = ?', id);
}

export async function linkUserOAuth(id, { provider, providerId }) {
  await db.run('UPDATE users SET provider = ?, provider_id = ? WHERE id = ?', provider, providerId, id);
  return getUserById(id);
}
