import { describe, expect, it } from 'vitest';
import { isBenchBackupEntry } from './bench-photos-store';

describe('bench-photos-store', () => {
  it('validates bench backup entries strictly', () => {
    expect(isBenchBackupEntry({ id: 'rec-1' })).toBe(true);
    expect(
      isBenchBackupEntry({
        id: 'rec-1',
        context: { piece: 'Orc', primer: 'Preto', light: 'Zenital' },
        before: 'data:image/png;base64,AAAA',
      }),
    ).toBe(true);
    expect(isBenchBackupEntry({ id: 123 })).toBe(false);
    expect(
      isBenchBackupEntry({
        id: 'rec-1',
        before: 'data:image/svg+xml;base64,AAAA',
      }),
    ).toBe(false);
    expect(
      isBenchBackupEntry({
        id: 'rec-1',
        context: { piece: 'x'.repeat(101), primer: '', light: '' },
      }),
    ).toBe(false);
  });
});
