// Goals 3, 4 and the movement side of 2 and 5: the append-only stock ledger.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, closeDb, sql, MISSING_ID } from './helpers.js';

// Ledger tables in the test schema, for checks below the API.
const movements = `"${process.env.DB_SCHEMA}".stock_movements`;
const effects = `"${process.env.DB_SCHEMA}".stock_effects`;
const anyMovement = async () => (await sql.unsafe(`SELECT id FROM ${movements} ORDER BY seq LIMIT 1`))[0];

let M;
let S;
let item;
let wh; // staff is assigned here
let shop; // staff is NOT assigned here

const stockAt = async (code) => {
  const res = await M.get(`/api/items/${item.id}/stock`);
  return code ? res.body.byLocation.find((r) => r.location.code === code).quantity : res.body.total;
};
const move = (client, body) => client.post(`/api/items/${item.id}/movements`).send(body);

before(async () => {
  const ctx = await resetDb();
  M = api(ctx.managerToken);
  S = api(ctx.staffToken);
  const cat = (await M.post('/api/categories').send({ name: 'Paint' })).body.category;
  wh = (await M.post('/api/locations').send({ code: 'WH', name: 'Warehouse', type: 'warehouse' })).body.location;
  shop = (await M.post('/api/locations').send({ code: 'SH', name: 'Shop', type: 'retail' })).body.location;
  await M.put(`/api/users/${ctx.staff.id}/locations`).send({ locationIds: [wh.id] });
  item = (
    await M.post('/api/items').send({ sku: 'PNT-1', name: 'White paint 5L', unit: 'each', reorderLevel: 2, category: cat.id })
  ).body.item;
});
after(closeDb);

describe('receipts and issues', () => {
  test('staff records a receipt at an assigned location', async () => {
    const res = await move(S, { kind: 'receipt', quantity: 10, location: wh.id, note: 'PO 123' });
    assert.equal(res.status, 201);
    assert.equal(res.body.movement.recordedBy.name, 'Staff');
    assert.equal(await stockAt('WH'), 10);
  });

  test('staff cannot record at a location they are not assigned to', async () => {
    const res = await move(S, { kind: 'receipt', quantity: 1, location: shop.id });
    assert.equal(res.status, 403);
  });

  test('an issue that would go negative is refused and changes nothing', async () => {
    const res = await move(S, { kind: 'issue', quantity: 11, location: wh.id });
    assert.equal(res.status, 409);
    assert.match(res.body.error, /10 on hand/);
    assert.equal(await stockAt('WH'), 10);
  });

  test('quantities must be positive whole numbers', async () => {
    for (const quantity of [0, -1, 1.5, '3']) {
      const res = await move(S, { kind: 'receipt', quantity, location: wh.id });
      assert.equal(res.status, 400, `quantity ${quantity}`);
    }
  });

  test('unknown location and unknown kind are rejected', async () => {
    assert.equal((await move(M, { kind: 'receipt', quantity: 1, location: MISSING_ID })).status, 400);
    assert.equal((await move(M, { kind: 'gift', quantity: 1, location: wh.id })).status, 400);
  });
});

describe('transfers', () => {
  test('a transfer moves stock between locations as one ledger entry', async () => {
    const res = await move(S, { kind: 'transfer', quantity: 4, location: wh.id, toLocation: shop.id });
    assert.equal(res.status, 201);
    assert.equal(await stockAt('WH'), 6);
    assert.equal(await stockAt('SH'), 4);
    assert.equal(await stockAt(), 10, 'a transfer does not change the total');

    // One movement row, two effects (from the stock_effects view), source first.
    const rows = await sql.unsafe(`SELECT location_id, delta FROM ${effects} WHERE movement_id = $1 ORDER BY delta`, [
      res.body.movement.id,
    ]);
    assert.deepEqual(
      rows.map((e) => [e.location_id, e.delta]),
      [
        [wh.id, -4],
        [shop.id, 4],
      ]
    );
  });

  test('a transfer that would empty the source below zero is refused; neither side changes', async () => {
    const res = await move(M, { kind: 'transfer', quantity: 7, location: wh.id, toLocation: shop.id });
    assert.equal(res.status, 409);
    assert.equal(await stockAt('WH'), 6);
    assert.equal(await stockAt('SH'), 4);
  });

  test('source and destination must differ', async () => {
    const res = await move(M, { kind: 'transfer', quantity: 1, location: wh.id, toLocation: wh.id });
    assert.equal(res.status, 400);
  });

  test('staff can only transfer out of a location they are assigned to', async () => {
    const res = await move(S, { kind: 'transfer', quantity: 1, location: shop.id, toLocation: wh.id });
    assert.equal(res.status, 403);
  });
});

