import { Router } from 'express';
import {
  createRun,
  deleteRun,
  listRuns,
  WattageExceeded,
  ValidationError,
  NotFoundError,
  ForbiddenError,
} from '../services/runs.js';
import { parseProfilerOutput } from '../services/parser.js';

const router = Router();

function requireAuth(req, res, next) {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in to continue.' });
  }
  return next();
}

router.get('/', requireAuth, async (req, res, next) => {
  try {
    const runs = await listRuns({ userId: req.user.id, role: req.user.role });
    return res.status(200).json(runs);
  } catch (err) {
    return next(err);
  }
});

router.post('/parse', requireAuth, async (req, res, next) => {
  try {
    const { rawText } = req.body || {};
    if (!rawText || !String(rawText).trim()) {
      return res.status(422).json({ error: 'Paste profiler output text before requesting extraction.' });
    }
    const result = await parseProfilerOutput(String(rawText));
    return res.status(200).json(result);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(422).json({ error: err.message });
    }
    return next(err);
  }
});

router.post('/', requireAuth, async (req, res, next) => {
  try {
    const { nodeId, runtimeMs, wattage } = req.body || {};
    const run = await createRun({
      userId: req.user.id,
      nodeId: Number(nodeId),
      runtimeMs,
      wattage,
    });
    return res.status(201).json(run);
  } catch (err) {
    if (err instanceof WattageExceeded) {
      return res.status(409).json({ error: err.message });
    }
    if (err instanceof ValidationError) {
      return res.status(422).json({ error: err.message });
    }
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    return next(err);
  }
});

router.delete('/:id', requireAuth, async (req, res, next) => {
  try {
    await deleteRun({
      runId: Number(req.params.id),
      userId: req.user.id,
    });
    return res.status(204).send();
  } catch (err) {
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ error: err.message });
    }
    return next(err);
  }
});

export default router;
