// A finish's picture (docs/fv/FV-DESIGN.md FV-3.1, FV-3.8; work order M3d): a JPEG or PNG of at most 2 MiB is read, drawn on a
// canvas at no more than 1,024 px on its long side and encoded again (a JPEG stays a JPEG at quality 0.85, a PNG a PNG), so
// what is uploaded is always a small, clean file whose real size in pixels is the one the API reads from its header. The
// decode and the canvas are injectable (`PictureCodec`): happy-dom has no canvas, so the tests pass a fake. No React, no DOM
// at import time (the browser codec touches the DOM only when it runs).
import type { LibraryTexture } from '@/api/generated/types.gen';

export type TextureType = LibraryTexture['mediaType'];

/** The API's limits (library/finishes.py): the stored file, its long side in pixels, the real size in metres. */
export const TEXTURE_MAX_BYTES = 2 * 1024 * 1024;
export const TEXTURE_MAX_PX = 1024;
export const TEXTURE_METRES_MIN = 0.01;
export const TEXTURE_METRES_MAX = 100;
export const JPEG_QUALITY = 0.85;

/** What staff see when the picture is not taken (each one plain sentence). */
export const TEXTURE_TOO_LARGE_TEXT = 'The picture is larger than 2 MiB: choose a smaller one.';
export const TEXTURE_KIND_TEXT = 'Choose a JPEG or a PNG picture.';
export const TEXTURE_UNREADABLE_TEXT = 'The picture could not be read: it may be damaged.';
export const TEXTURE_ENCODE_TEXT = 'The picture could not be made smaller in this browser.';
export const TEXTURE_STILL_LARGE_TEXT = 'The picture is still larger than 2 MiB after it was made smaller: choose a JPEG, or a smaller picture.';

/** A picture decoded and ready to be drawn again at another size. */
export interface DecodedPicture {
  /** Its pixels. */
  width: number;
  height: number;
  /** Draws it at `width` x `height` pixels and encodes it as `mediaType` (`quality` 0 - 1 for a JPEG). */
  encode(width: number, height: number, mediaType: TextureType, quality: number): Promise<Uint8Array>;
  /** Lets the decoded pixels go. */
  close(): void;
}

/** The two things only a browser can do. */
export interface PictureCodec {
  /** Decodes a JPEG or PNG (rejects when the bytes are not a picture the browser can read). */
  decode(bytes: Uint8Array, mediaType: TextureType): Promise<DecodedPicture>;
}

/** The picture as it will be uploaded. */
export interface FinishPicture {
  bytes: Uint8Array;
  sha1: string;
  mediaType: TextureType;
  /** The re-encoded file's pixels (at most 1,024 on the long side). */
  width: number;
  height: number;
}

/** The picture is not taken; `message` is the sentence to show. */
export class TextureRefused extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TextureRefused';
  }
}

/** JPEG (FF D8 FF) or PNG (89 50 4E 47 0D 0A 1A 0A) by the first bytes; null for anything else (the file's own type is not trusted). */
export function sniffTexture(bytes: Uint8Array): TextureType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= 8 && png.every((b, i) => bytes[i] === b)) return 'image/png';
  return null;
}

/** The size after the long side is brought to at most `max` pixels (the picture keeps its shape; each side at least 1). */
export function fittedSize(width: number, height: number, max: number = TEXTURE_MAX_PX): { width: number; height: number } {
  const long = Math.max(width, height);
  if (long <= max) return { width, height };
  const scale = max / long;
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

export async function sha1Of(bytes: Uint8Array): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-1', bytes as Uint8Array<ArrayBuffer>);
  return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

/**
 * Reads the chosen file, draws it at no more than 1,024 px and encodes it again; throws TextureRefused with the sentence to
 * show when the file is over 2 MiB (refused without being read), is neither a JPEG nor a PNG (by its first bytes), cannot be
 * decoded, or is still over 2 MiB after the re-encode (a big PNG).
 */
export async function prepareTexture(file: Blob, codec: PictureCodec = browserCodec): Promise<FinishPicture> {
  if (file.size > TEXTURE_MAX_BYTES) throw new TextureRefused(TEXTURE_TOO_LARGE_TEXT);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mediaType = sniffTexture(bytes);
  if (!mediaType) throw new TextureRefused(TEXTURE_KIND_TEXT);
  let picture: DecodedPicture;
  try {
    picture = await codec.decode(bytes, mediaType);
  } catch {
    throw new TextureRefused(TEXTURE_UNREADABLE_TEXT);
  }
  try {
    if (!(picture.width >= 1) || !(picture.height >= 1)) throw new TextureRefused(TEXTURE_UNREADABLE_TEXT);
    const size = fittedSize(picture.width, picture.height);
    let out: Uint8Array;
    try {
      out = await picture.encode(size.width, size.height, mediaType, JPEG_QUALITY);
    } catch {
      throw new TextureRefused(TEXTURE_ENCODE_TEXT);
    }
    if (out.length > TEXTURE_MAX_BYTES) throw new TextureRefused(TEXTURE_STILL_LARGE_TEXT);
    return { bytes: out, sha1: await sha1Of(out), mediaType, width: size.width, height: size.height };
  } finally {
    picture.close();
  }
}

/** The browser's own codec: createImageBitmap to decode (it applies the file's orientation), a canvas to draw and encode. */
export const browserCodec: PictureCodec = {
  async decode(bytes, mediaType) {
    const bitmap = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mediaType }));
    return {
      width: bitmap.width,
      height: bitmap.height,
      async encode(width, height, type, quality) {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const context = canvas.getContext('2d');
        if (!context) throw new Error('no 2d canvas');
        context.imageSmoothingEnabled = true;
        context.imageSmoothingQuality = 'high';
        context.drawImage(bitmap, 0, 0, width, height);
        const blob = await new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));
        if (!blob || blob.type !== type) throw new Error('the canvas did not encode the picture');
        return new Uint8Array(await blob.arrayBuffer());
      },
      close() { bitmap.close(); },
    };
  },
};

/** The real size to start from: 0.6 m wide, the height in the picture's own shape (0.6 x 0.6 for a square picture). */
export function defaultMetres(pixelWidth: number, pixelHeight: number): { width: number; height: number } {
  const height = pixelWidth > 0 ? Math.round((0.6 * pixelHeight / pixelWidth) * 100) / 100 : 0.6;
  return { width: 0.6, height: Math.min(TEXTURE_METRES_MAX, Math.max(TEXTURE_METRES_MIN, height)) };
}
