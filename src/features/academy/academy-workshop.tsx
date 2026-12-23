import {
  navigateStudio,
  readStudioHistory,
  readStudioPath,
  onStudioBack,
} from '../../infrastructure/studio-navigation';
import Fuse from 'fuse.js/basic';
import { VideoCover, youtubeWatchUrl } from '../../ui/media-card';
import { SearchField } from '../../ui/search-field';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { ArrowUpRight, Check, SearchX, SlidersHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFlipGrid } from '../../ui/studio-motion';
import { searchTerms, searchText } from '../../domain/search-text';
import { projectGroups } from '../../domain/academy/projects';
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
        <VideoCover id={video.id} loading={eager ? 'eager' : 'lazy'} />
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
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="academy-filters-toggle"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <SlidersHorizontal size={18} aria-hidden="true" />
        Filtros
      </button>
      <div
        className="academy-chips"
        role="group"
        aria-label={label}
        data-collapsed={open ? undefined : 'true'}
      >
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
    </>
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
              guide.id === 'todos'
                ? '/academia/dicas'
                : '/academia/dicas/' + guide.id,
              readStudioHistory(),
              true,
            );
            setTopic(guide.id);
          },
        }))}
      />
      {guides.map((guide) => (
        <section key={guide.id}>
          <h2>{guide.title}</h2>
          <VideoGrid videos={guide.videos} />
        </section>
      ))}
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
  return (
    <div className="academy-workshop-groups">
      <section className="academy-filters-panel" aria-label="Filtros">
        <h2>Filtros</h2>
        <p className="academy-panel-strong">
          Estilo e idioma primeiro. Busca e ordenação são complemento.
        </p>
        <SearchField
          inputRef={searchInput}
          aria-label={ax.workshopSearchLabel}
          placeholder={ax.workshopSearchPlaceholder}
          value={query}
          onChange={(next) => updateFilters({ query: next })}
          onClear={() => updateFilters({ query: '' })}
        />
        <label className="academy-filter-field">
          <span>{ax.workshopSortLabel}</span>
          <select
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
        {(group || query || portuguese || sort !== 'curation') && (
          <div className="academy-panel-actions">
            <button
              type="button"
              className="tool-text-action"
              onClick={resetFilters}
            >
              {t.common.clearFilters}
            </button>
          </div>
        )}
      </section>
      <p aria-live="polite" className="academy-project-count">
        {group?.title ?? ax.allStyles} · {videos.length}{' '}
        {videos.length === 1 ? ax.videoInSelection : ax.videosInSelection}
      </p>
      {videos.length ? (
        <VideoGrid
          videos={videos}
          metaFor={(video) =>
            [groupTitleFor(video), video.language].filter(Boolean).join(' · ')
          }
        />
      ) : (
        <div className="academy-empty-state">
          <SearchX size={28} aria-hidden="true" />
          <p>{ax.noVideosInSelection}</p>
          <p>Limpe a busca para ver os projetos de novo.</p>
          <button type="button" className="tool-primary" onClick={resetFilters}>
            Limpar busca
          </button>
        </div>
      )}
      {videos.length > 0 && (
        <div className="academy-project-footer">
          <p>
            Mostrando {videos.length} de {totalInGroup} vídeos
          </p>
          <a
            className="academy-youtube-link"
            href={youtubeSearchUrl}
            target="_blank"
            rel="noreferrer"
          >
            {ax.searchYoutube} <ArrowUpRight size={16} aria-hidden="true" />
            <span className="sr-only"> {t.common.opensInNewTab}</span>
          </a>
        </div>
      )}
    </div>
  );
}

export function WorkshopContent({ section }: { section: WorkshopSection }) {
  void section;
  return <Projects />;
}
