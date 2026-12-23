import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { lazyWithRetry } from '../../ui/lazy-retry';
import { useStaggerEntrance } from '../../ui/studio-motion';
import {
  navigateStudio,
  onStudioBack,
  readStudioHistory,
  readStudioPath,
} from '../../infrastructure/studio-navigation';
import { Check, RotateCcw } from 'lucide-react';
import type { CustomCelModelSource } from './cel-model';
import { celPalette } from '../../domain/color/cel-palette';
import {
  celShareMatchesDraft,
  decodeCelShareParam,
  encodeCelShareParam,
  type CelShareRegion,
} from '../../domain/color/share-link';
import { ConfirmDialog } from '../../ui/studio-dialog';
import {
  readCelDraft,
  writeCelDraft,
} from '../../infrastructure/cel-draft-store';
import { copyTextToClipboard } from '../../infrastructure/file-io';
import { useStudioNotice } from '../../ui/studio-notice';
import { CatalogPicker } from '../../ui/catalog-picker';
import type { CatalogPaint } from '../../domain/color/catalog';
import { regions, type Region, type RegionPalettes } from './artwork-colors';
import { celModels } from './model-catalog';
import CelArtwork from './cel-artwork';
import {
  PaletteActions,
  nearestPaintsForTones,
} from '../../ui/palette-actions';
import { useCatalogWhenIdle } from '../../infrastructure/use-catalog';
import { StudioHeading } from '../../ui/studio-heading';
import { StudioLoader } from '../../ui/studio-loader';
import { moduleGuides } from '../../domain/module-guides';
import { rangeFillPercent } from '../../ui/range-fill';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { formatMessage } from '../../domain/i18n';
import '../../ui/tool-panels.css';
import './cel-shading.css';

type RegionSettings = {
  paint?: CatalogPaint;
  contrast: number;
  temperature: number;
};

const CelModelViewer = lazyWithRetry(() => import('./cel-model-viewer'));

const defaultSettings: RegionSettings = { contrast: 0.8, temperature: 0 };

function readCelRoute() {
  const parts = readStudioPath().split('?')[0]!.replace(/\/+$/, '').split('/');
  if (parts[0] !== 'cel-shading' || parts[1] !== '3d') {
    return { threeDimensional: false, modelId: undefined };
  }
  const known = celModels.find((m) => m.id === parts[2])?.id;
  return { threeDimensional: true, modelId: known };
}

function readSharedCelState() {
  try {
    const raw = new URLSearchParams(window.location.search).get('c');
    return raw ? decodeCelShareParam(raw) : undefined;
  } catch {
    return undefined;
  }
}

function settingsFromShare(
  regionsMap: Record<string, CelShareRegion>,
): Partial<Record<Region, RegionSettings>> {
  const next: Partial<Record<Region, RegionSettings>> = {};
  for (const [key, entry] of Object.entries(regionsMap)) {
    next[key as Region] = {
      contrast: entry.contrast,
      temperature: entry.temperature,
      paint: {
        brand: entry.brand ?? '',
        name: entry.name ?? entry.hex.toUpperCase(),
        code: '',
        range: '',
        hex: entry.hex,
      },
    };
  }
  return next;
}

