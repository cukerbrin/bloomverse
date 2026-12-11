import { photoLimits } from './greenhousePhotoLimits';

export const GREENHOUSE_PHOTO_INPUT_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';

type Dimensions = { width: number; height: number };
type PhotoMime = 'image/jpeg' | 'image/png' | 'image/webp';
type ProcessingResult =
  | { ok: true; image: Dimensions & { jpeg: string } }
  | { ok: false; error: 'too-large' | 'wrong-format' | 'decode-failed' | 'compression-failed' };
type DecodedImage = Dimensions & { source: CanvasImageSource; release: () => void };

const maxInputPixels = 40_000_000;
const maxInputDimension = 12_000;
const jpegFrameMarkers = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);

function readJpegDimensions(view: DataView): Dimensions | null {
  let offset = 2;
  while (offset < view.byteLength && view.getUint8(offset++) === 0xff) {
    while (offset < view.byteLength && view.getUint8(offset) === 0xff) offset++;
    if (offset === view.byteLength) return null;
    const marker = view.getUint8(offset++);
    if (marker === 0x01) continue;
    if (marker === 0x00 || marker === 0xd8 || marker === 0xd9 || marker === 0xda || offset + 2 > view.byteLength) return null;

    const length = view.getUint16(offset);
    if (length < 2 || offset + length > view.byteLength) return null;
    if (jpegFrameMarkers.has(marker)) {
      if (length < 8) return null;
      return { width: view.getUint16(offset + 5), height: view.getUint16(offset + 3) };
    }
    offset += length;
  }
  return null;
}

function readPngDimensions(view: DataView): Dimensions | 'animated' | null {
  if (view.byteLength < 33 || view.getUint32(8) !== 13 || view.getUint32(12) !== 0x49484452 /* IHDR */) return null;

  for (let offset = 33; offset + 12 <= view.byteLength;) {
    const length = view.getUint32(offset);
    const type = view.getUint32(offset + 4);
    const end = offset + 12 + length;
    if (end > view.byteLength) return null;
    if (type === 0x6163544c /* acTL */) return 'animated';
    if (type === 0x49444154 /* IDAT */) {
      return { width: view.getUint32(16), height: view.getUint32(20) };
    }
    offset = end;
  }
  return null;
}

function uint24LE(view: DataView, offset: number): number {
  return view.getUint16(offset, true) + view.getUint8(offset + 2) * 65536;
}

function readWebpDimensions(view: DataView): Dimensions | 'animated' | null {
  const riffEnd = view.getUint32(4, true) + 8;
  if (riffEnd > view.byteLength) return null;
  let canvas: Dimensions | undefined;
  let image: Dimensions | undefined;

  for (let offset = 12; offset < riffEnd;) {
    const payload = offset + 8;
    if (payload > riffEnd) return null;
    const type = view.getUint32(offset);
    const length = view.getUint32(offset + 4, true);
    offset = payload + length + (length % 2);
    if (offset > riffEnd) return null;

    if (type === 0x56503858 /* VP8X */) {
      if (length !== 10 || canvas) return null;
      if (view.getUint8(payload) & 0x02) return 'animated';
      canvas = { width: 1 + uint24LE(view, payload + 4), height: 1 + uint24LE(view, payload + 7) };
    } else if (type === 0x414e494d /* ANIM */ || type === 0x414e4d46 /* ANMF */) {
      return 'animated';
    } else if (type === 0x5650384c /* VP8L */) {
      if (length < 5 || image || view.getUint8(payload) !== 0x2f) return null;
      const size = view.getUint32(payload + 1, true);
      image = { width: 1 + (size & 0x3fff), height: 1 + ((size >>> 14) & 0x3fff) };
    } else if (type === 0x56503820 /* VP8 */) {
      if (length < 10 || image || uint24LE(view, payload + 3) !== 0x2a019d) return null;
      image = { width: view.getUint16(payload + 6, true) & 0x3fff, height: view.getUint16(payload + 8, true) & 0x3fff };
    }
  }

  if (canvas && (!image || canvas.width !== image.width || canvas.height !== image.height)) return null;
  return image ?? null;
}

