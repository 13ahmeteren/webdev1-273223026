import { getNodeById } from '../data/nodes.js';
import { insertRun, getRunById, deleteRunById, listRuns as listDataRuns } from '../data/runs.js';

export class WattageExceeded extends Error {
  constructor(message) {
    super(message);
    this.name = 'WattageExceeded';
  }
}

export class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
  }
}

export class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export class ForbiddenError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ForbiddenError';
  }
}

export async function createRun({ userId, nodeId, runtimeMs, wattage }) {
  const rt = Number(runtimeMs);
  const wt = Number(wattage);
  if (!Number.isFinite(rt) || rt <= 0) {
    throw new ValidationError('Runtime is required and must be a positive number.');
  }
  if (!Number.isFinite(wt) || wt <= 0) {
    throw new ValidationError('Wattage is required and must be a positive number.');
  }

  const node = await getNodeById(nodeId);
  if (!node) {
    throw new NotFoundError('Node not found');
  }

  if (wt > node.max_watts) {
    throw new WattageExceeded(`Wattage ${wt}W exceeds node maximum TDP of ${node.max_watts}W.`);
  }

  return insertRun({ userId, nodeId, runtimeMs: rt, wattage: wt });
}

export async function deleteRun({ runId, userId }) {
  const run = await getRunById(runId);
  if (!run) {
    throw new NotFoundError('Run not found');
  }
  if (run.user_id !== userId) {
    throw new ForbiddenError('You can only delete your own benchmark runs.');
  }
  return deleteRunById(runId);
}

export async function listRuns({ userId, role } = {}) {
  if (role === 'admin' || userId === undefined) {
    return listDataRuns();
  }
  return listDataRuns(userId);
}
