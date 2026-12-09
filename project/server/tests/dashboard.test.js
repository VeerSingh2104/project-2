// Goal 8: the dashboard's headline numbers, stock broken down by category and
// by location, and receipt and issue volume over the last eight weeks.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, api, resetDb, closeDb, sql } from './helpers.js';

const TZ = 'Asia/Kolkata'; // the default APP_TIMEZONE
let M, S, ctx, d;
let paint, tools, wh, shop, a, b, c;

const move = async (item, body) => {
  const res = await M.post(`/api/items/${item.id}/movements`).send(body);
  assert.equal(res.status, 201, JSON.stringify(res.body));
};

// A receipt recorded `daysAgo` days back. Inserts straight into the ledger:
// the API always stamps "now", and the database refuses only updates and
// deletes, not inserts.
const pastReceipt = (item, location, quantity, daysAgo) =>
  sql.unsafe(
    `INSERT INTO "${process.env.DB_SCHEMA}".stock_movements (item_id, kind, quantity, location_id, recorded_by, created_at)
     VALUES ($1, 'receipt', $2, $3, $4, now() - make_interval(days => $5))`,
    [item.id, quantity, location.id, ctx.manager.id, daysAgo]
  );

// Monday of the current week in the business's time zone, as YYYY-MM-DD.
function thisMonday() {
  const local = new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date());
  const day = new Date(`${local}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return day.toISOString().slice(0, 10);
}

const load = async (who = S) => {
  const res = await who.get('/api/dashboard');
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};

before(async () => {
  ctx = await resetDb();
  M = api(ctx.managerToken);
  S = api(ctx.staffToken);
  paint = (await M.post('/api/categories').send({ name: 'Paint' })).body.category;
  tools = (await M.post('/api/categories').send({ name: 'Tools' })).body.category;
  wh = (await M.post('/api/locations').send({ code: 'WH1', name: 'Warehouse', type: 'warehouse' })).body.location;
  shop = (await M.post('/api/locations').send({ code: 'SH1', name: 'Shop', type: 'retail' })).body.location;
  const item = async (sku, unit, reorderLevel) =>
    (await M.post('/api/items').send({ sku, name: `Item ${sku}`, unit, reorderLevel, category: paint.id })).body.item;
  a = await item('A', 'each', 5);
  b = await item('B', 'kg', 2);
  c = await item('C', 'each', 0);

  // A: 10 in, 4 to the shop, 3 out of the warehouse -> WH1 3, SH1 4.
  await move(a, { kind: 'receipt', quantity: 10, location: wh.id });
  await move(a, { kind: 'transfer', quantity: 4, location: wh.id, toLocation: shop.id });
  await move(a, { kind: 'issue', quantity: 3, location: wh.id });
  // B: 5 kg in, 4 out -> 1 kg, at or below its level of 2.
  await move(b, { kind: 'receipt', quantity: 5, location: wh.id });
  await move(b, { kind: 'issue', quantity: 4, location: wh.id });
  // C: 3 at the shop, then archived. Its stock is still on the shelf.
  await move(c, { kind: 'receipt', quantity: 3, location: shop.id });
  assert.equal((await M.post(`/api/items/${c.id}/archive`)).status, 200);

  // Older history for A, at the warehouse: two weeks back, and too old for the chart.
  await pastReceipt(a, wh, 2, 15);
  await pastReceipt(a, wh, 1, 70);

  d = await load();
});
after(closeDb);

describe('headline numbers', () => {
  test('active items leave archived ones out', () => {
    assert.equal(d.totals.activeItems, 2);
  });

  test('low stock is judged on the total across locations, as on the alerts page', () => {
    assert.equal(d.totals.lowStockItems, 1); // B
    assert.equal(d.totals.openAlerts, 1);
  });

  test('movements today count every kind, transfers included, and not older ones', () => {
    assert.equal(d.totals.movementsToday, 6);
  });

  test('items moved this week are distinct items, archived ones included', () => {
    assert.equal(d.totals.itemsMovedThisWeek, 3);
  });

  test('a dismissed alert is still low stock, but no longer an open alert', async () => {
    assert.equal((await M.post(`/api/alerts/${b.id}/dismiss`)).status, 200);
    const after = await load();
    assert.equal(after.totals.lowStockItems, 1);
    assert.equal(after.totals.openAlerts, 0);
  });
});

describe('stock breakdowns', () => {
  test('by category: quantity per unit, never added across units; empty categories listed', () => {
    const byName = Object.fromEntries(d.byCategory.map((r) => [r.name, r]));
    assert.deepEqual(Object.keys(byName), ['Paint', 'Tools']);
    // A 3 + 4 + 2 + 1 = 10 each, C 3 each (archived, still on the shelf), B 1 kg.
    assert.deepEqual(byName.Paint.units, [
      { unit: 'each', quantity: 13 },
      { unit: 'kg', quantity: 1 },
    ]);
    assert.equal(byName.Paint.items, 3);
    assert.deepEqual(byName.Tools.units, []);
    assert.equal(byName.Tools.items, 0);
    assert.equal(byName.Tools.id, tools.id);
  });

  test('by location: a transfer moves stock between rows, the total stays the same', () => {
    const byCode = Object.fromEntries(d.byLocation.map((r) => [r.code, r]));
    assert.deepEqual(byCode.WH1.units, [
      { unit: 'each', quantity: 6 },
      { unit: 'kg', quantity: 1 },
    ]);
    assert.deepEqual(byCode.SH1.units, [{ unit: 'each', quantity: 7 }]);
    assert.equal(byCode.SH1.items, 2);
  });
});

describe('weekly volume', () => {
  test('eight Monday-start weeks, oldest first, ending with this week', () => {
    assert.equal(d.weekly.length, 8);
    assert.equal(d.weekly.at(-1).weekStart, thisMonday());
    for (const w of d.weekly) assert.equal(new Date(`${w.weekStart}T00:00:00Z`).getUTCDay(), 1, w.weekStart);
  });

  test('receipts and issues only: transfers are not volume in or out', () => {
    const now = d.weekly.at(-1);
    assert.deepEqual(now, { weekStart: thisMonday(), received: 18, issued: 7, receipts: 3, issues: 2 });
  });

  test('older movements land in their own week; anything before the window is left out', () => {
    const earlier = d.weekly.slice(0, -1);
    assert.equal(earlier.reduce((sum, w) => sum + w.received, 0), 2);
    const twoWeeksBack = d.weekly.find((w) => w.received === 2);
    assert.ok(twoWeeksBack.weekStart < thisMonday());
  });
});

describe('access', () => {
  test('staff can read it; signed-out requests are refused', async () => {
    assert.equal((await S.get('/api/dashboard')).status, 200);
    assert.equal((await request(app).get('/api/dashboard')).status, 401);
  });
});
