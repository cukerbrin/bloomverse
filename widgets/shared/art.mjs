import { URL, fileURLToPath as path } from 'node:url';
import sharp from 'sharp';
import { mkdir } from 'node:fs/promises';
const root = new URL('../../public/greenhouse/', import.meta.url);
const out = new URL('art/', import.meta.url);
await mkdir(out, { recursive: true });
for (const id of ['fred','bella','spike','monti']) {
  await sharp(path(new URL(id + '.png', root))).resize(480, 480, {fit:'inside'}).png().toFile(path(new URL(id + '.png', out)));
  await sharp(path(new URL('room-' + id + '.png', root))).resize(800, 480, {fit:'cover'}).jpeg({quality:85}).toFile(path(new URL('room_' + id + '.jpg', out)));
}
