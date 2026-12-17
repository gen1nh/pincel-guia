import { useEffect, useMemo, useState } from 'react';
import { GraduationCap, Pipette, Search, X } from 'lucide-react';
import portrait from './wikipe-tan.svg?url';
import type { Region, RegionPalettes } from './artwork-colors';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

const celPlanes = ['deep', 'shadow', 'base', 'light', 'bright'];

type ArtworkSpot = {
  index: number;
  x: number;
  y: number;
  roleFallback: string;
};

const spotsByRegion: Record<string, readonly ArtworkSpot[]> = {
  hair: [
    { index: 4, x: 46, y: 15, roleFallback: 'Brilho especular' },
    { index: 3, x: 64, y: 22, roleFallback: 'Luz' },
    { index: 2, x: 24, y: 55, roleFallback: 'Tom base' },
    { index: 1, x: 75, y: 58, roleFallback: 'Sombra' },
    { index: 0, x: 56, y: 74, roleFallback: 'Sombra profunda' },
  ],
  body: [
    { index: 4, x: 47, y: 45, roleFallback: 'Brilho especular' },
    { index: 3, x: 53, y: 48, roleFallback: 'Luz' },
    { index: 2, x: 49, y: 52, roleFallback: 'Tom base' },
    { index: 1, x: 44, y: 57, roleFallback: 'Sombra' },
    { index: 0, x: 43, y: 63, roleFallback: 'Sombra profunda' },
  ],
  clothes: [
    { index: 4, x: 66, y: 74, roleFallback: 'Brilho especular' },
    { index: 3, x: 57, y: 78, roleFallback: 'Luz' },
    { index: 2, x: 32, y: 84, roleFallback: 'Tom base' },
    { index: 1, x: 36, y: 92, roleFallback: 'Sombra' },
    { index: 0, x: 28, y: 88, roleFallback: 'Sombra profunda' },
  ],
};

export type CelPaletteStop = {
  role: string;
  hex: string;
};

