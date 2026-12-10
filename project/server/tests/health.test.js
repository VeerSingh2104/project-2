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

test('an allowed origin may read Content-Disposition (the export filename)', async () => {
  const origin = (process.env.CORS_ORIGIN || 'http://localhost:5173').split(',')[0].trim();
  const res = await request(app).get('/api/health').set('Origin', origin);
  assert.equal(res.headers['access-control-allow-origin'], origin);
  assert.match(res.headers['access-control-expose-headers'] || '', /Content-Disposition/i);
});
