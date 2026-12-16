type Dimensions = { width: number; height: number };

export function imageDimensions(buffer: ArrayBuffer): Dimensions | undefined {
  const data = new DataView(buffer);
  const length = data.byteLength;
  if (length < 4) return;

  if (
    length >= 24 &&
    data.getUint32(0) === 0x89504e47 &&
    data.getUint32(4) === 0x0d0a1a0a &&
    data.getUint32(8) === 13 &&
    data.getUint32(12) === 0x49484452
  ) {
    return { width: data.getUint32(16), height: data.getUint32(20) };
  }

  if (data.getUint16(0) === 0xffd8) {
    let offset = 2;
    while (offset + 3 < length && data.getUint8(offset++) === 0xff) {
      let marker = data.getUint8(offset++);
      while (marker === 0xff && offset < length)
        marker = data.getUint8(offset++);
      if (marker === 0xda || marker === 0xd9 || offset + 2 > length) return;
      if (marker === 1 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      const size = data.getUint16(offset);
      if (size < 2 || offset + size > length) return;
      if (
        marker >= 0xc0 &&
        marker <= 0xcf &&
        ![0xc4, 0xc8, 0xcc].includes(marker)
      ) {
        if (size < 8) return;
        return {
          width: data.getUint16(offset + 5),
          height: data.getUint16(offset + 3),
        };
      }
      offset += size;
    }
    return;
  }

  if (
    length < 25 ||
    data.getUint32(0) !== 0x52494646 ||
    data.getUint32(8) !== 0x57454250
  )
    return;
  const chunk = data.getUint32(12);
  const size = data.getUint32(16, true);
  if (size > length - 20) return;
  if (chunk === 0x56503858 && size >= 10 && length >= 30) {
    const width = data.getUint8(24) + data.getUint16(25, true) * 256;
    const height = data.getUint8(27) + data.getUint16(28, true) * 256;
    return { width: width + 1, height: height + 1 };
  }
  if (chunk === 0x5650384c && size >= 5 && data.getUint8(20) === 0x2f) {
    const packed = data.getUint32(21, true);
    return {
      width: (packed & 0x3fff) + 1,
      height: ((packed >>> 14) & 0x3fff) + 1,
    };
  }
  if (
    chunk === 0x56503820 &&
    size >= 10 &&
    data.getUint16(23) === 0x9d01 &&
    data.getUint8(25) === 0x2a
  ) {
    return {
      width: data.getUint16(26, true) & 0x3fff,
      height: data.getUint16(28, true) & 0x3fff,
    };
  }
}
