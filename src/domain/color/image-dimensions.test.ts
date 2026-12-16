import { describe, expect, it } from 'vitest';
import { imageDimensions } from './image-dimensions';

describe('imageDimensions', () => {
  it('decodes extended WebP (VP8X) width and height without shifting into flags', () => {
    const buffer = new ArrayBuffer(30);
    const view = new DataView(buffer);
    view.setUint32(0, 0x52494646); // RIFF
    view.setUint32(4, 22, true);
    view.setUint32(8, 0x57454250); // WEBP
    view.setUint32(12, 0x56503858); // VP8X
    view.setUint32(16, 10, true);
    // VP8X flags at bytes 20..23 (non-zero byte 23 to guard against offset shift)
    view.setUint32(20, 0x10000000, true);
    // Width minus 1 = 479 (480px) at bytes 24..26
    view.setUint8(24, 479 & 0xff);
    view.setUint16(25, 479 >> 8, true);
    // Height minus 1 = 269 (270px) at bytes 27..29
    view.setUint8(27, 269 & 0xff);
    view.setUint16(28, 269 >> 8, true);

    expect(imageDimensions(buffer)).toEqual({ width: 480, height: 270 });
  });
});