export default function CelArtwork({
  palettes,
  activePalette,
  activeRegion = 'hair',
  regionLabel,
  onFindTone,
  onMixTone,
  onOpenCourse,
}: {
  palettes: RegionPalettes;
  activePalette?: readonly CelPaletteStop[];
  activeRegion?: Region;
  regionLabel?: string;
  onFindTone?: (hex: string, context: string) => void;
  onMixTone?: (hex: string, label: string) => void;
  onOpenCourse?: () => void;
}) {
  const artworkSpots = spotsByRegion[activeRegion] ?? spotsByRegion.hair!;
  const { t } = useStudioPreferences();
  const cs = t.celShading;
  const [showOriginal, setShowOriginal] = useState(false);
  const [raw, setRaw] = useState<string>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [pinnedSpot, setPinnedSpot] = useState<number | null>(null);
  const [hoveredSpot, setHoveredSpot] = useState<number | null>(null);

  useEffect(() => {
    if (raw) return;
    const request = new AbortController();
    fetch(portrait, { signal: request.signal })
      .then((response) => {
        if (!response.ok) throw new Error('SVG indisponível');
        return response.text();
      })
      .then((source) => {
        if (!request.signal.aborted) {
          setRaw(source);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!request.signal.aborted) setFailed(true);
      });
    return () => request.abort();
  }, [raw, retry]);

  const imageUrl = useMemo(() => {
    if (!raw) return undefined;
    let source = raw;
    if (!showOriginal) {
      const declarations: string[] = [];
      for (const [regionKey, stops] of Object.entries(palettes)) {
        if (!stops) continue;
        for (let index = 0; index < celPlanes.length; index++) {
          const hex = stops[index];
          if (hex) declarations.push(`--${regionKey}-${celPlanes[index]}:${hex}`);
        }
      }
      if (declarations.length > 0) {
        source = source.replace('<svg ', `<svg style="${declarations.join(';')}" `);
      }
    }
    return `data:image/svg+xml,${encodeURIComponent(source)}`;
  }, [raw, showOriginal, palettes]);

  const activeSpotIndex = hoveredSpot ?? pinnedSpot;
  const activeSpot =
    activeSpotIndex !== null
      ? artworkSpots.find((spot) => spot.index === activeSpotIndex)
      : undefined;
  const spotEntry =
    activeSpot !== undefined ? activePalette?.[activeSpot.index] : undefined;
  const spotHex =
    spotEntry?.hex ??
    palettes[activeRegion]?.[activeSpot?.index ?? 2] ??
    palettes.hair?.[activeSpot?.index ?? 2] ??
    '#d46b26';
  const spotRole = spotEntry?.role ?? activeSpot?.roleFallback ?? '';
  const zoneName = regionLabel ?? 'Cabelo';

  return (
    <figure className="cel-artwork">
      <div className="cel-artwork-bar">
        <div className="cel-artwork-meta">
          <span className="cel-artwork-label">Ilustração 2D · Wikipe-tan</span>
          <span className="studio-tag-pill is-neutral">
            {cs.sampleStudyBadge}
          </span>
        </div>
        <div className="cel-artwork-bar-actions">
          {onOpenCourse && (
            <button
              type="button"
              className="tool-secondary tool-compact"
              onClick={onOpenCourse}
            >
              <GraduationCap size={14} aria-hidden="true" />{' '}
              {cs.relatedCourseBtn}
            </button>
          )}
          <button
            type="button"
            className="tool-secondary tool-compact cel-artwork-toggle"
            disabled={!imageUrl}
            onClick={() => setShowOriginal((value) => !value)}
          >
            {showOriginal ? 'Aplicar paleta' : 'Ver cores originais'}
          </button>
        </div>
      </div>
      <div
        className="cel-stage"
        style={!imageUrl && !failed ? { aspectRatio: 400 / 342 } : undefined}
        onMouseLeave={() => setHoveredSpot(null)}
      >
        {imageUrl ? (
          <>
            <img
              className="cel-artwork-image"
              width={400}
              height={342}
              src={imageUrl}
              alt={`Wikipe-tan ${showOriginal ? 'com as cores originais' : 'com as cores escolhidas para o cabelo'}`}
            />
            {!showOriginal && activePalette && activePalette.length > 0 && (
              <div
                className="cel-hotspot-layer"
                role="group"
                aria-label={cs.hotspotGroupLabel}
              >
                {artworkSpots.map((spot) => {
                  const tone = activePalette[spot.index];
                  const hex = tone?.hex ?? '#d46b26';
                  const role = tone?.role ?? spot.roleFallback;
                  const isOpen = activeSpotIndex === spot.index;
                  return (
                    <button
                      key={spot.index}
                      type="button"
                      className={`cel-hotspot ${isOpen ? 'is-active' : ''}`}
                      style={{
                        left: `${spot.x}%`,
                        top: `${spot.y}%`,
                        ['--spot-color' as string]: hex,
                      }}
                      aria-label={`${zoneName} · ${role} (${hex})`}
                      aria-expanded={isOpen}
                      onMouseEnter={() => setHoveredSpot(spot.index)}
                      onFocus={() => setHoveredSpot(spot.index)}
                      onClick={() =>
                        setPinnedSpot((current) =>
                          current === spot.index ? null : spot.index,
                        )
                      }
                    >
                      <span className="cel-hotspot-dot" aria-hidden="true" />
                    </button>
                  );
                })}
              </div>
            )}
            {activeSpot && !showOriginal && (
              <div
                className="cel-artwork-tooltip"
                role="region"
                aria-label={`${zoneName} · ${spotRole}`}
              >
                <div className="cel-tooltip-head">
                  <span
                    className="cel-tooltip-swatch"
                    style={{ background: spotHex }}
                    aria-hidden="true"
                  />
                  <div className="cel-tooltip-meta">
                    <strong>
                      {zoneName} · {spotRole}
                    </strong>
                    <code>{spotHex.toUpperCase()}</code>
                  </div>
                  <button
                    type="button"
                    className="cel-tooltip-close"
                    aria-label={t.common.close}
                    onClick={() => {
                      setHoveredSpot(null);
                      setPinnedSpot(null);
                    }}
                  >
                    <X size={13} aria-hidden="true" />
                  </button>
                </div>
                <div className="cel-tooltip-actions">
                  {onFindTone && (
                    <button
                      type="button"
                      className="tool-primary tool-compact"
                      onClick={() => onFindTone(spotHex, `${spotRole} · ${zoneName}`)}
                    >
                      <Search size={13} aria-hidden="true" /> {cs.findToneBtn}
                    </button>
                  )}
                  {onMixTone && (
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={() => onMixTone(spotHex, `${spotRole} · ${zoneName}`)}
                    >
                      <Pipette size={13} aria-hidden="true" /> {cs.mixToneBtn}
                    </button>
                  )}
                  {onOpenCourse && (
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={onOpenCourse}
                    >
                      <GraduationCap size={13} aria-hidden="true" />{' '}
                      {cs.relatedCourseShort}
                    </button>
                  )}
                </div>
              </div>
            )}
          </>
        ) : (
          <p className="cel-artwork-loading" role={failed ? 'alert' : 'status'}>
            {failed
              ? 'Não foi possível carregar esta ilustração.'
              : 'Carregando ilustração…'}
          </p>
        )}
        {!imageUrl && failed && (
          <button
            className="tool-secondary cel-artwork-retry"
            type="button"
            onClick={() => {
              setFailed(false);
              setRetry((value) => value + 1);
            }}
          >
            Tentar novamente
          </button>
        )}
      </div>
      <figcaption>
        <a
          href="https://commons.wikimedia.org/wiki/File:Wikipe-tan_full_length.svg"
          target="_blank"
          rel="noreferrer"
        >
          Wikipe-tan
        </a>
        {' · Arte de Kasuga, vetor de Editor at Large · '}
        <a
          href="https://creativecommons.org/licenses/by-sa/3.0/"
          target="_blank"
          rel="noreferrer"
        >
          CC BY-SA 3.0
        </a>
        {
          ' · Recorte e planos de cor adaptados pelo Pincel Guia (MiniPaint Lab à época)'
        }
      </figcaption>
    </figure>
  );
}
