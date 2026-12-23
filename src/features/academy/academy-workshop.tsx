import {
  navigateStudio,
  readStudioHistory,
  readStudioPath,
  onStudioBack,
} from '../../infrastructure/studio-navigation';
import { ART } from '../../art-data';
import Fuse from 'fuse.js/basic';
import { VideoCover, youtubeWatchUrl } from '../../ui/media-card';
import { SearchField } from '../../ui/search-field';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { Check, SearchX, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFlipGrid } from '../../ui/studio-motion';
import { searchTerms, searchText } from '../../domain/search-text';
import {
  featuredProjectIds,
  missingCoverProject,
  projectGroups,
} from '../../domain/academy/projects';
import { benchGuides } from '../../domain/academy/workshop';
import { academyLibrary } from '../../domain/academy/courses';

type MediaVideo = {
  id: string;
  title: string;
  creator: string;
  language?: string;
  views?: number;
  likes?: number;
  originalTitle?: string;
  level?: string;
  originalUrl?: string;
  cover?: string;
};

function VideoLink({
  video,
  eager = false,
  meta,
}: {
  video: MediaVideo;
  eager?: boolean;
  meta?: string;
}) {
  return (
    <a
      className="academy-workshop-video"
      href={video.originalUrl ?? youtubeWatchUrl(video.id)}
      target="_blank"
      rel="noreferrer"
      title={video.originalTitle}
    >
      <span className="academy-workshop-cover">
        {video.cover ? (
          <img src={video.cover} alt="" loading={eager ? 'eager' : 'lazy'} />
        ) : (
          <VideoCover id={video.id} loading={eager ? 'eager' : 'lazy'} />
        )}
      </span>
      <span className="academy-workshop-caption">
        <strong>{video.title}</strong>
        <small>
          {meta ?? [video.creator, video.language].filter(Boolean).join(' · ')}
        </small>
        <span className="sr-only"> (YouTube, abre em nova aba)</span>
      </span>
    </a>
  );
}

function VideoGrid({
  videos,
  metaFor,
}: {
  videos: MediaVideo[];
  metaFor?: (video: MediaVideo) => string;
}) {
  const gridRef = useRef<HTMLUListElement>(null);
  useFlipGrid(gridRef, 'li', videos.map((video) => video.id).join(','));
  return (
    <ul ref={gridRef} className="academy-workshop-grid">
      {videos.map((video, index) => (
        <li key={video.id}>
          <VideoLink video={video} eager={index < 6} meta={metaFor?.(video)} />
        </li>
      ))}
    </ul>
  );
}

export function AcademyChips({
  label,
  options,
}: {
  label: string;
  options: {
    id: string;
    label: string;
    count: number;
    pressed: boolean;
    onSelect: () => void;
  }[];
}) {
  const rowRef = useRef<HTMLDivElement>(null);
  const pressedId = options.find((option) => option.pressed)?.id;
  useEffect(() => {
    // Destino marcado sempre à vista na fileira (mobile incluso).
    rowRef.current
      ?.querySelector('[aria-pressed="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [pressedId]);
  return (
    <div ref={rowRef} className="academy-chips" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={option.id}
          type="button"
          className="academy-chip"
          aria-label={option.label}
          aria-pressed={option.pressed}
          onClick={option.onSelect}
        >
          {option.pressed && <Check size={16} aria-hidden="true" />}
          {option.label}
          <span className="academy-chip-count" aria-hidden="true">
            {option.count}
          </span>
        </button>
      ))}
    </div>
  );
}

function readTipTopic() {
  const slug = readStudioPath().split('?')[0]?.split('/')[2];
  // Figma fechado: /academia/dicas abre em Primeira pintura; "Todos"
  // é o chip que reúne os guias, sem URL própria.
  return benchGuides.some((item) => item.id === slug)
    ? slug!
    : 'primeira-pintura';
}

