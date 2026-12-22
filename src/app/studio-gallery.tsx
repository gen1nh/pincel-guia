import { ArrowLeft, ArrowRight, Play, Youtube } from 'lucide-react';
import { motion, useReducedMotion } from 'motion/react';
import useEmblaCarousel from 'embla-carousel-react';
import { useCallback, useEffect, useState } from 'react';
import { FilterBar } from '../ui/filter-bar';
import { VideoCover, youtubeEmbedUrl, youtubeWatchUrl } from '../ui/media-card';
import { formatMessage } from '../domain/i18n';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

const studies = [
  {
    id: 'drybrushAcrilex',
    video: 'lhIJQlVcwsc',
    credit: 'Pintando Miniaturas',
    languageKey: 'pt',
    techniqueKey: 'drybrush',
  },
  {
    id: 'batman',
    video: 'VjUy1T7t6Hg',
    credit: 'Print&Paint Studio',
    languageKey: 'es',
    techniqueKey: 'airbrush',
  },
  {
    id: 'goku',
    video: 'wEua0gUq44k',
    credit: 'Pintando Miniaturas',
    languageKey: 'pt',
    techniqueKey: 'cel',
  },
  {
    id: 'warhammer',
    video: 'rz76A0Jpp7E',
    credit: 'Duncan Rhodes Painting Academy',
    languageKey: 'en',
    techniqueKey: 'brush',
  },
  {
    id: 'airbrushIntro',
    video: 'JQiF1a0MG4U',
    credit: 'Pintando Miniaturas',
    languageKey: 'pt',
    techniqueKey: 'airbrush',
  },
  {
    id: 'gundam',
    video: 'BG7vyv0xUno',
    credit: 'Erik Swinson',
    languageKey: 'en',
    techniqueKey: 'cel',
  },
] as const;

const filters = ['all', 'brush', 'drybrush', 'airbrush', 'cel'] as const;

export function StudioGallery() {
  const { t } = useStudioPreferences();
  const [filter, setFilter] = useState<(typeof filters)[number]>('all');
  const [viewport, carousel] = useEmblaCarousel({ align: 'start' });
  const reduceMotion = useReducedMotion();
  const [playing, setPlaying] = useState<string>();
  const visible =
    filter === 'all'
      ? studies
      : studies.filter((study) => study.techniqueKey === filter);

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
          {visible.map((study, index) => {
            const studyTitle = t.home.galleryStudyTitles[study.id];
            const studyLanguage = t.home.galleryLanguages[study.languageKey];
            const studyTechnique = t.home.galleryTechniques[study.techniqueKey];
            return (
              <motion.li
                key={study.id}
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
                      title={studyTitle}
                      allow="autoplay; encrypted-media; picture-in-picture"
                      allowFullScreen
                    />
                  ) : (
                    <motion.button
                      className="studio-study-video"
                      type="button"
                      aria-label={formatMessage(t.home.playStudyAria, {
                        title: studyTitle,
                      })}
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
                      <small>
                        <span className="studio-study-technique">
                          {studyTechnique}
                        </span>{' '}
                        · {study.credit} · {studyLanguage}
                      </small>
                    </div>
                    <h3>{studyTitle}</h3>
                    <a
                      className="studio-study-link"
                      href={youtubeWatchUrl(study.video)}
                      target="_blank"
                      rel="noreferrer"
                      aria-label={formatMessage(t.home.watchYoutubeAria, {
                        title: studyTitle,
                      })}
                    >
                      <Youtube size={15} aria-hidden="true" />{' '}
                      {t.home.watchYoutube}
                    </a>
                  </figcaption>
                </figure>
              </motion.li>
            );
          })}
        </ul>
      </div>
      <div
        className="studio-gallery-controls"
        role="group"
        aria-label={t.home.galleryNavAria}
      >
        <button
          type="button"
          className="tool-secondary"
          aria-controls="studio-gallery-videos"
          aria-label={t.home.galleryPrevAria}
          disabled={!navigation.previous}
          onClick={() => carousel?.scrollPrev(reduceMotion === true)}
        >
          <ArrowLeft aria-hidden="true" size={18} /> {t.home.galleryPrev}
        </button>
        <button
          type="button"
          className="tool-secondary"
          aria-controls="studio-gallery-videos"
          aria-label={t.home.galleryNextAria}
          disabled={!navigation.next}
          onClick={() => carousel?.scrollNext(reduceMotion === true)}
        >
          {t.home.galleryNext} <ArrowRight aria-hidden="true" size={18} />
        </button>
      </div>
    </section>
  );
}
