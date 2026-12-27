import express from 'express';
import { createServer } from 'node:http';
import { WebSocketServer } from 'ws';
import crypto from 'node:crypto';
import * as C from './core.js';
import * as AI from './ai.js';
const SECRET = process.env.JWT_SECRET || crypto.randomBytes(32).toString('hex');
const sign = v => crypto.createHmac('sha256', SECRET).update(v).digest('base64url');
const token = u => { const p = Buffer.from(JSON.stringify({ id: u.id, exp: Date.now() + 864e5 })).toString('base64url'); return `${p}.${sign(p)}`; };
const hash = (pw, salt = crypto.randomBytes(16).toString('hex')) => `${salt}:${crypto.scryptSync(pw, salt, 64).toString('hex')}`;
const verify = (pw, h) => crypto.timingSafeEqual(Buffer.from(hash(pw, h.split(':')[0])), Buffer.from(h));
const pub = u => ({ id: u.id, email: u.email, name: u.name, role: u.role });
if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD)
  C.run('INSERT OR IGNORE INTO users(email,name,hash,role) VALUES(?,?,?,?)', process.env.ADMIN_EMAIL.toLowerCase(), 'Admin', hash(process.env.ADMIN_PASSWORD), 'admin');

const app = express(); app.use(express.json({ limit: '10kb' })); app.use(express.static('public'));
const fail = (res, code, error) => res.status(code).json({ error });
const hits = new Map();
const limited = (key, n, ms) => { const now = Date.now(), a = (hits.get(key) || []).filter(t => now - t < ms);
  const over = a.length >= n; if (!over) a.push(now); hits.set(key, a); return over; };
const auth = (req, res, next) => {
  const [p, s] = (req.headers.authorization || '').replace('Bearer ', '').split('.');
  if (!p || s !== sign(p)) return fail(res, 401, 'Log in first');
  const d = JSON.parse(Buffer.from(p, 'base64url'));
  req.user = d.exp > Date.now() && C.one('SELECT * FROM users WHERE id=?', d.id);
  req.user ? next() : fail(res, 401, 'Session expired');
};
const match = (req, res, next) => req.params.id === 'demo' ? next() : fail(res, 404, 'No such match');

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));
app.post('/api/auth/signup', (req, res) => {
  const { email, password, name } = req.body || {};
  if (!/^\S+@\S+\.\S+$/.test(email) || typeof password !== 'string' || password.length < 6 || !name?.trim()) return fail(res, 400, 'Valid email, name and 6+ character password required');
  if (C.one('SELECT 1 FROM users WHERE email=?', email.toLowerCase())) return fail(res, 409, 'Email already registered');
  C.run('INSERT INTO users(email,name,hash,role) VALUES(?,?,?,?)', email.toLowerCase(), name.trim().slice(0, 30), hash(password), 'fan');
  const u = C.one('SELECT * FROM users WHERE email=?', email.toLowerCase());
  res.status(201).json({ token: token(u), user: pub(u) });
});
app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (limited(`login:${email}`, 20, 60000)) return fail(res, 429, 'Too many attempts');
  const u = C.one('SELECT * FROM users WHERE email=?', String(email).toLowerCase());
  if (!u || typeof password !== 'string' || !verify(password, u.hash)) return fail(res, 401, 'Wrong email or password');
  res.json({ token: token(u), user: pub(u) });
});
app.get('/api/matches', (req, res) => {
  const p = C.position('demo'), l = C.one("SELECT seq,game,innings FROM balls WHERE match='demo' ORDER BY seq DESC LIMIT 1");
  res.json({ matches: [{ id: 'demo', title: C.TEAMS.map(t => t.name).join(' vs '), status: 'live', lastSeq: l?.seq || 0,
    innings: l?.innings || p.innings, score: C.score('demo', l?.game || 1, l?.innings || 1), open: C.openOver('demo') }] });
});
app.get('/api/matches/:id/balls', match, (req, res) => res.json({ balls: C.ballsSince('demo', Number(req.query.since) || 0) }));
app.post('/api/matches/:id/predictions', auth, match, (req, res) => {
  const { innings, over, bucket } = req.body || {}, o = C.openOver('demo');
  if (!C.BUCKETS.includes(bucket) || ![1, 2].includes(innings) || !Number.isInteger(over)) return fail(res, 400, 'Send innings, over and bucket');
  if (innings !== o.innings || over !== o.over) return res.status(409).json({ error: 'That over is locked or not open yet', open: o });
  const r = C.run('INSERT OR IGNORE INTO preds VALUES(?,?,?,?,?,?,NULL)', req.user.id, 'demo', o.game, innings, over, bucket);
  r.changes ? res.status(201).json({ innings, over, bucket }) : fail(res, 409, 'You already predicted this over');
});
app.get('/api/matches/:id/leaderboard', match, (req, res) => res.json({ leaderboard: C.q(
  `SELECT u.name,COALESCE(SUM(p.points),0) points FROM preds p JOIN users u ON u.id=p.user WHERE p.match='demo' GROUP BY u.id ORDER BY points DESC,u.name LIMIT 20`) }));
