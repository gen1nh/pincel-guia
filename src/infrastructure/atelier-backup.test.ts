import { describe, expect, it } from 'vitest';
import {
  atelierBackupMaxBytes,
  exceedsAtelierBackupLimit,
} from './atelier-backup';

describe('atelier backup size limit', () => {
  it('uses one ceiling for export and import so a generated backup restores', () => {
    // Export used to allow 128 MB while import rejected anything above
    // 32 MB: a backup produced by the app itself could not be restored.
    expect(atelierBackupMaxBytes).toBe(128 * 1024 * 1024);
    expect(exceedsAtelierBackupLimit(64 * 1024 * 1024)).toBe(false);
    expect(exceedsAtelierBackupLimit(atelierBackupMaxBytes)).toBe(false);
    expect(exceedsAtelierBackupLimit(atelierBackupMaxBytes + 1)).toBe(true);
  });
});
