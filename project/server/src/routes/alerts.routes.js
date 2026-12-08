import { Router } from 'express';
import { z } from 'zod';
import { ROLES } from '../models/User.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { parse } from '../utils/validate.js';
import { alertCounts, dismissAlert, listAlerts, reopenAlert } from '../services/alertService.js';

// Goal 10: every signed-in user can see low-stock alerts; only managers can
// dismiss one (or bring a dismissed one back).
const router = Router();
router.use(requireAuth);

const listQuery = z
  .object({
    status: z.enum(['active', 'dismissed']).default('active'),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(50),
  })
  .strict();

function alertToPublic(row) {
  const dismissal = row.lowStockDismissal;
  return {
    item: {
      id: row._id.toString(),
      sku: row.sku,
      name: row.name,
      unit: row.unit,
      category: row.category ? { id: row.category._id.toString(), name: row.category.name } : null,
    },
    onHand: row.onHand,
    reorderLevel: row.reorderLevel,
    // Units needed to get back above the reorder level.
    shortfall: row.reorderLevel - row.onHand + 1,
    dismissed: dismissal
      ? {
          at: dismissal.at,
          by: row.dismissedBy ? { id: row.dismissedBy._id.toString(), name: row.dismissedBy.name } : null,
        }
      : null,
  };
}

router.get('/', async (req, res) => {
  const query = parse(listQuery, req.query);
  const result = await listAlerts(query);
  res.json({
    alerts: result.rows.map(alertToPublic),
    counts: result.counts,
    total: result.total,
    page: result.page,
    pageSize: result.pageSize,
    totalPages: result.totalPages,
  });
});

// Cheap enough to refetch on every change: it feeds the navigation badge.
router.get('/count', async (_req, res) => {
  res.json(await alertCounts());
});

const dismissalToPublic = (item) => ({
  itemId: item._id.toString(),
  dismissed: item.lowStockDismissal ? { at: item.lowStockDismissal.at, by: { id: item.lowStockDismissal.by.toString() } } : null,
});

router.post('/:itemId/dismiss', requireRole(ROLES.MANAGER), async (req, res) => {
  const item = await dismissAlert(req.params.itemId, req.user);
  res.json(dismissalToPublic(item));
});

router.post('/:itemId/reopen', requireRole(ROLES.MANAGER), async (req, res) => {
  const item = await reopenAlert(req.params.itemId);
  res.json(dismissalToPublic(item));
});

export default router;
