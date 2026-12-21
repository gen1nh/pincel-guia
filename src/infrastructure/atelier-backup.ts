/**
 * Single size ceiling shared by Atelier backup export and import.
 * Export and import must agree: a backup the app generates (recipes plus
 * bench photos as data URLs) always has to be restorable by the app.
 * Import additionally checks the browser storage quota before writing.
 */
export const atelierBackupMaxBytes = 128 * 1024 * 1024;

export function exceedsAtelierBackupLimit(sizeBytes: number): boolean {
  return sizeBytes > atelierBackupMaxBytes;
}

export type AtelierBackupParts = {
  recipes: unknown;
  ownedPaints: unknown;
  wishlistPaints: unknown;
  customPaints?: unknown;
  budget: unknown;
  academy: unknown;
  preferences: unknown;
};

/**
 * Assembles the v4 backup as Blob parts, consuming bench entries one at
 * a time (revisão 17/12). The previous export stringified the whole
 * backup — every photo data URL at once — and then copied that string
 * into a Blob just to measure it. Here each entry is serialized,
 * measured and appended separately, the ceiling aborts consumption
 * early, and the browser can spool the resulting Blob instead of
 * holding one giant string plus its copy. Honest limit: the format is
 * still a single JSON document, so import still parses it whole.
 */
export async function buildAtelierBackupBlob(
  parts: AtelierBackupParts,
  benchEntries: AsyncIterable<unknown>,
  maxBytes: number = atelierBackupMaxBytes,
): Promise<Blob> {
  const blobParts: string[] = [];
  let size = 0;
  const append = (text: string) => {
    size += new Blob([text]).size;
    if (size > maxBytes) throw new Error('backup-too-large');
    blobParts.push(text);
  };
  append(`{"version":4,"recipes":${JSON.stringify(parts.recipes)},"bench":[`);
  let first = true;
  for await (const entry of benchEntries) {
    append(`${first ? '' : ','}${JSON.stringify(entry)}`);
    first = false;
  }
  append(
    `],"ownedPaints":${JSON.stringify(parts.ownedPaints)},` +
      `"wishlistPaints":${JSON.stringify(parts.wishlistPaints)},` +
      (parts.customPaints === undefined
        ? ''
        : `"customPaints":${JSON.stringify(parts.customPaints)},`) +
      `"budget":${JSON.stringify(parts.budget)}` +
      // Undefined sections stay absent, as JSON.stringify would omit
      // them; the importer treats an explicit null as invalid.
      (parts.academy === undefined
        ? ''
        : `,"academy":${JSON.stringify(parts.academy)}`) +
      (parts.preferences === undefined
        ? ''
        : `,"preferences":${JSON.stringify(parts.preferences)}`) +
      '}',
  );
  return new Blob(blobParts, { type: 'application/json' });
}

/** Sections a v1-v4 backup can carry, in report order. */
export type AtelierBackupSection =
  | 'recipes'
  | 'bench'
  | 'owned'
  | 'wishlist'
  | 'custom'
  | 'budget'
  | 'academy'
  | 'preferences';

export type AtelierBackupSectionStatus = 'restored' | 'absent' | 'invalid';

export type AtelierBackupSectionReport = {
  section: AtelierBackupSection;
  status: AtelierBackupSectionStatus;
  /** Entries restored (or found invalid) in this section. */
  count: number;
};

/**
 * Validate a paint-id list from a backup. Legacy ids are paint keys
 * (JSON triples) and new ids are stable catalog ids; both are plain
 * non-empty strings, so either generation restores. Anything else is
 * reported as invalid instead of being silently dropped while the
 * import claims success.
 */
export function readBackupPaintIds(
  value: unknown,
): { ids: string[]; invalidCount: number } | undefined {
  if (!Array.isArray(value)) return undefined;
  const ids: string[] = [];
  let invalidCount = 0;
  for (const entry of value) {
    if (typeof entry === 'string' && entry.trim().length > 0) {
      if (!ids.includes(entry)) ids.push(entry);
    } else {
      invalidCount += 1;
    }
  }
  return { ids, invalidCount };
}

/** True when any present section failed validation. */
export function backupReportHasInvalid(
  report: readonly AtelierBackupSectionReport[],
): boolean {
  return report.some((entry) => entry.status === 'invalid');
}
