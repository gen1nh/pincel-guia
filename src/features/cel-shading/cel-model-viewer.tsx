import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from 'react';
import {
  ArrowLeftRight,
  Brush,
  Calculator,
  Contrast,
  Download,
  Eraser,
  Eye,
  Focus,
  Paintbrush,
  RotateCcw,
  RotateCw,
  Sun,
  Undo2,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  mountCelModel,
  type BrushStrokeNotice,
  type CelModelCameraHandle,
  type CelModelReadState,
  type CelShaderMode,
  type CustomCelModelSource,
} from './cel-model';
import { prefersReducedMotion } from '../../ui/studio-motion';
import type { Region, RegionPalettes, CelModelEntry } from './model-catalog';
import { celModels } from './model-catalog';
import { formatMessage } from '../../domain/i18n';
import { MESH_LIMITS } from '../../domain/site-config';
import { assertViewerMeshWithinCeiling } from '../../domain/mesh/viewer-preflight';
import {
  runMeshWorker,
  type MeshWorkerJob,
} from '../../infrastructure/mesh-worker-client';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { StudioLoader } from '../../ui/studio-loader';
import { rangeFillPercent } from '../../ui/range-fill';

const stageBackgrounds = [
  { id: 'dark', key: 'stageBgDark', css: '#131316' },
  { id: 'neutral', key: 'stageBgNeutral', css: '#35363c' },
  { id: 'light', key: 'stageBgLight', css: '#d8d5cc' },
] as const;

const shaderModes: readonly CelShaderMode[] = [
  'cel',
  'nmm-steel',
  'nmm-gold',
  'matte',
];

type StageBackground = (typeof stageBackgrounds)[number]['id'];

function Viewport({
  model,
  customSource,
  readState,
  stageBg,
  hoverHint,
  cameraHandleRef,
  checking,
  onCancelCheck,
  theaterToggle,
}: {
  model: CelModelEntry;
  customSource?: CustomCelModelSource;
  readState: CelModelReadState;
  stageBg: StageBackground;
  hoverHint?: string;
  cameraHandleRef: { current: CelModelCameraHandle | null };
  checking?: boolean;
  onCancelCheck?: () => void;
  theaterToggle?: ReactNode;
}) {
  const { t } = useStudioPreferences();
  const host = useRef<HTMLDivElement>(null);
  const latest = useRef(readState);
  const [attempt, setAttempt] = useState(0);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  useEffect(() => {
    latest.current = readState;
  }, [readState]);
  useEffect(() => {
    if (!host.current) return;
    try {
      return mountCelModel(
        host.current,
        model,
        () => latest.current,
        setStatus,
        cameraHandleRef,
        customSource,
      );
    } catch {
      const timer = window.setTimeout(() => setStatus('error'), 0);
      return () => window.clearTimeout(timer);
    }
  }, [model, customSource, attempt, cameraHandleRef]);

  const bgCss =
    stageBackgrounds.find((item) => item.id === stageBg)?.css ?? '#131316';

  return (
    <div className="cel-model-stage">
      {theaterToggle}
      <div
        className="cel-model-viewport"
        style={{ background: bgCss }}
        ref={host}
        role="region"
        tabIndex={status === 'ready' ? 0 : -1}
        aria-label={t.celShading.viewportLabel}
        aria-describedby="cel-keyboard-orbit"
      />
      {(checking || status === 'loading') && (
        <div className="cel-viewport-overlay">
          <StudioLoader
            variant="stage"
            label={
              checking ? t.celShading.checkingModel : t.celShading.loadingModel
            }
          />
          {checking && onCancelCheck && (
            <button
              type="button"
              className="tool-secondary tool-compact"
              onClick={onCancelCheck}
            >
              {t.common.cancel}
            </button>
          )}
        </div>
      )}
      {status === 'error' && (
        <div className="cel-viewport-overlay cel-viewport-error" role="alert">
          <p>{t.celShading.loadError}</p>
          <button
            type="button"
            className="tool-secondary"
            onClick={() => {
              setStatus('loading');
              setAttempt((value) => value + 1);
            }}
          >
            {t.common.retry}
          </button>
        </div>
      )}
      {hoverHint && (
        <span className="cel-hover-pill" aria-live="polite">
          {hoverHint}
        </span>
      )}
    </div>
  );
}