export function CelShading({
  onFind,
  onMixTone,
  incomingContext,
  incomingCustomModel,
  onOpenInBudget,
  onOpenCourse,
  onOpenAtelier,
  onOpenBudget,
  onOpenWishlist,
}: {
  onFind: (hex: string, context: string, trigger: string) => void;
  onMixTone?: (hex: string, label: string) => void;
  onOpenAtelier?: () => void;
  onOpenBudget?: () => void;
  onOpenWishlist?: () => void;
  /** Target color carried from the mixer / Find colors origin. */
  incomingContext?: { id: number; hex: string; name?: string };
  incomingCustomModel?: CustomCelModelSource;
  onOpenInBudget?: (source: CustomCelModelSource) => void;
  onOpenCourse?: (coursePath: string) => void;
}) {
  const { t } = useStudioPreferences();
  const notify = useStudioNotice();
  const initialRoute = readCelRoute();
  const [initialShare] = useState(readSharedCelState);
  const [initialDraft] = useState(readCelDraft);
  // A shared link must not silently overwrite different saved tones:
  // keep showing (and persisting) the local draft until the user chooses.
  const [pendingSharedLink, setPendingSharedLink] = useState(() => {
    if (!initialShare || !initialDraft) return false;
    if (Object.keys(initialDraft.settings).length === 0) return false;
    if (!celShareMatchesDraft(initialShare, initialDraft.settings)) {
      return true;
    }
    return Boolean(
      (initialShare.modelId && initialShare.modelId !== initialDraft.modelId) ||
      (initialShare.region && initialShare.region !== initialDraft.region),
    );
  });
  const [threeDimensional, setThreeDimensional] = useState(() =>
    !pendingSharedLink && initialShare?.mode
      ? initialShare.mode === '3d'
      : initialRoute.threeDimensional,
  );
  const [theaterMode, setTheaterMode] = useState(false);
  // Once the 3D viewer mounts it stays mounted (hidden in 2D) so the
  // custom model and free-brush strokes survive 2D/3D and route changes.
  const [visited3d, setVisited3d] = useState(false);
  const [modelId, setModelId] = useState(() => {
    const sharedModel =
      !pendingSharedLink &&
      initialShare?.modelId &&
      celModels.some((m) => m.id === initialShare.modelId)
        ? initialShare.modelId
        : undefined;
    const draftModel =
      initialDraft?.modelId &&
      celModels.some((m) => m.id === initialDraft.modelId)
        ? initialDraft.modelId
        : undefined;
    return (
      initialRoute.modelId ?? sharedModel ?? draftModel ?? celModels[0]!.id
    );
  });
  useEffect(() => {
    function syncCelRoute() {
      const path = readStudioPath().split('?')[0]!.replace(/\/+$/, '');
      if (path !== 'cel-shading' && !path.startsWith('cel-shading/')) return;
      const next = readCelRoute();
      setThreeDimensional(next.threeDimensional);
      if (next.modelId) setModelId(next.modelId);
    }
    const offBack = onStudioBack(syncCelRoute);
    window.addEventListener('studio-navigate', syncCelRoute);
    return () => {
      offBack();
      window.removeEventListener('studio-navigate', syncCelRoute);
    };
  }, []);
  const [region, setRegion] = useState<Region>(
    () =>
      (!pendingSharedLink ? (initialShare?.region as Region) : undefined) ??
      (initialDraft?.region as Region) ??
      'hair',
  );
  const [paintOnClick, setPaintOnClick] = useState(false);
  const [selectedTone, setSelectedTone] = useState<number | null>(2);
  const [settings, setSettings] = useState<
    Partial<Record<Region, RegionSettings>>
  >(() =>
    initialShare && !pendingSharedLink
      ? settingsFromShare(initialShare.regions)
      : ((initialDraft?.settings as Partial<Record<Region, RegionSettings>>) ??
        {}),
  );
  useEffect(() => {
    // While the shared-link question is open, persist nothing: the local
    // draft on disk must stay exactly as it was.
    if (pendingSharedLink) return;
    if (Object.keys(settings).length > 0) {
      writeCelDraft({ region, modelId, settings });
    } else if (!initialShare) {
      writeCelDraft(undefined);
    }
  }, [region, modelId, settings, initialShare, pendingSharedLink]);

  function stripSharedParam() {
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('c');
      window.history.replaceState(window.history.state, '', url);
    } catch {
      // Keeping the param only means the question repeats on reload.
    }
  }
  function acceptSharedLink() {
    if (!initialShare) return;
    setSettings(settingsFromShare(initialShare.regions));
    if (initialShare.region) setRegion(initialShare.region as Region);
    if (
      initialShare.modelId &&
      celModels.some((m) => m.id === initialShare.modelId)
    ) {
      setModelId(initialShare.modelId);
    }
    if (initialShare.mode) {
      setThreeDimensional(initialShare.mode === '3d');
    }
    setPendingSharedLink(false);
    stripSharedParam();
  }
  function declineSharedLink() {
    setPendingSharedLink(false);
    stripSharedParam();
  }
  if (threeDimensional && !visited3d) setVisited3d(true);
  const model = celModels.find(({ id }) => id === modelId) ?? celModels[0]!;
  const options = threeDimensional ? model.zones : regions;
  const active = options.find(({ id }) => id === region) ?? options[0]!;
  const activeLabel = active.label;
  const { paint, contrast, temperature } =
    settings[active.id] ?? defaultSettings;
  const default2dHex = active.id === 'hair' ? '#d46b26' : active.original;
  const displayBase =
    paint?.hex ?? (threeDimensional ? active.original : default2dHex);
  const palette = celPalette(displayBase, contrast, temperature);
  const tonesRef = useRef<HTMLUListElement>(null);
  // Slots do layout Figma 3D: o viewer (dono do estado do modelo)
  // projeta painel do modelo, luz do palco e pincel livre nestes
  // lugares da grade sem duplicar estado.
  const [modelPanelSlot, setModelPanelSlot] = useState<HTMLElement | null>(
    null,
  );
  const [lightSlot, setLightSlot] = useState<HTMLElement | null>(null);
  const [brushSlot, setBrushSlot] = useState<HTMLElement | null>(null);
  const { paints: catalogPaints } = useCatalogWhenIdle();
  const nearestTonePaint =
    selectedTone !== null && palette[selectedTone]
      ? nearestPaintsForTones(
          [
            {
              label: palette[selectedTone].role,
              hex: palette[selectedTone].hex,
            },
          ],
          catalogPaints,
        )[0]?.paint
      : undefined;
  useStaggerEntrance(
    tonesRef,
    'li',
    `${active.id}:${displayBase}:${contrast}:${temperature}`,
  );

  const palettes = useMemo(() => {
    const result: RegionPalettes = {};
    for (const { id, original } of options) {
      const entry = settings[id] ?? defaultSettings;
      if (settings[id] || (!threeDimensional && id === 'hair')) {
        const fallbackHex =
          threeDimensional || id !== 'hair' ? original : '#d46b26';
        result[id] = celPalette(
          entry.paint?.hex ?? fallbackHex,
          entry.contrast,
          entry.temperature,
        ).map(({ hex }) => hex);
      }
    }
    return result;
  }, [options, settings, threeDimensional]);

  const [appliedContextId, setAppliedContextId] = useState<number | undefined>(
    undefined,
  );
  if (incomingContext && incomingContext.id !== appliedContextId) {
    setAppliedContextId(incomingContext.id);
    const hex = incomingContext.hex.toLowerCase();
    if (/^#[0-9a-f]{6}$/.test(hex)) {
      setSettings((current) => ({
        ...current,
        [active.id]: {
          ...(current[active.id] ?? defaultSettings),
          paint: {
            brand: '',
            name: incomingContext.name ?? hex.toUpperCase(),
            code: '',
            range: '',
            hex,
          },
        },
      }));
    }
  }

  function updateRegion(patch: Partial<RegionSettings>) {
    setSettings((current) => ({
      ...current,
      [active.id]: { ...(current[active.id] ?? defaultSettings), ...patch },
    }));
  }

  const resetAll = () => {
    setSettings({});
    setRegion('hair');
    setPaintOnClick(false);
    writeCelDraft(undefined);
  };
  const hasSettings = Object.keys(settings).length > 0;

  return (
    <div className="tool-page cel-page">
      <ConfirmDialog
        open={pendingSharedLink}
        title={t.celShading.sharedLinkTitle}
        description={t.celShading.sharedLinkDesc}
        confirmLabel={t.celShading.sharedLinkConfirm}
        cancelLabel={t.celShading.sharedLinkKeep}
        onCancel={declineSharedLink}
        onConfirm={acceptSharedLink}
      />
      <StudioHeading
        title={`${t.pages.celShading.title} — ${
          threeDimensional ? t.celShading.mode3d : t.celShading.mode2d
        }`}
        description={t.pages.celShading.description}
        guide={moduleGuides.celShading}
      />
      <div
        className="tool-modes cel-modes"
        role="group"
        aria-label={t.celShading.previewTitle}
      >
        <button
          type="button"
          aria-pressed={!threeDimensional}
          onClick={() => {
            setThreeDimensional(false);
            const current = readStudioPath().split('?')[0]!.replace(/\/+$/, '');
            if (current !== 'cel-shading') navigateStudio('/cel-shading');
          }}
        >
          {t.celShading.mode2d}
        </button>
        <button
          type="button"
          aria-pressed={threeDimensional}
          onClick={() => {
            setThreeDimensional(true);
            const nextUrl = '/cel-shading/3d/' + modelId;
            const current =
              '/' + readStudioPath().split('?')[0]!.replace(/\/+$/, '');
            if (current !== nextUrl) navigateStudio(nextUrl);
          }}
        >
          {t.celShading.mode3d}
        </button>
      </div>
      {!threeDimensional && (
        <p className="cel-keyboard-hint">
          Hotspot também pelo teclado: escolha a região nos chips e o tom na
          faixa.
        </p>
      )}
      <div
        className={`cel-workbench ${theaterMode ? 'is-theater' : ''} ${
          threeDimensional ? 'is-3d' : 'is-2d'
        }`}
      >
        <section className="cel-preview" aria-label={t.celShading.previewTitle}>
          {(visited3d || threeDimensional) && (
            <div hidden={!threeDimensional}>
              <Suspense
                fallback={
                  <div className="cel-stage-loading">
                    <StudioLoader
                      variant="stage"
                      label={t.celShading.loadingModel}
                    />
                  </div>
                }
              >
                <CelModelViewer
                  theaterMode={theaterMode}
                  onToggleTheater={() => setTheaterMode((v) => !v)}
                  modelPanelSlot={modelPanelSlot}
                  lightSlot={lightSlot}
                  brushSlot={brushSlot}
                  palettes={palettes}
                  activePalette={palette.map(({ hex }) => hex)}
                  activeRegion={active.id}
                  activeLabel={paint?.name ?? activeLabel}
                  modelId={modelId}
                  paintOnClick={paintOnClick}
                  incomingCustomModel={incomingCustomModel}
                  onPaintOnClickChange={setPaintOnClick}
                  onOpenInBudget={onOpenInBudget}
                  onPickRegion={(picked) => {
                    if (paintOnClick && picked !== active.id) {
                      const sourceSetting = settings[active.id];
                      setSettings((current) => ({
                        ...current,
                        [picked]: {
                          paint: sourceSetting?.paint ?? {
                            name: activeLabel,
                            brand: 'Cor selecionada',
                            hex: displayBase,
                          },
                          contrast,
                          temperature,
                        },
                      }));
                    }
                    setRegion(picked);
                  }}
                  onModelChange={(nextId) => {
                    setPaintOnClick(false);
                    setModelId(nextId);
                    if (readStudioPath().startsWith('cel-shading/3d')) {
                      navigateStudio(
                        '/cel-shading/3d/' + nextId,
                        readStudioHistory(),
                        true,
                      );
                    }
                  }}
                />
              </Suspense>
            </div>
          )}
          {!threeDimensional && (
            <>
              <CelArtwork
                theaterMode={theaterMode}
                onToggleTheater={() => setTheaterMode((v) => !v)}
                onReset={resetAll}
                canReset={hasSettings}
                palettes={palettes}
                activePalette={palette}
                activeRegion={active.id}
                regionLabel={activeLabel}
                onFindTone={(hex, context) =>
                  onFind(hex, context, 'cel-artwork-tooltip')
                }
                onMixTone={onMixTone}
                onOpenCourse={
                  onOpenCourse
                    ? () => onOpenCourse('/academia/cursos/cel/values')
                    : undefined
                }
              />
              <p className="cel-preview-hint muted">
                {t.celShading.hairOnlyHint}
              </p>
            </>
          )}
        </section>

        {/* Painel Modelo 3D projetado pelo viewer (só no 3D). */}
        <div
          className="cel-model-slot"
          hidden={!threeDimensional}
          ref={setModelPanelSlot}
        />

        <section
          className="tool-surface cel-editor"
          aria-label="Editar paleta e luz"
        >
          <h2>{t.celShading.step1Title}</h2>
          <div className="cel-zone-picker">
            <p className="cel-regions-label" id="cel-regions-label">
              {t.celShading.regionsLabel}
            </p>
            <div
              className="cel-regions"
              role="group"
              aria-labelledby="cel-regions-label"
            >
              {options.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active.id === item.id}
                  onClick={() => setRegion(item.id)}
                >
                  {active.id === item.id && (
                    <Check size={16} aria-hidden="true" />
                  )}
                  <span title={item.label}>{item.label}</span>
                </button>
              ))}
            </div>
            <p className="cel-selected-region" role="status">
              Ajustes aplicados apenas à região selecionada.
            </p>
          </div>

          {/* Luz do palco projetada pelo viewer (só no 3D). */}
          <div
            className="cel-light-slot"
            hidden={!threeDimensional}
            ref={setLightSlot}
          />

          <div className="tool-settings cel-settings">
            <h3>
              {formatMessage(t.celShading.basePaintOf, {
                region: activeLabel,
              })}
            </h3>
            <div className="cel-base-paint-row">
              <CatalogPicker
                key={active.id}
                selected={
                  paint ?? {
                    name:
                      !threeDimensional && active.id === 'hair'
                        ? 'Laranja'
                        : 'Cor original',
                    brand: !threeDimensional ? 'Cor de exemplo' : '',
                    hex: displayBase,
                  }
                }
                action={
                  paint ? t.celShading.changePaint : t.celShading.pickPaint
                }
                onSelect={(nextPaint) => updateRegion({ paint: nextPaint })}
              />
              <button
                type="button"
                className="cel-icon-btn"
                aria-label={`Reiniciar ajustes de ${activeLabel}`}
                title={`Reiniciar ajustes de ${activeLabel}`}
                disabled={!settings[active.id]}
                onClick={() =>
                  setSettings((current) => {
                    const next = { ...current };
                    delete next[active.id];
                    return next;
                  })
                }
              >
                <RotateCcw size={18} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="cel-light-controls">
            <label className="studio-range">
              <span>
                {t.celShading.contrast}{' '}
                <strong>{Math.round(contrast * 100)}%</strong>
              </span>
              <input
                type="range"
                min="0"
                max="1"
                step=".05"
                value={contrast}
                style={
                  {
                    '--range-fill': rangeFillPercent(contrast, 0, 1),
                  } as CSSProperties
                }
                onChange={(event) =>
                  updateRegion({ contrast: Number(event.target.value) })
                }
              />
              <span className="cel-range-scale" aria-hidden="true">
                <span>0%</span>
                <span>100%</span>
              </span>
            </label>
            <label className="studio-range">
              <span>
                {t.celShading.lightTemp}{' '}
                <strong>
                  {temperature === 0
                    ? t.celShading.tempNeutral
                    : temperature > 0
                      ? t.celShading.tempWarm
                      : t.celShading.tempCool}
                </strong>
              </span>
              <input
                type="range"
                min="-1"
                max="1"
                step=".1"
                value={temperature}
                style={
                  {
                    '--range-fill': rangeFillPercent(temperature, -1, 1),
                  } as CSSProperties
                }
                onChange={(event) =>
                  updateRegion({ temperature: Number(event.target.value) })
                }
              />
              <span className="cel-range-scale" aria-hidden="true">
                <span>{t.celShading.tempCool}</span>
                <span>{t.celShading.tempWarm}</span>
              </span>
            </label>
          </div>

          {threeDimensional && (
            <p className="muted cel-region-paint-note">
              {activeLabel} usa{' '}
              {paint
                ? `${paint.name}${paint.brand ? `, ${paint.brand}${paint.code ? ` ${paint.code}` : ''}` : ''}`
                : displayBase.toUpperCase()}
              . Trocar tinta muda a paleta desta região.
            </p>
          )}
        </section>

        {/* Pincel livre projetado pelo viewer (largura total, só 3D). */}
        <div
          className="cel-brush-slot"
          hidden={!threeDimensional}
          ref={setBrushSlot}
        />

        <section className="tool-surface cel-tones">
          <h2>
            {t.celShading.step2Title} · {activeLabel}
          </h2>
          <ul ref={tonesRef} className="cel-palette">
            {palette.map(({ role, hex }, index) => (
              <li key={role}>
                <button
                  type="button"
                  className="cel-tone"
                  aria-pressed={selectedTone === index}
                  aria-label={`${role}, ${hex}`}
                  id={`cel-tone-${index}`}
                  onClick={() => setSelectedTone(index)}
                >
                  <span
                    className="cel-tone-swatch"
                    style={{ background: hex }}
                    aria-hidden="true"
                  />
                  <strong>{role}</strong>
                  <small>{hex.toUpperCase()}</small>
                </button>
              </li>
            ))}
          </ul>
          <div className="cel-tones-actions">
            <PaletteActions
              tones={palette.map(({ role, hex }) => ({ label: role, hex }))}
              paletteName={`5 tons · ${activeLabel}`}
              baseHex={displayBase}
              onOpenAtelier={onOpenAtelier}
              onOpenBudget={onOpenBudget}
              onOpenWishlist={onOpenWishlist}
            />
            <button
              type="button"
              className="tool-secondary cel-action-copy-link"
              onClick={async () => {
                const shareRegions: Record<string, CelShareRegion> = {};
                for (const [key, entry] of Object.entries(settings)) {
                  if (!entry) continue;
                  const opt = options.find((item) => item.id === key);
                  const hex =
                    entry.paint?.hex ??
                    (threeDimensional ? opt?.original : undefined) ??
                    '#d46b26';
                  shareRegions[key] = {
                    hex,
                    contrast: entry.contrast,
                    temperature: entry.temperature,
                    ...(entry.paint?.name ? { name: entry.paint.name } : {}),
                    ...(entry.paint?.brand ? { brand: entry.paint.brand } : {}),
                  };
                }
                if (!shareRegions[active.id]) {
                  shareRegions[active.id] = {
                    hex: displayBase,
                    contrast,
                    temperature,
                    ...(paint?.name ? { name: paint.name } : {}),
                    ...(paint?.brand ? { brand: paint.brand } : {}),
                  };
                }
                const encoded = encodeCelShareParam({
                  mode: threeDimensional ? '3d' : '2d',
                  modelId,
                  region: active.id,
                  regions: shareRegions,
                });
                const basePath = threeDimensional
                  ? `/cel-shading/3d/${modelId}`
                  : '/cel-shading';
                const shareUrl = `${window.location.origin}${basePath}?c=${encoded}`;
                try {
                  await copyTextToClipboard(shareUrl);
                  notify(t.celShading.shareLinkCopied);
                } catch {
                  notify(t.celShading.shareLinkError, true);
                }
              }}
            >
              {t.celShading.copyShareLink}
            </button>
            {onOpenCourse && (
              <button
                type="button"
                className="tool-secondary cel-action-course"
                onClick={() =>
                  onOpenCourse(
                    threeDimensional
                      ? '/academia/cursos/efeitos/zenithal'
                      : '/academia/cursos/cel/values',
                  )
                }
              >
                {t.celShading.relatedCourseBtn}
              </button>
            )}
          </div>
        </section>

        {selectedTone !== null && palette[selectedTone] && (
          <section className="tool-surface cel-tone-detail">
            <h2>
              {formatMessage(t.celShading.selectedToneTitle, {
                region: activeLabel,
                role: palette[selectedTone].role,
              })}
            </h2>
            <p className="muted">
              {formatMessage(t.celShading.selectedToneHint, {
                region: activeLabel,
              })}
            </p>
            <div className="cel-tone-compare">
              <figure>
                <span
                  style={{ background: palette[selectedTone].hex }}
                  aria-hidden="true"
                />
                <figcaption>
                  Tom no desenho
                  <small>{palette[selectedTone].hex.toUpperCase()}</small>
                </figcaption>
              </figure>
              <figure>
                <span
                  style={{
                    background: nearestTonePaint?.hex ?? displayBase,
                  }}
                  aria-hidden="true"
                />
                <figcaption>
                  {nearestTonePaint
                    ? `Tinta próxima: ${nearestTonePaint.name}`
                    : `Tinta-base: ${paint?.name ?? displayBase.toUpperCase()}`}
                  <small>
                    {(nearestTonePaint?.hex ?? displayBase).toUpperCase()}
                  </small>
                </figcaption>
              </figure>
            </div>
            <div className="cel-tone-detail-actions">
              {onMixTone && (
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() =>
                    onMixTone(
                      palette[selectedTone]!.hex,
                      `${palette[selectedTone]!.role} · ${activeLabel}`,
                    )
                  }
                >
                  Misturar este tom
                </button>
              )}
              <button
                type="button"
                className="tool-secondary"
                onClick={() => setSelectedTone(null)}
              >
                {t.common.close}
              </button>
              <button
                type="button"
                className="tool-primary"
                onClick={(event) =>
                  onFind(
                    palette[selectedTone]!.hex,
                    `${palette[selectedTone]!.role} · ${activeLabel}`,
                    event.currentTarget.id || 'cel-selected-tone-find',
                  )
                }
              >
                Ver tinta deste tom
              </button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