// Cards de Primeira pintura e guia de seis passos do Figma fechado.
// Passo 4 e 6 ainda não têm foto: placeholder nomeado, sem imagem falsa.
const firstPaintingCards = [
  {
    title: 'Pinte sua primeira miniatura',
    meta: 'Duncan Rhodes Painting Academy · Inglês',
    cover: ART['/artwork/academia/escudo-leao.webp']!,
    href: '/academia/dicas/primeira-pintura',
  },
  {
    title: 'Controle do pincel',
    meta: 'Português',
    cover: ART['/artwork/academia/pincel-seco-ruina.webp']!,
    href: '/academia/cursos/fundamentos/brush-control',
  },
  {
    title: 'Camadas de base',
    meta: 'Português',
    cover: ART['/artwork/academia/base-azul.webp']!,
    href: '/academia/cursos/fundamentos/base',
  },
] as const;

const guideSteps = [
  {
    title: 'Passo 1 · Primer fino e uniforme',
    meta: 'Duncan Rhodes Painting Academy · Inglês',
    cover: ART['/artwork/academia/cavaleiro-primer.webp']!,
  },
  {
    title: 'Passo 2 · Carga e ponta do pincel',
    meta: 'Português',
    cover: ART['/artwork/academia/gota-azul.webp']!,
  },
  {
    title: 'Passo 3 · Base em duas demãos finas',
    meta: 'Português',
    cover: ART['/artwork/academia/base-azul.webp']!,
  },
  {
    title: 'Passo 4 · Diluição sem encharcar',
    meta: 'Dilua até a tinta fluir sem escorrer e tire o excesso no papel antes de tocar a peça.',
    placeholder: {
      title: 'Falta asset · diluicao.webp',
      text: 'Foto da diluição da tinta entra aqui.',
    },
  },
  {
    title: 'Passo 5 · Luz com pincel seco',
    meta: 'Pincel seco leve nas arestas, sempre de cima para baixo, para a luz pegar só no relevo.',
    cover: ART['/artwork/academia/pincel-seco-azul.webp']!,
  },
  {
    title: 'Passo 6 · Revisão e retoques',
    meta: 'Revise de longe, corrija falhas com a cor base e só então feche com verniz fosco.',
    placeholder: {
      title: 'Falta asset · revisao.webp',
      text: 'Foto da revisão e dos retoques entra aqui.',
    },
  },
] as const;

export function FirstPaintingGuide() {
  return (
    <section
      className="academy-guide"
      aria-label="Seis passos para pintar sua miniatura"
    >
      <h2>Seis passos para pintar sua miniatura</h2>
      <ol className="academy-workshop-grid">
        {guideSteps.map((step) => (
          <li key={step.title}>
            <article className="academy-workshop-video">
              {'cover' in step && step.cover ? (
                <span className="academy-workshop-cover">
                  <img src={step.cover} alt="" loading="lazy" />
                </span>
              ) : (
                <span className="academy-cover-placeholder">
                  <strong>
                    {'placeholder' in step ? step.placeholder.title : ''}
                  </strong>
                  <span>
                    {'placeholder' in step ? step.placeholder.text : ''}
                  </span>
                </span>
              )}
              <span className="academy-workshop-caption">
                <strong>{step.title}</strong>
                <small>{step.meta}</small>
              </span>
            </article>
          </li>
        ))}
      </ol>
    </section>
  );
}

