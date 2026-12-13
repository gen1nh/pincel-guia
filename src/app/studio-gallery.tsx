import { ArrowLeft, ArrowRight, Play, Youtube } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import useEmblaCarousel from 'embla-carousel-react';
import { useCallback, useEffect, useState } from 'react';
import { FilterBar } from '../ui/filter-bar';
import { VideoCover, youtubeEmbedUrl, youtubeWatchUrl } from '../ui/media-card';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

const studies = [
  {
    title: 'Pincel seco com Acrilex e Decorfix',
    video: 'lhIJQlVcwsc',
    credit: 'Pintando Miniaturas',
    language: 'Português',
    technique: 'Pincel seco',
  },
  {
    title: 'Batman realista',
    video: 'VjUy1T7t6Hg',
    credit: 'Print&Paint Studio',
    language: 'Espanhol',
    technique: 'Aerógrafo',
  },
  {
    title: 'Goku em cel shading',
    video: 'wEua0gUq44k',
    credit: 'Pintando Miniaturas',
    language: 'Português',
    technique: 'Cel shading',
  },
  {
    title: 'Primeira miniatura de Warhammer',
    video: 'rz76A0Jpp7E',
    credit: 'Duncan Rhodes Painting Academy',
    language: 'Inglês',
    technique: 'Pincel',
  },
  {
    title: 'Primeiros passos com aerógrafo',
    video: 'JQiF1a0MG4U',
    credit: 'Pintando Miniaturas',
    language: 'Português',
    technique: 'Aerógrafo',
  },
  {
    title: 'Gundam Assemble em cel shading',
    video: 'BG7vyv0xUno',
    credit: 'Erik Swinson',
    language: 'Inglês',
    technique: 'Cel shading',
  },
] as const;

const filters = ['all', 'brush', 'drybrush', 'airbrush', 'cel'] as const;

const techniqueToFilterKey: Record<string, (typeof filters)[number]> = {
  Pincel: 'brush',
  'Pincel seco': 'drybrush',
  Aerógrafo: 'airbrush',
  'Cel shading': 'cel',
};

export function StudioGallery() {
  const { t } = useStudioPreferences();
  const [filter, setFilter] = useState<(typeof filters)[number]>('all');
  const [viewport, carousel] = useEmblaCarousel({ align: 'start' });
  const reduceMotion = useReducedMotion();
  const [playing, setPlaying] = useState<string>();
  const visible =
    filter === 'all'
      ? studies
      : studies.filter((study) => techniqueToFilterKey[study.technique] === filter);

  const focusPlayer = useCallback(
    (frame: HTMLIFrameElement | null) => frame?.focus(),
    [],
  );
  const [navigation, setNavigation] = useState({
    previous: false,
    next: false,
  });

  useEffect(() => {
    if (!carousel) return;
    carousel.reInit();
    const sync = () =>
      setNavigation({
        previous: carousel.canScrollPrev(),
        next: carousel.canScrollNext(),
      });
    sync();
    carousel.on('select', sync).on('reInit', sync);
    return () => {
      carousel.off('select', sync).off('reInit', sync);
    };
  }, [carousel, filter]);

  return (
    <section className="studio-gallery" aria-labelledby="studio-gallery-title">
      <header className="studio-section-header">
        <h2 id="studio-gallery-title">
          {t.home.galleryEyebrow} <em>{t.home.galleryTitle}</em>
        </h2>
        <FilterBar
          as="div"
          variant="inline"
          role="group"
          ariaLabel={t.home.galleryFilterLabel}
          pills={filters.map((item) => ({
            id: item,
            label: t.home.galleryFilters[item],
            pressed: filter === item,
            onSelect: () => {
              setFilter(item);
              setPlaying(undefined);
            },
          }))}
        />
      </header>
      <div
        className="studio-gallery-viewport"
        ref={viewport}
        id="studio-gallery-videos"
      >
        <ul className="studio-gallery-track">
          {visible.map((study, index) => (
            <motion.li
              key={study.title}
              initial={reduceMotion ? false : { opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{
                duration: 0.22,
                delay: reduceMotion ? 0 : Math.min(index * 0.04, 0.16),
                ease: 'easeOut',
              }}
            >
              <figure className="studio-study">
                {playing === study.video ? (
                  <iframe
                    className="studio-study-video"
                    ref={focusPlayer}
                    src={youtubeEmbedUrl(study.video)}
                    title={study.title}
                    allow="autoplay; encrypted-media; picture-in-picture"
                    allowFullScreen
                  />
                ) : (
                  <motion.button
                    className="studio-study-video"
                    type="button"
                    aria-label={'Reproduzir ' + study.title}
                    onClick={() => setPlaying(study.video)}
                    whileHover={reduceMotion ? undefined : { scale: 1.02 }}
                    transition={{ duration: 0.2 }}
                  >
                    <VideoCover id={study.video} draggable={false} />
                    <span className="studio-study-play" aria-hidden="true">
                      <Play size={22} fill="currentColor" />
                    </span>
                  </motion.button>
                )}
                <figcaption>
                  <div className="studio-study-meta">
                    <small className="studio-study-technique">
                      {study.technique}
                    </small>
                    <small>
                      {study.credit} · {study.language}
                    </small>
                  </div>
                  <h3>{study.title}</h3>
                  <a
                    className="studio-study-link"
                    href={youtubeWatchUrl(study.video)}
                    target="_blank"
                    rel="noreferrer"
                    aria-label={'Ver no YouTube: ' + study.title}
                  >
                    <Youtube size={15} aria-hidden="true" /> Ver no YouTube
                  </a>
                </figcaption>
              </figure>
            </motion.li>
          ))}
        </ul>
      </div>
      <div
        className="studio-gallery-controls"
        role="group"
        aria-label="Navegar pelos vídeos"
      >
        <button
          type="button"
          className="tool-secondary"
          aria-controls="studio-gallery-videos"
          aria-label="Vídeo anterior"
          disabled={!navigation.previous}
          onClick={() => carousel?.scrollPrev(reduceMotion === true)}
        >
          <ArrowLeft aria-hidden="true" size={18} /> Anterior
        </button>
        <button
          type="button"
          className="tool-secondary"
          aria-controls="studio-gallery-videos"
          aria-label="Próximo vídeo"
          disabled={!navigation.next}
          onClick={() => carousel?.scrollNext(reduceMotion === true)}
        >
          Próximo <ArrowRight aria-hidden="true" size={18} />
        </button>
      </div>
    </section>
  );
}
