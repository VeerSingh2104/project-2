// Goals 1, 2 and 5: role enforcement, categories, locations, items
// (create / edit / archive / restore) and staff-location assignments.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, closeDb, sql, MISSING_ID } from './helpers.js';

// The item history table in the test schema, for checks below the API.
const events = `"${process.env.DB_SCHEMA}".item_events`;
const eventsOf = (itemId) => sql.unsafe(`SELECT * FROM ${events} WHERE item_id = $1 ORDER BY at, seq`, [itemId]);

let ctx;
let M; // manager client
let S; // staff client

before(async () => {
  ctx = await resetDb();
  M = api(ctx.managerToken);
  S = api(ctx.staffToken);
});
after(closeDb);

describe('categories', () => {
  test('staff cannot create a category', async () => {
    const res = await S.post('/api/categories').send({ name: 'Tools' });
    assert.equal(res.status, 403);
  });

  test('manager creates; names are unique case-insensitively', async () => {
    const res = await M.post('/api/categories').send({ name: 'Fasteners' });
    assert.equal(res.status, 201);
    const dup = await M.post('/api/categories').send({ name: '  fasteners ' });
    assert.equal(dup.status, 409);
  });

  test('everyone can list categories', async () => {
    const res = await S.get('/api/categories');
    assert.equal(res.status, 200);
    assert.deepEqual(res.body.categories.map((c) => c.name), ['Fasteners']);
  });
});

describe('locations and assignments', () => {
  let wh;
  let shop;

  test('staff cannot create a location', async () => {
    const res = await S.post('/api/locations').send({ code: 'X', name: 'X', type: 'warehouse' });
    assert.equal(res.status, 403);
  });

  test('manager creates locations; codes are unique', async () => {
    wh = (await M.post('/api/locations').send({ code: 'wh1', name: 'Main Warehouse', type: 'warehouse' })).body.location;
    shop = (await M.post('/api/locations').send({ code: 'SH1', name: 'High St Shop', type: 'retail' })).body.location;
    assert.equal(wh.code, 'WH1');
    const dup = await M.post('/api/locations').send({ code: 'WH1', name: 'Other', type: 'site' });
    assert.equal(dup.status, 409);
  });

  test('staff cannot manage users or assignments', async () => {
    assert.equal((await S.get('/api/users')).status, 403);
    const res = await S.put(`/api/users/${ctx.staff.id}/locations`).send({ locationIds: [wh.id] });
    assert.equal(res.status, 403);
  });

  test('manager assigns staff to locations; staff sees where they can act', async () => {
    const res = await M.put(`/api/users/${ctx.staff.id}/locations`).send({ locationIds: [wh.id, wh.id] });
    assert.equal(res.status, 200);
    assert.equal(res.body.user.assignedLocations.length, 1, 'duplicates collapse');

    const me = (await S.get('/api/auth/me')).body.user;
    assert.equal(me.assignedLocations[0].code, 'WH1');

    const locs = (await S.get('/api/locations')).body.locations;
    const byCode = Object.fromEntries(locs.map((l) => [l.code, l]));
    assert.equal(byCode.WH1.assignedToMe, true);
    assert.equal(byCode.SH1.assignedToMe, false);
    assert.equal(byCode.WH1.staff, undefined, 'staff do not see the staff roster');

    const managerView = (await M.get('/api/locations')).body.locations.find((l) => l.code === 'WH1');
    assert.equal(managerView.staff[0].email, 's@test.com');
    assert.equal(managerView.assignedToMe, true, 'managers can act everywhere');
  });

  test('a location can have many staff, and assignments can be replaced', async () => {
    const other = (await M.post('/api/users').send({ email: 'o@test.com', name: 'Other', role: 'staff', password: 'Password123!' })).body.user;
    await M.put(`/api/users/${other.id}/locations`).send({ locationIds: [wh.id, shop.id] });
    const managerView = (await M.get('/api/locations')).body.locations.find((l) => l.code === 'WH1');
    assert.equal(managerView.staff.length, 2);

    const cleared = await M.put(`/api/users/${other.id}/locations`).send({ locationIds: [] });
    assert.deepEqual(cleared.body.user.assignedLocations, []);
  });

  test('rejects assigning managers or unknown locations', async () => {
    const toManager = await M.put(`/api/users/${ctx.manager.id}/locations`).send({ locationIds: [wh.id] });
    assert.equal(toManager.status, 400);
    const unknown = await M.put(`/api/users/${ctx.staff.id}/locations`).send({ locationIds: [MISSING_ID] });
    assert.equal(unknown.status, 400);
  });
});

