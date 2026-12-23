import { studioHeroMedia } from './studio-hero-media';
import { useRef, useState, type CSSProperties } from 'react';
import { ArrowRight, Check, ChevronDown } from 'lucide-react';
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

// Cores rápidas do seletor aberto do Figma (seletor-de-cor-aberto):
// seis swatches nomeados, Azul Aço é a cor inicial #7295DA.
const colorPresets = [
  { nameKey: 'presetBlack', hex: '#1d1e22' },
  { nameKey: 'presetWhite', hex: '#f2efe9' },
  { nameKey: 'presetSkin', hex: '#e8b699' },
  { nameKey: 'presetOchre', hex: '#c88a36' },
  { nameKey: 'presetRed', hex: '#b82d32' },
  { nameKey: 'presetSteelBlue', hex: '#7295da' },
] as const;

function readStoredHomeColor(): string {
  try {
    const stored = localStorage.getItem(homeColorKey);
    return stored && /^#[0-9a-f]{6}$/i.test(stored) ? stored : '#7295da';
  } catch {
    return '#7295da';
  }
}

type Hsl = { h: number; s: number; l: number };

function hexToHsl(hex: string): Hsl {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const delta = max - min;
  const s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
  let h = 0;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h: Math.round(h), s, l };
}

function hslToHex({ h, s, l }: Hsl): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let rp = 0;
  let gp = 0;
  let bp = 0;
  if (h < 60) [rp, gp, bp] = [c, x, 0];
  else if (h < 120) [rp, gp, bp] = [x, c, 0];
  else if (h < 180) [rp, gp, bp] = [0, c, x];
  else if (h < 240) [rp, gp, bp] = [0, x, c];
  else if (h < 300) [rp, gp, bp] = [x, 0, c];
  else [rp, gp, bp] = [c, 0, x];
  return (
    '#' +
    [rp + m, gp + m, bp + m]
      .map((channel) =>
        Math.round(Math.max(0, Math.min(255, channel * 255)))
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

export function StudioHome({
  onAcademy,
  onExtract,
  onFind,
  onOpen,
}: {
  onAcademy: () => void;
  onExtract: () => void;
  onFind: (hex: string) => void;
  onOpen: (tool: LabTool) => void;
}) {
  const { t } = useStudioPreferences();
  const [color, setColorState] = useState<string>(readStoredHomeColor);
  const [pickerOpen, setPickerOpen] = useState(false);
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

  useScrollReveal(homeRef, '.studio-gallery');

  const hsl = hexToHsl(color);
  const presetName = (nameKey: (typeof colorPresets)[number]['nameKey']) =>
    nameKey === 'presetSteelBlue' ? t.home.presetSteelBlue : t.common[nameKey];
  const activePreset = colorPresets.find(
    (preset) => preset.hex.toLowerCase() === color.toLowerCase(),
  );
  const colorLabel = `${color.toUpperCase()}${activePreset ? ` · ${presetName(activePreset.nameKey)}` : ''}`;
  const saturationPercent = Math.round(hsl.s * 100);

  if (pickerOpen) {
    return (
      <div className="studio-home" ref={homeRef}>
        <section className="home-picker" aria-labelledby="home-picker-title">
          <h1 id="home-picker-title" tabIndex={-1}>
            {t.home.paletteTitle}
          </h1>
          <label className="home-picker-field">
            <span>{t.colorSearch.targetLabel}</span>
            <span
              className="home-picker-select"
              style={{ '--swatch': color } as CSSProperties}
            >
              <select
                value={activePreset?.hex ?? ''}
                onChange={(event) => {
                  if (event.target.value) setColor(event.target.value);
                }}
              >
                {!activePreset && <option value="">{colorLabel}</option>}
                {colorPresets.map((preset) => (
                  <option key={preset.hex} value={preset.hex}>
                    {preset.hex.toUpperCase()} · {presetName(preset.nameKey)}
                  </option>
                ))}
              </select>
              <ChevronDown size={20} aria-hidden="true" />
            </span>
          </label>

          <div className="home-picker-adjust">
            <h2>{t.home.adjustColor}</h2>
            <label className="home-picker-slider">
              <span>
                {t.common.saturationLightness}
                <strong>{saturationPercent}%</strong>
              </span>
              <input
                type="range"
                min={0}
                max={100}
                value={saturationPercent}
                style={
                  { '--range-fill': `${saturationPercent}%` } as CSSProperties
                }
                onChange={(event) =>
                  setColor(
                    hslToHex({
                      ...hsl,
                      s: Number(event.target.value) / 100,
                    }),
                  )
                }
              />
            </label>
            <label className="home-picker-slider">
              <span>
                {t.common.hue}
                <strong>{hsl.h}°</strong>
              </span>
              <input
                type="range"
                min={0}
                max={359}
                value={hsl.h}
                style={
                  { '--range-fill': `${(hsl.h / 359) * 100}%` } as CSSProperties
                }
                onChange={(event) =>
                  setColor(
                    hslToHex({
                      ...hsl,
                      h: Number(event.target.value),
                      s: hsl.s < 0.04 ? 0.62 : hsl.s,
                      l: hsl.l < 0.04 || hsl.l > 0.96 ? 0.62 : hsl.l,
                    }),
                  )
                }
              />
            </label>
          </div>

          <div className="home-picker-quick">
            <h2>{t.common.quickColors}</h2>
            <div
              className="home-picker-swatches"
              role="group"
              aria-label={t.common.quickColors}
            >
              {colorPresets.map((preset) => {
                const selected =
                  preset.hex.toLowerCase() === color.toLowerCase();
                return (
                  <button
                    key={preset.hex}
                    type="button"
                    className="home-picker-swatch"
                    aria-pressed={selected}
                    onClick={() => setColor(preset.hex)}
                  >
                    <span
                      className="home-picker-swatch-chip"
                      style={{ background: preset.hex }}
                    >
                      {selected && (
                        <span className="home-picker-swatch-check">
                          <Check size={14} aria-hidden="true" />
                        </span>
                      )}
                    </span>
                    <span>{presetName(preset.nameKey)}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="home-picker-actions">
            <button
              type="button"
              className="tool-secondary"
              onClick={onExtract}
            >
              {t.home.extractFromPhoto}
            </button>
            <button
              type="button"
              className="tool-primary"
              onClick={() => onFind(color)}
            >
              {t.home.paletteSearchButton}
            </button>
            <button
              type="button"
              className="tool-secondary"
              onClick={() => setPickerOpen(false)}
            >
              {t.home.closePicker}
            </button>
          </div>
        </section>
      </div>
    );
  }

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
              <span className="studio-hero-line">{t.home.heroLine1}</span>
              <span className="studio-hero-line studio-hero-line--serif">
                {t.home.heroLine2}
              </span>
            </motion.h1>
            <svg
              className="studio-hero-brushstroke"
              viewBox="0 0 220 14"
              aria-hidden="true"
              focusable="false"
            >
              <path
                d="M4 9 C 48 3, 96 12, 140 7 C 172 4, 198 6, 216 5"
                fill="none"
                stroke="var(--accent-brand)"
                strokeWidth="5"
                strokeLinecap="round"
              />
            </svg>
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
                type="button"
                className="tool-secondary"
                id="home-first-lesson"
                onClick={onAcademy}
                whileHover={reduceMotion ? undefined : { y: -1 }}
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              >
                {t.home.ctaFirstMini}
              </motion.button>
              <motion.button
                type="button"
                className="tool-primary"
                onClick={() => onOpen('lab')}
                whileHover={reduceMotion ? undefined : { y: -1 }}
                whileTap={reduceMotion ? undefined : { scale: 0.98 }}
              >
                {t.home.ctaStartMix}
              </motion.button>
            </motion.div>
            <button
              type="button"
              className="studio-hero-choose-color"
              aria-expanded={pickerOpen}
              onClick={() => setPickerOpen(true)}
            >
              {t.home.chooseColorLink}
              <ArrowRight size={18} aria-hidden="true" />
            </button>
            <p className="studio-hero-trust">{t.home.trustNote}</p>
          </div>

          <figure className="studio-hero-figure">
            <div className="studio-hero-photo">
              <motion.img
                {...studioHeroMedia}
                decoding="sync"
                width={786}
                height={382}
                alt="Miniatura de dragão vermelho pintada à mão, de asas abertas sobre fundo escuro"
                style={{ y: reduceMotion ? 0 : photoOffset }}
              />
            </div>
          </figure>
        </div>
      </section>

      <StudioGallery onAcademy={onAcademy} />
    </div>
  );
}
