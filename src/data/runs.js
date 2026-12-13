import db from './db.js';

export async function insertRun({ userId, nodeId, runtimeMs, wattage }) {
  const result = await db.run(
    `INSERT INTO runs (user_id, node_id, runtime_ms, wattage)
     VALUES (?, ?, ?, ?)`,
    userId,
    nodeId,
    runtimeMs,
    wattage
  );
  return {
    id: result.lastInsertRowid,
    userId,
    nodeId,
    runtimeMs,
    wattage,
  };
}

export async function getRunById(id) {
  return db.get('SELECT * FROM runs WHERE id = ?', id);
}

export async function listRuns(userId) {
  if (userId !== undefined && userId !== null) {
    return db.all(
      `SELECT r.id, r.user_id, r.node_id, r.runtime_ms, r.wattage, r.created_at,
              n.name AS node_name, n.max_watts AS node_max_watts
       FROM runs r
       LEFT JOIN nodes n ON r.node_id = n.id
       WHERE r.user_id = ?
       ORDER BY r.id DESC`,
      userId
    );
  }
  return db.all(
    `SELECT r.id, r.user_id, r.node_id, r.runtime_ms, r.wattage, r.created_at,
            n.name AS node_name, n.max_watts AS node_max_watts
     FROM runs r
     LEFT JOIN nodes n ON r.node_id = n.id
     ORDER BY r.id DESC`
  );
}

export async function deleteRunById(id) {
  return db.run('DELETE FROM runs WHERE id = ?', id);
}
