// Goal 10: items at or below their reorder level (summed across every
// location) appear as alerts with a count; a manager can dismiss one; it comes
// back only after stock rises above the level and falls back again.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, closeDb, sql, MISSING_ID } from './helpers.js';

const eventCount = async (itemId) =>
  (await sql.unsafe(`SELECT count(*)::int AS n FROM "${process.env.DB_SCHEMA}".item_events WHERE item_id = $1`, [itemId]))[0].n;

let M, S, cat, wh, shop;

before(async () => {
  const ctx = await resetDb();
  M = api(ctx.managerToken);
  S = api(ctx.staffToken);
  cat = (await M.post('/api/categories').send({ name: 'Fasteners' })).body.category;
  wh = (await M.post('/api/locations').send({ code: 'WH1', name: 'Warehouse', type: 'warehouse' })).body.location;
  shop = (await M.post('/api/locations').send({ code: 'SH1', name: 'Shop', type: 'retail' })).body.location;
});
after(closeDb);

async function makeItem(sku, reorderLevel, stock = []) {
  const res = await M.post('/api/items').send({ sku, name: `Item ${sku}`, unit: 'each', reorderLevel, category: cat.id });
  assert.equal(res.status, 201, JSON.stringify(res.body));
  for (const [location, quantity] of stock) await move(res.body.item.id, 'receipt', quantity, location);
  return res.body.item;
}

async function move(itemId, kind, quantity, location = wh) {
  const res = await M.post(`/api/items/${itemId}/movements`).send({ kind, quantity, location: location.id });
  assert.equal(res.status, 201, JSON.stringify(res.body));
}

