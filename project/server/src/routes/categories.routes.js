import { Router } from 'express';
import { z } from 'zod';
import { eq, sql } from 'drizzle-orm';
import { db } from '../db/client.js';
import { categories, items, ROLES } from '../db/schema.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../utils/HttpError.js';
import { parse } from '../utils/validate.js';
import { nonEmptyText } from '../utils/schemas.js';

const router = Router();
router.use(requireAuth);

const categoryBody = z.object({ name: nonEmptyText(60) });

const toPublic = (c) => ({ id: c.id, name: c.name });

router.get('/', async (_req, res) => {
  const all = await db.select().from(categories).orderBy(sql`lower(${categories.name})`, categories.id);
  res.json({ categories: all.map(toPublic) });
});

// Names are unique ignoring case (a unique index on lower(name)); a clash is
// a 409 from the error handler.
router.post('/', requireRole(ROLES.MANAGER), async (req, res) => {
  const { name } = parse(categoryBody, req.body);
  const [category] = await db.insert(categories).values({ name, updatedBy: req.user.id }).returning();
  res.status(201).json({ category: toPublic(category) });
});

// Renaming is safe: items reference the category by id, and the item timeline
// snapshots category names, so past history keeps the name it had then.
router.patch('/:id', requireRole(ROLES.MANAGER), async (req, res) => {
  const { name } = parse(categoryBody, req.body);
  const [category] = await db
    .update(categories)
    .set({ name, updatedBy: req.user.id, updatedAt: new Date() })
    .where(eq(categories.id, req.params.id))
    .returning();
  if (!category) throw HttpError.notFound('Category not found');
  res.json({ category: toPublic(category) });
});

// Only unused categories can be deleted, archived items included, so no item
// is ever left pointing at a category that no longer exists. The foreign key
// (ON DELETE RESTRICT) enforces the same rule in the database; checking first
// just gives a clear message.
router.delete('/:id', requireRole(ROLES.MANAGER), async (req, res) => {
  await db.transaction(async (tx) => {
    const inUse = await tx.$count(items, eq(items.categoryId, req.params.id));
    if (inUse) {
      throw HttpError.conflict('This category is used by items and cannot be deleted. Rename it instead.');
    }
    // Stamp who is deleting first, so the realtime feed (which only sees the
    // id on delete) can still say who did it.
    await tx.update(categories).set({ updatedBy: req.user.id }).where(eq(categories.id, req.params.id));
    const deleted = await tx.delete(categories).where(eq(categories.id, req.params.id)).returning({ id: categories.id });
    if (!deleted.length) throw HttpError.notFound('Category not found');
  });
  res.status(204).end();
});

export default router;
