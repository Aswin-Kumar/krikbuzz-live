import { DatabaseSync } from 'node:sqlite';
export const db = new DatabaseSync(process.env.DB_PATH || 'krikbuzz.db');
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,email TEXT UNIQUE,name TEXT,hash TEXT,role TEXT);
CREATE TABLE IF NOT EXISTS balls(match TEXT,seq INTEGER,game INTEGER,innings INTEGER,over INTEGER,ball INTEGER,
 batter TEXT,non TEXT,bowler TEXT,runs INTEGER,extra TEXT,wicket INTEGER,legal INTEGER,commentary TEXT,PRIMARY KEY(match,seq));
CREATE TABLE IF NOT EXISTS preds(user INTEGER,match TEXT,game INTEGER,innings INTEGER,over INTEGER,bucket TEXT,points INTEGER,
 UNIQUE(user,match,game,innings,over));
CREATE TABLE IF NOT EXISTS chat(id INTEGER PRIMARY KEY,match TEXT,user INTEGER,name TEXT,text TEXT,at INTEGER);`);
export const q = (s, ...a) => db.prepare(s).all(...a);
export const one = (s, ...a) => db.prepare(s).get(...a);
export const run = (s, ...a) => db.prepare(s).run(...a);

export const TEAMS = [
  { name: 'Chennai Chargers', players: ['Arun','Vikram','Karthik','Imran','Suresh','Dev','Manoj','Ravi','Ajay','Naveen','Bala'] },
  { name: 'Mumbai Mariners', players: ['Rohan','Sameer','Nikhil','Farhan','Yash','Kunal','Pranav','Harsh','Omkar','Tejas','Zaid'] }];
export const BUCKETS = ['0-5', '6-10', '11+'];
export const bucketOf = r => BUCKETS[r <= 5 ? 0 : r <= 10 ? 1 : 2];
export const points = (guess, actual) => [10, 3, 0][Math.abs(BUCKETS.indexOf(guess) - BUCKETS.indexOf(actual))];

export const score = (m, g, i) => {
  const s = one(`SELECT COALESCE(SUM(runs),0) runs,COALESCE(SUM(wicket),0) wickets,COALESCE(SUM(legal),0) legal
    FROM balls WHERE match=? AND game=? AND innings=?`, m, g, i);
  return { ...s, overs: `${Math.floor(s.legal / 6)}.${s.legal % 6}`, runRate: s.legal ? +(s.runs * 6 / s.legal).toFixed(2) : 0 };
};
const last = m => one('SELECT * FROM balls WHERE match=? ORDER BY seq DESC LIMIT 1', m);
const ended = (m, g, i) => { const s = score(m, g, i);
  return s.legal >= 120 || s.wickets >= 10 || (i === 2 && s.runs > score(m, g, 1).runs); };
const nextInnings = (g, i) => i === 1 ? { game: g, innings: 2, over: 1 } : { game: g + 1, innings: 1, over: 1 };
export function position(m) {
  const l = last(m);
  if (!l) return { game: 1, innings: 1, over: 1 };
  if (ended(m, l.game, l.innings)) return nextInnings(l.game, l.innings);
  return { game: l.game, innings: l.innings, over: Math.floor(score(m, l.game, l.innings).legal / 6) + 1 };
}
export function openOver(m) { // the next over that has no ball yet
  const p = position(m);
  if (!one('SELECT 1 FROM balls WHERE match=? AND game=? AND innings=? AND over=? LIMIT 1', m, p.game, p.innings, p.over)) return p;
  return p.over < 20 ? { ...p, over: p.over + 1 } : nextInnings(p.game, p.innings);
}
export const toMessage = r => ({ type: 'ball', matchId: r.match, ...r, wicket: !!r.wicket, legal: !!r.legal });
export const ballsSince = (m, since) => q('SELECT * FROM balls WHERE match=? AND seq>? ORDER BY seq', m, since).map(toMessage);

export function bowl(m) {
  const p = position(m), l = last(m), bat = TEAMS[p.innings - 1].players, field = TEAMS[2 - p.innings].players;
  const same = l && l.game === p.game && l.innings === p.innings;
  let [striker, non] = [bat[0], bat[1]];
  if (same) {
    [striker, non] = [l.batter, l.non];
    if (l.wicket) striker = bat[score(m, p.game, p.innings).wickets + 1];
    else if (!l.extra && l.runs % 2) [striker, non] = [non, striker];
    if (l.over !== p.over) [striker, non] = [non, striker];
  }
  const x = Math.random();
  const extra = x < 0.03 ? 'wide' : x < 0.04 ? 'noball' : null;
  const wicket = !extra && x > 0.95 ? 1 : 0;
  const runs = extra ? 1 : wicket ? 0 : [0,0,0,1,1,1,1,2,2,3,4,4,6][Math.floor(Math.random() * 13)];
  const legal = extra ? 0 : 1;
  const ball = score(m, p.game, p.innings).legal % 6 + 1;
  const what = wicket ? 'OUT!' : extra ? extra : runs === 4 ? 'FOUR' : runs === 6 ? 'SIX' : `${runs} run${runs === 1 ? '' : 's'}`;
  const row = { match: m, seq: (l?.seq || 0) + 1, game: p.game, innings: p.innings, over: p.over, ball,
    batter: striker, non, bowler: field[10 - (p.over - 1) % 5], runs, extra, wicket, legal, commentary: null };
  row.commentary = `${row.bowler} to ${striker}: ${what}`;
  run('INSERT INTO balls VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)', ...Object.values(row));
  const s = score(m, p.game, p.innings);
  if ((legal && s.legal % 6 === 0) || ended(m, p.game, p.innings)) {
    const key = [m, p.game, p.innings, p.over];
    const total = one('SELECT SUM(runs) t FROM balls WHERE match=? AND game=? AND innings=? AND over=?', ...key).t;
    for (const g of q('SELECT rowid id,bucket FROM preds WHERE match=? AND game=? AND innings=? AND over=? AND points IS NULL', ...key))
      run('UPDATE preds SET points=? WHERE rowid=?', points(g.bucket, bucketOf(total)), g.id);
  }
  return { ...toMessage(row), score: s };
}
