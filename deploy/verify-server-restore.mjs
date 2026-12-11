import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, realpath, writeFile } from 'node:fs/promises';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import { setTimeout, clearTimeout } from 'node:timers';
import process from 'node:process';
import { log, error } from 'node:console';
import sharp from 'sharp';

const root = fileURLToPath(new URL('../', import.meta.url));
const privateRoot = resolve(root, '../server-runtime');
const backups = join(privateRoot, 'backups');
const docker = process.env.BLOOM_ONLINE_DOCKER ?? 'docker';
const source = 'bloomverse-db';
const database = 'bloomverse_restore_probe';
const label = 'bloomverse.restore-probe';
const run = randomUUID();
const stamp = new Date().toISOString().replace(/[:.]/g, '-');
const output = join(privateRoot, 'restore-checks', stamp);
const argv = process.argv.slice(2);
assert.ok(argv.length === 1 && /^[a-zA-Z0-9_.-]+\.dump$/.test(argv[0]), 'Pass one existing backup filename from the private backups directory.');

let clone;
let holder;
let snapshot;
let databaseSettings;
const report = { startedAt: new Date().toISOString(), isolation: null, checks: [], cleanup: false };
const digest = value => createHash('sha256').update(value).digest('hex');
const ident = value => '"' + value.replaceAll('"', '""') + '"';
const literal = value => "'" + value.replaceAll("'", "''") + "'";

function command(args, input, timeout = 30000) {
  try {
    return execFileSync(docker, args, { input, timeout, maxBuffer: 128 * 1024 * 1024, stdio: ['pipe', 'pipe', 'pipe'] });
  } catch (failure) {
    // pg_restore errors can include COPY rows or function bodies; retain them only in private output.
    if (failure.stderr) pendingErrors.push(Buffer.from(failure.stderr));
    throw new Error('Docker/PostgreSQL operation failed; details are retained in the private restore-check directory.', { cause: failure });
  }
}
const pendingErrors = [];
const json = bytes => JSON.parse(bytes.toString('utf8').trim());

