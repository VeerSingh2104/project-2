import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { dashboard } from '../services/dashboardService.js';

// Goal 8: the landing view's numbers. Everyone signed in sees the same
// dashboard; staff can already browse every item and location's stock.
const router = Router();
router.use(requireAuth);

router.get('/', async (_req, res) => {
  res.json(await dashboard());
});

export default router;
