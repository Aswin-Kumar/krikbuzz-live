import { DatabaseSync } from 'node:sqlite';
const db = new DatabaseSync('krikbuzz.db');
console.table(db.prepare('SELECT id, name, email, role FROM users').all());