function sourceRead(query, useSnapshot = true) {
  assert.ok(!/\b(insert|update|delete|alter|create|drop|truncate|grant|revoke|copy|call)\b/i.test(query), 'Source queries must be read-only SELECT statements.');
  const imported = useSnapshot && snapshot ? `set transaction snapshot ${literal(snapshot)};` : '';
  return command(['exec', '-i', source, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'],
    `begin isolation level repeatable read read only; ${imported} set local timezone='UTC'; ${query}\nrollback;`).toString('utf8').trim();
}

function cloneInfo() {
  assert.match(clone ?? '', /^[0-9a-f]{64}$/);
  const info = json(command(['inspect', clone]))[0];
  assert.equal(info.Config.Labels?.[label], run);
  assert.ok(info.Name.startsWith('/bloomverse-restore-check-'));
  assert.equal(info.HostConfig.NetworkMode, 'none');
  assert.equal(info.HostConfig.ReadonlyRootfs, true);
  assert.ok(!Object.keys(info.HostConfig.PortBindings ?? {}).length);
  assert.ok(info.Mounts.every(mount => mount.Type === 'tmpfs'));
  return info;
}

function cloneSql(query, target = database) {
  cloneInfo();
  assert.ok([database, 'postgres'].includes(target));
  return command(['exec', '-i', clone, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'restore_admin', '-h', '/tmp', '-d', target], query).toString('utf8').trim();
}

const tablesQuery = `select coalesce(jsonb_agg(jsonb_build_object('schema',n.nspname,'table',c.relname) order by n.nspname,c.relname),'[]')
  from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind='r'
  and n.nspname not like 'pg_%' and n.nspname not in ('information_schema','net');`;
const metadataQuery = `select jsonb_build_object(
 'database',(select jsonb_build_array(pg_get_userbyid(datdba),pg_encoding_to_char(encoding),datcollate,datctype,datlocprovider,datlocale) from pg_database where datname=current_database()),
 'namespaces',(select jsonb_agg(jsonb_build_array(nspname,pg_get_userbyid(nspowner),nspacl) order by nspname) from pg_namespace where nspname in ('public','bloomverse_private','auth','storage')),
 'columns',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,a.attnum,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attgenerated,a.attidentity,a.attacl,pg_get_expr(d.adbin,d.adrelid)) order by n.nspname,c.relname,a.attnum) from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum where a.attnum>0 and not a.attisdropped and c.relkind in ('r','v') and n.nspname in ('public','bloomverse_private','auth','storage')),
 'tables',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,c.relrowsecurity,c.relforcerowsecurity,pg_get_userbyid(c.relowner),c.relacl) order by n.nspname,c.relname) from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bloomverse_private','auth','storage') and c.relkind in ('r','v','S')),
 'functions',(select jsonb_agg(jsonb_build_array(n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),pg_get_userbyid(p.proowner),p.proacl,pg_get_functiondef(p.oid)) order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','bloomverse_private','auth','storage') and p.prokind='f'),
 'constraints',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,k.conname,k.convalidated,pg_get_constraintdef(k.oid)) order by n.nspname,c.relname,k.conname) from pg_constraint k join pg_class c on c.oid=k.conrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname in ('public','bloomverse_private','auth','storage')),
 'indexes',(select jsonb_agg(jsonb_build_array(schemaname,tablename,indexname,indexdef) order by schemaname,indexname) from pg_indexes where schemaname in ('public','bloomverse_private','auth','storage')),
 'policies',(select jsonb_agg(to_jsonb(p) order by schemaname,tablename,policyname) from pg_policies p where schemaname in ('public','bloomverse_private','auth','storage')),
 'triggers',(select jsonb_agg(jsonb_build_array(n.nspname,c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid)) order by n.nspname,c.relname,t.tgname) from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where not t.tgisinternal and n.nspname in ('public','bloomverse_private','auth','storage')),
 'extensions',(select jsonb_agg(jsonb_build_array(e.extname,e.extversion,n.nspname) order by e.extname) from pg_extension e join pg_namespace n on n.oid=e.extnamespace));`;

function manifest(read) {
  const tables = JSON.parse(read(tablesQuery));
  const queries = tables.map(({ schema, table }) => `select jsonb_build_object('table',${literal(schema + '.' + table)},'rows',count(*),'hash',
    encode(sha256(convert_to(coalesce(string_agg(h,'' order by h),''),'UTF8')),'hex'))
    from (select encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') h from ${ident(schema)}.${ident(table)} t) rows;`);
  const rows = read(queries.join('\n')).split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
  const schemaMetadata = JSON.parse(read(metadataQuery
    .replace('pg_get_constraintdef(k.oid)', 'pg_get_constraintdef(k.oid,true)')
    .replace('c.relacl)', `coalesce(c.relacl,acldefault(case when c.relkind='S' then 'S'::"char" else 'r'::"char" end,c.relowner)))`)));
  // ACL order and holes left by dropped columns are not schema differences.
  // PostgreSQL's pretty constraint deparser also removes redundant AND nesting.
  for (const [section, index] of [['namespaces', 2], ['columns', 8], ['tables', 5], ['functions', 4]]) {
    for (const row of schemaMetadata[section] ?? []) if (Array.isArray(row[index])) row[index].sort();
  }
  const ordinals = new Map();
  for (const column of schemaMetadata.columns ?? []) {
    const key = JSON.stringify(column.slice(0, 2));
    const ordinal = (ordinals.get(key) ?? 0) + 1;
    ordinals.set(key, ordinal);
    column[2] = ordinal;
  }
  return { tables: rows, schemaHash: digest(JSON.stringify(schemaMetadata)), schemaMetadata };
}

async function exportSnapshot() {
  holder = spawn(docker, ['exec', '-i', source, 'psql', '-X', '-qAt', '-v', 'ON_ERROR_STOP=1', '-U', 'postgres', '-d', 'postgres'], { stdio: ['pipe', 'pipe', 'pipe'] });
  holder.stdin.on('error', () => { /* Closing a failed, read-only snapshot is harmless. */ });
  holder.stderr.on('data', chunk => pendingErrors.push(Buffer.from(chunk)));
  const ready = new Promise((resolveReady, reject) => {
    let buffer = '';
    const timer = setTimeout(() => reject(new Error('Read-only snapshot timed out.')), 15000);
    holder.on('error', () => { clearTimeout(timer); reject(new Error('Snapshot process failed.')); });
    holder.on('exit', () => { clearTimeout(timer); reject(new Error('Snapshot closed before it was exported.')); });
    holder.stdout.on('data', chunk => {
      buffer += chunk.toString('utf8');
      const match = buffer.match(/SNAPSHOT:([0-9A-Fa-f-]+)/);
      if (match) { clearTimeout(timer); resolveReady(match[1]); }
    });
  });
  holder.stdin.write("begin isolation level repeatable read read only; select 'SNAPSHOT:'||pg_export_snapshot();\n");
  return ready;
}

async function startClone(image) {
  const startup = 'initdb -D /restore/data -U restore_admin --auth=trust --no-locale -E UTF8 >/tmp/init.log 2>&1 && exec postgres -D /restore/data -k /tmp -c listen_addresses= -c shared_preload_libraries=pg_net,pg_stat_statements -c max_connections=20 -c bloomverse.restore_probe=yes';
  clone = command(['create', '--name', 'bloomverse-restore-check-' + run, '--label', `${label}=${run}`, '--network', 'none', '--read-only',
    '--memory', '768m', '--cpus', '1', '--user', 'postgres', '--tmpfs', '/restore:rw,size=536870912,mode=1777', '--tmpfs', '/tmp:rw,size=67108864,mode=1777',
    '--entrypoint', 'sh', image, '-c', startup]).toString('utf8').trim();
  cloneInfo();
  command(['start', clone]);
  for (let i = 0; i < 40; i++) {
    try {
      execFileSync(docker, ['exec', clone, 'pg_isready', '-h', '/tmp', '-U', 'restore_admin', '-d', 'postgres'], { timeout: 2000, stdio: 'ignore' });
      report.isolation = { network: 'none', publishedPorts: 0, hostDataMounts: 0, data: 'tmpfs', image };
      return;
    } catch { await new Promise(resolveWait => setTimeout(resolveWait, 500)); }
  }
  throw new Error('Isolated PostgreSQL did not start.');
}

function installRoles(roles) {
  const statements = roles.roles.map(role => `create role ${ident(role.rolname)} with ${role.rolsuper ? '' : 'no'}superuser ${role.rolinherit ? '' : 'no'}inherit ${role.rolcreaterole ? '' : 'no'}createrole ${role.rolcreatedb ? '' : 'no'}createdb ${role.rolcanlogin ? '' : 'no'}login ${role.rolreplication ? '' : 'no'}replication ${role.rolbypassrls ? '' : 'no'}bypassrls connection limit ${role.rolconnlimit};`);
  for (const member of roles.members) statements.push(`grant ${ident(member.role)} to ${ident(member.member)} with admin ${member.admin}, inherit ${member.inherit}, set ${member.set};`);
  cloneSql(statements.join('\n'), 'postgres');
}

async function restoreArchive(bytes, name) {
  cloneInfo();
  assert.ok(['i','c'].includes(databaseSettings.localeProvider), 'Unsupported locale provider.');
  const locale = databaseSettings.localeProvider === 'i' ? `locale_provider icu icu_locale ${literal(databaseSettings.locale)}` : 'locale_provider libc';
  cloneSql(`drop database if exists ${ident(database)}; create database ${ident(database)} owner ${ident(databaseSettings.owner)} template template0
    encoding ${literal(databaseSettings.encoding)} lc_collate ${literal(databaseSettings.collate)} lc_ctype ${literal(databaseSettings.ctype)} ${locale};`, 'postgres');
  command(['exec', '-i', clone, 'pg_restore', '--exit-on-error', '--single-transaction', '-U', 'restore_admin', '-h', '/tmp', '-d', database], bytes, 60000);
  report.checks.push({ name, archiveSha256: digest(bytes), restored: true });
}

async function verifyRestoredAccess(requireFixture = false) {
  const results = cloneSql((requireFixture ? "set bloomverse.probe.require_fixture='yes';\n" : '')
    + await readFile(join(root, 'tests/server-restore-assertions.sql'), 'utf8'));
  report.checks.at(-1).assertions = results.split(/\r?\n/).filter(Boolean);
  log(results);
}

async function main() {
  await mkdir(output, { recursive: true });
  const archivedPath = await realpath(join(backups, argv[0]));
  assert.equal(dirname(archivedPath), await realpath(backups), 'Backup must be inside the private backup directory.');
  const archived = await readFile(archivedPath);
  assert.equal(archived.subarray(0, 5).toString(), 'PGDMP');
  const image = command(['inspect', source, '--format', '{{.Image}}']).toString().trim();
  assert.match(image, /^sha256:[0-9a-f]{64}$/);
  snapshot = await exportSnapshot();
  databaseSettings = JSON.parse(sourceRead("select jsonb_build_object('owner',pg_get_userbyid(datdba),'encoding',pg_encoding_to_char(encoding),'collate',datcollate,'ctype',datctype,'localeProvider',datlocprovider,'locale',datlocale) from pg_database where datname=current_database();"));
  const before = manifest(query => sourceRead(query));
  await writeFile(join(output, 'source-manifest.json'), JSON.stringify(before, null, 2), { flag: 'wx' });
  const roles = JSON.parse(sourceRead(`select jsonb_build_object('roles',(select jsonb_agg(jsonb_build_object('rolname',rolname,'rolsuper',rolsuper,'rolinherit',rolinherit,'rolcreaterole',rolcreaterole,'rolcreatedb',rolcreatedb,'rolcanlogin',rolcanlogin,'rolreplication',rolreplication,'rolbypassrls',rolbypassrls,'rolconnlimit',rolconnlimit) order by rolname) from pg_roles where rolname not like 'pg_%'), 'members',(select coalesce(jsonb_agg(jsonb_build_object('role',r.rolname,'member',u.rolname,'admin',m.admin_option,'inherit',m.inherit_option,'set',m.set_option) order by r.rolname,u.rolname),'[]') from pg_auth_members m join pg_roles r on r.oid=m.roleid join pg_roles u on u.oid=m.member where u.rolname not like 'pg_%'));`));
  const fresh = command(['exec', source, 'pg_dump', '-U', 'postgres', '-d', 'postgres', '--snapshot=' + snapshot, '-Fc'], undefined, 60000);
  assert.equal(fresh.subarray(0, 5).toString(), 'PGDMP');
  const freshName = 'verified-source-' + stamp + '.dump';
  await writeFile(join(backups, freshName), fresh, { flag: 'wx' });
  holder.stdin.end('rollback;\n\\q\n');
  snapshot = undefined;
  await startClone(image);
  installRoles(roles);

  const toc = command(['exec', '-i', clone, 'pg_restore', '--list'], archived).toString('utf8');
  if (/\bSCHEMA - pgbouncer pgbouncer\s*$/m.test(toc) && !roles.roles.some(role => role.rolname === 'pgbouncer')) {
    cloneSql('create role pgbouncer nologin;', 'postgres');
    report.legacyOwnerRole = 'pgbouncer (NOLOGIN; historical schema ownership only)';
  }

  await restoreArchive(archived, basename(archivedPath));
  const oldBefore = manifest(query => cloneSql(`begin read only; set local timezone='UTC'; ${query}\nrollback;`));
  // This known archive precedes 014. Never run an unknown migration against a backup automatically.
  assert.equal(cloneSql("select to_regprocedure('bloomverse_private.bv_game_care_streak_json(uuid,timestamp with time zone)') is null;"), 't', 'Expected archive from before care streaks.');
  assert.equal(cloneSql("select to_regprocedure('public.bv_push_preferences(uuid,text,jsonb)') is not null;"), 't', 'Historical archive must already contain migration 013.');
  // Match the role that owns existing RPCs; creating helpers as restore_admin would break their private grants.
  cloneSql('set role postgres;\n' + await readFile(join(root, 'supabase/migrations/202611280014_care_streaks.sql'), 'utf8') + '\nreset role;');
  const oldAfter = manifest(query => cloneSql(`begin read only; set local timezone='UTC'; ${query}\nrollback;`));
  const changed = oldBefore.tables.filter(row => !oldAfter.tables.some(other => other.table === row.table && other.hash === row.hash && other.rows === row.rows)).map(row => row.table);
  assert.deepEqual(oldAfter.tables.map(row => row.table), oldBefore.tables.map(row => row.table), 'Upgrade unexpectedly added or removed tables.');
  assert.ok(changed.every(table => ['bloomverse_private.bv_game_medals', 'bloomverse_private.bv_game_achievements'].includes(table)), 'Upgrade changed data outside new medals.');
  await verifyRestoredAccess();
  report.checks.at(-1).upgrade014 = true;
  report.checks.at(-1).onlyMedalDataChanged = true;
  await writeFile(join(output, 'archive-manifests.json'), JSON.stringify({ before: oldBefore, after: oldAfter }, null, 2));
  log('PASS: existing archived backup restored and upgraded in isolation.');

  await restoreArchive(fresh, freshName);
  const restored = manifest(query => cloneSql(`begin read only; set local timezone='UTC'; ${query}\nrollback;`));
  await writeFile(join(output, 'restored-manifest.json'), JSON.stringify(restored, null, 2));
  assert.deepEqual(restored, before, 'Restored data or schema differs from the consistent source snapshot.');
  report.checks.at(-1).matchedSourceSnapshot = true;
  report.checks.at(-1).verifiedTables = restored.tables.length;
  await verifyRestoredAccess();
  log('PASS: fresh backup matches all covered table hashes and covered schema/permissions.');

  // Test categories absent from real archives without touching source accounts/data.
  const fixture = await readFile(join(root, 'tests/server-restore-fixture.sql'), 'utf8');
  assert.equal(fixture.split('__RESTORE_PROBE_JPEG__').length, 2);
  const jpeg = await sharp({ create: { width: 32, height: 24, channels: 3, background: '#284d3b' } }).jpeg().toBuffer();
  log(cloneSql(fixture.replace('__RESTORE_PROBE_JPEG__', jpeg.toString('base64'))));
  const fixtureBefore = manifest(query => cloneSql(`begin read only; set local timezone='UTC'; ${query}\nrollback;`));
  cloneInfo();
  const synthetic = command(['exec', clone, 'pg_dump', '-U', 'restore_admin', '-h', '/tmp', '-d', database, '-Fc'], undefined, 60000);
  await restoreArchive(synthetic, 'isolated-synthetic-roundtrip');
  const fixtureAfter = manifest(query => cloneSql(`begin read only; set local timezone='UTC'; ${query}\nrollback;`));
  assert.deepEqual(fixtureAfter, fixtureBefore, 'Synthetic roundtrip changed restored data or schema.');
  await verifyRestoredAccess(true);
  report.checks.at(-1).matchedSyntheticSnapshot = true;
  log('PASS: synthetic photo, diary, progression and social roundtrip.');

  const after = manifest(query => sourceRead(query, false));
  const app = value => value.tables.filter(row => /^(public\.bv_|bloomverse_private\.)/.test(row.table));
  report.liveApplicationDataUnchanged = JSON.stringify(app(before)) === JSON.stringify(app(after));
  report.liveSchemaUnchanged = before.schemaHash === after.schemaHash;
  assert.equal(report.liveSchemaUnchanged, true, 'Source schema changed during verification.');
  await writeFile(join(output, 'source-after-manifest.json'), JSON.stringify(after, null, 2));
  log(report.liveApplicationDataUnchanged ? 'PASS: live garden fingerprints unchanged.' : 'NOTICE: live application data changed concurrently; this tool issued no writes to the source.');
}

try {
  await main();
  report.success = true;
} catch (failure) {
  report.success = false;
  // Assertion diffs may contain hashes/metadata. Do not expose private diagnostic content.
  pendingErrors.push(Buffer.from(String(failure.stack ?? failure)));
  error('Restore verification failed. Private diagnostics retained; the live source was not restored or reset.');
  process.exitCode = 1;
} finally {
  if (holder && !holder.stdin.destroyed && !holder.stdin.writableEnded) holder.stdin.end('rollback;\n\\q\n');
  if (clone) {
    try { cloneInfo(); command(['rm', '-f', clone]); report.cleanup = true; }
    catch { report.success = false; error('Isolated clone cleanup needs inspection; no other container was removed.'); process.exitCode = 1; }
  }
  await mkdir(output, { recursive: true });
  report.finishedAt = new Date().toISOString();
  await writeFile(join(output, 'report.json'), JSON.stringify(report, null, 2));
  if (pendingErrors.length) await writeFile(join(output, 'private-errors.log'), Buffer.concat(pendingErrors));
  log(JSON.stringify({ success: report.success, cleanedUp: report.cleanup, reportDirectory: output }));
}