export default function CelModelViewer({
  palettes,
  activePalette,
  activeRegion,
  activeLabel,
  modelId,
  paintOnClick,
  incomingCustomModel,
  onPaintOnClickChange,
  onPickRegion,
  onModelChange,
  onOpenInBudget,
  theaterToggle,
}: {
  palettes: RegionPalettes;
  activePalette: readonly string[];
  activeRegion: Region;
  activeLabel: string;
  modelId: string;
  paintOnClick: boolean;
  incomingCustomModel?: CustomCelModelSource;
  onPaintOnClickChange: (value: boolean) => void;
  onPickRegion: (region: Region) => void;
  onModelChange: (id: string) => void;
  onOpenInBudget?: (source: CustomCelModelSource) => void;
  theaterToggle?: ReactNode;
}) {
  const { t, prefs } = useStudioPreferences();
  const cs = t.celShading;
  const reduceMotion =
    prefs.reducedMotion === 'reduce' || prefersReducedMotion();
  const [angle, setAngle] = useState(30);
  const [elevation, setElevation] = useState(38);
  const [grayscale, setGrayscale] = useState(false);
  const [outline, setOutline] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [shaderMode, setShaderMode] = useState<CelShaderMode>('cel');
  const [freeBrush, setFreeBrush] = useState(false);
  // The brush has its own color: null follows the base tone until the
  // person picks a tone or another color in the brush bar, then that
  // choice sticks across regions instead of silently changing.
  const [brushHex, setBrushHex] = useState<string | null>(null);
  const [brushSize, setBrushSize] = useState(1);
  const [hasBrushPaint, setHasBrushPaint] = useState(false);
  const [canUndoBrush, setCanUndoBrush] = useState(false);
  const [brushNotice, setBrushNotice] = useState('');
  const [customSource, setCustomSource] = useState<
    CustomCelModelSource | undefined
  >(incomingCustomModel);
  const [customVersion, setCustomVersion] = useState(0);
  const [uploadError, setUploadError] = useState('');
  const [checkingModel, setCheckingModel] = useState(false);
  const [stageBg, setStageBg] = useState<StageBackground>('dark');
  const [hoveredRegion, setHoveredRegion] = useState<Region | null>(null);
  const cameraHandle = useRef<CelModelCameraHandle | null>(null);
  const activeJobRef = useRef<MeshWorkerJob | null>(null);
  useEffect(() => () => activeJobRef.current?.cancel(), []);
  const model = celModels.find((item) => item.id === modelId) ?? celModels[0]!;
  const multiZone = !customSource && model.zones.length > 1;
  const activeBrushHex = brushHex ?? activePalette[2] ?? '#ff6b4a';
  const hoveredLabel = hoveredRegion
    ? model.zones.find((zone) => zone.id === hoveredRegion)?.label
    : undefined;
  const hoverHint = freeBrush
    ? `${cs.freeBrush} (${activeBrushHex})`
    : hoveredLabel
      ? paintOnClick
        ? `Clicar para aplicar "${activeLabel}" em ${hoveredLabel}`
        : `Clicar para selecionar: ${hoveredLabel}`
      : undefined;

  const [prevIncomingModel, setPrevIncomingModel] =
    useState(incomingCustomModel);
  if (incomingCustomModel !== prevIncomingModel) {
    setPrevIncomingModel(incomingCustomModel);
    if (incomingCustomModel) {
      // Handoff from the budget estimator (ceiling 3.5M) must still obey
      // the viewer ceiling (1.5M) before the main-thread parser sees it.
      try {
        if (!incomingCustomModel.workerStl && !incomingCustomModel.workerGlb) {
          assertViewerMeshWithinCeiling(
            incomingCustomModel.ext,
            incomingCustomModel.buffer,
            MESH_LIMITS.maxViewerTriangles,
          );
        }
        setUploadError('');
        setCustomSource(incomingCustomModel);
        setCustomVersion((v) => v + 1);
        setHoveredRegion(null);
        setHasBrushPaint(false);
        setCanUndoBrush(false);
      } catch (caught) {
        const message = caught instanceof Error ? caught.message : '';
        setUploadError(
          message === 'too-many-triangles'
            ? formatMessage(cs.tooManyTriangles, {
                limit: MESH_LIMITS.maxViewerTriangles.toLocaleString('pt-BR'),
              })
            : cs.invalidModelFile,
        );
      }
    }
  }

  const handleHover = useCallback((region: Region | null) => {
    setHoveredRegion(region);
  }, []);

  const handleBrushStroke = useCallback(
    (hasPaint: boolean, canUndo = false, notice?: BrushStrokeNotice) => {
      setHasBrushPaint(hasPaint);
      setCanUndoBrush(canUndo);
      if (notice === 'undo-capped') {
        setBrushNotice(cs.brushUndoCapNotice);
      } else if (notice === 'mesh-too-dense') {
        setBrushNotice(cs.brushMeshTooDenseNotice);
      } else {
        setBrushNotice('');
      }
    },
    [cs.brushUndoCapNotice, cs.brushMeshTooDenseNotice],
  );

  async function loadLocalModel(file: File) {
    setUploadError('');
    activeJobRef.current?.cancel();
    activeJobRef.current = null;
    const lower = file.name.toLowerCase();
    const ext = lower.endsWith('.stl')
      ? 'stl'
      : lower.endsWith('.glb')
        ? 'glb'
        : lower.endsWith('.vrm')
          ? 'vrm'
          : undefined;
    if (!ext) {
      setUploadError(cs.invalidModelFile);
      return;
    }
    if (file.size === 0 || file.size > MESH_LIMITS.maxViewerBytes) {
      setUploadError(cs.modelTooLarge);
      return;
    }
    const modelName = file.name.replace(/\.(stl|glb|vrm)$/i, '');
    const buffer = await file.arrayBuffer();
    const applySource = (source: CustomCelModelSource) => {
      setHoveredRegion(null);
      setHasBrushPaint(false);
      setCanUndoBrush(false);
      setCustomVersion((v) => v + 1);
      setCustomSource(source);
    };

    const job = runMeshWorker(
      ext === 'stl'
        ? {
            kind: 'stl-geometry',
            buffer,
            maxTriangles: MESH_LIMITS.maxViewerTriangles,
          }
        : {
            kind: 'glb-geometry',
            buffer,
            maxTriangles: MESH_LIMITS.maxViewerTriangles,
          },
      MESH_LIMITS.parseTimeoutMs,
    );
    activeJobRef.current = job;
    setCheckingModel(true);
    try {
      const result = await job.promise;
      if (activeJobRef.current !== job) return;
      activeJobRef.current = null;
      if (result.kind === 'geometry') {
        applySource({
          name: modelName,
          ext,
          buffer,
          workerStl: {
            positions: result.positions,
            normals: result.normals,
            indices: result.indices,
            indexIsUint32: result.indexIsUint32,
            rawSize: result.rawSize,
          },
        });
      } else if (result.kind === 'glb-scene') {
        applySource({
          name: modelName,
          ext,
          buffer,
          workerGlb: result.meshes,
        });
      } else if (
        'triangleCount' in result &&
        result.triangleCount > MESH_LIMITS.maxViewerTriangles
      ) {
        setUploadError(
          formatMessage(cs.tooManyTriangles, {
            limit: MESH_LIMITS.maxViewerTriangles.toLocaleString('pt-BR'),
          }),
        );
      } else {
        applySource({ name: modelName, ext, buffer });
      }
    } catch (caught) {
      const message = caught instanceof Error ? caught.message : '';
      if (message === 'cancelled') return;
      if (message === 'worker-unavailable') {
        // No worker: the ceiling still applies. Count triangles without
        // parsing geometry here, and only then fall back to the
        // main-thread loader — never hand it an unchecked buffer.
        try {
          assertViewerMeshWithinCeiling(
            ext,
            buffer,
            MESH_LIMITS.maxViewerTriangles,
          );
          applySource({ name: modelName, ext, buffer });
        } catch (preflightError) {
          const preflightMessage =
            preflightError instanceof Error ? preflightError.message : '';
          setUploadError(
            preflightMessage === 'too-many-triangles'
              ? formatMessage(cs.tooManyTriangles, {
                  limit: MESH_LIMITS.maxViewerTriangles.toLocaleString('pt-BR'),
                })
              : cs.invalidModelFile,
          );
        }
      } else if (message === 'too-many-triangles') {
        setUploadError(
          formatMessage(cs.tooManyTriangles, {
            limit: MESH_LIMITS.maxViewerTriangles.toLocaleString('pt-BR'),
          }),
        );
      } else if (message === 'too-many-vertices') {
        setUploadError(
          formatMessage(cs.tooManyVertices, {
            limit: (MESH_LIMITS.maxViewerTriangles * 3).toLocaleString('pt-BR'),
          }),
        );
      } else if (message === 'timeout') {
        setUploadError(cs.modelParseTimeout);
      } else {
        setUploadError(cs.invalidModelFile);
      }
    } finally {
      if (activeJobRef.current === job) activeJobRef.current = null;
      setCheckingModel(false);
    }
  }

  return (
    <div className="cel-model">
      <div className="cel-model-top-row">
        <label className="cel-model-select-label">
          {cs.mode3d}
          <select
            value={customSource ? '__custom__' : model.id}
            onChange={(event) => {
              const val = event.target.value;
              if (val === '__custom__') return;
              setCustomSource(undefined);
              setHoveredRegion(null);
              setHasBrushPaint(false);
              onModelChange(val);
            }}
          >
            {celModels.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
            {customSource && (
              <option value="__custom__">{customSource.name}</option>
            )}
          </select>
        </label>

        <label className="tool-secondary tool-compact studio-file-btn">
          <Upload size={14} aria-hidden="true" />
          <span>{cs.uploadModel}</span>
          <input
            type="file"
            accept=".stl,.glb,.vrm"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void loadLocalModel(file);
              event.target.value = '';
            }}
          />
        </label>
        {customSource?.ext === 'stl' && onOpenInBudget && (
          <button
            type="button"
            className="tool-secondary tool-compact"
            onClick={() => onOpenInBudget(customSource)}
          >
            <Calculator size={14} aria-hidden="true" /> {cs.estimateInBudget}
          </button>
        )}
      </div>
      {uploadError && (
        <p className="studio-alert" role="alert">
          {uploadError}
        </p>
      )}

      <div className="cel-model-stage-wrap">
        <Viewport
          key={
            customSource
              ? `custom-${customVersion}-${customSource.name}`
              : modelId
          }
          model={model}
          customSource={customSource}
          stageBg={stageBg}
          hoverHint={hoverHint}
          cameraHandleRef={cameraHandle}
          checking={checkingModel}
          theaterToggle={theaterToggle}
          onCancelCheck={() => {
            activeJobRef.current?.cancel();
            activeJobRef.current = null;
            setCheckingModel(false);
          }}
          readState={{
            palettes,
            activePalette,
            activeRegion,
            angle,
            elevation,
            grayscale,
            outline,
            autoRotate: autoRotate && !reduceMotion,
            shaderMode,
            freeBrush,
            brushColor: activeBrushHex,
            brushSize,
            onPickRegion,
            onHoverRegion: handleHover,
            onBrushStroke: handleBrushStroke,
          }}
        />

        {freeBrush && (
          <div className="cel-brush-bar" role="group" aria-label={cs.freeBrush}>
            <div
              className="cel-brush-tones"
              role="group"
              aria-label="Cor do pincel: tons da paleta"
            >
              {activePalette.map((hex, index) => {
                const role =
                  ['Sombra profunda', 'Sombra', 'Base', 'Luz', 'Brilho'][
                    index
                  ] ?? `Tom ${index + 1}`;
                return (
                  <button
                    key={role + hex}
                    type="button"
                    className="cel-brush-tone"
                    aria-label={`Pintar com ${role} ${hex}`}
                    aria-pressed={
                      activeBrushHex.toLowerCase() === hex.toLowerCase()
                    }
                    title={`${role} · ${hex}`}
                    onClick={() => setBrushHex(hex)}
                  >
                    <span style={{ background: hex }} aria-hidden="true" />
                  </button>
                );
              })}
            </div>
            <label className="cel-brush-custom">
              <span>Outra cor</span>
              <input
                type="color"
                aria-label="Outra cor do pincel"
                value={activeBrushHex}
                onChange={(event) => setBrushHex(event.target.value)}
              />
            </label>
            <label className="cel-brush-size">
              <span>
                {cs.brushSize} <strong>{Math.round(brushSize * 100)}%</strong>
              </span>
              <input
                type="range"
                min={0.4}
                max={2.4}
                step={0.1}
                value={brushSize}
                style={
                  {
                    '--range-fill': rangeFillPercent(brushSize, 0.4, 2.4),
                  } as CSSProperties
                }
                onChange={(event) => setBrushSize(event.target.valueAsNumber)}
              />
            </label>
            {canUndoBrush && (
              <button
                type="button"
                className="tool-secondary tool-compact"
                onClick={() => cameraHandle.current?.undoBrush()}
              >
                <Undo2 size={14} aria-hidden="true" /> {cs.undoBrush}
              </button>
            )}
            {hasBrushPaint && (
              <button
                type="button"
                className="tool-secondary tool-compact"
                onClick={() => cameraHandle.current?.clearBrush()}
              >
                <Eraser size={14} aria-hidden="true" /> {cs.clearBrush}
              </button>
            )}
          </div>
        )}
      </div>
      {brushNotice && (
        <p className="muted" role="status">
          {brushNotice}
        </p>
      )}

      {/* Painel em 3 linhas: acabamento e pincel / câmera e palco /
          direção da luz. Exportar .GLB (raro) fecha a última linha. */}
      <div
        className="cel-model-controls-card"
        role="group"
        aria-label={cs.quickControlsAria}
      >
        <div className="cel-panel-row">
          <div
            className="tool-modes cel-shader-tabs"
            role="group"
            aria-label={cs.shaderLabel}
          >
            {shaderModes.map((mode) => (
              <button
                key={mode}
                type="button"
                aria-pressed={shaderMode === mode}
                onClick={() => setShaderMode(mode)}
              >
                {cs.shaders[mode]}
              </button>
            ))}
          </div>
          <button
            type="button"
            className="tool-secondary tool-compact cel-brush-toggle"
            aria-pressed={freeBrush}
            onClick={() => setFreeBrush((v) => !v)}
          >
            <span
              className="cel-brush-swatch"
              style={{ backgroundColor: activeBrushHex }}
              aria-hidden="true"
            />
            <Brush size={14} aria-hidden="true" /> {cs.freeBrush}
          </button>
        </div>

        <div className="cel-panel-row cel-panel-row-groups">
          <div className="cel-control-group">
            <span className="sr-only">{cs.cameraGroupLabel}</span>
            <div
              className="studio-filter-pills"
              aria-label={cs.cameraGroupAria}
            >
              <button
                type="button"
                className="studio-filter-pill cel-icon-pill"
                aria-label={cs.camFront}
                title={cs.camFront}
                onClick={() => cameraHandle.current?.setView('front')}
              >
                <Focus size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="studio-filter-pill cel-icon-pill"
                aria-label={cs.camTop}
                title={cs.camTop}
                onClick={() => {
                  setAngle(0);
                  setElevation(85);
                  cameraHandle.current?.setView('top');
                }}
              >
                <Sun size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="studio-filter-pill cel-icon-pill"
                aria-label={cs.camSide}
                title={cs.camSide}
                onClick={() => cameraHandle.current?.setView('side')}
              >
                <ArrowLeftRight size={16} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="studio-filter-pill cel-zoom-pill"
                aria-label={cs.zoomInLabel}
                onClick={() => cameraHandle.current?.zoomBy(0.84)}
              >
                <ZoomIn size={14} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="studio-filter-pill cel-zoom-pill"
                aria-label={cs.zoomOutLabel}
                onClick={() => cameraHandle.current?.zoomBy(1.18)}
              >
                <ZoomOut size={14} aria-hidden="true" />
              </button>
              {customSource && (
                <button
                  type="button"
                  className="studio-filter-pill"
                  onClick={() => cameraHandle.current?.flipUpAxis()}
                >
                  <RotateCcw size={14} aria-hidden="true" /> {cs.flipAxisBtn}
                </button>
              )}
            </div>
          </div>

          <div className="cel-control-group">
            <span className="sr-only">{cs.stageGroupLabel}</span>
            <div className="studio-filter-pills" aria-label={cs.stageGroupAria}>
              {multiZone && !freeBrush && (
                <button
                  type="button"
                  className="studio-filter-pill"
                  aria-pressed={paintOnClick}
                  aria-label={cs.paintOnClickBtn}
                  title={cs.paintOnClickBtn}
                  onClick={() => onPaintOnClickChange(!paintOnClick)}
                >
                  <Paintbrush size={14} aria-hidden="true" /> Pintar
                </button>
              )}
              <button
                type="button"
                className="studio-filter-pill"
                aria-pressed={outline}
                onClick={() => setOutline((v) => !v)}
              >
                {cs.outlineBtn}
              </button>
              <button
                type="button"
                className="studio-filter-pill"
                aria-pressed={grayscale}
                onClick={() => setGrayscale((v) => !v)}
              >
                <Contrast size={14} aria-hidden="true" /> {cs.grayscaleBtn}
              </button>
              {!reduceMotion && (
                <button
                  type="button"
                  className="studio-filter-pill"
                  aria-pressed={autoRotate}
                  onClick={() => setAutoRotate((v) => !v)}
                >
                  <RotateCw size={14} aria-hidden="true" /> {cs.rotateBtn}
                </button>
              )}
              <button
                type="button"
                className="studio-filter-pill"
                aria-label={
                  cs[stageBackgrounds.find((s) => s.id === stageBg)!.key]
                }
                title={cs[stageBackgrounds.find((s) => s.id === stageBg)!.key]}
                onClick={() =>
                  setStageBg((current) =>
                    current === 'dark'
                      ? 'neutral'
                      : current === 'neutral'
                        ? 'light'
                        : 'dark',
                  )
                }
              >
                <Eye size={14} aria-hidden="true" /> Fundo
              </button>
            </div>
          </div>
        </div>

        <div className="cel-panel-row cel-panel-row-light">
          <label className="studio-range cel-light-range">
            <span>
              {cs.lightAngleLabel} <strong>{angle}°</strong>
            </span>
            <input
              type="range"
              min={-180}
              max={180}
              value={angle}
              style={
                {
                  '--range-fill': rangeFillPercent(angle, -180, 180),
                } as CSSProperties
              }
              onChange={(event) => setAngle(event.target.valueAsNumber)}
            />
          </label>
          <label className="studio-range cel-light-range">
            <span>
              {cs.lightElevationLabel} <strong>{elevation}°</strong>
            </span>
            <input
              type="range"
              min={5}
              max={90}
              value={elevation}
              style={
                {
                  '--range-fill': rangeFillPercent(elevation, 5, 90),
                } as CSSProperties
              }
              onChange={(event) => setElevation(event.target.valueAsNumber)}
            />
          </label>
          <button
            type="button"
            className="tool-secondary tool-compact cel-export-glb"
            onClick={() => void cameraHandle.current?.exportGlb()}
          >
            <Download size={14} aria-hidden="true" /> {cs.exportGlb}
          </button>
        </div>
      </div>

      <p className="cel-model-footnote">
        <span id="cel-keyboard-orbit">
          {freeBrush
            ? 'Arraste sobre a miniatura para pintar com a cor da barrinha; fora dela, arraste para girar.'
            : multiZone
              ? cs.hintMultiZone
              : cs.hintDefault}
        </span>
        <span>
          {cs.modelCreditPrefix}{' '}
          {customSource ? (
            customSource.name
          ) : model.link ? (
            <a href={model.link} target="_blank" rel="noreferrer">
              {model.credit}
            </a>
          ) : (
            model.credit
          )}
        </span>
      </p>
    </div>
  );
}
