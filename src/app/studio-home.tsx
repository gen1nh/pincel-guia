import { studioHeroMedia } from './studio-hero-media';
import { useLayoutEffect, useRef, useState } from 'react';
import gsap from 'gsap';
import { ColorField } from '../ui/color-field';
import {
  prefersReducedMotion,
  useGsapScrollReveal,
} from '../ui/studio-gsap';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { ArrowUpRight } from 'lucide-react';
import { StudioGallery } from './studio-gallery';
import type { LabTool } from './studio-shortcuts';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

const quickPigments = [
  { name: 'Vermelhão', hex: '#ff6b4a' },
  { name: 'Carmim', hex: '#953033' },
  { name: 'Azul Aço', hex: '#7295da' },
  { name: 'Esmeralda', hex: '#1f6f58' },
  { name: 'Ocre', hex: '#d4933b' },
] as const;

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
  const [color, setColor] = useState('#7295da');
  const homeRef = useRef<HTMLDivElement>(null);
  const hero = useRef<HTMLElement>(null);
  const strokePath = useRef<SVGPathElement>(null);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: hero,
    offset: ['start start', 'end start'],
  });
  const photoOffset = useTransform(scrollYProgress, [0, 1], [0, 24]);

  useGsapScrollReveal(homeRef, '.home-palette, .studio-gallery');

  useLayoutEffect(() => {
    const path = strokePath.current;
    if (!path || reduceMotion || prefersReducedMotion()) return;
    const length = path.getTotalLength();
    const ctx = gsap.context(() => {
      gsap.set(path, {
        strokeDasharray: length,
        strokeDashoffset: length,
      });
      gsap.to(path, {
        strokeDashoffset: 0,
        duration: 0.65,
        delay: 0.14,
        ease: 'power3.out',
        clearProps: 'strokeDasharray,strokeDashoffset',
      });
    }, path);
    return () => ctx.revert();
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
              aria-label="Tons sugeridos"
            >
              {quickPigments.map((pigment) => (
                <button
                  key={pigment.hex}
                  type="button"
                  className="swatch-button"
                  data-cursor-color={pigment.hex}
                  title={`${pigment.name} · ${pigment.hex}`}
                  aria-label={`Selecionar ${pigment.name}`}
                  aria-pressed={color.toLowerCase() === pigment.hex}
                  style={{ background: pigment.hex }}
                  onClick={(event) => {
                    setColor(pigment.hex);
                    if (!reduceMotion && !prefersReducedMotion()) {
                      gsap.fromTo(
                        event.currentTarget,
                        { scale: 0.86 },
                        {
                          scale: 1,
                          duration: 0.28,
                          ease: 'back.out(2.2)',
                          clearProps: 'transform',
                        },
                      );
                    }
                  }}
                />
              ))}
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
      </section>

      <StudioGallery />
    </div>
  );
}
