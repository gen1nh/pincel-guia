import {
  navigateStudio,
  readStudioHistory,
} from '../../infrastructure/studio-navigation';
import Fuse from 'fuse.js/basic';
import {
  BookOpen,
  Clapperboard,
  Download,
  Droplet,
  GraduationCap,
  Lightbulb,
  Search,
  SlidersHorizontal,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useStaggerEntrance } from '../../ui/studio-motion';
import {
  academyCourseCover,
  academyLibrary,
  courses,
} from '../../domain/academy/courses';
import { projectGroups } from '../../domain/academy/projects';
import { benchGuides } from '../../domain/academy/workshop';
import { searchIndexText, searchText } from '../../domain/search-text';
import { formatMessage } from '../../domain/i18n';
import { FilterBar } from '../../ui/filter-bar';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import './academy.css';

// Icone por tipo de resultado, como no frame de Buscar: gota para
// ferramenta, livro para aula, download para PDF.
const kinds = {
  Ferramenta: Droplet,
  Curso: GraduationCap,
  Aula: BookOpen,
  Dica: Lightbulb,
  Projeto: Clapperboard,
  PDF: Download,
};

const studioToolEntries = [
  {
    title: 'Misturar tintas',
    kind: 'Ferramenta' as const,
    context:
      'Spectral.js, diluição, aerógrafo, airbrush, pincel, gotas, primer preto cinza branco, salvar receita em Meu ateliê e escala de mistura',
    url: '/misturar-tintas',
  },
  {
    title: 'Encontrar cores',
    kind: 'Ferramenta' as const,
    context:
      'Buscar tinta por cor, catálogo Acrilex Vallejo Citadel, comparar tom próximo, HEX, color picker e receitas sugeridas de 2 a 4 tintas com o que você já tem',
    url: '/encontrar-cores',
  },
  {
    title: 'Buscar tinta por cor',
    kind: 'Ferramenta' as const,
    context:
      'Cor alvo, HEX, tinta mais próxima, misturar com as tintas que já tenho, comprar só uma que destrava e teste seco',
    url: '/encontrar-cores/buscar-tinta',
  },
  {
    title: 'Extrair de imagem',
    kind: 'Ferramenta' as const,
    context:
      'Capturar cores de imagem, miniatura, conta-gotas, recorte e lupinha de precisão',
    url: '/encontrar-cores/extrair-imagem',
  },
  {
    title: 'Corrigir mistura',
    kind: 'Ferramenta' as const,
    context:
      'Ajustar tinta errada na paleta, consertar mistura clara escura quente fria com gotas sugeridas e teste seco',
    url: '/encontrar-cores/corrigir-mistura',
  },
  {
    title: 'Minhas tintas',
    kind: 'Ferramenta' as const,
    context:
      'Estoque pessoal, leitor de rótulo OCR, escanear frasco Acrilex Vallejo Citadel por foto',
    url: '/encontrar-cores/minhas-tintas',
  },
  {
    title: 'Catálogo por marca',
    kind: 'Ferramenta' as const,
    context:
      'Quadradinhos de todas as tintas por fabricante Acrilex Vallejo Citadel Tamiya AK Scale75 Army Painter',
    url: '/encontrar-cores/marcas',
  },
  {
    title: 'Estúdio IA',
    kind: 'Ferramenta' as const,
    context:
      'Prévia local e geração com IA: imaginar miniatura ou impressão 3D em anime cel shading, grimdark, NMM, OSL, zenital slapchop e toy art',
    url: '/estilos-ia',
  },
  {
    title: 'Pintura 2D & 3D',
    kind: 'Ferramenta' as const,
    context:
      'Cel shading, testar 5 tons de sombra a brilho por região na ilustração 2D ou modelo 3D interativo',
    url: '/cel-shading',
  },
  {
    title: 'Orçamento',
    kind: 'Ferramenta' as const,
    context:
      'Cobrar, quanto cobrar, preço, orçamento, valor e custo de pintura personalizada e impressão 3D: calcular hora, energia, margem, lucro, insumos resina PLA, logo, proposta para cliente e exportar PDF ou imagem PNG WhatsApp',
    url: '/orcamento',
  },
  {
    title: 'Laboratório',
    kind: 'Ferramenta' as const,
    context:
      'Todas as ferramentas: Misturar tintas, Encontrar cores, Estúdio IA, Pintura 2D & 3D, Meu ateliê, Minhas tintas, Quero comprar, Orçamento e Backup completo',
    url: '/laboratorio',
  },
  {
    title: 'Meu ateliê',
    kind: 'Ferramenta' as const,
    context:
      'Receitas salvas, comparar misturas, fotos e notas da peça e Backup completo',
    url: '/meu-atelie',
  },
  {
    title: 'Quero comprar',
    kind: 'Ferramenta' as const,
    context:
      'Lista de compras de tintas, wishlist, copiar lista, baixar lista e levar ao Orçamento',
    url: '/encontrar-cores/minhas-tintas?lista=quero-comprar',
  },
  {
    title: 'Backup completo',
    kind: 'Ferramenta' as const,
    context:
      'Exportar e importar JSON com receitas, estoque, Quero comprar, Orçamento, progresso da Academia e preferências',
    url: '/meu-atelie?secao=backup',
  },
  {
    title: 'Roadmap interativo',
    kind: 'Curso' as const,
    context:
      'Do zero para se especializar em cel shading, realismo NMM, grimdark e aerógrafo passo a passo',
    url: '/academia/trilha',
  },
];

