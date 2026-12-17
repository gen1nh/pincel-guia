export type SkillBranchId =
  | 'trunk'
  | 'cel'
  | 'nmm'
  | 'grimdark'
  | 'airbrush';

export type SkillToolTarget = 'lab' | 'colors' | 'ai' | 'cel';

export type SkillVideoRef = {
  id: string;
  title: string;
  creator: string;
  language: 'pt-BR' | 'en';
};

export type SkillPdfRef = {
  title: string;
  url: string;
};

export type SkillNodeSpec = {
  id: string;
  branch: SkillBranchId;
  tier: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  parentIds: readonly string[];
  accent: string;
  lessonPath: string;
  toolTarget?: SkillToolTarget;
  video: SkillVideoRef;
  pdf?: SkillPdfRef;
  colors?: readonly string[];
  checkpoints: readonly string[];
  checkpointIds: readonly [string, string, string];
};

export const skillBranchOrder: readonly SkillBranchId[] = [
  'trunk',
  'cel',
  'nmm',
  'grimdark',
  'airbrush',
];

const pdfPrimer: SkillPdfRef = {
  title: 'Warhammer Alliance Leaders’ Guide (PDF)',
  url: 'https://warhammer-alliance.com/wp-content/uploads/sites/16/2024/09/ENG_Warhammer_Alliance_Leaders_Guide_2024.pdf',
};

const pdfBrush: SkillPdfRef = {
  title: 'Manual de pincéis Condor (PDF)',
  url: 'https://www.condor.ind.br/files/large/00b48d10fd516a1',
};

const pdfLexicon: SkillPdfRef = {
  title: 'Painting Techniques Lexicon (PDF)',
  url: 'https://assets.warhammer-community.com/eng_hobby-hangout-zc9pb6pzsz-4nwupcj1la.pdf',
};

const pdfIwata: SkillPdfRef = {
  title: 'Guia de limpeza Iwata (PDF)',
  url: 'https://www.iwata-airbrush.com/manuals/iwata_airbrush_cleaning_guide.pdf',
};

const pdfWimpel: SkillPdfRef = {
  title: 'Manual aerógrafo Wimpel MP-1003 (PDF)',
  url: 'https://www.wimpel.com.br/pdf/mp1003.pdf',
};

export const skillTrunkNodes: readonly SkillNodeSpec[] = [
  {
    id: 'preparo',
    branch: 'trunk',
    tier: 0,
    parentIds: [],
    accent: '#9e9b95',
    lessonPath: '/academia/cursos/fundamentos/prep',
    toolTarget: 'lab',
    video: {
      id: 'OvpjKfada40',
      title: 'Como preparar suas miniaturas plásticas (+Primer Spray)',
      creator: 'Pintando Miniaturas',
      language: 'pt-BR',
    },
    pdf: pdfPrimer,
    colors: ['#1a1a1d', '#7b7f87', '#f0eee9'],
    checkpoints: [
      'Lavar resina ou PVC com detergente neutro antes de iniciar',
      'Remover linhas de molde e marcas de suporte com lixa fina (#600–#1000)',
      'Aplicar 2 passadas leves de primer mantendo os detalhes nítidos',
    ],
    checkpointIds: ['wash-resin', 'sand-mold-lines', 'two-light-primer-coats'],
  },
  {
    id: 'pincel-diluicao',
    branch: 'trunk',
    tier: 1,
    parentIds: ['preparo'],
    accent: '#7295da',
    lessonPath: '/academia/cursos/fundamentos/brush-control',
    toolTarget: 'lab',
    video: {
      id: 'Gcqhhwq6nHc',
      title: 'Better Brush Control: Wetness, Thickness & Texture',
      creator: 'Dana Howl',
      language: 'en',
    },
    pdf: pdfBrush,
    colors: ['#2b4c7e', '#b82d32', '#f3efe6'],
    checkpoints: [
      'Apoiar os punhos na mesa para estabilizar a ponta do pincel',
      'Diluir a tinta acrílica até textura de leite sem empastar',
      'Descarregar o excesso de umidade em papel antes de tocar a peça',
    ],
    checkpointIds: ['brace-wrists', 'milk-consistency-thinning', 'wick-excess-moisture'],
  },
  {
    id: 'camadas-wash',
    branch: 'trunk',
    tier: 2,
    parentIds: ['pincel-diluicao'],
    accent: '#d4933b',
    lessonPath: '/academia/cursos/fundamentos/wash',
    toolTarget: 'colors',
    video: {
      id: 'mADYQQOH9a8',
      title: 'How To Use Washes & Shades: A Step-By-Step Guide',
      creator: 'Brushstroke Painting Guides',
      language: 'en',
    },
    colors: ['#3a2518', '#9e5325', '#d99b52'],
    checkpoints: [
      'Cobrir cada área com 2 demãos finas e uniformes de cor-base',
      'Direcionar o wash somente para vincos e reentrâncias',
      'Suggar poças em áreas planas com pincel limpo antes de secar',
    ],
    checkpointIds: ['two-thin-base-coats', 'direct-wash-recesses', 'wick-flat-pooling'],
  },
  {
    id: 'luz-arestas',
    branch: 'trunk',
    tier: 3,
    parentIds: ['camadas-wash'],
    accent: '#ff6b4a',
    lessonPath: '/academia/cursos/fundamentos/drybrush',
    toolTarget: 'cel',
    video: {
      id: 'kxuY2NXeI2M',
      title: 'Drybrushing: A Complete Guide',
      creator: 'Artis Opus',
      language: 'en',
    },
    pdf: pdfLexicon,
    colors: ['#20242b', '#6d7785', '#dfe4ea'],
    checkpoints: [
      'Testar luzes e 5 tons no módulo Pintura 2D & 3D antes de pintar',
      'Fazer drybrush suave nas texturas altas com pincel quase seco',
      'Marcar quinas expostas à luz com a lateral da ponta do pincel',
    ],
    checkpointIds: ['preview-five-tones', 'soft-drybrush-textures', 'edge-highlight-angles'],
  },
];

