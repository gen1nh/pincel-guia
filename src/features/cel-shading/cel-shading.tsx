import { Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { lazyWithRetry } from '../../ui/lazy-retry';
import { useGsapStagger } from '../../ui/studio-gsap';
import {
  navigateStudio,
  onStudioBack,
  readStudioHistory,
  readStudioPath,
} from '../../infrastructure/studio-navigation';
import {
  ArrowUpRight,
  GraduationCap,
  Maximize2,
  Minimize2,
  Pipette,
  RotateCcw,
} from 'lucide-react';
import type { CustomCelModelSource } from './cel-model';
import { celPalette } from '../../domain/color/cel-palette';
import { CatalogPicker } from '../../ui/catalog-picker';
import type { CatalogPaint } from '../../domain/color/catalog';
import {
  regions,
  type Region,
  type RegionPalettes,
} from './artwork-colors';
import { celModels } from './model-catalog';
import CelArtwork from './cel-artwork';
import { StudioHeading } from '../../ui/studio-heading';
import { StudioLoader } from '../../ui/studio-loader';
import { moduleGuides } from '../../domain/module-guides';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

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

export function CelShading({
  onFind,
  onMixTone,
  incomingCustomModel,
  onOpenInBudget,
  onOpenCourse,
}: {
  onFind: (hex: string, context: string, trigger: string) => void;
  onMixTone?: (hex: string, label: string) => void;
  incomingCustomModel?: CustomCelModelSource;
  onOpenInBudget?: (source: CustomCelModelSource) => void;
  onOpenCourse?: (coursePath: string) => void;
}) {
  const { t } = useStudioPreferences();
  const initialRoute = readCelRoute();
  const [threeDimensional, setThreeDimensional] = useState(
    initialRoute.threeDimensional,
  );
  const [theaterMode, setTheaterMode] = useState(false);
  const [modelId, setModelId] = useState(
    initialRoute.modelId ?? celModels[0]!.id,
  );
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
  const [region, setRegion] = useState<Region>('hair');
  const [paintOnClick, setPaintOnClick] = useState(false);
  const [settings, setSettings] = useState<
    Partial<Record<Region, RegionSettings>>
  >({});
  const model = celModels.find(({ id }) => id === modelId) ?? celModels[0]!;
  const options = threeDimensional ? model.zones : regions;
  const active = options.find(({ id }) => id === region) ?? options[0]!;
  const activeLabel = active.label;
  const { paint, contrast, temperature } =
    settings[active.id] ?? defaultSettings;
  const displayBase =
    paint?.hex ?? (threeDimensional ? active.original : '#d46b26');
  const palette = celPalette(displayBase, contrast, temperature);
  const tonesRef = useRef<HTMLUListElement>(null);
  useGsapStagger(
    tonesRef,
    'li',
    `${active.id}:${displayBase}:${contrast}:${temperature}`,
  );

  const palettes = useMemo(() => {
    const result: RegionPalettes = {};
    for (const { id, original } of threeDimensional ? model.zones : regions) {
      const entry = settings[id] ?? defaultSettings;
      if (
        (threeDimensional && settings[id]) ||
        (!threeDimensional && (entry.paint || id === 'hair'))
      ) {
        result[id] = celPalette(
          entry.paint?.hex ?? (threeDimensional ? original : '#d46b26'),
          entry.contrast,
          entry.temperature,
        ).map(({ hex }) => hex);
      }
    }
    return result;
  }, [model, settings, threeDimensional]);

  function updateRegion(patch: Partial<RegionSettings>) {
    setSettings((current) => ({
      ...current,
      [active.id]: { ...(current[active.id] ?? defaultSettings), ...patch },
    }));
  }

  return (
    <div className="tool-page">
      <StudioHeading
        title={t.pages.celShading.title}
        description={t.pages.celShading.description}
        guide={moduleGuides.celShading}
      />
      <div className={`cel-workbench ${theaterMode ? 'is-theater' : ''}`}>
        <section
          className="tool-surface cel-preview"
          aria-label={t.celShading.previewTitle}
        >
          <div className="studio-card-head">
            <div className="cel-preview-title">
              <h2>{t.celShading.previewTitle}</h2>
            </div>
            <div className="cel-preview-actions">
              <button
                type="button"
                className="tool-secondary tool-compact"
                aria-pressed={theaterMode}
                onClick={() => setTheaterMode((v) => !v)}
                title={t.celShading.theaterModeBtn}
              >
                {theaterMode ? (
                  <Minimize2 size={14} aria-hidden="true" />
                ) : (
                  <Maximize2 size={14} aria-hidden="true" />
                )}{' '}
                {theaterMode
                  ? t.celShading.exitTheaterBtn
                  : t.celShading.theaterModeBtn}
              </button>
              {Object.keys(settings).length > 0 && (
                <button
                  type="button"
                  className="tool-secondary tool-compact"
                  onClick={() => {
                    setSettings({});
                    setRegion('hair');
                    setPaintOnClick(false);
                  }}
                >
                  <RotateCcw size={14} aria-hidden="true" /> {t.common.reset}
                </button>
              )}
              <div
                className="tool-modes"
                role="group"
                aria-label={t.celShading.previewTitle}
              >
                <button
                  type="button"
                  aria-pressed={!threeDimensional}
                  onClick={() => {
                    setThreeDimensional(false);
                    const current = readStudioPath()
                      .split('?')[0]!
                      .replace(/\/+$/, '');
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
            </div>
          </div>

          {threeDimensional ? (
            <Suspense
              fallback={
                <div className="cel-stage-loading">
                  <StudioLoader variant="stage" label={t.celShading.loadingModel} />
                </div>
              }
            >
              <CelModelViewer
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
          ) : (
            <CelArtwork
              palettes={palettes}
              activePalette={palette}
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
          )}
        </section>

        <section className="tool-surface cel-tones">
          <div className="studio-card-head">
            <h2>{t.celShading.step2Title}</h2>
            <div className="cel-preview-actions">
              <span className="studio-tag-pill">{activeLabel}</span>
              {onOpenCourse && (
                <button
                  type="button"
                  className="tool-secondary tool-compact"
                  onClick={() =>
                    onOpenCourse(
                      threeDimensional
                        ? '/academia/cursos/efeitos/zenithal'
                        : '/academia/cursos/cel/values',
                    )
                  }
                >
                  <GraduationCap size={14} aria-hidden="true" />{' '}
                  {t.celShading.relatedCourseBtn}
                </button>
              )}
            </div>
          </div>
          <ul ref={tonesRef} className="swatch-grid cel-palette">
            {palette.map(({ role, hex }, index) => (
              <li key={role}>
                <button
                  className="swatch-action"
                  aria-label={`${role}, ${hex}. Buscar tinta`}
                  id={`cel-tone-${index}`}
                  onClick={(event) =>
                    onFind(
                      hex,
                      `${role} · ${activeLabel}`,
                      event.currentTarget.id,
                    )
                  }
                >
                  <span
                    className="swatch-block"
                    style={{ background: hex }}
                    aria-hidden="true"
                  />
                  <strong>{role}</strong>
                  <small>
                    {hex} <ArrowUpRight size={15} aria-hidden="true" />
                  </small>
                </button>
                {onMixTone && (
                  <button
                    type="button"
                    className="tool-secondary tool-compact cel-tone-mix-btn"
                    onClick={() => onMixTone(hex, `${role} · ${activeLabel}`)}
                  >
                    <Pipette size={13} aria-hidden="true" /> {t.celShading.mixToneBtn}
                  </button>
                )}
              </li>
            ))}
          </ul>
          <p className="muted">
            Toque em um tom para buscar tintas próximas no catálogo ou misture diretamente no Misturador.
          </p>
        </section>

        <section className="tool-surface cel-editor" aria-label="Editar paleta e luz">
          <div className="studio-card-head">
            <h2>{t.celShading.step1Title}</h2>
            <span
              className="studio-tag-pill is-neutral cel-active-badge"
              style={{ borderColor: displayBase }}
            >
              <i
                className="cel-badge-dot"
                style={{ background: displayBase }}
                aria-hidden="true"
              />
              {displayBase.toUpperCase()}
            </span>
          </div>

          <div className="cel-zone-picker">
            <div
              className="tool-modes cel-regions"
              role="group"
              aria-label="Região para editar"
            >
              {options.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={active.id === item.id}
                  onClick={() => setRegion(item.id)}
                >
                  <span
                    className="cel-region-chip"
                    style={{
                      background:
                        settings[item.id]?.paint?.hex ?? item.original,
                    }}
                    aria-hidden="true"
                  />
                  <span>
                    <strong>{item.label}</strong>
                    <small>
                      {settings[item.id]?.paint?.name ??
                        (!threeDimensional ? 'Cor de exemplo' : 'Cor original')}
                    </small>
                  </span>
                </button>
              ))}
            </div>
            {!threeDimensional && (
              <p className="muted">{t.celShading.hairOnlyHint}</p>
            )}
          </div>

          <div className="tool-settings cel-settings">
            <h3>Tinta-base · {activeLabel}</h3>
            <CatalogPicker
              key={active.id}
              selected={
                paint ?? {
                  name: !threeDimensional ? 'Laranja' : 'Cor original',
                  brand: !threeDimensional ? 'Cor de exemplo' : '',
                  hex: displayBase,
                }
              }
              action={paint ? t.celShading.changePaint : t.celShading.pickPaint}
              onSelect={(nextPaint) => updateRegion({ paint: nextPaint })}
            />
          </div>

          <div className="cel-light-card">
            <h3>{t.celShading.lightSettings}</h3>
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
                onChange={(event) =>
                  updateRegion({ contrast: Number(event.target.value) })
                }
              />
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
                onChange={(event) =>
                  updateRegion({ temperature: Number(event.target.value) })
                }
              />
            </label>
          </div>

          {threeDimensional && Object.keys(palettes).length === 0 && (
            <p className="muted" role="status">
              Selecione uma tinta acima para testar cores personalizadas no modelo 3D.
            </p>
          )}

          <details className="studio-disclosure cel-guide-disclosure">
            <summary>{t.celShading.guideTitle}</summary>
            <ol className="cel-application-guide">
              <li>
                <strong>1. Preencha a área com Base</strong>
                <span>
                  Aplique a cor principal limpa antes de recortar sombras ou brilhos.
                </span>
              </li>
              <li>
                <strong>2. Recorte Sombra e Sombra profunda</strong>
                <span>
                  Pinte dobras e áreas voltadas para baixo mantendo bordas bem definidas.
                </span>
              </li>
              <li>
                <strong>3. Finalize com Luz, Brilho e contorno</strong>
                <span>
                  Marque os planos voltados à luz e feche os volumes com linhas finas de contorno.
                </span>
              </li>
            </ol>
          </details>
        </section>
      </div>
    </div>
  );
}
