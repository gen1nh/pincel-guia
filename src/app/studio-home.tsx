import { studioHeroMedia } from './studio-hero-media';
import { useLayoutEffect, useRef, useState } from 'react';
import { ColorField } from '../ui/color-field';
import {
  prefersReducedMotion,
  useScrollReveal,
} from '../ui/studio-motion';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { StudioGallery } from './studio-gallery';
import type { LabTool } from './studio-shortcuts';
import { formatMessage } from '../domain/i18n';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

const quickPigments = [
  { key: 'vermilion', hex: '#ff6b4a' },
  { key: 'crimson', hex: '#953033' },
  { key: 'steelBlue', hex: '#7295da' },
  { key: 'emerald', hex: '#1f6f58' },
  { key: 'ochre', hex: '#d4933b' },
] as const;

const homeColorKey = 'minipaint:home-color:v1';

function readStoredHomeColor(): string {
  try {
    const stored = localStorage.getItem(homeColorKey);
    return stored && /^#[0-9a-f]{6}$/i.test(stored) ? stored : '#7295da';
  } catch {
    return '#7295da';
  }
}

export function StudioHome({
  hasDraft,
  onAcademy,
  onFind,
  onOpen,
}: {
  hasDraft: boolean;
  onAcademy: () => void;
  onFind: (hex: string) => void;
  onOpen: (tool: LabTool) => void;
}) {
  const { t } = useStudioPreferences();
  const [color, setColorState] = useState<string>(readStoredHomeColor);
  const setColor = (next: string) => {
    setColorState(next);
    try {
      if (/^#[0-9a-f]{6}$/i.test(next)) {
        localStorage.setItem(homeColorKey, next);
      }
    } catch {
      // Safe fallback when storage is unavailable
    }
  };
  const homeRef = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const strokePath = useRef<SVGPathElement>(null);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: hero,
    offset: ['start start', 'end start'],
  });
  const photoOffset = useTransform(scrollYProgress, [0, 1], [0, 24]);

  useScrollReveal(homeRef, '.home-palette, .studio-gallery');

  useLayoutEffect(() => {
    const path = strokePath.current;
    if (
      !path ||
      reduceMotion ||
      prefersReducedMotion() ||
      typeof path.animate !== 'function'
    ) {
      return;
    }
    const length = path.getTotalLength();
    const anim = path.animate(
      [
        { strokeDasharray: `${length}`, strokeDashoffset: `${length}` },
        { strokeDasharray: `${length}`, strokeDashoffset: '0' },
      ],
      {
        duration: 650,
        delay: 140,
        easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
        fill: 'backwards',
      },
    );
    return () => anim.cancel();
  }, [reduceMotion]);

  return (
    <div className="studio-home" ref={homeRef}>
      <section className="studio-hero" ref={hero}>
        <div className="studio-hero-top">
          <div className="studio-hero-intro">
              <motion.h1
              tabIndex={-1}
              initial={reduceMotion ? false : { y: 10 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.28, ease: 'easeOut' }}
            >
              {t.home.heroLine1}
              <br />
              <motion.em
                initial={reduceMotion ? false : { y: 12 }}
                animate={{ y: 0 }}
                transition={{
                  duration: reduceMotion ? 0 : 0.36,
                  ease: 'easeOut',
                }}
              >
                {t.home.heroLine2}
              </motion.em>
              <svg
                className="studio-hero-brushstroke"
                viewBox="0 0 260 18"
                fill="none"
                aria-hidden="true"
              >
                <path
                  ref={strokePath}
                  d="M4 12 C62 3, 185 4, 256 10"
                  stroke="currentColor"
                  strokeWidth="4"
                  strokeLinecap="round"
                />
              </svg>
            </motion.h1>
            <motion.p
              className="studio-hero-lead"
              initial={reduceMotion ? false : { y: 8 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.28, delay: 0.04, ease: 'easeOut' }}
            >
              {t.home.heroLead}
            </motion.p>
            <motion.div
              className="studio-hero-actions"
              initial={reduceMotion ? false : { y: 8 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.28, delay: 0.08, ease: 'easeOut' }}
            >
              <motion.button
                className="tool-primary"
                onClick={() => onOpen('lab')}
                whileHover={reduceMotion ? undefined : { y: -1 }}
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              >
                {hasDraft ? t.home.ctaResumeMix : t.home.ctaStartMix}
              </motion.button>
              <motion.button
                type="button"
                className="tool-secondary"
                id="home-first-lesson"
                onClick={onAcademy}
                whileHover={reduceMotion ? undefined : { y: -1 }}
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              >
                {t.home.ctaFirstMini}{' '}
                <ArrowUpRight size={16} aria-hidden="true" />
              </motion.button>
            </motion.div>
            <p className="home-trust-note">{t.home.trustNote}</p>
          </div>

          <figure className="studio-hero-figure">
            <div className="studio-hero-photo">
              <motion.img
                {...studioHeroMedia}
                decoding="sync"
                width={1600}
                height={900}
                alt="Busto de orc pintado à mão sobre base escura ao lado de paleta úmida, pincéis finos e frascos de tinta"
                style={{ y: reduceMotion ? 0 : photoOffset }}
              />
            </div>
          </figure>
        </div>

        <form
          className="home-palette"
          aria-label="Buscar por cor"
          onSubmit={(event) => {
            event.preventDefault();
            onFind(color);
          }}
        >
          <div className="home-palette-main">
            <div className="home-palette-copy">
              <strong>{t.home.paletteTitle}</strong>
              <p>{t.home.paletteSubtitle}</p>
            </div>
            <div
              className="home-palette-swatches"
              role="group"
              aria-label={t.home.suggestedTonesAria}
            >
              {quickPigments.map((pigment) => {
                const pigmentName = t.home.quickPigments[pigment.key];
                return (
                <button
                  key={pigment.hex}
                  type="button"
                  className="swatch-button"
                  data-cursor-color={pigment.hex}
                  title={`${pigmentName} · ${pigment.hex}`}
                  aria-label={formatMessage(t.home.selectColorAria, {
                    name: pigmentName,
                  })}
                  aria-pressed={color.toLowerCase() === pigment.hex}
                  style={{ background: pigment.hex }}
                  onClick={(event) => {
                    setColor(pigment.hex);
                    if (
                      !reduceMotion &&
                      !prefersReducedMotion() &&
                      typeof event.currentTarget.animate === 'function'
                    ) {
                      event.currentTarget.animate(
                        [{ transform: 'scale(0.86)' }, { transform: 'scale(1)' }],
                        {
                          duration: 280,
                          easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
                        },
                      );
                    }
                  }}
                />
                );
              })}
            </div>
          </div>

          <div className="home-palette-dock">
            <ColorField
              label={t.home.paletteFieldLabel}
              hex={color}
              onChange={setColor}
            />
            <motion.button
              type="submit"
              className="tool-primary"
              whileHover={reduceMotion ? undefined : { y: -1 }}
              whileTap={reduceMotion ? undefined : { scale: 0.98 }}
            >
              {t.home.paletteSearchButton}
            </motion.button>
          </div>
        </form>

        <nav className="home-tools-strip" aria-label={t.home.toolsStripAria}>
          <span className="home-tools-label">{t.home.toolsStripLabel}</span>
          <div className="home-tools-links">
            {(
              [
                ['colors', t.shortcuts.colors.title],
                ['ai', t.shortcuts.ai.title],
                ['cel', t.shortcuts.cel.title],
                ['atelier', t.shortcuts.atelier.title],
                ['wishlist', t.shortcuts.wishlist.title],
                ['costs', t.nav.costs],
                ['laboratory', t.nav.laboratoryFull],
              ] as const
            ).map(([toolId, label]) => (
              <button
                key={toolId}
                type="button"
                className="tool-secondary tool-compact home-tool-pill"
                onClick={() => onOpen(toolId)}
              >
                {label} <ArrowUpRight size={14} aria-hidden="true" />
              </button>
            ))}
          </div>
        </nav>
      </section>

      <StudioGallery />
    </div>
  );
}