export const skillBranchNodes: Record<
  Exclude<SkillBranchId, 'trunk'>,
  readonly SkillNodeSpec[]
> = {
  cel: [
    {
      id: 'cel-blocos',
      branch: 'cel',
      tier: 4,
      parentIds: ['luz-arestas'],
      accent: '#ff6b4a',
      lessonPath: '/academia/cursos/cel/color-blocking',
      toolTarget: 'cel',
      video: {
        id: 'G3rfgSaheGA',
        title: 'Comic Style Miniature Painting - Borderlands Style Minis',
        creator: 'Epic Duck Studios',
        language: 'en',
      },
      colors: ['#8c3816', '#d46b26', '#f3a45e'],
      checkpoints: [
        'Definir uma direção única de luz antes de bloquear as cores',
        'Separar sombra fria e cor-base saturada sem degradê no meio',
        'Preencher todos os planos principais com acabamento liso',
      ],
      checkpointIds: ['single-light-direction', 'hard-shadow-separation', 'smooth-flat-planes'],
    },
    {
      id: 'cel-cinco-tons',
      branch: 'cel',
      tier: 5,
      parentIds: ['cel-blocos'],
      accent: '#f7a541',
      lessonPath: '/academia/cursos/cel/values',
      toolTarget: 'cel',
      video: {
        id: 'CgOZihDQZeU',
        title: 'Guia básico de LUZ e SOMBRA para pintura de miniaturas',
        creator: 'Pintando Miniaturas',
        language: 'pt-BR',
      },
      colors: ['#2f1b30', '#963b42', '#ff875e', '#fff0de'],
      checkpoints: [
        'Gerar a escala de 5 tons em Pintura 2D & 3D para cada zona da peça',
        'Conferir a leitura de valores em P&B (modo P&B no Pintura 2D & 3D)',
        'Salvar a tríade principal no Meu ateliê para repetir com precisão',
      ],
      checkpointIds: ['generate-five-tone-scale', 'verify-bw-values-3d', 'save-triad-atelier'],
    },
    {
      id: 'cel-lineart',
      branch: 'cel',
      tier: 6,
      parentIds: ['cel-cinco-tons'],
      accent: '#e85d75',
      lessonPath: '/academia/cursos/cel/lines',
      toolTarget: 'ai',
      video: {
        id: 'D0RQLzNgKrc',
        title: 'Como pintar estilo Anime (Cell Shading)',
        creator: 'Pintando Miniaturas',
        language: 'pt-BR',
      },
      colors: ['#16161a', '#d94862', '#fde3c8'],
      checkpoints: [
        'Traçar linhas escuras finas apenas onde planos e tecidos se separam',
        'Adicionar pequenas hachuras gráficas nas sombras de manga ou capa',
        'Finalizar com 2 demãos de verniz 100% fosco para anular reflexo real',
      ],
      checkpointIds: ['thin-separation-lines', 'graphic-shadow-hatching', 'dead-matte-varnish-seal'],
    },
  ],
  nmm: [
    {
      id: 'nmm-zenital',
      branch: 'nmm',
      tier: 4,
      parentIds: ['luz-arestas'],
      accent: '#7295da',
      lessonPath: '/academia/cursos/efeitos/zenithal',
      toolTarget: 'ai',
      video: {
        id: '6PgGh6MxPSg',
        title: 'Dica da Forja - Por que usar o Zenital',
        creator: 'FORJA PINTADA',
        language: 'pt-BR',
      },
      colors: ['#14161a', '#7c8491', '#f5f6f8'],
      checkpoints: [
        'Fotografar a peça com luz forte de topo após o primer escuro',
        'Aplicar pré-iluminação cinza a 45° e branco puro somente de cima',
        'Marcar no Pintura 2D & 3D ou Estúdio IA onde nascem os brilhos principais',
      ],
      checkpointIds: ['top-light-reference-photo', 'zenithal-45-and-90', 'mark-primary-glints'],
    },
    {
      id: 'nmm-glaze',
      branch: 'nmm',
      tier: 5,
      parentIds: ['nmm-zenital'],
      accent: '#91b4f2',
      lessonPath: '/academia/cursos/realismo/glaze',
      toolTarget: 'lab',
      video: {
        id: 'rEcDL8mLZzo',
        title: 'Ultimate Guide to Glazing - HC 391',
        creator: 'Vince Venturella',
        language: 'en',
      },
      pdf: pdfLexicon,
      colors: ['#2b4059', '#5a82ad', '#b7d0ea'],
      checkpoints: [
        'Preparar uma escala intermediária entre sombra e luz em Misturar tintas',
        'Diluir em glaze quase translúcido (~1:3) e secar bem no papel',
        'Unir degraus de camada pintando na direção do brilho final',
      ],
      checkpointIds: ['mix-intermediate-scale', 'translucent-glaze-ratio', 'pull-toward-highlight'],
    },
    {
      id: 'nmm-aco-ouro',
      branch: 'nmm',
      tier: 6,
      parentIds: ['nmm-glaze'],
      accent: '#f5d27a',
      lessonPath: '/academia/cursos/efeitos/nmm-steel',
      toolTarget: 'cel',
      video: {
        id: 'fCKkKrWafZM',
        title: 'Ultimate Guide to Non Metallic Metal - HC 493',
        creator: 'Vince Venturella',
        language: 'en',
      },
      colors: ['#2b313a', '#7c8b9e', '#eef3f8', '#6b4214', '#f9e39b'],
      checkpoints: [
        'Usar contraste máximo entre sombra quase preta e brilho branco puro',
        'Testar acabamento NMM Aço e NMM Ouro no Pintura 2D & 3D',
        'Posicionar reflexo secundário (bounce light) na face oposta da lâmina',
      ],
      checkpointIds: ['max-black-to-white-contrast', 'test-nmm-steel-gold-3d', 'place-secondary-bounce'],
    },
  ],
  grimdark: [
    {
      id: 'grim-oleos',
      branch: 'grimdark',
      tier: 4,
      parentIds: ['luz-arestas'],
      accent: '#a38262',
      lessonPath: '/academia/cursos/realismo/layers',
      toolTarget: 'ai',
      video: {
        id: 'rVDOMVnJdd0',
        title: 'Como pintar miniaturas de RPG - Luz, sombra e verniz',
        creator: 'Tenda Arcana RPG',
        language: 'pt-BR',
      },
      colors: ['#261d17', '#5e4634', '#9e8466'],
      checkpoints: [
        'Aplicar cores-base dessaturadas e terrosas nas armaduras e tecidos',
        'Filtrar as fendas com sombras quentes/sujas sem cobrir os topos',
        'Gerar variação Grimdark no Estúdio IA para mapear sujeira natural',
      ],
      checkpointIds: ['desaturated-earthy-base', 'warm-oil-recess-filter', 'ai-grimdark-weathering-map'],
    },
    {
      id: 'grim-desgaste',
      branch: 'grimdark',
      tier: 5,
      parentIds: ['grim-oleos'],
      accent: '#c47b4b',
      lessonPath: '/academia/cursos/fundamentos/finish',
      toolTarget: 'colors',
      video: {
        id: 'DKIPS5N5f0E',
        title: '5 Beginner Mistakes RUINING Your Miniature Painting',
        creator: 'Lyla Mev - The Mini Witch',
        language: 'en',
      },
      colors: ['#3d2b22', '#8f4324', '#c9935b'],
      checkpoints: [
        'Criar micro-lascados nas bordas com esponja fina em cinza escuro',
        'Adicionar pontinhos claros na borda inferior de cada arranhão',
        'Ambientar a base com pigmentos terrosos conectando pés e cenário',
      ],
      checkpointIds: ['sponge-micro-chipping', 'bright-lower-scratch-rim', 'earthy-base-grounding'],
    },
    {
      id: 'grim-osl',
      branch: 'grimdark',
      tier: 6,
      parentIds: ['grim-desgaste'],
      accent: '#ff8a3d',
      lessonPath: '/academia/cursos/efeitos/osl',
      toolTarget: 'ai',
      video: {
        id: 'OxVBsBpFOjw',
        title: 'Como pintar efeitos de luz - OSL',
        creator: 'Pintando Miniaturas',
        language: 'pt-BR',
      },
      colors: ['#0f4f5c', '#23b5c4', '#b8f7ff'],
      checkpoints: [
        'Manter o restante da miniatura escuro para o brilho saltar à vista',
        'Pintar o núcleo da fonte de luz próximo do branco puro',
        'Diminuir a saturação do halo colorido conforme se afasta da fonte',
      ],
      checkpointIds: ['keep-surroundings-dark', 'near-white-light-core', 'falloff-halo-saturation'],
    },
  ],
  airbrush: [
    {
      id: 'aero-pressao',
      branch: 'airbrush',
      tier: 4,
      parentIds: ['luz-arestas'],
      accent: '#3fb89a',
      lessonPath: '/academia/cursos/materiais/aerografo',
      toolTarget: 'lab',
      video: {
        id: 'JQiF1a0MG4U',
        title: 'Primeiros passos com aerógrafo',
        creator: 'Pintando Miniaturas',
        language: 'pt-BR',
      },
      pdf: pdfWimpel,
      colors: ['#1e3f3a', '#3fb89a', '#cdebe2'],
      checkpoints: [
        'Regular compressor entre 15 e 22 PSI e usar filtro de umidade',
        'Diluir a tinta com thinner no modo Aerógrafo de Misturar tintas',
        'Praticar o ritmo em 4 tempos (ar → tinta → fecha tinta → fecha ar)',
      ],
      checkpointIds: ['regulate-compressor-psi', 'airbrush-thinner-ratio', 'four-beat-trigger-control'],
    },
    {
      id: 'aero-zenital',
      branch: 'airbrush',
      tier: 5,
      parentIds: ['aero-pressao'],
      accent: '#59d2b5',
      lessonPath: '/academia/cursos/efeitos/slapchop',
      toolTarget: 'lab',
      video: {
        id: 'UhV1rybMP9Q',
        title: 'Demonstração de diluição para aerógrafo e pincel',
        creator: 'Artesanato Impresso 3D',
        language: 'pt-BR',
      },
      pdf: pdfIwata,
      colors: ['#121316', '#72767e', '#f2efe9'],
      checkpoints: [
        'Aplicar camada fina preta seguida de névoa branca a 45° e 90°',
        'Cobrir com tinta translúcida preservando o pré-sombreamento abaixo',
        'Limpar bico e agulha entre trocas de cor evitando ponta seca (tip dry)',
      ],
      checkpointIds: ['black-prime-white-mist', 'translucent-over-preshade', 'prevent-tip-dry-cleaning'],
    },
    {
      id: 'aero-verniz',
      branch: 'airbrush',
      tier: 6,
      parentIds: ['aero-zenital'],
      accent: '#7fe3c9',
      lessonPath: '/academia/dicas/verniz',
      toolTarget: 'colors',
      video: {
        id: 'Q4tpccNvLnE',
        title: 'Aplicação de verniz em spray',
        creator: 'Mini Custom Rafa',
        language: 'pt-BR',
      },
      colors: ['#2b2d33', '#606673', '#d4d8df'],
      checkpoints: [
        'Aplicar filtros suaves uniformes sobre armaduras grandes ou mantos',
        'Aguardar secagem total das tintas antes de selar com verniz',
        'Combinar verniz fosco na peça com toques acetinados em couros e joias',
      ],
      checkpointIds: ['even-surface-filters', 'cure-before-varnish', 'mix-matte-satin-sheens'],
    },
  ],
};

export const allSkillNodes: readonly SkillNodeSpec[] = [
  ...skillTrunkNodes,
  ...skillBranchNodes.cel,
  ...skillBranchNodes.nmm,
  ...skillBranchNodes.grimdark,
  ...skillBranchNodes.airbrush,
];

export function isSkillUnlocked(
  node: SkillNodeSpec,
  completedIds: ReadonlySet<string>,
): boolean {
  if (node.parentIds.length === 0) return true;
  return node.parentIds.every((parentId) => completedIds.has(parentId));
}

export function skillCheckpointStorageKey(
  node: SkillNodeSpec,
  index: number,
): string {
  return `${node.id}:${node.checkpointIds[index] ?? index}`;
}

export function courseLessonIdFromSkillNode(
  node: SkillNodeSpec,
): string | undefined {
  const prefix = '/academia/cursos/';
  return node.lessonPath.startsWith(prefix)
    ? node.lessonPath.slice(prefix.length)
    : undefined;
}

export function findSkillNodeByCourseLesson(
  courseLessonId: string,
): SkillNodeSpec | undefined {
  return allSkillNodes.find(
    (node) => courseLessonIdFromSkillNode(node) === courseLessonId,
  );
}