export function BenchGuides() {
  const { t } = useStudioPreferences();
  const ax = t.academyExtra;
  const [topic, setTopic] = useState(readTipTopic);
  useEffect(() => {
    const restore = () => setTopic(readTipTopic());
    return onStudioBack(restore);
  }, []);
  const guides = benchGuides.filter(
    (guide) => topic === 'todos' || guide.id === topic,
  );

  const totalVideos = benchGuides.reduce(
    (sum, guide) => sum + guide.videos.length,
    0,
  );
  return (
    <div className="academy-workshop-groups">
      <AcademyChips
        label={ax.tipsTopicsLabel}
        options={[
          ...benchGuides.map((guide) => ({
            id: guide.id,
            label: guide.title,
            count: guide.videos.length,
          })),
          { id: 'todos', label: 'Todos', count: totalVideos },
        ].map((guide) => ({
          ...guide,
          pressed: topic === guide.id,
          onSelect: () => {
            navigateStudio(
              guide.id === 'todos' || guide.id === 'primeira-pintura'
                ? '/academia/dicas'
                : '/academia/dicas/' + guide.id,
              readStudioHistory(),
              true,
            );
            setTopic(guide.id);
          },
        }))}
      />
      {topic === 'primeira-pintura' ? (
        <section aria-label="Primeira pintura">
          <h2>Primeira pintura</h2>
          <ul className="academy-workshop-grid">
            {firstPaintingCards.map((card) => (
              <li key={card.title}>
                <a
                  className="academy-workshop-video"
                  href={card.href}
                  onClick={(event) => {
                    if (
                      event.ctrlKey ||
                      event.metaKey ||
                      event.shiftKey ||
                      event.altKey
                    )
                      return;
                    event.preventDefault();
                    navigateStudio(card.href);
                  }}
                >
                  <span className="academy-workshop-cover">
                    <img src={card.cover} alt="" loading="eager" />
                  </span>
                  <span className="academy-workshop-caption">
                    <strong>{card.title}</strong>
                    <small>{card.meta}</small>
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      ) : (
        guides.map((guide) => (
          <section key={guide.id}>
            <h2>{guide.title}</h2>
            <VideoGrid videos={guide.videos} />
          </section>
        ))
      )}
      <section aria-labelledby="academy-pdf-title">
        <h2 id="academy-pdf-title">{ax.pdfManualsTitle}</h2>
        <ul className="academy-resources">
          {academyLibrary.map((resource) => (
            <li key={resource.url}>
              <a href={resource.url} target="_blank" rel="noreferrer">
                <span>
                  <strong>{resource.title}</strong>
                  <small>
                    {resource.creator} · {resource.format} · {resource.language}
                  </small>
                </span>
                <span className="academy-resource-action" aria-hidden="true">
                  Abrir PDF
                </span>
                <span className="sr-only"> {t.common.opensInNewTab}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export const workshopSections = {
  projects: {
    title: 'Projetos por estilo',
    description: 'Anime, realismo e fantasia.',
  },
} as const;

export type WorkshopSection = keyof typeof workshopSections;

const projectSearchEntries = projectGroups.flatMap(({ videos }) =>
  videos.map((video) => ({
    id: video.id,
    text: searchText(
      [
        video.title,
        video.creator,
        video.originalTitle,
        video.technique ?? '',
      ].join(' '),
    ),
  })),
);
const projectSearch = new Fuse(projectSearchEntries, {
  keys: ['text'],
  ignoreLocation: true,
  threshold: 0.28,
  shouldSort: false,
});

function readProjectFilters() {
  const [, fragmentQuery] = location.hash.split('?');
  const search = new URLSearchParams(fragmentQuery ?? location.search);
  const slug = readStudioPath().split('?')[0]?.split('/')[2];
  const ordem = search.get('ordem');
  return {
    groupId: projectGroups.find((item) => item.id === slug)?.id ?? 'todos',
    sort: (ordem === 'curtidas'
      ? 'likes'
      : ordem === 'vistos'
        ? 'views'
        : 'curation') as 'curation' | 'views' | 'likes',
    query: search.get('q') ?? '',
    portuguese: search.get('idioma') === 'pt',
  };
}

function Projects() {
  const { t } = useStudioPreferences();
  const ax = t.academyExtra;
  const [filters, setFilters] = useState(readProjectFilters);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const { groupId, sort, query, portuguese } = filters;
  const searchInput = useRef<HTMLInputElement>(null);
  const group = projectGroups.find((item) => item.id === groupId);
  const youtubeQuery = [
    query.trim(),
    'pintura de miniaturas',
    group?.title,
    portuguese ? 'em português' : undefined,
  ]
    .filter(Boolean)
    .join(' ');
  const youtubeSearchUrl =
    'https://www.youtube.com/results?' +
    new URLSearchParams({ search_query: youtubeQuery });
  useEffect(() => {
    const restore = () => setFilters(readProjectFilters());
    window.addEventListener('popstate', restore);
    return () => window.removeEventListener('popstate', restore);
  }, []);

  function updateFilters(change: Partial<typeof filters>) {
    const next = { ...filters, ...change };
    const params = new URLSearchParams();
    if (next.query) params.set('q', next.query);
    if (next.sort === 'likes') params.set('ordem', 'curtidas');
    if (next.sort === 'views') params.set('ordem', 'vistos');
    if (next.portuguese) params.set('idioma', 'pt');
    const suffix = params.size ? '?' + params.toString() : '';
    navigateStudio(
      '/academia/projetos/' + next.groupId + suffix,
      readStudioHistory(),
      true,
    );
    setFilters(next);
    setShowAll(false);
  }
  const matches = searchTerms(query).map(
    (term) =>
      new Set(
        term.length >= 4
          ? projectSearch.search(term).map(({ item }) => item.id)
          : projectSearchEntries
              .filter(({ text }) => text.includes(term))
              .map(({ id }) => id),
      ),
  );
  const videos = (group?.videos ?? projectGroups.flatMap((item) => item.videos))
    .filter(
      (video) =>
        (!portuguese || video.language === 'Português') &&
        matches.every((ids) => ids.has(video.id)),
    )
    .sort((left, right) => {
      // Default order is the curated selection, not an invisible count.
      if (sort === 'likes') return (right.likes ?? -1) - (left.likes ?? -1);
      if (sort === 'views') return right.views - left.views;
      return 0;
    });
  const totalInGroup = (
    group?.videos ?? projectGroups.flatMap((item) => item.videos)
  ).length;
  const groupTitleFor = (video: MediaVideo) =>
    projectGroups.find((item) =>
      item.videos.some((entry) => entry.id === video.id),
    )?.title;
  const resetFilters = () => {
    updateFilters({
      groupId: 'todos',
      query: '',
      portuguese: false,
      sort: 'curation',
    });
    searchInput.current?.focus();
  };
  const activeFilterCount =
    (group ? 1 : 0) + (portuguese ? 1 : 0) + (sort !== 'curation' ? 1 : 0);
  // Destaque do Figma: três capas reais; buscar/filtrar mostra a seleção.
  const featuredIds = featuredProjectIds[groupId] ?? [];
  const isFeaturedView =
    !showAll && !query && !portuguese && sort === 'curation';
  const featuredVideos = featuredIds.flatMap((id) => {
    const video = videos.find((entry) => entry.id === id);
    return video ? [video] : [];
  });
  const visibleVideos = isFeaturedView
    ? featuredVideos.length
      ? featuredVideos
      : videos.slice(0, 3)
    : videos;
  const showNarutoPlaceholder = isFeaturedView && groupId === 'anime';
  const shownCount = visibleVideos.length + (showNarutoPlaceholder ? 1 : 0);

  return (
    <div className="academy-workshop-groups">
      <section className="academy-filters-panel" aria-label="Filtros">
        <SearchField
          inputRef={searchInput}
          aria-label={ax.workshopSearchLabel}
          placeholder={ax.workshopSearchPlaceholder}
          value={query}
          onChange={(next) => updateFilters({ query: next })}
          onClear={() => updateFilters({ query: '' })}
        />
        <div className="academy-filters-row">
          <button
            type="button"
            className="academy-filters-toggle"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((value) => !value)}
          >
            <SlidersHorizontal size={18} aria-hidden="true" />
            Filtros{activeFilterCount > 0 ? ` · ${activeFilterCount}` : ''}
          </button>
          <span className="academy-filters-summary">
            {group?.title ?? ax.allStyles}
            {portuguese ? ' · Em português' : ''}
          </span>
        </div>
        {filtersOpen && (
          <div className="academy-filters-line">
            <AcademyChips
              label={ax.workshopFilterStyle}
              options={[
                {
                  id: 'todos',
                  label: ax.workshopAllStyles,
                  count: projectGroups.reduce(
                    (sum, item) => sum + item.videos.length,
                    0,
                  ),
                },
                ...projectGroups.map((item) => ({
                  id: item.id,
                  label: item.title,
                  count: item.videos.length,
                })),
              ].map((item) => ({
                ...item,
                pressed: item.id === groupId,
                onSelect: () => updateFilters({ groupId: item.id }),
              }))}
            />
            <label className="academy-filter-field">
              <span className="sr-only">{ax.workshopSortLabel}</span>
              <select
                aria-label={ax.workshopSortLabel}
                value={sort}
                onChange={(event) =>
                  updateFilters({
                    sort: event.target.value as 'curation' | 'views' | 'likes',
                  })
                }
              >
                <option value="curation">{ax.workshopSortDefault}</option>
                <option value="views">{ax.workshopSortViews}</option>
                <option value="likes">{ax.workshopSortLikes}</option>
              </select>
            </label>
            <label className="academy-filter-toggle">
              <input
                type="checkbox"
                checked={portuguese}
                onChange={(event) =>
                  updateFilters({ portuguese: event.target.checked })
                }
              />
              {ax.workshopPortugueseOnly}
            </label>
            {(group || query || portuguese || sort !== 'curation') && (
              <button
                type="button"
                className="tool-text-action"
                onClick={resetFilters}
              >
                {t.common.clearFilters}
              </button>
            )}
          </div>
        )}
      </section>
      <p aria-live="polite" className="academy-project-count">
        {group?.title ?? ax.allStyles} · {videos.length}{' '}
        {videos.length === 1 ? ax.videoInSelection : ax.videosInSelection}
      </p>
      {videos.length ? (
        <>
          <ul className="academy-workshop-grid">
            {visibleVideos.map((video, index) => (
              <li key={video.id}>
                <VideoLink
                  video={video}
                  eager={index < 6}
                  meta={[groupTitleFor(video), video.language ?? 'Inglês'].join(
                    ' · ',
                  )}
                />
              </li>
            ))}
            {showNarutoPlaceholder && (
              <li>
                <article className="academy-workshop-video">
                  <span className="academy-cover-placeholder">
                    <strong>{missingCoverProject.placeholderTitle}</strong>
                    <span>{missingCoverProject.placeholderText}</span>
                  </span>
                  <span className="academy-workshop-caption">
                    <strong>{missingCoverProject.title}</strong>
                    <small>{missingCoverProject.meta}</small>
                  </span>
                </article>
              </li>
            )}
          </ul>
          <div className="academy-project-footer">
            <p>
              Mostrando {shownCount} de {totalInGroup} vídeos
            </p>
            {isFeaturedView && videos.length > visibleVideos.length && (
              <button
                type="button"
                className="tool-secondary"
                onClick={() => setShowAll(true)}
              >
                Ver mais projetos
              </button>
            )}
            <a
              className="tool-secondary academy-youtube-button"
              href={youtubeSearchUrl}
              target="_blank"
              rel="noreferrer"
            >
              {ax.searchYoutube}
              <span className="sr-only"> {t.common.opensInNewTab}</span>
            </a>
          </div>
        </>
      ) : (
        <div className="academy-empty-state">
          <SearchX size={28} aria-hidden="true" />
          <p className="academy-empty-title">{ax.noVideosInSelection}</p>
          <p>Limpe a busca para ver os projetos de novo.</p>
          <button type="button" className="tool-primary" onClick={resetFilters}>
            Limpar busca
          </button>
        </div>
      )}
    </div>
  );
}

export function WorkshopContent({ section }: { section: WorkshopSection }) {
  void section;
  return <Projects />;
}
