import { test, after } from 'node:test';
import assert from 'node:assert';
Object.assign(process.env, { DB_PATH: ':memory:', PORT: '3999', BALL_MS: '50', LLM_KEY: '' });
const { points, bucketOf } = await import('./core.js');
await import('./server.js');
const url = 'http://localhost:3999';
const post = (p, body, t) => fetch(url + p, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${t}` }, body: JSON.stringify(body) });
after(() => setTimeout(() => process.exit(), 100));
test('scoring', () => { assert.equal(bucketOf(11), '11+'); assert.equal(points('0-5', '6-10'), 3); });
test('health', async () => assert.deepEqual(await (await fetch(url + '/api/health')).json(), { status: 'ok' }));
test('roles and chat limit', async () => {
  const { token } = await (await post('/api/auth/signup', { email: 'a@b.co', password: 'secret1', name: 'A' })).json();
  assert.equal((await post('/api/matches/demo/simulate', {}, token)).status, 403);
  for (let i = 0; i < 5; i++) assert.equal((await post('/api/matches/demo/chat', { text: 'go' }, token)).status, 201);
  assert.equal((await post('/api/matches/demo/chat', { text: 'go' }, token)).status, 429);
});
test('replay then live, in order, no gaps', async () => {
  await new Promise(r => setTimeout(r, 300));
  const ws = new WebSocket('ws://localhost:3999/ws?matchId=demo&since=2'), seqs = [];
  await new Promise(done => ws.onmessage = e => { const m = JSON.parse(e.data); if (m.type === 'ball' && seqs.push(m.seq) === 10) done(); });
  ws.close(); assert.deepEqual(seqs, [3,4,5,6,7,8,9,10,11,12]);
});