const list = async (status = 'active', who = S) => {
  const res = await who.get(`/api/alerts?status=${status}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const skus = async (status) => (await list(status)).alerts.map((a) => a.item.sku);
const has = async (sku, status = 'active') => (await skus(status)).includes(sku);
const dismiss = (item, who = M) => who.post(`/api/alerts/${item.id}/dismiss`);

describe('which items are low', () => {
  test('judged on the total across all locations, at or below the level', async () => {
    // 3 + 3 = 6 > 5: not low, even though each location alone is below 5.
    const split = await makeItem('SPLIT', 5, [[wh, 3], [shop, 3]]);
    assert.equal(await has('SPLIT'), false);
    await move(split.id, 'issue', 1, shop); // total 5 = level: "at" counts
    assert.equal(await has('SPLIT'), true);
    const alert = (await list()).alerts.find((a) => a.item.sku === 'SPLIT');
    assert.equal(alert.onHand, 5);
    assert.equal(alert.reorderLevel, 5);
    assert.equal(alert.shortfall, 1);
    assert.equal(alert.item.category.name, 'Fasteners');
    assert.equal(alert.dismissed, null);
  });

  test('archived items are not alerted', async () => {
    const old = await makeItem('OLD', 10);
    assert.equal(await has('OLD'), true);
    await M.post(`/api/items/${old.id}/archive`);
    assert.equal(await has('OLD'), false);
  });

  test('most urgent first: out of stock, then the emptiest shelf relative to its level', async () => {
    await makeItem('ORD-HALF', 10, [[wh, 5]]); // 50%
    await makeItem('ORD-EMPTY', 3); // 0
    await makeItem('ORD-TENTH', 20, [[wh, 2]]); // 10%
    const order = (await skus()).filter((s) => s.startsWith('ORD-'));
    assert.deepEqual(order, ['ORD-EMPTY', 'ORD-TENTH', 'ORD-HALF']);
  });

  test('the badge count matches the list, and staff can read both', async () => {
    const { counts, total } = await list();
    const count = await S.get('/api/alerts/count');
    assert.equal(count.status, 200);
    assert.deepEqual(count.body, counts);
    assert.equal(total, counts.active);
    assert.equal((await list()).alerts.length, counts.active);
  });
});

describe('dismissing', () => {
  test('a manager dismisses one item; it moves to the dismissed list with who did it', async () => {
    const item = await makeItem('DISM', 10, [[wh, 4]]);
    const before = (await S.get('/api/alerts/count')).body;

    const res = await dismiss(item);
    assert.equal(res.status, 200, JSON.stringify(res.body));
    assert.equal(await has('DISM'), false);
    assert.equal(await has('DISM', 'dismissed'), true);
    const row = (await list('dismissed')).alerts.find((a) => a.item.sku === 'DISM');
    assert.equal(row.dismissed.by.name, 'Manager');

    const after = (await S.get('/api/alerts/count')).body;
    assert.equal(after.active, before.active - 1);
    assert.equal(after.dismissed, before.dismissed + 1);
  });

  test('staff cannot dismiss or reopen (403), even by calling the API', async () => {
    const item = await makeItem('STAFF', 10);
    assert.equal((await dismiss(item, S)).status, 403);
    assert.equal((await S.post(`/api/alerts/${item.id}/reopen`)).status, 403);
    assert.equal(await has('STAFF'), true);
  });

  test('refuses items that are not low (409), archived (409) or unknown (404)', async () => {
    const fine = await makeItem('FINE', 2, [[wh, 10]]);
    assert.equal((await dismiss(fine)).status, 409);
    const gone = await makeItem('GONE', 5);
    await M.post(`/api/items/${gone.id}/archive`);
    assert.equal((await dismiss(gone)).status, 409);
    assert.equal((await M.post(`/api/alerts/${MISSING_ID}/dismiss`)).status, 404);
  });

  test('dismissing twice keeps the first dismissal', async () => {
    const item = await makeItem('TWICE', 5);
    await dismiss(item);
    const first = (await list('dismissed')).alerts.find((a) => a.item.sku === 'TWICE').dismissed.at;
    assert.equal((await dismiss(item)).status, 200);
    const second = (await list('dismissed')).alerts.find((a) => a.item.sku === 'TWICE').dismissed.at;
    assert.equal(second, first);
  });

  test('is not an edit of the item: no timeline entry, updatedAt unchanged', async () => {
    const item = await makeItem('QUIET', 5);
    const events = await eventCount(item.id);
    await dismiss(item);
    assert.equal(await eventCount(item.id), events);
    assert.equal((await S.get(`/api/items/${item.id}`)).body.item.updatedAt, item.updatedAt);
  });

  test('reopen brings a dismissed alert straight back', async () => {
    const item = await makeItem('REOPEN', 5);
    await dismiss(item);
    const res = await M.post(`/api/alerts/${item.id}/reopen`);
    assert.equal(res.status, 200);
    assert.equal(res.body.dismissed, null);
    assert.equal(await has('REOPEN'), true);
  });
});

describe('when a dismissed alert reappears', () => {
  test('stays dismissed while stock stays at or below the level, whatever moves', async () => {
    const item = await makeItem('STAY', 10, [[wh, 4]]);
    await dismiss(item);
    await move(item.id, 'receipt', 6); // 10 = level: still low, not "above"
    await move(item.id, 'issue', 3); // 7
    await move(item.id, 'receipt', 1); // 8
    assert.equal(await has('STAY'), false);
    assert.equal(await has('STAY', 'dismissed'), true);
  });

  test('rises above the level, then falls back: the alert is back', async () => {
    const item = await makeItem('BACK', 10, [[wh, 4]]);
    await dismiss(item);
    await move(item.id, 'receipt', 7); // 11 > 10: not low, dismissal cleared
    assert.equal(await has('BACK'), false);
    assert.equal(await has('BACK', 'dismissed'), false);
    await move(item.id, 'issue', 1); // 10: low again
    assert.equal(await has('BACK'), true);
  });

  test('a transfer moves stock but not the total, so it changes nothing', async () => {
    const item = await makeItem('XFER', 10, [[wh, 6]]);
    await dismiss(item);
    const res = await M.post(`/api/items/${item.id}/movements`).send({ kind: 'transfer', quantity: 6, location: wh.id, toLocation: shop.id });
    assert.equal(res.status, 201);
    assert.equal(await has('XFER', 'dismissed'), true);
  });

  test('a lower reorder level that lifts the item out of "low" also re-arms it', async () => {
    const item = await makeItem('LEVEL', 10, [[wh, 6]]);
    await dismiss(item);
    await M.patch(`/api/items/${item.id}`).send({ reorderLevel: 8 }); // 6 <= 8: still low, still dismissed
    assert.equal(await has('LEVEL', 'dismissed'), true);
    await M.patch(`/api/items/${item.id}`).send({ reorderLevel: 5 }); // 6 > 5: alert over
    assert.equal(await has('LEVEL', 'dismissed'), false);
    await M.patch(`/api/items/${item.id}`).send({ reorderLevel: 6 }); // low again: new alert
    assert.equal(await has('LEVEL'), true);
  });
});

describe('input', () => {
  test('rejects unknown status or query fields', async () => {
    assert.equal((await S.get('/api/alerts?status=all')).status, 400);
    assert.equal((await S.get('/api/alerts?sort=name')).status, 400);
    assert.equal((await S.get('/api/alerts?pageSize=500')).status, 400);
  });
});
