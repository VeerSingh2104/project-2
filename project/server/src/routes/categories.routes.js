import { Router } from 'express';
import { z } from 'zod';
import { Category } from '../models/Category.js';
import { Item } from '../models/Item.js';
import { ROLES } from '../models/User.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../utils/HttpError.js';
import { parse } from '../utils/validate.js';
import { nonEmptyText } from '../utils/schemas.js';

const router = Router();
router.use(requireAuth);

const categoryBody = z.object({ name: nonEmptyText(60) });

const toPublic = (c) => ({ id: c._id.toString(), name: c.name });

router.get('/', async (_req, res) => {
  const categories = await Category.find()
    .collation({ locale: 'en', strength: 2 })
    .sort({ name: 1 });
  res.json({ categories: categories.map(toPublic) });
});

router.post('/', requireRole(ROLES.MANAGER), async (req, res) => {
  const { name } = parse(categoryBody, req.body);
  const category = await Category.create({ name, updatedBy: req.user._id });
  res.status(201).json({ category: toPublic(category) });
});

// Renaming is safe: items reference the category by id, and the item timeline
// snapshots category names, so past history keeps the name it had then.
router.patch('/:id', requireRole(ROLES.MANAGER), async (req, res) => {
  const { name } = parse(categoryBody, req.body);
  const category = await Category.findByIdAndUpdate(
    req.params.id,
    { name, updatedBy: req.user._id },
    { returnDocument: 'after', runValidators: true }
  );
  if (!category) throw HttpError.notFound('Category not found');
  res.json({ category: toPublic(category) });
});

// Only unused categories can be deleted, archived items included, so no item
// is ever left pointing at a category that no longer exists.
router.delete('/:id', requireRole(ROLES.MANAGER), async (req, res) => {
  const inUse = await Item.exists({ category: req.params.id });
  if (inUse) {
    throw HttpError.conflict('This category is used by items and cannot be deleted. Rename it instead.');
  }
  // Stamp who is deleting first, so the realtime feed (which only sees the
  // id on delete) can still say who did it.
  await Category.updateOne({ _id: req.params.id }, { updatedBy: req.user._id });
  const deleted = await Category.findByIdAndDelete(req.params.id);
  if (!deleted) throw HttpError.notFound('Category not found');
  res.status(204).end();
});

export default router;
