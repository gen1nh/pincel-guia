import {
  navigateStudio,
  readStudioHistory,
  readStudioPath,
  onStudioBack,
} from '../../infrastructure/studio-navigation';
import Fuse from 'fuse.js/basic';
import { VideoCover, youtubeWatchUrl } from '../../ui/media-card';
import { FilterBar } from '../../ui/filter-bar';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import {
  ArrowUpRight,
  Brush,
  FileText,
  Layers,
  LayoutGrid,
  Palette,
  Play,
  Shield,
  SprayCan,
  Sun,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useFlipGrid } from '../../ui/studio-motion';
import { searchTerms, searchText } from '../../domain/search-text';
import { courses } from '../../domain/academy/courses';
import { projectGroups } from '../../domain/academy/projects';
import { benchGuides, practiceVideoIds } from '../../domain/academy/workshop';

const compact = new Intl.NumberFormat('pt-BR', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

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

function VideoLink({ video, eager = false }: { video: MediaVideo; eager?: boolean }) {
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
        <Play size={18} aria-hidden="true" />
      </span>
      <span className="academy-workshop-caption">
        <strong>{video.title}</strong>
        <small>
          {video.creator}
          {video.language && ' · ' + video.language}
          {video.level && ' · ' + video.level}
        </small>
        {video.views !== undefined && (
          <small>
            {compact.format(video.views)} visualizações
            {video.likes !== undefined &&
              ' · ' + compact.format(video.likes) + ' curtidas'}
          </small>
        )}
        <span className="sr-only"> (YouTube, abre em nova aba)</span>
      </span>
    </a>
  );
}

function VideoGrid({ videos }: { videos: MediaVideo[] }) {
  const gridRef = useRef<HTMLUListElement>(null);
  useFlipGrid(
    gridRef,
    'li',
    videos.map((video) => video.id).join(','),
  );
  return (
    <ul ref={gridRef} className="academy-workshop-grid">
      {videos.map((video, index) => (
        <li key={video.id}>
          <VideoLink video={video} eager={index < 6} />
        </li>
      ))}
    </ul>
  );
}

const tipIcons: Record<string, LucideIcon> = {
  'primeira-pintura': Palette,
  aerografo: SprayCan,
  pinceis: Brush,
  preparo: Layers,
  'luz-e-sombra': Sun,
  verniz: Shield,
  'retoques-e-bases': Wrench,
  todos: LayoutGrid,
};

function readTipTopic() {
  const slug = readStudioPath().split('?')[0]?.split('/')[2];
  return slug === 'todos' || benchGuides.some((item) => item.id === slug)
    ? slug
    : benchGuides[0]!.id;
}

export function BenchGuides() {
  const [topic, setTopic] = useState(readTipTopic);
  useEffect(() => {
    const restore = () => setTopic(readTipTopic());
    return onStudioBack(restore);
  }, []);
  const guides = benchGuides.filter(
    (guide) => topic === 'todos' || guide.id === topic,
  );

  return (
    <div className="academy-workshop-groups">
      <FilterBar
        as="div"
        variant="inline"
        role="group"
        ariaLabel="Assuntos de dicas"
        pills={[...benchGuides, { id: 'todos', title: 'Todos' }].map(
          (guide) => ({
            id: guide.id,
            label: guide.title,
            icon: tipIcons[guide.id] ?? LayoutGrid,
            pressed: topic === guide.id,
            onSelect: () => {
              navigateStudio(
                '/academia/dicas/' + guide.id,
                readStudioHistory(),
                true,
              );
              setTopic(guide.id);
            },
          }),
        )}
      />
      {guides.map((guide) => (
        <section key={guide.id}>
          <h2>{guide.title}</h2>
          <VideoGrid videos={guide.videos} />
          {guide.pdf && (
            <a
              className="academy-video-link"
              href={guide.pdf.url}
              target="_blank"
              rel="noreferrer"
            >
              <FileText size={16} aria-hidden="true" />
              {guide.pdf.title} · PDF{' '}
              <ArrowUpRight size={16} aria-hidden="true" />
              <span className="sr-only"> (abre em nova aba)</span>
            </a>
          )}
        </section>
      ))}
    </div>
  );
}