app.get('/api/matches/:id/chat', match, (req, res) => res.json({ messages: C.q("SELECT id,name,text,at FROM chat WHERE match='demo' ORDER BY id DESC LIMIT 50").reverse() }));
app.post('/api/matches/:id/chat', auth, match, async (req, res) => {
  const text = String(req.body?.text || '').trim();
  if (!text || text.length > 280) return fail(res, 400, 'Message must be 1 to 280 characters');
  if (limited(`chat:${req.user.id}`, 5, 10000)) return fail(res, 429, 'Slow down: 5 messages per 10 seconds');
  if (await AI.abusive(text)) return fail(res, 422, 'Message blocked by moderation');
  const msg = { name: req.user.name, text, at: Date.now() };
  msg.id = Number(C.run('INSERT INTO chat(match,user,name,text,at) VALUES(?,?,?,?,?)', 'demo', req.user.id, msg.name, text, msg.at).lastInsertRowid);
  broadcast({ type: 'chat', ...msg }); res.status(201).json(msg);
});
app.post('/api/matches/:id/ask', auth, match, async (req, res) => {
  const question = String(req.body?.question || '').slice(0, 200);
  if (limited(`ask:${req.user.id}`, 10, 60000)) return fail(res, 429, 'Too many questions, wait a minute');
  res.json({ answer: await AI.ask('demo', question) });
});
app.post('/api/matches/:id/simulate', auth, (req, res, next) => req.user.role === 'admin' ? next() : fail(res, 403, 'Admin only'),
  match, (req, res) => res.json({ ball: tick() }));

const server = createServer(app);
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 1024 });
const rooms = new Set();
function broadcast(msg) {
  const data = JSON.stringify(msg);
  for (const ws of rooms) ws.bufferedAmount > 1e6 ? ws.terminate() : ws.send(data);
}
wss.on('connection', (ws, req) => {
  const u = new URL(req.url, 'http://x');
  if (u.searchParams.get('matchId') !== 'demo') return ws.close(1008, 'No such match');
  // Replay and join happen in one synchronous block, so no ball can slip between them.
  for (const b of C.ballsSince('demo', Number(u.searchParams.get('since')) || 0)) ws.send(JSON.stringify(b));
  rooms.add(ws); ws.alive = true;
  ws.on('pong', () => ws.alive = true); ws.on('close', () => rooms.delete(ws)); ws.on('error', () => {});
});
setInterval(() => { for (const ws of rooms) { if (!ws.alive) { ws.terminate(); continue; } ws.alive = false; ws.ping(); } }, 30000);
function tick() {
  const b = C.bowl('demo'); broadcast(b);
  AI.commentary(b).then(text => { if (!text) return;
    C.run("UPDATE balls SET commentary=? WHERE match='demo' AND seq=?", text, b.seq);
    broadcast({ type: 'commentary', seq: b.seq, text }); }).catch(console.error);
  return b;
}
setInterval(tick, Number(process.env.BALL_MS) || 2500);
server.listen(process.env.PORT || 3000, () => console.log('Krikbuzz Live running'));
