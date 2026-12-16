import stylePrompts from './style-prompts.json';

export type LocalStyleEffect = {
  bands: number;
  inkStrength: number;
  saturation: number;
  contrast: number;
  warmth: number;
  brightness: number;
};

export type StylePreset = {
  id:
    | 'cel-shading'
    | 'grimdark'
    | 'nmm'
    | 'osl'
    | 'slapchop'
    | 'toy-pastel';
  label: string;
  subtitle: string;
  description: string;
  image: string;
  swatches: readonly [string, string, string];
  prompt: string;
  negativePrompt: string;
  strength: number;
  localEffect: LocalStyleEffect;
};

const presetUi: readonly Omit<StylePreset, 'prompt' | 'negativePrompt'>[] = [
  {
    id: 'cel-shading',
    label: 'Cel Shading / Anime',
    subtitle: 'Cores fiéis em blocos e traço fino',
    description:
      'Preserva as cores e traços originais da peça e transforma sombras suaves em blocos limpos no estilo anime.',
    image: '/artwork/academia/trilhas/cel.webp',
    swatches: ['#2b2e4a', '#e86a44', '#f7d08a'],
    strength: 0.44,
    localEffect: {
      bands: 5,
      inkStrength: 0.26,
      saturation: 1.38,
      contrast: 1.18,
      warmth: 0.08,
      brightness: 1.04,
    },
  },
  {
    id: 'grimdark',
    label: 'Grimdark / Envelhecido',
    subtitle: 'Sombra profunda, óleos e desgaste',
    description:
      'Mantém a paleta original da miniatura com envelhecimento realista, óleos escuros nos recessos e batidas nas quinas.',
    image: '/artwork/home-hero-480.webp',
    swatches: ['#26211e', '#6f5b48', '#b89f82'],
    strength: 0.46,
    localEffect: {
      bands: 7,
      inkStrength: 0.35,
      saturation: 0.62,
      contrast: 1.34,
      warmth: 0.24,
      brightness: 0.9,
    },
  },
  {
    id: 'nmm',
    label: 'Metal Não Metálico (NMM)',
    subtitle: 'Reflexos pintados sobre a paleta atual',
    description:
      'Realça os volumes e cores existentes da peça com brilhos direcionais e contrastes de luz pintados sem tinta metálica.',
    image: '/artwork/academia/trilhas/realismo.webp',
    swatches: ['#202632', '#70829c', '#eef3f9'],
    strength: 0.45,
    localEffect: {
      bands: 6,
      inkStrength: 0.2,
      saturation: 0.9,
      contrast: 1.48,
      warmth: -0.14,
      brightness: 1.0,
    },
  },
  {
    id: 'osl',
    label: 'Luz Dramática / OSL',
    subtitle: 'Brilho lateral preservando a base',
    description:
      'Mantém as cores originais da peça e adiciona uma luz lateral direcionada banhando apenas um lado contra sombras frias.',
    image: '/artwork/academia/etapas/luzes.webp',
    swatches: ['#1d283a', '#d96b27', '#ffd18c'],
    strength: 0.48,
    localEffect: {
      bands: 8,
      inkStrength: 0.12,
      saturation: 1.25,
      contrast: 1.3,
      warmth: 0.42,
      brightness: 0.96,
    },
  },
  {
    id: 'slapchop',
    label: 'Zenital / Slapchop',
    subtitle: 'Arestas marcadas sobre as cores da peça',
    description:
      'Destaca todas as quinas com pincel seco e aprofunda os recessos mantendo os tons principais da referência.',
    image: '/artwork/academia/etapas/sombras.webp',
    swatches: ['#1c1c21', '#7d828c', '#f2f2f5'],
    strength: 0.44,
    localEffect: {
      bands: 5,
      inkStrength: 0.45,
      saturation: 1.08,
      contrast: 1.42,
      warmth: -0.04,
      brightness: 1.02,
    },
  },
  {
    id: 'toy-pastel',
    label: 'Estúdio / Toy Art Fosco',
    subtitle: 'Acabamento fosco limpo nas cores atuais',
    description:
      'Suaviza transições com aparência de estatueta fosca de estúdio mantendo exatamente os tons e detalhes da foto.',
    image: '/artwork/academia/trilhas/efeitos.webp',
    swatches: ['#36323e', '#9b8ec2', '#f3e9e4'],
    strength: 0.42,
    localEffect: {
      bands: 12,
      inkStrength: 0,
      saturation: 1.28,
      contrast: 1.08,
      warmth: 0.06,
      brightness: 1.1,
    },
  },
];

/**
 * Prompt text lives only in `style-prompts.json`, shared with the
 * Cloudflare Worker, so the prompt shown/copied in the UI is byte-for-byte
 * the one the Worker sends to the model.
 */
export const stylePresets: readonly StylePreset[] = presetUi.map((preset) => ({
  ...preset,
  prompt: stylePrompts.presets[preset.id].prompt,
  negativePrompt: stylePrompts.presets[preset.id].negativePrompt,
}));

export function findStylePreset(id: string): StylePreset {
  return stylePresets.find((item) => item.id === id) ?? stylePresets[0]!;
}

export function buildStylePrompt(presetId: string, note = '') {
  const preset = findStylePreset(presetId);
  // The FLUX.2 multipart call has no separate negative_prompt field in
  // this Worker, so the negative prompt travels inside the prompt text —
  // identical construction in cloudflare/ai-style-worker/worker.js.
  const base = `${preset.prompt}; Avoid: ${preset.negativePrompt}`;
  const cleanNote = note
    .replace(/[^a-zA-Z0-9À-ÿ ,.-]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  if (!cleanNote) return base;
  return base + stylePrompts.noteSuffix + cleanNote;
}
