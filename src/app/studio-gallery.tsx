import { motion, useReducedMotion } from 'motion/react';
import { useCallback, useState } from 'react';
import { VideoCover, youtubeEmbedUrl } from '../ui/media-card';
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
    id: 'goku',
    video: 'wEua0gUq44k',
    credit: 'Pintando Miniaturas',
    languageKey: 'pt',
    techniqueKey: 'cel',
  },
  {
    id: 'airbrushIntro',
    video: 'JQiF1a0MG4U',
    credit: 'Pintando Miniaturas',
    languageKey: 'pt',
    techniqueKey: 'airbrush',
  },
] as const;

export function StudioGallery({ onAcademy }: { onAcademy: () => void }) {
  const { t } = useStudioPreferences();
  const reduceMotion = useReducedMotion();
  const [playing, setPlaying] = useState<string>();
  const visible = studies;

  const focusPlayer = useCallback(
    (frame: HTMLIFrameElement | null) => frame?.focus(),
    [],
  );

  return (
    <section className="studio-gallery" aria-labelledby="studio-gallery-title">
      <header className="studio-section-header">
        <h2 id="studio-gallery-title">
          {t.home.galleryEyebrow} {t.home.galleryTitle}
        </h2>
      </header>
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
                  <span className="studio-study-video">
                    <iframe
                      ref={focusPlayer}
                      src={youtubeEmbedUrl(study.video)}
                      title={studyTitle}
                      allow="autoplay; encrypted-media; picture-in-picture"
                      allowFullScreen
                    />
                  </span>
                ) : (
                  <motion.button
                    className="studio-study-video"
                    type="button"
                    aria-label={formatMessage(t.home.playStudyAria, {
                      title: studyTitle,
                    })}
                    onClick={() => setPlaying(study.video)}
                  >
                    <VideoCover id={study.video} draggable={false} />
                  </motion.button>
                )}
                <figcaption>
                  <h3>{studyTitle}</h3>
                  <div className="studio-study-meta">
                    <span>
                      {studyTechnique} · {t.home.videoLabel}
                    </span>
                    <span className="sr-only">
                      {study.credit} · {studyLanguage}
                    </span>
                  </div>
                </figcaption>
              </figure>
            </motion.li>
          );
        })}
      </ul>
      <button
        type="button"
        className="tool-secondary studio-gallery-academy"
        onClick={onAcademy}
      >
        {t.home.galleryAcademy}
      </button>
    </section>
  );
}
