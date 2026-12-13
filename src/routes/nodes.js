import { Router } from 'express';
import { listNodes } from '../services/nodes.js';

const router = Router();

router.get('/', async (req, res, next) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Please sign in to view hardware nodes.' });
  }
  try {
    const nodes = await listNodes();
    return res.status(200).json(nodes);
  } catch (err) {
    return next(err);
  }
});

export default router;
