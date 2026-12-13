// Offline P0 rehearsal. No network, host mounts, credentials, dumps or live database configuration.
import process from 'node:process';
import console from 'node:console';
import { execFileSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { setTimeout as wait } from 'node:timers/promises';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const run = randomUUID();
const image = 'supabase/postgres:17.6.1.136';
const db = 'bloomverse_restore_probe';
const start = Date.now();
const name = 'bv-p0-' + run;
const label = 'bloomverse.synthetic=' + run;
const docker = (args, input) => execFileSync('docker', args, {
  input, timeout: 60000, maxBuffer: 16 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'],
});
const id = docker(['run', '--pull=never', '--name', name, '--env', 'PGHOST=/tmp', '--rm', '--detach', '--label', label,
  '--network', 'none', '--read-only', '--user', 'postgres', '--memory', '512m', '--cpus', '1',
  '--tmpfs', '/tmp:rw,size=300m,mode=1777', '--entrypoint', 'sh', image, '-c',
  'initdb -D /tmp/data -U postgres --auth=trust --no-locale -E UTF8 >/tmp/init.log && exec postgres -D /tmp/data -k /tmp -c listen_addresses= -c bloomverse.restore_probe=yes'
]).toString().trim();
assert.match(id, /^[0-9a-f]{64}$/);
const inside = (name, database, args, input) => docker(['exec','-i',id,name,'-h','/tmp','-U','postgres','-d',database,...args],input);
const sql = (q, database = db) => inside('psql',database,['-qAtX','-v','ON_ERROR_STOP=1'],q).toString();
const report = { image, success: false, cleanup: false };
try {
  const [info] = JSON.parse(docker(['inspect',id]).toString());
  assert.equal(info.Config.Labels['bloomverse.synthetic'], run);
  assert.equal(info.HostConfig.NetworkMode, 'none');
  assert.equal(info.Mounts.filter(m => m.Type !== 'tmpfs').length, 0);
  for (let i = 0; i < 30; i++) {
    try { if (sql('select 1;', 'postgres').trim() === '1') break; }
    catch { if (i === 29) throw new Error('Temporary postgres unavailable'); }
    await wait(500);
  }
  // Roles and auth.uid stand in for the identity provider. This is a SQL test, not GoTrue.
  sql(`create role anon; create role authenticated; create role service_role bypassrls;
    create role supabase_auth_admin; create role authenticator noinherit;
    grant anon, authenticated, service_role to authenticator;
    create database ${db};`, 'postgres');
  sql(`create schema auth;
    create table auth.users(id uuid primary key, email text, created_at timestamptz default now());
    grant usage on schema auth to anon,authenticated,service_role,supabase_auth_admin;
    grant select on auth.users to supabase_auth_admin;
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true),'')::uuid
    $$;`);
  const migrations = readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')).sort();
  const streakCheck = flags => {
    const log = execFileSync(process.execPath, ['tests/online-care-streaks.mjs', ...flags], {
      env: { ...process.env, BLOOM_ONLINE_DOCKER: 'docker', BLOOM_ONLINE_DB_CONTAINER: name },
      stdio: ['ignore','pipe','pipe'], timeout: 35000,
    });
    console.log(log.toString().trim());
  };
  for (const file of migrations) {
    if (file.endsWith('_care_streaks.sql')) {
      // The original streak runner targets the default database. Both databases are disposable.
      inside('pg_restore','postgres',['--exit-on-error','--single-transaction'],inside('pg_dump',db,['-Fc']));
      streakCheck([]);
      sql(readFileSync('supabase/migrations/'+file), 'postgres');
      streakCheck(['--applied']);
    }
    sql(readFileSync('supabase/migrations/'+file));
  }
  report.migrations = migrations.length;
  sql(readFileSync('tests/roster-probe.sql', 'utf8'));
  report.roster = '11 private plants, owner rename, cross-owner denial, profiles, owner limit and invalid avatar checked';
  const jpeg = await sharp({create:{ width:32, height:24, channels:3, background:'#284d3b' }}).jpeg().toBuffer();
  sql(readFileSync('tests/server-restore-fixture.sql','utf8').replace('__RESTORE_PROBE_JPEG__',jpeg.toString('base64')));
  const checks = "set bloomverse.probe.require_fixture='yes';\n" + readFileSync('tests/server-restore-assertions.sql','utf8');
  const before = sql(checks);
  const digest = () => {
    const tables = sql("select format('%I.%I',schemaname,tablename) from pg_tables where schemaname in ('auth','bloomverse_private','public') order by 1;").trim().split('\n');
    const rows = sql(tables.map(t => `select '${t}', count(*), md5(coalesce(string_agg(row_to_json(x)::text,',' order by row_to_json(x)::text),'')) from ${t} x;`).join('\n'));
    return { tables:tables.length, sha256:createHash('sha256').update(rows).digest('hex') };
  };
  report.fingerprint = digest();
  const dump = inside('pg_dump',db,['-Fc']);
  // Keep the source intact and restore into an empty database with the name required by the probe.
  sql(`alter database ${db} rename to synthetic_source; create database ${db};`, 'postgres');
  inside('pg_restore',db,['--exit-on-error','--single-transaction'],dump);
  const after = sql(checks);
  assert.equal(after,before);
  assert.deepEqual(digest(), report.fingerprint);
  console.log(after.trim());
  sql(readFileSync('tests/p0-replay.sql'));
  assert.deepEqual(digest(), report.fingerprint);
  console.log('PASS isolated replay, mutual block, repeat garden clearing, retained login and peer data');
  report.success = true;
} catch (error) {
  console.error(error.stderr?.toString().slice(-1200) || error.message);
  process.exitCode = 1;
} finally {
  docker(['stop','--time','3',id]);
  report.cleanup = docker(['ps','-aq','--filter','label='+label]).toString().trim() === '';
  report.elapsedMs = Date.now() - start;
  console.log(JSON.stringify(report));
  if (!report.cleanup) process.exitCode = 1;
}
