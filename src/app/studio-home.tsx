import { studioHeroMedia } from './studio-hero-media';
import { useRef, useState } from 'react';
import { ColorField } from '../ui/color-field';
import { useScrollReveal } from '../ui/studio-motion';
import {
  motion,
  useReducedMotion,
  useScroll,
  useTransform,
} from 'motion/react';
import { StudioGallery } from './studio-gallery';
import type { LabTool } from './studio-shortcuts';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

const homeColorKey = 'minipaint:home-color:v1';

// Mesmas cores rapidas do seletor visual: o segundo campo do painel
// (Cor desejada no Figma) escolhe uma delas sem inventar dado novo.
const colorPresets = [
  { nameKey: 'presetBlack', hex: '#1d1e22' },
  { nameKey: 'presetWhite', hex: '#f2efe9' },
  { nameKey: 'presetSkin', hex: '#e8b699' },
  { nameKey: 'presetOchre', hex: '#c88a36' },
  { nameKey: 'presetRed', hex: '#b82d32' },
  { nameKey: 'presetBlue', hex: '#2a579a' },
  { nameKey: 'presetGreen', hex: '#3b6e45' },
  { nameKey: 'presetGray', hex: '#7c8088' },
] as const;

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
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({
    target: hero,
    offset: ['start start', 'end start'],
  });
  const photoOffset = useTransform(scrollYProgress, [0, 1], [0, 24]);
  const presetValue =
    colorPresets.find(
      (preset) => preset.hex.toLowerCase() === color.toLowerCase(),
    )?.hex ?? '';

  useScrollReveal(homeRef, '.home-palette, .studio-gallery');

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
              {t.home.heroLine1} {t.home.heroLine2}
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
                {t.home.ctaStartMix}
              </motion.button>
              <motion.button
                type="button"
                className="tool-secondary"
                id="home-first-lesson"
                onClick={onAcademy}
                whileHover={reduceMotion ? undefined : { y: -1 }}
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              >
                {t.home.ctaFirstMini}
              </motion.button>
            </motion.div>
            <p className="studio-hero-trust">{t.home.trustNote}</p>
            {hasDraft && (
              <motion.button
                type="button"
                className="tool-secondary studio-hero-resume"
                onClick={() => onOpen('lab')}
                whileHover={reduceMotion ? undefined : { y: -1 }}
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              >
                {t.home.ctaResumeMix}
              </motion.button>
            )}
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
          <div className="home-palette-copy">
            <strong>{t.home.paletteTitle}</strong>
            <p>{t.home.paletteSubtitle}</p>
          </div>
          <div className="home-palette-fields">
            <ColorField
              label={t.home.paletteFieldLabel}
              hex={color}
              onChange={setColor}
            />
            <label className="home-palette-field">
              <span>{t.colorSearch.targetLabel}</span>
              <select
                value={presetValue}
                onChange={(event) => {
                  if (event.target.value) setColor(event.target.value);
                }}
              >
                <option value="">{color.toUpperCase()}</option>
                {colorPresets.map((preset) => (
                  <option key={preset.hex} value={preset.hex}>
                    {t.common[preset.nameKey]}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="home-palette-actions">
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

      <StudioGallery onAcademy={onAcademy} />
    </div>
  );
}
