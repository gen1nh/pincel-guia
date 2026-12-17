import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { Pipette, X } from 'lucide-react';
import './color-field.css';

const presetSwatches = [
  { name: 'Preto', hex: '#1d1e22' },
  { name: 'Branco', hex: '#f2efe9' },
  { name: 'Pele', hex: '#e8b699' },
  { name: 'Ocre', hex: '#c88a36' },
  { name: 'Vermelho', hex: '#b82d32' },
  { name: 'Azul', hex: '#2a579a' },
  { name: 'Verde', hex: '#3b6e45' },
  { name: 'Cinza', hex: '#7c8088' },
] as const;

type Hsv = { h: number; s: number; v: number };

function normalizeHex(raw: string): string | undefined {
  const clean = raw.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return '#' + clean.toLowerCase();
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return (
      '#' +
      clean
        .split('')
        .map((c) => c + c)
        .join('')
        .toLowerCase()
    );
  }
  return undefined;
}

function hexToHsv(hex: string): Hsv {
  const norm = normalizeHex(hex) ?? '#808080';
  const r = parseInt(norm.slice(1, 3), 16) / 255;
  const g = parseInt(norm.slice(3, 5), 16) / 255;
  const b = parseInt(norm.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;
  if (delta > 0) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max === 0 ? 0 : delta / max;
  return { h: Math.round(h), s, v: max };
}

function hsvToHex(h: number, s: number, v: number): string {
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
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

export function ColorField({
  label,
  hex,
  onChange,
}: {
  label: string;
  hex: string;
  onChange: (hex: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(hex);
  const [hue, setHue] = useState(() => hexToHsv(hex).h);
  const [prevHex, setPrevHex] = useState(hex);
  if (hex !== prevHex) {
    setPrevHex(hex);
    setDraft(hex);
    const parsed = hexToHsv(hex);
    if (parsed.s > 0.02 && parsed.v > 0.02) {
      setHue(parsed.h);
    }
  }
  const [coords, setCoords] = useState<{ top: number; left: number }>({
    top: 0,
    left: 0,
  });
  const [portalHost, setPortalHost] = useState<Element | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const padRef = useRef<HTMLDivElement>(null);
  const inputId = useId();
  const popoverId = useId();
  const eyeDropperSupported =
    typeof window !== 'undefined' && 'EyeDropper' in window;

  useLayoutEffect(() => {
    if (!open || !triggerRef.current) return;
    function place() {
      const trigger = triggerRef.current;
      if (!trigger) return;
      setPortalHost(trigger.closest('.studio') ?? document.body);
      const rect = trigger.getBoundingClientRect();
      const width = Math.min(276, window.innerWidth - 24);
      const estHeight = popoverRef.current?.offsetHeight ?? 316;
      const left = Math.max(
        12,
        Math.min(rect.left, window.innerWidth - width - 12),
      );
      const below = rect.bottom + 8;
      const fitsBelow = below + estHeight <= window.innerHeight - 12;
      const top = fitsBelow
        ? below
        : Math.max(12, rect.top - estHeight - 8);
      setCoords({ top, left });
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node | null;
      if (
        popoverRef.current?.contains(target) ||
        triggerRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.stopPropagation();
        setOpen(false);
        triggerRef.current?.focus();
      }
    }
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const hsv = hexToHsv(hex);

  function pickPad(clientX: number, clientY: number) {
    const pad = padRef.current;
    if (!pad) return;
    const rect = pad.getBoundingClientRect();
    const s = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const v = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    onChange(hsvToHex(hue, s, v));
  }

  async function pickScreenEyeDropper() {
    type EyeDropperCtor = new () => { open: () => Promise<{ sRGBHex: string }> };
    const EyeDropperApi = (
      window as unknown as { EyeDropper?: EyeDropperCtor }
    ).EyeDropper;
    if (!EyeDropperApi) return;
    try {
      const result = await new EyeDropperApi().open();
      const norm = normalizeHex(result.sRGBHex);
      if (norm) onChange(norm);
    } catch {
      /* Cancelado pelo usuário */
    }
  }

  return (
    <div className="color-field">
      <button
        type="button"
        ref={triggerRef}
        className="color-field-sample"
        style={{ '--swatch': hex } as CSSProperties}
        aria-label="Abrir seletor visual"
        title={`Abrir seletor visual (${label})`}
        aria-expanded={open}
        aria-controls={open ? popoverId : undefined}
        onClick={() => setOpen((was) => !was)}
      >
        <span className="color-field-icon" aria-hidden="true">
          <Pipette size={18} />
        </span>
      </button>
      <div className="color-field-caption">
        <label htmlFor={inputId}>
          <strong>{label}</strong>
        </label>
        <input
          id={inputId}
          type="text"
          className="color-field-hex-input"
          aria-label={label}
          value={draft}
          maxLength={7}
          spellCheck={false}
          autoComplete="off"
          onChange={(event) => {
            const value = event.target.value;
            setDraft(value);
            const normalized = normalizeHex(value);
            if (normalized && value.trim().length >= 6) {
              onChange(normalized);
            }
          }}
          onBlur={() => {
            const normalized = normalizeHex(draft);
            if (normalized) {
              setDraft(normalized);
              onChange(normalized);
            } else {
              setDraft(hex);
            }
          }}
        />
      </div>
      {open &&
        portalHost &&
        createPortal(
          <div
            id={popoverId}
            ref={popoverRef}
            className="color-field-popover"
            role="dialog"
            aria-label={`Seletor de cor: ${label}`}
            style={{ top: coords.top, left: coords.left }}
          >
            <div className="color-popover-head">
              <span
                className="color-popover-preview"
                style={{ background: hex }}
                aria-hidden="true"
              />
              <code>{hex}</code>
              <div className="color-popover-actions">
                {eyeDropperSupported && (
                  <button
                    type="button"
                    className="color-popover-btn"
                    aria-label="Capturar cor da tela"
                    onClick={() => void pickScreenEyeDropper()}
                  >
                    <Pipette size={14} aria-hidden="true" />
                  </button>
                )}
                <button
                  type="button"
                  className="color-popover-btn"
                  aria-label="Fechar seletor"
                  onClick={() => {
                    setOpen(false);
                    triggerRef.current?.focus();
                  }}
                >
                  <X size={14} aria-hidden="true" />
                </button>
              </div>
            </div>

            <div
              ref={padRef}
              className="color-popover-pad"
              tabIndex={0}
              role="slider"
              aria-label="Saturação e luminosidade"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(hsv.v * 100)}
              aria-valuetext={`${Math.round(hsv.s * 100)}% saturação, ${Math.round(hsv.v * 100)}% brilho`}
              style={{
                backgroundColor: `hsl(${hue}, 100%, 50%)`,
              }}
              onPointerDown={(event) => {
                event.currentTarget.setPointerCapture(event.pointerId);
                pickPad(event.clientX, event.clientY);
              }}
              onPointerMove={(event) => {
                if (event.buttons === 1) pickPad(event.clientX, event.clientY);
              }}
              onKeyDown={(event) => {
                const step = event.shiftKey ? 0.1 : 0.03;
                let s = hsv.s;
                let v = hsv.v;
                if (event.key === 'ArrowRight') s = Math.min(1, s + step);
                else if (event.key === 'ArrowLeft') s = Math.max(0, s - step);
                else if (event.key === 'ArrowUp') v = Math.min(1, v + step);
                else if (event.key === 'ArrowDown') v = Math.max(0, v - step);
                else return;
                event.preventDefault();
                onChange(hsvToHex(hue, s, v));
              }}
            >
              <span
                className="color-popover-reticle"
                style={{
                  left: `${hsv.s * 100}%`,
                  top: `${(1 - hsv.v) * 100}%`,
                }}
              />
            </div>

            <label className="color-popover-hue-wrap">
              <span className="sr-only">Matiz</span>
              <input
                type="range"
                className="color-popover-hue"
                min={0}
                max={359}
                value={hue}
                onChange={(event) => {
                  const nextHue = Number(event.target.value);
                  setHue(nextHue);
                  onChange(
                    hsvToHex(
                      nextHue,
                      hsv.s < 0.04 ? 0.75 : hsv.s,
                      hsv.v < 0.04 ? 0.85 : hsv.v,
                    ),
                  );
                }}
              />
            </label>

            <div className="color-popover-presets" role="group" aria-label="Cores rápidas">
              {presetSwatches.map((preset) => (
                <button
                  key={preset.hex}
                  type="button"
                  title={preset.name}
                  aria-label={preset.name}
                  aria-pressed={hex.toLowerCase() === preset.hex}
                  style={{ background: preset.hex }}
                  onClick={() => onChange(preset.hex)}
                />
              ))}
            </div>
          </div>,
          portalHost,
        )}
    </div>
  );
}
