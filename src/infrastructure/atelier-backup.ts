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
