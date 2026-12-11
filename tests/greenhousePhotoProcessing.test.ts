// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { photoLimits } from '../src/features/greenhouse/greenhousePhotoLimits';
import { processGreenhousePhoto } from '../src/features/greenhouse/greenhousePhotoProcessing';

function jpegHeader(width: number, height: number) {
  const buffer = Uint8Array.from([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, 0, 0, 0, 0, 1, 1, 0x11, 0]);
  const view = new DataView(buffer.buffer);
  view.setUint16(7, height);
  view.setUint16(9, width);
  return buffer;
}

function pngHeader(width: number, height: number, chunk = 'IDAT') {
  const buffer = new Uint8Array(45);
  buffer.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  buffer.set(new TextEncoder().encode('IHDR'), 12);
  buffer.set(new TextEncoder().encode(chunk), 37);
  const view = new DataView(buffer.buffer);
  view.setUint32(8, 13);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return buffer;
}

function webpHeader(width: number, height: number) {
  const buffer = new Uint8Array(26);
  buffer.set(new TextEncoder().encode('RIFF'));
  buffer.set(new TextEncoder().encode('WEBPVP8L'), 8);
  const view = new DataView(buffer.buffer);
  view.setUint32(4, 18, true);
  view.setUint32(16, 5, true);
  buffer[20] = 0x2f;
  view.setUint32(21, (width - 1) | ((height - 1) << 14), true);
  return buffer;
}

describe('greenhouse photo preflight', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('checks actual signatures and rejects unsupported and animated images before decoding', async () => {
    const decode = vi.fn();
    vi.stubGlobal('createImageBitmap', decode);

    await expect(processGreenhousePhoto(new File(['<svg/>'], 'photo.jpeg', { type: 'image/jpeg' })))
      .resolves.toEqual({ ok: false, error: 'wrong-format' });
    await expect(processGreenhousePhoto(new File(['GIF89a'], 'photo.gif')))
      .resolves.toEqual({ ok: false, error: 'wrong-format' });
    await expect(processGreenhousePhoto(new File([pngHeader(400, 300, 'acTL')], 'animated.png')))
      .resolves.toEqual({ ok: false, error: 'wrong-format' });
    expect(decode).not.toHaveBeenCalled();
  });

  it('rejects oversized input files before reading their contents', async () => {
    const file = new File([new Uint8Array(photoLimits.inputBytes + 1)], 'photo.png');
    const read = vi.spyOn(file, 'arrayBuffer');

    await expect(processGreenhousePhoto(file)).resolves.toEqual({ ok: false, error: 'too-large' });
    expect(read).not.toHaveBeenCalled();
  });

  it('rejects large declared pixel counts across supported formats before decoding', async () => {
    const decode = vi.fn();
    vi.stubGlobal('createImageBitmap', decode);

    for (const header of [jpegHeader(8000, 8000), pngHeader(8000, 8000), webpHeader(8000, 8000)]) {
      await expect(processGreenhousePhoto(new File([header], 'photo.jpeg')))
        .resolves.toEqual({ ok: false, error: 'too-large' });
    }
    expect(decode).not.toHaveBeenCalled();
  });

  it('reports a damaged supported file and sniffs the MIME before asking the browser to decode', async () => {
    const decode = vi.fn().mockRejectedValue(new Error('Bad image'));
    vi.stubGlobal('createImageBitmap', decode);

    await expect(processGreenhousePhoto(new File([Uint8Array.of(0xff, 0xd8, 0xff)], 'truncated.jpg')))
      .resolves.toEqual({ ok: false, error: 'decode-failed' });
    expect(decode).not.toHaveBeenCalled();

    await expect(processGreenhousePhoto(new File([pngHeader(400, 300)], 'photo.jpg', { type: 'image/jpeg' })))
      .resolves.toEqual({ ok: false, error: 'decode-failed' });
    expect(decode).toHaveBeenCalledOnce();
    expect(decode.mock.calls[0][0]).toHaveProperty('type', 'image/png');
    expect(decode.mock.calls[0][1]).toEqual({ imageOrientation: 'from-image' });
  });
});