describe('adjustments', () => {
  test('staff cannot record adjustments', async () => {
    const res = await move(S, { kind: 'adjustment', quantity: -1, location: wh.id, reason: 'Damaged' });
    assert.equal(res.status, 403);
  });

  test('an adjustment without a reason is rejected', async () => {
    for (const body of [
      { kind: 'adjustment', quantity: -1, location: wh.id },
      { kind: 'adjustment', quantity: -1, location: wh.id, reason: '   ' },
    ]) {
      const res = await move(M, body);
      assert.equal(res.status, 400);
      assert.equal(res.body.details[0].field, 'reason');
    }
  });

  test('manager adjusts up or down with a reason; cannot adjust below zero', async () => {
    assert.equal((await move(M, { kind: 'adjustment', quantity: -2, location: wh.id, reason: 'Two tins dented' })).status, 201);
    assert.equal(await stockAt('WH'), 4);
    assert.equal((await move(M, { kind: 'adjustment', quantity: 1, location: shop.id, reason: 'Found on recount' })).status, 201);
    assert.equal(await stockAt('SH'), 5);
    assert.equal((await move(M, { kind: 'adjustment', quantity: -99, location: wh.id, reason: 'x' })).status, 409);
    assert.equal((await move(M, { kind: 'adjustment', quantity: 0, location: wh.id, reason: 'x' })).status, 400);
  });
});

describe('history and the ledger', () => {
  test('history is in order with a running total', async () => {
    const res = await S.get(`/api/items/${item.id}/movements`);
    assert.equal(res.status, 200);
    const rows = res.body.movements.map((m) => [m.kind, m.netChange, m.totalAfter]);
    assert.deepEqual(rows, [
      ['receipt', 10, 10],
      ['transfer', 0, 10],
      ['adjustment', -2, 8],
      ['adjustment', 1, 9],
    ]);
    assert.equal(res.body.movements[1].toLocation.code, 'SH');
  });

  test('archived items accept no new movements, but keep their history', async () => {
    await M.post(`/api/items/${item.id}/archive`);
    const res = await move(M, { kind: 'receipt', quantity: 1, location: wh.id });
    assert.equal(res.status, 409);
    assert.equal((await M.get(`/api/items/${item.id}/movements`)).body.movements.length, 4);
    await M.post(`/api/items/${item.id}/restore`);
    assert.equal((await move(M, { kind: 'receipt', quantity: 1, location: wh.id })).status, 201);
  });

  test('the database refuses to change or remove ledger entries, even as the owner', async () => {
    const m = await anyMovement();
    await assert.rejects(sql.unsafe(`UPDATE ${movements} SET quantity = 999 WHERE id = $1`, [m.id]), /append-only/);
    await assert.rejects(sql.unsafe(`DELETE FROM ${movements} WHERE id = $1`, [m.id]), /append-only/);
    await assert.rejects(sql.unsafe(`TRUNCATE ${movements}`), /append-only/);
  });

  test('the database refuses malformed movements, whatever the application sends', async () => {
    const insert = (kind, quantity, to = null, reason = null) =>
      sql.unsafe(
        `INSERT INTO ${movements} (item_id, kind, quantity, location_id, to_location_id, reason, recorded_by)
         SELECT $1, $2, $3, $4, $5, $6, recorded_by FROM ${movements} LIMIT 1`,
        [item.id, kind, quantity, wh.id, to, reason]
      );
    await assert.rejects(insert('issue', -1), /quantity_sign/);
    await assert.rejects(insert('adjustment', 0, null, 'x'), /quantity_sign/);
    await assert.rejects(insert('transfer', 1), /transfer_ends/);
    await assert.rejects(insert('transfer', 1, wh.id), /transfer_ends/);
    await assert.rejects(insert('receipt', 1, shop.id), /transfer_ends/);
    await assert.rejects(insert('adjustment', 2), /adjustment_reason/);
  });

  test('there is no route to edit or delete a movement', async () => {
    const m = await anyMovement();
    assert.equal((await M.patch(`/api/items/${item.id}/movements/${m.id}`).send({ quantity: 1 })).status, 404);
    assert.equal((await M.delete(`/api/items/${item.id}/movements/${m.id}`)).status, 404);
  });
});

describe('concurrency', () => {
  // Self-contained (own item, own stock) so it can run on its own with
  // --test-name-pattern. To check it really detects the race, remove the
  // FOR UPDATE lock in itemService.findItem: this test should then fail.
  test('simultaneous issues can never take a location below zero', async () => {
    const cat = (await M.get('/api/categories')).body.categories[0];
    const racer = (
      await M.post('/api/items').send({ sku: 'RACE-1', name: 'Race item', unit: 'each', reorderLevel: 0, category: cat.id })
    ).body.item;
    const onHand = 5;
    await M.post(`/api/items/${racer.id}/movements`).send({ kind: 'receipt', quantity: onHand, location: wh.id });

    const attempts = 12;
    const results = await Promise.all(
      Array.from({ length: attempts }, () =>
        S.post(`/api/items/${racer.id}/movements`).send({ kind: 'issue', quantity: 1, location: wh.id })
      )
    );
    const statuses = results.map((r) => r.status);
    assert.equal(statuses.filter((s) => s === 201).length, onHand, `exactly the stock on hand is issued: ${statuses}`);
    assert.equal(statuses.filter((s) => s === 409).length, attempts - onHand);
    const stock = (await M.get(`/api/items/${racer.id}/stock`)).body;
    assert.equal(stock.total, 0);
  });
});
