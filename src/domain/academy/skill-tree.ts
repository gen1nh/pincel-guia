export type SkillBranchId =
  | 'trunk'
  | 'cel'
  | 'nmm'
  | 'grimdark'
  | 'airbrush';

export type SkillToolTarget = 'lab' | 'colors' | 'ai' | 'cel';

export type SkillNodeSpec = {
  id: string;
  branch: SkillBranchId;
  tier: 0 | 1 | 2 | 3 | 4 | 5 | 6;
  parentIds: readonly string[];
  accent: string;
  lessonPath: string;
  toolTarget?: SkillToolTarget;
};

export const skillBranchOrder: readonly SkillBranchId[] = [
  'trunk',
  'cel',
  'nmm',
  'grimdark',
  'airbrush',
];

export const skillTrunkNodes: readonly SkillNodeSpec[] = [
  {
    id: 'preparo',
    branch: 'trunk',
    tier: 0,
    parentIds: [],
    accent: '#9e9b95',
    lessonPath: '/academia/cursos/fundamentos/prep',
    toolTarget: 'lab',
  },
  {
    id: 'pincel-diluicao',
    branch: 'trunk',
    tier: 1,
    parentIds: ['preparo'],
    accent: '#7295da',
    lessonPath: '/academia/cursos/fundamentos/brush-control',
    toolTarget: 'lab',
  },
  {
    id: 'camadas-wash',
    branch: 'trunk',
    tier: 2,
    parentIds: ['pincel-diluicao'],
    accent: '#d4933b',
    lessonPath: '/academia/cursos/fundamentos/wash',
    toolTarget: 'colors',
  },
  {
    id: 'luz-arestas',
    branch: 'trunk',
    tier: 3,
    parentIds: ['camadas-wash'],
    accent: '#ff6b4a',
    lessonPath: '/academia/cursos/fundamentos/drybrush',
    toolTarget: 'cel',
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
    },
    {
      id: 'cel-cinco-tons',
      branch: 'cel',
      tier: 5,
      parentIds: ['cel-blocos'],
      accent: '#f7a541',
      lessonPath: '/academia/cursos/cel/values',
      toolTarget: 'cel',
    },
    {
      id: 'cel-lineart',
      branch: 'cel',
      tier: 6,
      parentIds: ['cel-cinco-tons'],
      accent: '#e85d75',
      lessonPath: '/academia/cursos/cel/lines',
      toolTarget: 'ai',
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
    },
    {
      id: 'nmm-glaze',
      branch: 'nmm',
      tier: 5,
      parentIds: ['nmm-zenital'],
      accent: '#91b4f2',
      lessonPath: '/academia/cursos/realismo/glaze',
      toolTarget: 'lab',
    },
    {
      id: 'nmm-aco-ouro',
      branch: 'nmm',
      tier: 6,
      parentIds: ['nmm-glaze'],
      accent: '#f5d27a',
      lessonPath: '/academia/cursos/efeitos/nmm-steel',
      toolTarget: 'colors',
    },
  ],
  grimdark: [
    {
      id: 'grim-oleos',
      branch: 'grimdark',
      tier: 4,
      parentIds: ['luz-arestas'],
      accent: '#a38262',
      lessonPath: '/academia/projetos/fantasy',
      toolTarget: 'ai',
    },
    {
      id: 'grim-desgaste',
      branch: 'grimdark',
      tier: 5,
      parentIds: ['grim-oleos'],
      accent: '#c47b4b',
      lessonPath: '/academia/dicas/retoques-e-bases',
      toolTarget: 'colors',
    },
    {
      id: 'grim-osl',
      branch: 'grimdark',
      tier: 6,
      parentIds: ['grim-desgaste'],
      accent: '#ff8a3d',
      lessonPath: '/academia/cursos/efeitos/osl',
      toolTarget: 'ai',
    },
  ],
  airbrush: [
    {
      id: 'aero-pressao',
      branch: 'airbrush',
      tier: 4,
      parentIds: ['luz-arestas'],
      accent: '#3fb89a',
      lessonPath: '/academia/dicas/aerografo',
      toolTarget: 'lab',
    },
    {
      id: 'aero-zenital',
      branch: 'airbrush',
      tier: 5,
      parentIds: ['aero-pressao'],
      accent: '#59d2b5',
      lessonPath: '/academia/cursos/materiais/aerografo',
      toolTarget: 'lab',
    },
    {
      id: 'aero-verniz',
      branch: 'airbrush',
      tier: 6,
      parentIds: ['aero-zenital'],
      accent: '#7fe3c9',
      lessonPath: '/academia/dicas/verniz',
      toolTarget: 'colors',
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
