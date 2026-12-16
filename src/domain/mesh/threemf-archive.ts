import type { MeshUnit } from './mesh-metrics';

export type ThreeMfInspection = {
  totalUncompressedBytes: number;
  detectedUnit: MeshUnit;
  nonStandardUnit?: string;
};

const MAX_DEFAULT_3MF_EXPANDED = 180 * 1024 * 1024;
const MODEL_HEADER_READ_CAP = 64 * 1024;

export function normalizeThreeMfUnit(rawUnit: string | undefined): {
  unit: MeshUnit;
  nonStandardUnit?: string;
} {
  const lower = (rawUnit ?? '').trim().toLowerCase();
  switch (lower) {
    case 'centimeter':
    case 'centimeters':
    case 'cm':
      return { unit: 'cm', nonStandardUnit: 'cm' };
    case 'meter':
    case 'meters':
    case 'm':
      return { unit: 'm', nonStandardUnit: 'm' };
    case 'inch':
    case 'inches':
    case 'in':
      return { unit: 'in', nonStandardUnit: 'in' };
    case 'micron':
    case 'microns':
    case 'micrometer':
    case 'micrometers':
      return { unit: 'micron', nonStandardUnit: 'micron' };
    case 'foot':
    case 'feet':
    case 'ft':
      return { unit: 'ft', nonStandardUnit: 'ft' };
    case 'millimeter':
    case 'millimeters':
    case 'mm':
    case '':
    default:
      return { unit: 'mm' };
  }
}

export function extractUnitFromModelXml(xmlSnippet: string): {
  unit: MeshUnit;
  nonStandardUnit?: string;
} {
  const match = /<model\b[^>]*\bunit\s*=\s*["']([^"']+)["']/i.exec(xmlSnippet);
  return normalizeThreeMfUnit(match?.[1]);
}

async function readCompressedText(
  bytes: Uint8Array,
  compressionMethod: number,
): Promise<string> {
  if (compressionMethod === 0) {
    return new TextDecoder().decode(bytes.subarray(0, MODEL_HEADER_READ_CAP));
  }
  if (compressionMethod === 8 && typeof DecompressionStream !== 'undefined') {
    const stream = new Blob([bytes.slice()])
      .stream()
      .pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    const chunks: Uint8Array[] = [];
    let collected = 0;
    try {
      while (collected < MODEL_HEADER_READ_CAP) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        collected += value.byteLength;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    const merged = new Uint8Array(Math.min(collected, MODEL_HEADER_READ_CAP));
    let offset = 0;
    for (const part of chunks) {
      const len = Math.min(part.byteLength, merged.byteLength - offset);
      if (len <= 0) break;
      merged.set(part.subarray(0, len), offset);
      offset += len;
    }
    return new TextDecoder().decode(merged);
  }
  return '';
}

/**
 * Inspects a .3mf ZIP archive via its Central Directory before ThreeMFLoader
 * inflates anything, enforcing an uncompressed-size bomb limit and detecting
 * the XML `<model unit="...">` attribute.
 */
export async function inspectThreeMfPackage(
  buffer: ArrayBuffer,
  maxExpandedBytes = MAX_DEFAULT_3MF_EXPANDED,
): Promise<ThreeMfInspection> {
  if (buffer.byteLength < 22) {
    throw new RangeError('Arquivo .3MF inválido.');
  }
  const view = new DataView(buffer);
  const searchStart = Math.max(0, buffer.byteLength - 65_557);
  let eocdOffset = -1;
  for (let i = buffer.byteLength - 22; i >= searchStart; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset < 0) {
    throw new RangeError('Arquivo .3MF sem diretório ZIP válido.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  const cdOffset = view.getUint32(eocdOffset + 16, true);
  let cursor = cdOffset;
  let totalUncompressedBytes = 0;
  let modelCandidate:
    | { localOffset: number; compressedSize: number; method: number }
    | undefined;

  for (let n = 0; n < totalEntries && cursor + 46 <= eocdOffset; n += 1) {
    if (view.getUint32(cursor, true) !== 0x02014b50) break;
    const method = view.getUint16(cursor + 10, true);
    const compressedSize = view.getUint32(cursor + 20, true);
    const uncompressedSize = view.getUint32(cursor + 24, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);

    totalUncompressedBytes += uncompressedSize;
    if (
      totalUncompressedBytes > maxExpandedBytes ||
      uncompressedSize > maxExpandedBytes
    ) {
      throw new RangeError(
        'Arquivo .3MF expande além do limite seguro de memória no navegador.',
      );
    }

    const nameBytes = new Uint8Array(
      buffer,
      cursor + 46,
      Math.min(nameLen, buffer.byteLength - (cursor + 46)),
    );
    const entryName = new TextDecoder().decode(nameBytes).toLowerCase();
    if (!modelCandidate && entryName.endsWith('.model')) {
      modelCandidate = { localOffset, compressedSize, method };
    }

    cursor += 46 + nameLen + extraLen + commentLen;
  }

  let detected: { unit: MeshUnit; nonStandardUnit?: string } = { unit: 'mm' };
  if (modelCandidate && modelCandidate.localOffset + 30 <= buffer.byteLength) {
    if (view.getUint32(modelCandidate.localOffset, true) === 0x04034b50) {
      const lNameLen = view.getUint16(modelCandidate.localOffset + 26, true);
      const lExtraLen = view.getUint16(modelCandidate.localOffset + 28, true);
      const dataStart = modelCandidate.localOffset + 30 + lNameLen + lExtraLen;
      const dataEnd = Math.min(
        buffer.byteLength,
        dataStart + Math.min(modelCandidate.compressedSize, 512 * 1024),
      );
      if (dataEnd > dataStart) {
        try {
          const snippet = await readCompressedText(
            new Uint8Array(buffer, dataStart, dataEnd - dataStart),
            modelCandidate.method,
          );
          detected = extractUnitFromModelXml(snippet);
        } catch {
          // Non-fatal fallback: keep default mm unit if XML probe fails.
        }
      }
    }
  }

  return {
    totalUncompressedBytes,
    detectedUnit: detected.unit,
    nonStandardUnit: detected.nonStandardUnit,
  };
}
