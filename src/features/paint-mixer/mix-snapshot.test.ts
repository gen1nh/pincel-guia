import { describe, expect, it } from 'vitest';
import {
  defaultMixPaints,
  defaultMixSnapshot,
  mixSnapshot,
} from './mix-snapshot';

describe('mix snapshot baseline', () => {
  it('reset baseline equals the snapshot of the clean default mix', () => {
    // resetMix sets the baseline to defaultMixSnapshot(); the persist
    // effect compares it with the live snapshot. They must match exactly,
    // otherwise the clean default mix is re-saved as a draft and a reload
    // "restores" what the user just cleared.
    const live = mixSnapshot(
      defaultMixPaints.map((paint) => ({ ...paint })),
      { application: 'color' },
      0,
      undefined,
    );
    expect(defaultMixSnapshot()).toBe(live);
  });

  it('differs from a restored draft snapshot', () => {
    const restored = mixSnapshot(
      [
        {
          id: 1,
          name: 'Azul',
          brand: 'Personalizada',
          hex: '#2244aa',
          drops: 3,
        },
      ],
      { application: 'brush' },
      2,
      undefined,
    );
    expect(defaultMixSnapshot()).not.toBe(restored);
  });
});
