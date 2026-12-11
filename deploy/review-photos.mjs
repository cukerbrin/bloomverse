// Local operator utility: the public gateway never exposes these SQL capabilities.
import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, URL } from 'node:url';
import process from 'node:process';
import console from 'node:console';

const docker = process.env.BLOOM_ONLINE_DOCKER ?? join(process.env.LOCALAPPDATA ?? '', 'Programs/DockerDesktop/resources/bin/docker.exe');
const runtime = fileURLToPath(new URL('../../server-runtime/moderation/', import.meta.url));
const escape = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function query(sql) {
  return execFileSync(docker, ['exec','-i','bloomverse-db','psql','-X','-t','-A','-v','ON_ERROR_STOP=1','-U','postgres','-d','postgres'], {
    input: sql, encoding: 'utf8', stdio: ['pipe','pipe','pipe'], timeout: 15_000, maxBuffer: 6 * 1024 * 1024,
  }).trim();
}
try {
  const [action, id, revision, ...extra] = process.argv.slice(2);
  if (action === 'list' && !id) {
    const rows = JSON.parse(query(`select coalesce(jsonb_agg(to_jsonb(pending)), '[]'::jsonb) from (
      select f.id,p.name,f.caption,f.capture_date,bloomverse_private.bv_photo_review_revision(f) as revision,
        replace(encode(f.jpeg,'base64'),E'\\n','') as jpeg
      from bloomverse_private.bv_photos f join public.bv_plants p on p.id=f.plant_id
      where f.requested_at is not null and f.approved_at is null and f.accepted_at is not null
      order by f.requested_at,f.id limit 24) pending;`));
    const html = `<!doctype html><html lang="ru"><meta charset="utf-8"><meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>BLOOMVERSE — проверка фото</title>
      <style>body{background:#f7f3e8;color:#284d3b;font:17px system-ui;margin:30px}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:24px}article{background:white;border-radius:20px;padding:20px}img{width:100%;max-height:360px;object-fit:contain}code{display:block;overflow-wrap:anywhere;font-size:13px}p{white-space:pre-wrap}</style>
      <h1>Проверка фотографий</h1><p>Приватный файл для владельца сервера. Не пересылайте его друзьям. Проверьте отсутствие личных данных, лиц детей и запрещённого содержимого. Публикация разрешается отдельно для каждого снимка.</p>
      <p>После просмотра: node deploy/review-photos.mjs approve PHOTO_ID REVISION<br>Отклонить и снять запрос: node deploy/review-photos.mjs reject PHOTO_ID REVISION</p>
      <main>${rows.map(r=>`<article><h2>${escape(r.name)}</h2><img alt="Снимок для проверки" src="data:image/jpeg;base64,${r.jpeg}"><p>${escape(r.caption)}</p><p>${escape(r.capture_date)}</p><p>ID снимка</p><code>${escape(r.id)}</code><p>Версия для проверки</p><code>${escape(r.revision)}</code></article>`).join('') || '<p>Очередь пуста.</p>'}</main></html>`;
    await mkdir(runtime, { recursive: true });
    const filename=join(runtime,'pending-photos.html');
    await writeFile(filename,html,'utf8');
    console.log(`Pending photos: ${rows.length}. Private preview: ${filename}`);
  } else if (['approve','reject'].includes(action) && !extra.length
    && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id ?? '') && /^[0-9a-f]{64}$/.test(revision ?? '')) {
    const accepted=query(`select bloomverse_private.bv_photo_review_checked('${id}'::uuid,'${revision}',${action==='approve'});`);
    if(accepted==='t') console.log(`Photo ${action === 'approve' ? 'approved' : 'rejected'}.`);
    else {
      console.error('Photo changed or is no longer pending. Reload the private preview and review again.');
      process.exitCode=1;
    }
  } else {
    console.log('Usage: node deploy/review-photos.mjs list | approve PHOTO_ID REVISION | reject PHOTO_ID REVISION');
    process.exitCode=1;
  }
} catch {
  console.error('Photo review failed. Check the local Docker server. No private data were logged.');
  process.exitCode=1;
}