const techniques = [
  ['Preparo e primer', /primer|prepar|lixa|limpeza/],
  ['Pincel e camadas', /pincel|camada|layer|blend|diluic/],
  ['Aerógrafo', /aerograf|airbrush/],
  [
    'Luz e sombra',
    /cel shading|slapchop|zenital|zenithal|sombra|ilumin|contraste/,
  ],
  ['Metal e reflexo', /metali|nmm|metal|reflex/],
] as const;

function levelFor(url: string, keywords: string) {
  if (
    /\/fundamentos(?:\/|$)/.test(url) ||
    /iniciante|primeira miniatura|basico/.test(keywords)
  )
    return 'Iniciante';
  if (/avancad|nmm|non metallic|osl/.test(keywords)) return 'Avançado';
  if (/\/academia\/cursos\//.test(url) || /projeto|tecnica/.test(keywords))
    return 'Intermediário';
  return '';
}

const entries = [
  ...studioToolEntries.map((tool, toolIndex) => ({
    ...tool,
    toolIndex,
    videoId: undefined,
  })),
  ...courses.flatMap((course) => [
    {
      title: course.title,
      kind: 'Curso' as const,
      cover: academyCourseCover(course.id),
      context: course.description,
      url: '/academia/cursos/' + course.id,
    },
    ...course.lessons.map((lesson) => ({
      title: lesson.title,
      kind: 'Aula' as const,
      videoId: lesson.video?.id,
      context: course.title,
      url: '/academia/cursos/' + course.id + '/' + lesson.id,
    })),
  ]),
  ...benchGuides.flatMap((guide) =>
    guide.videos.map((video) => ({
      title: video.title,
      kind: 'Dica' as const,
      videoId: video.id,
      context: guide.title,
      url: '/academia/dicas/' + guide.id,
    })),
  ),
  ...projectGroups.flatMap((group) =>
    group.videos.map((video) => ({
      title: video.title,
      kind: 'Projeto' as const,
      videoId: video.id,
      context: group.title,
      url:
        '/academia/projetos/' +
        group.id +
        '?' +
        new URLSearchParams({ q: video.title }),
    })),
  ),
  ...academyLibrary.map((pdf) => ({
    title: pdf.title,
    kind: 'PDF' as const,
    videoId: undefined,
    context: pdf.creator + ' · ' + pdf.language,
    url: pdf.url,
  })),
].map((entry) => {
  const keywords = searchIndexText(
    [entry.title, entry.kind, entry.context].join(' '),
  );
  return {
    ...entry,
    keywords,
    searchTitle: searchText(entry.title),
    level: levelFor(entry.url, keywords),
    techniques: techniques
      .filter(([, pattern]) => pattern.test(keywords))
      .map(([name]) => name),
  };
});

const index = new Fuse(entries, {
  keys: [
    { name: 'searchTitle', weight: 3 },
    { name: 'keywords', weight: 1 },
  ],
  threshold: 0.14,
  distance: 40,
  minMatchCharLength: 2,
  ignoreLocation: true,
});

function readFilter(name: string) {
  const value = new URLSearchParams(location.search).get(name) ?? '';
  const options =
    name === 'tipo'
      ? Object.keys(kinds)
      : name === 'tecnica'
        ? techniques.map(([label]) => label)
        : ['Iniciante', 'Intermediário', 'Avançado'];
  return options.some((option) => option === value) ? value : '';
}

export function AcademySearch({ onOpen }: { onOpen: (path: string) => void }) {
  const { t } = useStudioPreferences();
  const [query, setQuery] = useState(() => {
    const params = new URLSearchParams(location.search);
    return params.get('q') ?? params.get('buscar') ?? '';
  });
  const input = useRef<HTMLInputElement>(null);
  const resultList = useRef<HTMLUListElement>(null);
  const [technique, setTechnique] = useState(() => readFilter('tecnica'));
  const [level, setLevel] = useState(() => readFilter('nivel'));
  const [kind, setKind] = useState(() => readFilter('tipo'));
  const [limit, setLimit] = useState(16);
  const [filtersOpen, setFiltersOpen] = useState(false);
  useEffect(() => {
    input.current?.focus();
  }, []);
  const term = searchText(query);
  const hasFilters = Boolean(kind || technique || level);
  const showResults = term.length >= 2 || hasFilters;
  const ranked =
    term.length >= 2
      ? (() => {
          // Title matches first, then exact keyword words (intent
          // synonyms like "cobrar" -> Orçamento), then fuzzy matches.
          // The long keyword field alone would push intent hits past
          // Fuse's threshold.
          const words = term.split(' ').filter((word) => word.length >= 3);
          const titleHits = entries.filter(
            (entry) =>
              entry.searchTitle === term ||
              entry.searchTitle.startsWith(`${term} `),
          );
          const keywordHits = entries.filter(
            (entry) =>
              !titleHits.includes(entry) &&
              words.length > 0 &&
              words.every((word) =>
                entry.keywords.split(/[^a-z0-9]+/).includes(word),
              ),
          );
          const seen = new Set([...titleHits, ...keywordHits]);
          return [
            ...titleHits,
            ...keywordHits,
            ...index
              .search(term)
              .map(({ item }) => item)
              .filter((entry) => !seen.has(entry)),
          ];
        })()
      : entries;
  useStaggerEntrance(resultList, 'li', `${term}:${kind}:${technique}:${level}`);
  const results = showResults
    ? ranked
        .filter(
          (item, index, all) =>
            all.findIndex((entry) => entry.url === item.url) === index,
        )
        .filter(
          (item) =>
            (!kind || item.kind === kind) &&
            (!level || item.level === level) &&
            (!technique ||
              item.techniques.some((value) => value === technique)),
        )
    : [];

  function update(values: Record<string, string>) {
    const url = new URL(location.href);
    for (const [key, value] of Object.entries(values)) {
      if (value.trim()) url.searchParams.set(key, value);
      else url.searchParams.delete(key);
    }
    if (values.q !== undefined) {
      url.searchParams.delete('buscar');
    }
    navigateStudio(url, readStudioHistory(), true);
    setLimit(16);
    if (values.q !== undefined) setQuery(values.q);
    if (values.tipo !== undefined) setKind(values.tipo);
    if (values.tecnica !== undefined) setTechnique(values.tecnica);
    if (values.nivel !== undefined) setLevel(values.nivel);
  }

  const activeFilterCount = [kind, technique, level].filter(Boolean).length;
  const clearFilters = () => {
    update({ tipo: '', tecnica: '', nivel: '' });
    input.current?.focus();
  };

  return (
    <section
      className="academy-search-section"
      aria-label={t.academy.searchSectionLabel}
    >
      <FilterBar
        as="div"
        variant="panel"
        search={{
          id: 'academy-search-input',
          inputRef: input,
          ariaLabel: t.academy.searchInputLabel,
          placeholder: t.academy.searchPlaceholder,
          value: query,
          maxLength: 120,
          onChange: (q) => update({ q }),
          onClear: () => update({ q: '' }),
          clearLabel: t.academy.clearSearchLabel,
          onKeyDown: (event) => {
            if (event.key === 'Enter' && !event.nativeEvent.isComposing)
              resultList.current?.querySelector('a')?.focus();
          },
        }}
        selects={
          showResults && filtersOpen
            ? [
                {
                  label: t.academy.typeLabel,
                  value: kind,
                  emptyLabel: t.academy.allTypes,
                  options: Object.keys(kinds).map((value) => ({
                    value,
                    label:
                      t.academy.kinds[value as keyof typeof t.academy.kinds],
                  })),
                  onChange: (tipo) => update({ tipo }),
                },
                {
                  label: t.academy.techniqueLabel,
                  value: technique,
                  emptyLabel: t.academy.allTechniques,
                  options: techniques.map(([name]) => ({
                    value: name,
                    label: t.academy.techniques[name],
                  })),
                  onChange: (tecnica) => update({ tecnica }),
                },
                {
                  label: t.academy.levelLabel,
                  value: level,
                  emptyLabel: t.academy.allLevels,
                  options: ['Iniciante', 'Intermediário', 'Avançado'].map(
                    (value) => ({
                      value,
                      label:
                        t.academy.levels[
                          value as keyof typeof t.academy.levels
                        ],
                    }),
                  ),
                  onChange: (nivel) => update({ nivel }),
                },
              ]
            : undefined
        }
      />
      {showResults && results.length > 0 && (
        <div className="academy-search-filter-row">
          <button
            type="button"
            className="tool-secondary academy-search-filters-button"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
            {t.academy.filtersLabel}
            {activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
          </button>
          {activeFilterCount > 0 && (
            <span className="academy-search-filters-active">
              {formatMessage(t.academy.filtersActive, {
                count: activeFilterCount,
              })}
            </span>
          )}
          {kind && (
            <button
              type="button"
              className="tool-filter"
              onClick={() => update({ tipo: '' })}
            >
              {t.academy.typeLabel}:{' '}
              {t.academy.kinds[kind as keyof typeof t.academy.kinds]} ×
            </button>
          )}
          {technique && (
            <button
              type="button"
              className="tool-filter"
              onClick={() => update({ tecnica: '' })}
            >
              {t.academy.techniqueLabel}:{' '}
              {
                t.academy.techniques[
                  technique as keyof typeof t.academy.techniques
                ]
              }{' '}
              ×
            </button>
          )}
          {level && (
            <button
              type="button"
              className="tool-filter"
              onClick={() => update({ nivel: '' })}
            >
              {t.academy.levelLabel}:{' '}
              {t.academy.levels[level as keyof typeof t.academy.levels]} ×
            </button>
          )}
        </div>
      )}
      {!showResults && (
        <div className="academy-search-suggestions">
          <p className="muted">{t.academy.searchEmptyHint}</p>
          <div className="academy-suggestion-chips">
            {t.academy.suggestedQueries.slice(0, 4).map((chip, index) => (
              <button
                key={chip}
                type="button"
                className="tool-filter"
                onClick={() => {
                  if (index === 0) onOpen('/misturar-tintas');
                  else if (index === 1) onOpen('/orcamento');
                  else {
                    update({ q: chip });
                    input.current?.focus();
                  }
                }}
              >
                {formatMessage(
                  index < 2 ? t.academy.shortcutOpen : t.academy.shortcutSearch,
                  { name: chip },
                )}
              </button>
            ))}
          </div>
        </div>
      )}
      {showResults && results.length > 0 && (
        <>
          <p role="status">
            {formatMessage(t.academy.showingResults, {
              shown: Math.min(limit, results.length),
              total: results.length,
            })}
          </p>
          <ul className="academy-search-results" ref={resultList}>
            {results.slice(0, limit).map((item) => {
              const Icon = kinds[item.kind];
              return (
                <li key={item.kind + ':' + item.title + ':' + item.url}>
                  <a
                    href={item.url}
                    target={item.kind === 'PDF' ? '_blank' : undefined}
                    rel={item.kind === 'PDF' ? 'noreferrer' : undefined}
                    onClick={(event) => {
                      if (
                        item.kind === 'PDF' ||
                        event.ctrlKey ||
                        event.metaKey ||
                        event.shiftKey ||
                        event.altKey
                      )
                        return;
                      event.preventDefault();
                      onOpen(item.url);
                    }}
                  >
                    <span
                      className="academy-search-kind-icon"
                      data-kind={item.kind}
                      aria-hidden="true"
                    >
                      <Icon size={20} aria-hidden="true" />
                    </span>
                    <span className="academy-search-copy">
                      <strong>
                        {'toolIndex' in item
                          ? (t.academy.searchTools[item.toolIndex]?.[0] ??
                            item.title)
                          : item.title}
                      </strong>
                      <small>
                        {[
                          t.academy.kinds[item.kind],
                          'toolIndex' in item
                            ? (t.academy.searchTools[item.toolIndex]?.[1] ??
                              item.context)
                            : item.context,
                          item.kind !== 'Ferramenta' && item.level
                            ? t.academy.levels[
                                item.level as keyof typeof t.academy.levels
                              ]
                            : '',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </small>
                    </span>
                    <span className="academy-search-open" aria-hidden="true">
                      {item.kind === 'PDF'
                        ? t.academy.openPdf
                        : t.academy.openResult}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
          {(hasFilters || limit < results.length) && (
            <div className="academy-search-actions">
              {hasFilters && (
                <button
                  type="button"
                  className="tool-secondary academy-search-clear"
                  onClick={clearFilters}
                >
                  {t.common.clearFilters}
                </button>
              )}
              {limit < results.length && (
                <button
                  type="button"
                  className="tool-primary academy-search-more"
                  onClick={() => setLimit((current) => current + 16)}
                >
                  {t.academy.showMore}
                </button>
              )}
            </div>
          )}
        </>
      )}
      {showResults && !results.length && (
        <div className="academy-search-empty">
          <Search size={24} aria-hidden="true" />
          <h2>{t.academy.noResultsTitle}</h2>
          <p role="status">
            {hasFilters ? t.academy.noResultsFiltered : t.academy.noResults}
          </p>
          <button
            type="button"
            className="tool-primary academy-search-clear"
            onClick={() => {
              if (hasFilters) clearFilters();
              else {
                update({ q: '' });
                input.current?.focus();
              }
            }}
          >
            {t.common.clearFilters}
          </button>
        </div>
      )}
    </section>
  );
}
