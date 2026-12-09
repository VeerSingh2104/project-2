// Goal 9: every item has a timeline of creation, field changes (old -> new,
// who) and notes, in one ordered stream, that nobody can edit or delete.
import { test, before, after, describe } from 'node:test';
import assert from 'node:assert/strict';
import { api, resetDb, closeDb, sql, MISSING_ID } from './helpers.js';

const events = `"${process.env.DB_SCHEMA}".item_events`;

let ctx, M, S, item, tools, paint;

before(async () => {
  ctx = await resetDb();
  M = api(ctx.managerToken);
  S = api(ctx.staffToken);
  tools = (await M.post('/api/categories').send({ name: 'Tools' })).body.category;
  paint = (await M.post('/api/categories').send({ name: 'Paint' })).body.category;
  item = (await M.post('/api/items').send({ sku: 'HAM-1', name: 'Hammer', unit: 'each', reorderLevel: 5, category: tools.id }))
    .body.item;

  // A life story: edit, a staff note, archive, a note while archived, restore.
  await M.patch(`/api/items/${item.id}`).send({ name: 'Claw hammer', reorderLevel: 8, category: paint.id });
  await S.post(`/api/items/${item.id}/notes`).send({ text: 'Handle cracked on two units in the last delivery' });
  await M.post(`/api/items/${item.id}/archive`);
  await S.post(`/api/items/${item.id}/notes`).send({ text: 'Supplier has discontinued this model' });
  await M.post(`/api/items/${item.id}/restore`);
});
after(closeDb);

const timeline = async (who = S) => {
  const res = await who.get(`/api/items/${item.id}/timeline`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.events;
};

describe('reading the timeline', () => {
  test('one ordered stream: creation, changes, notes, archive and restore', async () => {
    const types = (await timeline()).map((e) => e.type);
    assert.deepEqual(types, ['created', 'updated', 'note', 'archived', 'note', 'restored']);
  });

  test('field changes show old and new values and who made them', async () => {
    const edit = (await timeline()).find((e) => e.type === 'updated');
    assert.equal(edit.actor.name, 'Manager');
    assert.equal(edit.actor.role, 'manager');
    const byField = Object.fromEntries(edit.changes.map((c) => [c.field, [c.from, c.to]]));
    assert.deepEqual(byField.name, ['Hammer', 'Claw hammer']);
    assert.deepEqual(byField.reorderLevel, [5, 8]);
    assert.deepEqual(byField.category, ['Tools', 'Paint']);
  });

  test('notes carry their text and author, and sit between field changes', async () => {
    const notes = (await timeline()).filter((e) => e.type === 'note');
    assert.equal(notes.length, 2);
    assert.equal(notes[0].note, 'Handle cracked on two units in the last delivery');
    assert.equal(notes[0].actor.name, 'Staff');
    assert.equal('changes' in notes[0], false);
  });

  test('category names are kept as they were, even after a later rename', async () => {
    await M.patch(`/api/categories/${tools.id}`).send({ name: 'Hand tools' });
    const edit = (await timeline()).find((e) => e.type === 'updated');
    assert.deepEqual(
      edit.changes.find((c) => c.field === 'category'),
      { field: 'category', from: 'Tools', to: 'Paint' }
    );
  });

  test('every role can read it; unknown items are 404', async () => {
    assert.equal((await timeline(M)).length, (await timeline(S)).length);
    assert.equal((await S.get(`/api/items/${MISSING_ID}/timeline`)).status, 404);
  });
});

describe('adding notes', () => {
  test('staff and managers can add notes, returned in the timeline shape', async () => {
    const res = await M.post(`/api/items/${item.id}/notes`).send({ text: '  Reordered from a new supplier  ' });
    assert.equal(res.status, 201);
    assert.equal(res.body.event.type, 'note');
    assert.equal(res.body.event.note, 'Reordered from a new supplier');
    assert.equal(res.body.event.actor.name, 'Manager');
    assert.equal((await timeline()).at(-1).id, res.body.event.id);
  });

  test('staff need no location assignment to leave a note', async () => {
    // The test staff user has no locations, and the setup notes above succeeded.
    const me = (await S.get('/api/auth/me')).body.user;
    assert.deepEqual(me.assignedLocations, []);
  });

  test('rejects empty, blank, too long or extra fields; unknown items are 404', async () => {
    const post = (body, id = item.id) => S.post(`/api/items/${id}/notes`).send(body);
    assert.equal((await post({})).status, 400);
    assert.equal((await post({ text: '   ' })).status, 400);
    assert.equal((await post({ text: 'x'.repeat(1001) })).status, 400);
    assert.equal((await post({ text: 'ok', actor: ctx.manager.id })).status, 400);
    assert.equal((await post({ text: 'ok' }, MISSING_ID)).status, 404);
  });
});

describe('nobody can rewrite it, managers included', () => {
  test('there is no route to edit or delete an entry', async () => {
    const [first] = await timeline();
    for (const path of [`/api/items/${item.id}/timeline/${first.id}`, `/api/items/${item.id}/notes/${first.id}`]) {
      assert.equal((await M.patch(path).send({ note: 'rewritten' })).status, 404, `PATCH ${path}`);
      assert.equal((await M.put(path).send({ note: 'rewritten' })).status, 404, `PUT ${path}`);
      assert.equal((await M.delete(path)).status, 404, `DELETE ${path}`);
    }
    assert.equal((await M.delete(`/api/items/${item.id}/timeline`)).status, 404);
  });

  test('the database refuses edits and deletes even if code tried', async () => {
    const [note] = await sql.unsafe(`SELECT id FROM ${events} WHERE item_id = $1 AND type = 'note' ORDER BY seq LIMIT 1`, [item.id]);
    await assert.rejects(sql.unsafe(`UPDATE ${events} SET note = 'rewritten' WHERE id = $1`, [note.id]), /append-only/);
    await assert.rejects(sql.unsafe(`DELETE FROM ${events} WHERE id = $1`, [note.id]), /append-only/);
    await assert.rejects(sql.unsafe(`DELETE FROM ${events} WHERE item_id = $1`, [item.id]), /append-only/);
    const [fresh] = await sql.unsafe(`SELECT note FROM ${events} WHERE id = $1`, [note.id]);
    assert.equal(fresh.note, 'Handle cracked on two units in the last delivery');
  });
});