async function inspectPhoto(file: File): Promise<{ mime: PhotoMime; dimensions: Dimensions | 'animated' | null } | null> {
  const view = new DataView(await file.arrayBuffer());
  if (view.byteLength >= 2 && view.getUint16(0) === 0xffd8) {
    return { mime: 'image/jpeg', dimensions: readJpegDimensions(view) };
  }
  if (view.byteLength >= 8 && view.getUint32(0) === 0x89504e47 && view.getUint32(4) === 0x0d0a1a0a) {
    return { mime: 'image/png', dimensions: readPngDimensions(view) };
  }
  if (view.byteLength >= 12 && view.getUint32(0) === 0x52494646 /* RIFF */ && view.getUint32(8) === 0x57454250 /* WEBP */) {
    return { mime: 'image/webp', dimensions: readWebpDimensions(view) };
  }
  return null;
}

function tooManyPixels({ width, height }: Dimensions): boolean {
  return width > maxInputDimension || height > maxInputDimension || width * height > maxInputPixels;
}

async function decodePhoto(blob: Blob): Promise<DecodedImage> {
  if (typeof createImageBitmap === 'function') {
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
    return { width: bitmap.width, height: bitmap.height, source: bitmap, release: () => bitmap.close() };
  }

  const url = URL.createObjectURL(blob);
  const image = new Image();
  const release = () => {
    image.removeAttribute('src');
    URL.revokeObjectURL(url);
  };
  try {
    await new Promise<void>((resolve, reject) => {
      image.onload = () => resolve();
      image.onerror = () => reject(new Error('Image decode failed'));
      image.src = url;
    });
    return { width: image.naturalWidth, height: image.naturalHeight, source: image, release };
  } catch (error) {
    release();
    throw error;
  }
}

function readDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') resolve(reader.result);
      else reject(new Error('Image encoding failed'));
    };
    reader.onerror = reader.onabort = () => reject(new Error('Image encoding failed'));
    reader.readAsDataURL(blob);
  });
}

async function compressPhoto(image: DecodedImage): Promise<ProcessingResult> {
  const canvas = document.createElement('canvas');
  try {
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) return { ok: false, error: 'compression-failed' };
    const originalLongSide = Math.max(image.width, image.height);
    const scale = Math.min(1, photoLimits.maxDimension / originalLongSide);

    // Prefer detail at the largest size before reducing the dimensions further.
    for (const reduction of [1, 0.8, 0.65, 0.5]) {
      const width = Math.max(1, Math.round(image.width * scale * reduction));
      const height = Math.max(1, Math.round(image.height * scale * reduction));
      canvas.width = width;
      canvas.height = height;
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, width, height);
      context.imageSmoothingQuality = 'high';
      context.drawImage(image.source, 0, 0, width, height);

      for (const quality of [0.88, 0.72, 0.56]) {
        const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
        if (!blob || blob.type !== 'image/jpeg') return { ok: false, error: 'compression-failed' };
        if (blob.size <= photoLimits.jpegBytes) {
          return { ok: true, image: { jpeg: await readDataUrl(blob), width, height } };
        }
      }
    }
    return { ok: false, error: 'compression-failed' };
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function processGreenhousePhoto(file: File): Promise<ProcessingResult> {
  if (file.size > photoLimits.inputBytes) return { ok: false, error: 'too-large' };

  let image: DecodedImage;
  try {
    const header = await inspectPhoto(file);
    if (!header || header.dimensions === 'animated') return { ok: false, error: 'wrong-format' };
    if (!header.dimensions || !header.dimensions.width || !header.dimensions.height) return { ok: false, error: 'decode-failed' };
    if (tooManyPixels(header.dimensions)) return { ok: false, error: 'too-large' };
    image = await decodePhoto(file.slice(0, file.size, header.mime));
  } catch {
    return { ok: false, error: 'decode-failed' };
  }

  try {
    if (!image.width || !image.height) return { ok: false, error: 'decode-failed' };
    if (tooManyPixels(image)) return { ok: false, error: 'too-large' };
    return await compressPhoto(image);
  } catch {
    return { ok: false, error: 'compression-failed' };
  } finally {
    image.release();
  }
}
