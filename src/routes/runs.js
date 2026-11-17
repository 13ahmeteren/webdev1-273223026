import { Router } from 'express';
import { createRun, deleteRun, WattageExceeded, ValidationError, NotFoundError, ForbiddenError } from '../services/runs.js';
import { parseProfilerOutput } from '../services/parser.js';

const router = Router();

function requireAuth(req, res, next) {
  const userId = req.user?.id || req.headers['x-user-id'] || (req.session && req.session.userId);
  if (!userId) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  req.userId = Number(userId);
  next();
}

router.post('/parse', requireAuth, async (req, res) => {
  try {
    const { rawText } = req.body;
    if (!rawText) {
      return res.status(422).json({ error: 'rawText is required' });
    }
    const result = await parseProfilerOutput(rawText);
    return res.status(200).json(result);
  } catch (err) {
    if (err instanceof ValidationError) {
      return res.status(422).json({ error: err.message });
    }
    return res.status(500).json({ error: err.message });
  }
});

router.post('/', requireAuth, (req, res) => {
  try {
    const { nodeId, runtimeMs, wattage } = req.body;
    const run = createRun({
      userId: req.userId,
      nodeId,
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
    return res.status(500).json({ error: err.message });
  }
});

router.delete('/:id', requireAuth, (req, res) => {
  try {
    deleteRun({
      runId: Number(req.params.id),
      userId: req.userId,
    });
    return res.status(204).send();
  } catch (err) {
    if (err instanceof NotFoundError) {
      return res.status(404).json({ error: err.message });
    }
    if (err instanceof ForbiddenError) {
      return res.status(403).json({ error: err.message });
    }
    return res.status(500).json({ error: err.message });
  }
});

export default router;
