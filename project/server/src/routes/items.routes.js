import { Router } from 'express';
import { z } from 'zod';
import { Item, UNITS } from '../models/Item.js';
import { ROLES } from '../models/User.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../utils/HttpError.js';
import { parse } from '../utils/validate.js';
import { nonEmptyText, objectId } from '../utils/schemas.js';
import { createItem, setArchived, updateItem } from '../services/itemService.js';

const router = Router();
router.use(requireAuth);

const createBody = z.object({
  sku: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z0-9][A-Z0-9._-]{0,39}$/, 'SKU must be 1-40 letters, digits, dots, dashes or underscores'),
  name: nonEmptyText(120),
  description: z.string().trim().max(1000).optional().default(''),
  unit: z.enum(UNITS),
  reorderLevel: z.number().int().min(0),
  category: objectId,
});
// SKU is immutable, so it's not accepted on update.
const updateBody = createBody.omit({ sku: true }).partial().strict();

export function itemToPublic(item) {
  const category = item.category;
  return {
    id: item._id.toString(),
    sku: item.sku,
    name: item.name,
    description: item.description,
    unit: item.unit,
    reorderLevel: item.reorderLevel,
    category: category?._id
      ? { id: category._id.toString(), name: category.name }
      : { id: category.toString() },
    archived: item.archived,
    archivedAt: item.archivedAt,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
  };
}

// Temporary simple list. Module 4 replaces this with server-side search,
// filters (category, location, archived, low stock), sorting and pagination.
router.get('/', async (req, res) => {
  const archived = req.query.archived === 'true';
  const items = await Item.find({ archived })
    .populate('category', 'name')
    .sort({ name: 1 })
    .limit(100);
  res.json({ items: items.map(itemToPublic) });
});

router.get('/:id', async (req, res) => {
  const item = await Item.findById(req.params.id).populate('category', 'name');
  if (!item) throw HttpError.notFound('Item not found');
  res.json({ item: itemToPublic(item) });
});

router.post('/', requireRole(ROLES.MANAGER), async (req, res) => {
  const body = parse(createBody, req.body);
  const item = await createItem(body, req.user);
  await item.populate('category', 'name');
  res.status(201).json({ item: itemToPublic(item) });
});

router.patch('/:id', requireRole(ROLES.MANAGER), async (req, res) => {
  const body = parse(updateBody, req.body);
  const item = await updateItem(req.params.id, body, req.user);
  await item.populate('category', 'name');
  res.json({ item: itemToPublic(item) });
});

router.post('/:id/archive', requireRole(ROLES.MANAGER), async (req, res) => {
  const item = await setArchived(req.params.id, true, req.user);
  await item.populate('category', 'name');
  res.json({ item: itemToPublic(item) });
});

router.post('/:id/restore', requireRole(ROLES.MANAGER), async (req, res) => {
  const item = await setArchived(req.params.id, false, req.user);
  await item.populate('category', 'name');
  res.json({ item: itemToPublic(item) });
});

export default router;
