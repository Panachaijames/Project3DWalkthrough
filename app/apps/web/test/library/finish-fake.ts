// The Finishes tab's tests' stand-in for the browser's picture codec (happy-dom has no canvas and no createImageBitmap). A test
// file that mounts the Library page says
//   vi.mock('@/library/finishImage', async orig => (await import('./finish-fake')).withFinishFakes(await orig()));
// so prepareTexture's default codec is `fakeCodec`: it "decodes" a picture by reading the size in its header (pngOf / jpegOf
// make files with a real PNG IHDR / JPEG SOF0, which is all the mock API reads) and "encodes" a new header of the asked size,
// recording every call. `hooks` makes it fail, pad the file or lie about the size.
import type { PictureCodec } from '@/library/finishImage';

export const hooks: {
  decodeError: boolean;
  encodeError: boolean;
  /** Bytes added after the header of every encoded file. */
  extraBytes: number;
  /** The size written in the header of the next encoded files, whatever was asked (a codec that lies). */
  encodeSize: [number, number] | null;
  decoded: { width: number; height: number; type: string }[];
  encoded: { width: number; height: number; type: string; quality: number }[];
  closed: number;
} = { decodeError: false, encodeError: false, extraBytes: 0, encodeSize: null, decoded: [], encoded: [], closed: 0 };

export function resetFinishFakes(): void {
  hooks.decodeError = false;
  hooks.encodeError = false;
  hooks.extraBytes = 0;
  hooks.encodeSize = null;
  hooks.decoded.length = 0;
  hooks.encoded.length = 0;
  hooks.closed = 0;
}

/** A PNG's first 33 bytes (the signature and an IHDR chunk), then `pad` zero bytes: not a picture a browser could draw. */
export function pngOf(width: number, height: number, pad = 0): Uint8Array {
  const out = new Uint8Array(33 + pad);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  const view = new DataView(out.buffer);
  view.setUint32(8, 13);
  out.set([0x49, 0x48, 0x44, 0x52], 12);                         // IHDR
  view.setUint32(16, width);
  view.setUint32(20, height);
  out.set([8, 6, 0, 0, 0], 24);
  return out;
}

/** A JPEG's SOI, a JFIF segment and a SOF0 with the size, an end marker, then `pad` zero bytes. */
export function jpegOf(width: number, height: number, pad = 0): Uint8Array {
  const head = [0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00];
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01];
  const out = new Uint8Array(head.length + sof.length + 2 + pad);
  out.set(head, 0);
  out.set(sof, head.length);
  out.set([0xff, 0xd9], head.length + sof.length);
  return out;
}

/** The size in a file made by pngOf / jpegOf. */
export function sizeIn(bytes: Uint8Array): [number, number] {
  if (bytes[0] === 0x89) {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    return [view.getUint32(16), view.getUint32(20)];
  }
  for (let i = 2; i + 8 < bytes.length; i += 1) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0xc0) return [(bytes[i + 7]! << 8) | bytes[i + 8]!, (bytes[i + 5]! << 8) | bytes[i + 6]!];
  }
  throw new Error('no size in the header');
}

export const fakeCodec: PictureCodec = {
  async decode(bytes, mediaType) {
    if (hooks.decodeError) throw new Error('the browser could not decode it');
    const [width, height] = sizeIn(bytes);
    hooks.decoded.push({ width, height, type: mediaType });
    return {
      width,
      height,
      async encode(w, h, type, quality) {
        hooks.encoded.push({ width: w, height: h, type, quality });
        if (hooks.encodeError) throw new Error('the canvas could not encode it');
        const [hw, hh] = hooks.encodeSize ?? [w, h];
        return type === 'image/png' ? pngOf(hw, hh, hooks.extraBytes) : jpegOf(hw, hh, hooks.extraBytes);
      },
      close() { hooks.closed += 1; },
    };
  },
};

export function withFinishFakes<T extends Record<string, unknown>>(orig: T): T {
  const prepare = orig.prepareTexture as (file: Blob, codec?: PictureCodec) => Promise<unknown>;
  return { ...orig, browserCodec: fakeCodec, prepareTexture: (file: Blob, codec: PictureCodec = fakeCodec) => prepare(file, codec) };
}
