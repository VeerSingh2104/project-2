// The two health routes used by the deployment: the host's liveness check and
// the uptime pinger's database check. Both are public.
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { app, closeDb } from './helpers.js';

after(closeDb);

test('liveness answers without a token', async () => {
  const res = await request(app).get('/api/health');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true });
});

test('database check runs a query and answers without a token', async () => {
  const res = await request(app).get('/api/health/db');
  assert.equal(res.status, 200);
  assert.deepEqual(res.body, { ok: true, db: true });
});