export const workshopSections = {
  projects: {
    title: 'Projetos por estilo',
    description: 'Anime, realismo e fantasia.',
  },
  practice: {
    title: 'Treinos de pintura',
    description: 'Demonstrações para praticar.',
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
  return {
    groupId: projectGroups.find((item) => item.id === slug)?.id ?? 'todos',
    sortByLikes: search.get('ordem') === 'curtidas',
    query: search.get('q') ?? '',
    portuguese: search.get('idioma') === 'pt',
  };
}

function Projects() {
  const { t } = useStudioPreferences();
  const ax = t.academyExtra;
  const [filters, setFilters] = useState(readProjectFilters);
  const { groupId, sortByLikes, query, portuguese } = filters;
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
    if (next.sortByLikes) params.set('ordem', 'curtidas');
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
      if (sortByLikes) {
        const difference = (right.likes ?? -1) - (left.likes ?? -1);
        if (difference) return difference;
      }
      return right.views - left.views;
    });
  return (
    <div className="academy-workshop-groups">
      <FilterBar
        variant="panel"
        ariaLabel={ax.workshopFilterStyle}
        search={{
          inputRef: searchInput,
          ariaLabel: ax.workshopSearchLabel,
          placeholder: ax.workshopSearchPlaceholder,
          value: query,
          onChange: (next) => updateFilters({ query: next }),
          onClear: () => updateFilters({ query: '' }),
        }}
        selects={[
          {
            label: ax.workshopSortLabel,
            value: sortByLikes ? 'likes' : 'views',
            options: [
              { value: 'views', label: ax.workshopSortViews },
              { value: 'likes', label: ax.workshopSortLikes },
            ],
            onChange: (value) =>
              updateFilters({ sortByLikes: value === 'likes' }),
          },
        ]}
        toggles={[
          {
            label: ax.workshopPortugueseOnly,
            checked: portuguese,
            onChange: (checked) => updateFilters({ portuguese: checked }),
          },
        ]}
        pillsLabel={ax.workshopFilterStyle}
        pills={[
          { id: 'todos', title: ax.workshopAllStyles },
          ...projectGroups,
        ].map((item) => ({
          id: item.id,
          label: item.title,
          pressed: item.id === groupId,
          onSelect: () => updateFilters({ groupId: item.id }),
        }))}
        onReset={
          group || query || portuguese || sortByLikes
            ? () => {
                updateFilters({
                  groupId: 'todos',
                  query: '',
                  portuguese: false,
                  sortByLikes: false,
                });
                searchInput.current?.focus();
              }
            : undefined
        }
      />
      <div className="academy-project-results-bar">
        <p aria-live="polite" className="academy-project-count">
          {group?.title ?? 'Todos os estilos'} · {videos.length}{' '}
          {videos.length === 1 ? 'vídeo na seleção' : 'vídeos na seleção'}
        </p>
        <a
          className="academy-video-link"
          href={youtubeSearchUrl}
          target="_blank"
          rel="noreferrer"
        >
          Buscar no YouTube <ArrowUpRight size={16} aria-hidden="true" />
          <span className="sr-only"> (abre em nova aba)</span>
        </a>
      </div>
      {videos.length ? (
        <VideoGrid videos={videos} />
      ) : (
        <p>Nenhum vídeo encontrado na seleção.</p>
      )}
    </div>
  );
}

export function WorkshopContent({ section }: { section: WorkshopSection }) {
  if (section === 'projects') return <Projects />;
  const videos = [
    ...new Map(
      courses
        .flatMap((course) =>
          course.lessons.flatMap((lesson) =>
            lesson.video && practiceVideoIds.includes(lesson.video.id)
              ? [
                  {
                    id: lesson.video.id,
                    title: lesson.title,
                    creator: lesson.video.creator,
                    language:
                      lesson.video.language === 'pt-BR' ? 'Português' : 'Inglês',
                  },
                ]
              : [],
          ),
        )
        .map((video) => [video.id, video]),
    ).values(),
  ];
  return <VideoGrid videos={videos} />;
}
