import express, { Router } from 'express';
import { ROLES } from '../db/schema.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { HttpError } from '../utils/HttpError.js';
import { importItems, importReceipts } from '../services/importService.js';
import { businessDate, stockPositionCsv } from '../services/exportService.js';

// Goal 7: CSV import and export. Mounted at /api.
//
// An import takes the file itself as the request body (Content-Type
// text/csv), not multipart or JSON: one file, nothing else to send, and no
// upload library. The answer is always 200 with a per-row report once the
// file could be read, even if every row failed: the request worked, the rows
// didn't.
const router = Router();

const csvBody = express.text({
  type: ['text/csv', 'text/plain', 'application/csv', 'application/vnd.ms-excel'],
  limit: '2mb',
});

function csvText(req) {
  if (typeof req.body !== 'string') {
    throw HttpError.badRequest('Send the CSV file as the request body, with Content-Type: text/csv');
  }
  return req.body;
}

// Creating items is a manager's job (goal 1), in bulk as one by one.
router.post('/import/items', requireAuth, requireRole(ROLES.MANAGER), csvBody, async (req, res) => {
  res.json(await importItems(csvText(req), req.user));
});

// Staff may import receipts too, for the locations they are assigned to,
// which is checked row by row.
router.post('/import/receipts', requireAuth, csvBody, async (req, res) => {
  res.json(await importReceipts(csvText(req), req.user));
});

router.get('/export/stock', requireAuth, async (_req, res) => {
  const csv = await stockPositionCsv();
  res
    .type('text/csv; charset=utf-8')
    .attachment(`stock-position-${businessDate()}.csv`)
    .set('Cache-Control', 'no-store')
    // A byte-order mark so Excel reads the file as UTF-8 (names with accents, "→").
    .send(`﻿${csv}`);
});

export default router;
