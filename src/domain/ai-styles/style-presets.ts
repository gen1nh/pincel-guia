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

export const stylePresets: readonly StylePreset[] = [
  {
    id: 'cel-shading',
    label: 'Cel Shading / Anime',
    subtitle: 'Cores fiéis em blocos e traço fino',
    description:
      'Preserva as cores e traços originais da peça e transforma sombras suaves em blocos limpos no estilo anime.',
    image: '/artwork/academia/trilhas/cel.webp',
    swatches: ['#2b2e4a', '#e86a44', '#f7d08a'],
    prompt:
      'Strictly preserve the exact miniature character, face, eyes, anatomy, hair, sculpted linework, pose, camera angle and every existing base color hue and placement from the reference photo (do NOT recolor hair, skin or outfit unless explicitly requested); apply ONLY matte hand-painted anime cel shading over those exact original colors with clean stepped shadow planes and subtle delicate dark recess lining over a clean dark studio background',
    negativePrompt:
      'recolored areas, invented colors, changed hair or skin color, deformed face or eyes, blurry, thick heavy black outlines, washed out colors, watermark, text',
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
    prompt:
      'Strictly preserve the exact miniature character, face, eyes, sculpted details, pose, camera angle and original base color hues from the reference photo (do NOT replace the original outfit or skin colors); apply ONLY grimdark oil-wash shading over the existing colors with deep recess contrast, subtle weathering specks and atmospheric shadow over a clean dark studio background',
    negativePrompt:
      'changed base color scheme, changed face or pose, bright neon, cartoon cel shading, watermark, text',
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
    prompt:
      'Strictly preserve the exact miniature character, face, eyes, sculpted geometry, pose, camera angle and existing base color regions from the reference photo; apply ONLY crisp Non-Metallic Metal NMM specular highlights and smooth matte light-to-shadow transitions respecting the exact original color palette over a clean dark studio background',
    negativePrompt:
      'recolored clothes or armor, changed face or pose, grainy photo, blurry highlights, watermark, text',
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
    prompt:
      'Strictly preserve the exact miniature character, face, eyes, sculpted details, pose, camera angle and original base colors from the reference photo; add ONLY subtle directional Object Source Lighting OSL rim reflections on one side and deeper cool ambient shadow on the opposite side while keeping true base hues intact over a clean dark studio background',
    negativePrompt:
      'washed out whole figure in orange, changed base colors, changed face or pose, flat even lighting, watermark, text',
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
    prompt:
      'Strictly preserve the exact miniature character, face, eyes, sculpted texture, pose, camera angle and original color placement from the reference photo; apply ONLY zenithal slapchop drybrushed edge highlights and translucent glaze shadows over those exact original hues over a clean dark studio background',
    negativePrompt:
      'grayscale monotone figure, erased colors, changed pose or face, muddy low contrast, watermark, text',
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
    prompt:
      'Strictly preserve the exact miniature character, face, eyes, sculpted geometry, pose, camera angle and every original color hue from the reference photo; render ONLY an ultra-clean matte studio vinyl paint finish with soft diffused lighting and smooth shading transitions over those exact original colors over a clean dark studio background',
    negativePrompt:
      'recolored zones, gritty dirt, harsh thick black lines, changed face or pose, watermark, text',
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

export function findStylePreset(id: string): StylePreset {
  return stylePresets.find((item) => item.id === id) ?? stylePresets[0]!;
}

export function buildStylePrompt(presetId: string, note = '') {
  const preset = findStylePreset(presetId);
  const cleanNote = note.trim().replace(/\s+/g, ' ').slice(0, 140);
  if (!cleanNote) return preset.prompt;
  return `${preset.prompt}, palette preference: ${cleanNote}`;
}
