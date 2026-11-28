import { Buffer } from 'node:buffer';
import { resolve } from 'node:path';
import process from 'node:process';
import { pathToFileURL } from 'node:url';
import sharp from 'sharp';

const maxDimension = 1280;
const maxInput = 512 * 1024;
const maxOutput = 120_000;
const jpegOpen = { failOn: 'warning', limitInputPixels: maxDimension * maxDimension, sequentialRead: true };
const jpegFrames = new Set([0xc0, 0xc1, 0xc2]);

sharp.cache(false);
sharp.concurrency(1);
sharp.block({ operation: ['VipsForeignLoad'] });
sharp.unblock({ operation: ['VipsForeignLoadJpegBuffer'] });

function frameDimensions(input) {
  if (!Buffer.isBuffer(input) || input.length < 10 || input.length > maxInput || input.readUInt16BE(0) !== 0xffd8) return null;
  let offset = 2;
  while (offset + 2 < input.length && input[offset++] === 0xff) {
    while (input[offset] === 0xff) offset++;
    const marker = input[offset++];
    if (!marker || marker === 0xd8 || marker === 0xd9 || marker === 0xda || offset + 2 > input.length) return null;
    const length = input.readUInt16BE(offset);
    if (length < 2 || offset + length > input.length) return null;
    if (jpegFrames.has(marker)) {
      if (length < 8 || input[offset + 2] !== 8) return null;
      const height = input.readUInt16BE(offset + 3);
      const width = input.readUInt16BE(offset + 5);
      return width >= 1 && height >= 1 && width <= maxDimension && height <= maxDimension ? { width, height } : null;
    }
    offset += length;
  }
  return null;
}

export async function cleanOnlineJpeg(input) {
  const frame = frameDimensions(input);
  if (!frame) return null;

  try {
    const metadata = await sharp(input, jpegOpen).metadata();
    if (metadata.format !== 'jpeg' || metadata.width !== frame.width || metadata.height !== frame.height || (metadata.pages ?? 1) !== 1) return null;

    // Every output is rendered from decoded pixels. Keep the browser's orientation without copying metadata.
    for (const edge of [1280, 1024, 800, 640, 480]) {
      for (const quality of [86, 70, 54]) {
        const { data, info } = await sharp(input, jpegOpen).autoOrient()
          .resize({ width: edge, height: edge, fit: 'inside', withoutEnlargement: true })
          .jpeg({ quality }).timeout({ seconds: 3 }).toBuffer({ resolveWithObject: true });
        if (data.length <= maxOutput) return { jpeg: data.toString('base64'), width: info.width, height: info.height };
      }
    }
  } catch {
    return null;
  }
  return null;
}

if (process.send && process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  process.once('message', async (inputs) => {
    const outputs = [];
    if (Array.isArray(inputs) && inputs.length <= 30) {
      for (const input of inputs) {
        const photo = await cleanOnlineJpeg(input);
        if (!photo) break;
        outputs.push(photo);
      }
    }
    process.send(outputs, () => process.disconnect());
  });
}
