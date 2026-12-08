// Goal 6: one item list with server-side search, filters, sorting and pagination.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, closeDb } from './helpers.js';

let M;
let S;
let tools;
let paint;
let wh;
let sh;

// Stock set up below:
//   Hammer        Tools  reorder 5   WH 10            -> 10, not low
//   hacksaw       Tools  reorder 3   WH 2             -> 2, low
//   Paint brush   Paint  reorder 0   SH 4             -> 4, not low
//   Primer (1/2L) Paint  reorder 10  none             -> 0, low
//   Zinc nails    Tools  reorder 1   WH 7 -> SH 7     -> 7 (all at SH), not low
//   Old drill     Tools  archived
//   Bolt 01..25   Tools  reorder 0   none             -> 0, low (0 <= 0)
before(async () => {
  const ctx = await resetDb();
  M = api(ctx.managerToken);
  S = api(ctx.staffToken);
  tools = (await M.post('/api/categories').send({ name: 'Tools' })).body.category;
  paint = (await M.post('/api/categories').send({ name: 'Paint' })).body.category;
  wh = (await M.post('/api/locations').send({ code: 'WH', name: 'Warehouse', type: 'warehouse' })).body.location;
  sh = (await M.post('/api/locations').send({ code: 'SH', name: 'Shop', type: 'retail' })).body.location;

  const create = async (sku, name, category, reorderLevel) =>
    (await M.post('/api/items').send({ sku, name, category: category.id, reorderLevel, unit: 'each' })).body.item;
  const move = (item, body) => M.post(`/api/items/${item.id}/movements`).send(body);

  const hammer = await create('HAM-1', 'Hammer', tools, 5);
  const saw = await create('SAW-2', 'hacksaw', tools, 3);
  const brush = await create('BR-1', 'Paint brush', paint, 0);
  await create('PR-1', 'Primer (1/2 L)', paint, 10);
  const nails = await create('ZN-1', 'Zinc nails', tools, 1);
  const drill = await create('OLD-1', 'Old drill', tools, 0);

  await move(hammer, { kind: 'receipt', quantity: 10, location: wh.id });
  await move(saw, { kind: 'receipt', quantity: 2, location: wh.id });
  await move(brush, { kind: 'receipt', quantity: 4, location: sh.id });
  await move(nails, { kind: 'receipt', quantity: 7, location: wh.id });
  await move(nails, { kind: 'transfer', quantity: 7, location: wh.id, toLocation: sh.id });
  await M.post(`/api/items/${drill.id}/archive`);

  for (let i = 1; i <= 25; i++) {
    const n = String(i).padStart(2, '0');
    await create(`BLT-${n}`, `Bolt ${n}`, tools, 0);
  }
});
after(closeDb);

const list = async (qs = '') => {
  const res = await S.get(`/api/items${qs}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body;
};
const names = (body) => body.items.map((i) => i.name);

describe('pagination', () => {
  test('defaults to active items, 20 per page, with the total number of matches', async () => {
    const body = await list();
    assert.equal(body.total, 30);
    assert.equal(body.items.length, 20);
    assert.equal(body.totalPages, 2);
    assert.equal(body.page, 1);
  });

  test('pages do not overlap and together cover every match', async () => {
    const p1 = await list('?pageSize=20&page=1');
    const p2 = await list('?pageSize=20&page=2');
    assert.equal(p2.items.length, 10);
    const ids = new Set([...p1.items, ...p2.items].map((i) => i.id));
    assert.equal(ids.size, 30);
  });

  test('a page past the end is empty but still reports the total', async () => {
    const body = await list('?page=9');
    assert.equal(body.items.length, 0);
    assert.equal(body.total, 30);
  });
});

describe('search', () => {
  test('matches name case-insensitively', async () => {
    assert.deepEqual(names(await list('?q=HA')), ['hacksaw', 'Hammer']);
  });

  test('matches SKU', async () => {
    assert.deepEqual(names(await list('?q=saw-')), ['hacksaw']);
  });

  test('treats regex characters literally', async () => {
    assert.deepEqual(names(await list(`?q=${encodeURIComponent('(1/2')}`)), ['Primer (1/2 L)']);
    assert.equal((await list(`?q=${encodeURIComponent('.*')}`)).total, 0);
  });
});

describe('filters', () => {
  test('by category', async () => {
    assert.deepEqual(names(await list(`?category=${paint.id}`)), ['Paint brush', 'Primer (1/2 L)']);
  });

  test('by location: items with stock there, with the quantity at that location', async () => {
    const atShop = await list(`?location=${sh.id}`);
    assert.deepEqual(
      atShop.items.map((i) => [i.name, i.locationOnHand]),
      [
        ['Paint brush', 4],
        ['Zinc nails', 7],
      ]
    );
    assert.deepEqual(names(await list(`?location=${wh.id}`)), ['hacksaw', 'Hammer']);
  });

  test('by archived status', async () => {
    assert.deepEqual(names(await list('?archived=true')), ['Old drill']);
    assert.equal((await list('?archived=all')).total, 31);
  });

  test('at or below reorder level, judged on the total across locations', async () => {
    assert.deepEqual(names(await list(`?lowStock=true&category=${paint.id}`)), ['Primer (1/2 L)']);
    assert.deepEqual(names(await list('?lowStock=true&q=ha')), ['hacksaw']);
    const nails = (await list('?q=zinc')).items[0];
    assert.equal(nails.onHand, 7);
    assert.equal(nails.lowStock, false);
  });

  test('filters combine', async () => {
    const body = await list(`?category=${tools.id}&location=${wh.id}&q=ham`);
    assert.deepEqual(names(body), ['Hammer']);
    assert.equal(body.total, 1);
  });
});

describe('sorting', () => {
  test('by on-hand quantity, highest first', async () => {
    const body = await list('?sort=onHand&dir=desc&pageSize=4');
    assert.deepEqual(
      body.items.map((i) => [i.name, i.onHand]),
      [
        ['Hammer', 10],
        ['Zinc nails', 7],
        ['Paint brush', 4],
        ['hacksaw', 2],
      ]
    );
  });

  test('by on-hand at the filtered location', async () => {
    assert.deepEqual(names(await list(`?location=${sh.id}&sort=onHand&dir=desc`)), ['Zinc nails', 'Paint brush']);
  });

  test('by reorder level', async () => {
    assert.equal((await list('?sort=reorderLevel&dir=desc')).items[0].name, 'Primer (1/2 L)');
  });

  test('by name, ignoring case, both directions', async () => {
    assert.deepEqual(names(await list('?q=ha&sort=name&dir=desc')), ['Hammer', 'hacksaw']);
    assert.equal((await list('?sort=name')).items[0].name, 'Bolt 01');
  });
});

describe('validation', () => {
  test('rejects bad parameters instead of guessing', async () => {
    for (const qs of ['?pageSize=500', '?page=0', '?sort=price', '?category=nope', '?archived=maybe', '?colour=red']) {
      assert.equal((await S.get(`/api/items${qs}`)).status, 400, qs);
    }
  });
});
