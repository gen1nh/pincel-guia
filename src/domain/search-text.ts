export function searchText(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/gu, '')
    .toLowerCase()
    .trim();
}

export function searchTerms(value: string): string[] {
  return searchText(value).split(/\s+/).filter(Boolean);
}

/**
 * Sinônimos pt/en/es do vocabulário de bancada: o conteúdo indexado é pt,
 * mas a busca precisa responder nos 3 idiomas da UI. Cada grupo expande o
 * texto indexado com os equivalentes dos outros idiomas (e vice-versa,
 * porque o grupo casa por qualquer termo dele).
 */
const searchAliasGroups: readonly (readonly string[])[] = [
  [
    'orcamento',
    'budget',
    'presupuesto',
    'preco',
    'price',
    'precio',
    'cobrar',
    'charge',
  ],
  ['misturar', 'mistura', 'mix', 'mixing', 'mezclar', 'mezcla'],
  ['tinta', 'tintas', 'paint', 'paints', 'pintura', 'pinturas'],
  ['aerografo', 'airbrush'],
  ['primer', 'imprimacao', 'imprimacion'],
  ['pele', 'skin', 'piel'],
  ['orc', 'orco'],
  ['verniz', 'varnish', 'barniz'],
  ['pincel', 'brush'],
  ['camada', 'layer', 'capa'],
  ['sombra', 'shadow'],
  ['luz', 'light'],
  ['curso', 'course'],
  ['aula', 'lesson', 'clase'],
  ['dica', 'tip', 'consejo'],
  ['projeto', 'project', 'proyecto'],
  ['ferramenta', 'tool', 'herramienta'],
  ['estoque', 'inventory', 'inventario'],
  ['cor', 'cores', 'color', 'colors', 'colores'],
  ['imagem', 'foto', 'image', 'photo', 'imagen'],
  ['receita', 'recipe', 'receta'],
  ['impressao', 'printing', 'impresion'],
  ['resina', 'resin'],
  ['diluicao', 'dilution', 'dilucion', 'diluente', 'thinner', 'diluyente'],
  ['buscar', 'search', 'busqueda'],
  ['atelie', 'studio', 'atelier', 'estudio'],
  ['iniciante', 'beginner', 'principiante'],
  ['avancado', 'advanced', 'avanzado'],
  ['gotas', 'drops', 'gotas'],
  ['miniatura', 'miniature', 'miniatura'],
];

/** Texto normalizado + sinônimos dos outros idiomas para indexação. */
export function searchIndexText(value: string): string {
  const text = searchText(value);
  const aliases = searchAliasGroups
    .filter((group) => group.some((term) => text.includes(term)))
    .flat();
  return aliases.length ? `${text} ${aliases.join(' ')}` : text;
}
