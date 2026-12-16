import { describe, expect, it } from 'vitest';
import {
  buildStylePrompt,
  findStylePreset,
  stylePresets,
} from './style-presets';

describe('stylePresets and buildStylePrompt', () => {
  it('exposes distinct preset styles with valid img2img strength bounds', () => {
    expect(stylePresets.length).toBeGreaterThanOrEqual(5);
    for (const preset of stylePresets) {
      expect(preset.strength).toBeGreaterThan(0.3);
      expect(preset.strength).toBeLessThan(0.9);
      expect(preset.prompt.length).toBeGreaterThan(30);
    }
  });

  it('appends sanitized optional palette note cleanly and falls back safely', () => {
    expect(findStylePreset('unknown').id).toBe('cel-shading');
    const prompt = buildStylePrompt('nmm', '  armadura   azul   cobalto ');
    expect(prompt).toContain('Non-Metallic Metal');
    expect(prompt).toContain(
      'optional subtle detail adjustment requested by user: armadura azul cobalto',
    );
    expect(prompt).toContain('; Avoid: ');
  });
});
