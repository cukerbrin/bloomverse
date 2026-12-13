// Single local gateway, separate durable file. Never put this journal inside a
// database dump. Copy the current journal and its seal independently of backups.
import { createHmac, randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync, statSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';

const seal = (key, previous, position, payload) =>
  createHmac('sha256', key).update(JSON.stringify([previous, position, payload])).digest('hex');

function paths(directory) {
  return { file: join(directory,'privacy.sqlite'), secret: join(directory,'privacy.key') };
}

// Explicit first provisioning only. Missing files at normal startup are fatal.
export function provisionJournal(directory, key=randomBytes(32)) {
  const {file,secret} = paths(directory);
  if (key.length!==32) throw new Error('Invalid journal key');
  writeFileSync(file, '', {flag:'wx', mode:0o600});
  writeFileSync(secret, key, {flag:'wx', mode:0o600, flush:true});
  const db = new DatabaseSync(file);
  try {
    db.exec('PRAGMA synchronous=FULL; CREATE TABLE events (position INTEGER PRIMARY KEY, payload TEXT NOT NULL, digest TEXT NOT NULL) STRICT;');
    db.exec('CREATE TABLE applied (id INTEGER PRIMARY KEY CHECK(id=1), position INTEGER NOT NULL, digest TEXT NOT NULL) STRICT;');
    db.prepare('INSERT INTO applied VALUES(1,0,?)').run(seal(key,'',0,'genesis'));
    db.prepare('INSERT INTO events VALUES(0,?,?)').run('genesis',seal(key,'',0,'genesis'));
  } finally { db.close(); }
}

export function openJournal(directory) {
  const {file,secret} = paths(directory);
  const key = readFileSync(secret);
  if (key.length !== 32 || !statSync(file).size) throw new Error('Invalid privacy journal');
  const db = new DatabaseSync(file);
  let last;
  const at = position => db.prepare('SELECT * FROM events WHERE position=?').get(position);
  const close = () => db.close();
  function verify() {
    let position=0, previous='';
    for (const row of db.prepare('SELECT * FROM events ORDER BY position').iterate()) {
      if (row.position !== position || seal(key,previous,position,row.payload) !== row.digest ||
          (position === 0 && row.payload !== 'genesis')) throw new Error('Invalid privacy chain');
      previous=row.digest;
      position++;
    }
    if (!position) throw new Error('Empty privacy chain');
    const applied=db.prepare('SELECT position,digest FROM applied WHERE id=1').get();
    if (!applied || at(applied.position)?.digest!==applied.digest) throw new Error('Broken acknowledgement');
    last={position:position-1,digest:previous};
  }
  try {
    db.exec('PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;');
    verify();
  } catch (err) { close(); throw err; }

  function append(event) {
    const payload=JSON.stringify(event);
    const position=last.position+1;
    const digest=seal(key,last.digest,position,payload);
    // Local intent only. The independent replica must acknowledge before SQL.
    db.prepare('INSERT INTO events VALUES(?,?,?)').run(position,payload,digest);
    last={position,digest};
  }

  return {
    append, close, verify, at,
    get applied() { return db.prepare('SELECT position FROM applied WHERE id=1').get().position; },
    acknowledge() {
      db.prepare('UPDATE applied SET position=?,digest=? WHERE id=1').run(last.position,last.digest);
    },
    get tip() { return last.digest; },
    get length() { return last.position; },
  };
}