describe('items', () => {
  let fasteners;
  let tools;
  let item;

  before(async () => {
    fasteners = (await M.get('/api/categories')).body.categories[0];
    tools = (await M.post('/api/categories').send({ name: 'Tools' })).body.category;
  });

  const validItem = () => ({
    sku: 'scr-100',
    name: 'Wood screw 4x40',
    description: 'Box of 100',
    unit: 'box',
    reorderLevel: 10,
    category: fasteners.id,
  });

  test('staff cannot create items', async () => {
    assert.equal((await S.post('/api/items').send(validItem())).status, 403);
  });

  test('manager creates an item; SKU is normalised and unique', async () => {
    const res = await M.post('/api/items').send(validItem());
    assert.equal(res.status, 201);
    item = res.body.item;
    assert.equal(item.sku, 'SCR-100');
    assert.equal(item.category.name, 'Fasteners');
    assert.equal('quantity' in item, false, 'on-hand is never stored on the item');

    assert.equal((await M.post('/api/items').send(validItem())).status, 409);
  });

  test('validates fields and category existence', async () => {
    const bad = await M.post('/api/items').send({ ...validItem(), sku: 'NEW-1', reorderLevel: -1, unit: 'bucket' });
    assert.equal(bad.status, 400);
    const fields = bad.body.details.map((d) => d.field).sort();
    assert.deepEqual(fields, ['reorderLevel', 'unit']);

    const noCat = await M.post('/api/items').send({ ...validItem(), sku: 'NEW-2', category: MISSING_ID });
    assert.equal(noCat.status, 400);
  });

  test('SKU cannot be changed after creation', async () => {
    const res = await M.patch(`/api/items/${item.id}`).send({ sku: 'OTHER' });
    assert.equal(res.status, 400);
  });

  test('edits record old and new values, with category names snapshotted', async () => {
    const res = await M.patch(`/api/items/${item.id}`).send({ name: 'Wood screw 4x45', reorderLevel: 25, category: tools.id });
    assert.equal(res.status, 200);
    assert.equal(res.body.item.category.name, 'Tools');

    const ev = (await eventsOf(item.id)).find((e) => e.type === 'updated');
    const byField = Object.fromEntries(ev.changes.map((c) => [c.field, c]));
    assert.deepEqual(byField.name, { field: 'name', from: 'Wood screw 4x40', to: 'Wood screw 4x45' });
    assert.deepEqual(byField.reorderLevel, { field: 'reorderLevel', from: 10, to: 25 });
    assert.deepEqual(byField.category, { field: 'category', from: 'Fasteners', to: 'Tools' });
    assert.equal(ev.actor_id, ctx.manager.id);
  });

  test('a no-op edit records nothing', async () => {
    const before = (await eventsOf(item.id)).length;
    await M.patch(`/api/items/${item.id}`).send({ reorderLevel: 25 });
    assert.equal((await eventsOf(item.id)).length, before);
  });

  test('staff cannot edit, archive or restore', async () => {
    assert.equal((await S.patch(`/api/items/${item.id}`).send({ name: 'x' })).status, 403);
    assert.equal((await S.post(`/api/items/${item.id}/archive`)).status, 403);
  });

  test('archive hides the item from the active list; restore brings it back', async () => {
    const archived = await M.post(`/api/items/${item.id}/archive`);
    assert.equal(archived.status, 200);
    assert.equal(archived.body.item.archived, true);
    assert.equal((await M.post(`/api/items/${item.id}/archive`)).status, 409);

    const active = (await S.get('/api/items')).body.items.map((i) => i.id);
    assert.equal(active.includes(item.id), false);
    const archivedList = (await S.get('/api/items?archived=true')).body.items.map((i) => i.id);
    assert.equal(archivedList.includes(item.id), true);

    await M.post(`/api/items/${item.id}/restore`);
    const types = (await eventsOf(item.id)).map((e) => e.type);
    assert.deepEqual(types, ['created', 'updated', 'archived', 'restored']);
  });

  test('categories in use cannot be deleted', async () => {
    assert.equal((await M.delete(`/api/categories/${tools.id}`)).status, 409);
    const unused = (await M.post('/api/categories').send({ name: 'Unused' })).body.category;
    assert.equal((await M.delete(`/api/categories/${unused.id}`)).status, 204);
  });
});

describe('item history is append-only', () => {
  test('the database itself refuses UPDATE, DELETE and TRUNCATE, even as the owner', async () => {
    const [ev] = await sql.unsafe(`SELECT id FROM ${events} LIMIT 1`);
    await assert.rejects(sql.unsafe(`UPDATE ${events} SET type = 'note' WHERE id = $1`, [ev.id]), /append-only/);
    await assert.rejects(sql.unsafe(`UPDATE ${events} SET at = now()`), /append-only/);
    await assert.rejects(sql.unsafe(`DELETE FROM ${events} WHERE id = $1`, [ev.id]), /append-only/);
    await assert.rejects(sql.unsafe(`DELETE FROM ${events}`), /append-only/);
    await assert.rejects(sql.unsafe(`TRUNCATE ${events}`), /append-only/);
    const [{ count }] = await sql.unsafe(`SELECT count(*)::int AS count FROM ${events} WHERE id = $1`, [ev.id]);
    assert.equal(count, 1);
  });

  test("an item's SKU cannot be changed in the database either", async () => {
    const items = `"${process.env.DB_SCHEMA}".items`;
    await assert.rejects(sql.unsafe(`UPDATE ${items} SET sku = 'CHANGED'`), /SKU cannot be changed/);
  });
});
