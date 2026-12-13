import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Brush,
  Contrast,
  Download,
  Eraser,
  Eye,
  Focus,
  Paintbrush,
  RotateCw,
  Sun,
  Upload,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  mountCelModel,
  type CelModelCameraHandle,
  type CelModelReadState,
  type CelShaderMode,
  type CustomCelModelSource,
} from './cel-model';
import type { Region, RegionPalettes, CelModelEntry } from './model-catalog';
import { celModels } from './model-catalog';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

const stageBackgrounds = [
  { id: 'dark', label: 'Fundo escuro', css: '#131316' },
  { id: 'neutral', label: 'Fundo cinza', css: '#35363c' },
  { id: 'light', label: 'Fundo claro', css: '#d8d5cc' },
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
}: {
  model: CelModelEntry;
  customSource?: CustomCelModelSource;
  readState: CelModelReadState;
  stageBg: StageBackground;
  hoverHint?: string;
  cameraHandleRef: { current: CelModelCameraHandle | null };
}) {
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
    setStatus('loading');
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
      setStatus('error');
    }
  }, [model, customSource, attempt, cameraHandleRef]);

  const bgCss =
    stageBackgrounds.find((item) => item.id === stageBg)?.css ?? '#131316';

  return (
    <>
      {status !== 'ready' && (
        <p role="status">
          {status === 'loading'
            ? 'Carregando modelo…'
            : 'Não foi possível abrir o 3D. Volte para a ilustração enquanto o arquivo carrega.'}
        </p>
      )}
      {status === 'error' && (
        <button
          type="button"
          className="tool-secondary"
          onClick={() => setAttempt((value) => value + 1)}
        >
          Tentar novamente
        </button>
      )}
      <div className="cel-model-stage">
        <div
          className="cel-model-viewport"
          style={{ background: bgCss }}
          ref={host}
          role="region"
          tabIndex={status === 'ready' ? 0 : -1}
          aria-label="Prévia do modelo tridimensional"
          aria-describedby="cel-keyboard-orbit"
        />
        {hoverHint && (
          <span className="cel-hover-pill" aria-live="polite">
            {hoverHint}
          </span>
        )}
      </div>
    </>
  );
}

export default function CelModelViewer({
  palettes,
  activePalette,
  activeRegion,
  activeLabel,
  modelId,
  paintOnClick,
  onPaintOnClickChange,
  onPickRegion,
  onModelChange,
}: {
  palettes: RegionPalettes;
  activePalette: readonly string[];
  activeRegion: Region;
  activeLabel: string;
  modelId: string;
  paintOnClick: boolean;
  onPaintOnClickChange: (value: boolean) => void;
  onPickRegion: (region: Region) => void;
  onModelChange: (id: string) => void;
}) {
  const { t } = useStudioPreferences();
  const cs = t.celShading;
  const [angle, setAngle] = useState(30);
  const [elevation, setElevation] = useState(38);
  const [grayscale, setGrayscale] = useState(false);
  const [outline, setOutline] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [shaderMode, setShaderMode] = useState<CelShaderMode>('cel');
  const [freeBrush, setFreeBrush] = useState(false);
  const [brushSize, setBrushSize] = useState(1);
  const [hasBrushPaint, setHasBrushPaint] = useState(false);
  const [customSource, setCustomSource] = useState<CustomCelModelSource>();
  const [uploadError, setUploadError] = useState('');
  const [stageBg, setStageBg] = useState<StageBackground>('dark');
  const [hoveredRegion, setHoveredRegion] = useState<Region | null>(null);
  const cameraHandle = useRef<CelModelCameraHandle | null>(null);
  const model = celModels.find((item) => item.id === modelId) ?? celModels[0]!;
  const multiZone = !customSource && model.zones.length > 1;
  const hoveredLabel = hoveredRegion
    ? model.zones.find((zone) => zone.id === hoveredRegion)?.label
    : undefined;
  const hoverHint = freeBrush
    ? `${cs.freeBrush} (${activePalette[2] ?? '#ff6b4a'})`
    : hoveredLabel
      ? paintOnClick
        ? `Clicar para aplicar "${activeLabel}" em ${hoveredLabel}`
        : `Clicar para selecionar: ${hoveredLabel}`
      : undefined;

  const handleHover = useCallback((region: Region | null) => {
    setHoveredRegion(region);
  }, []);

  const handleBrushStroke = useCallback((hasPaint: boolean) => {
    setHasBrushPaint(hasPaint);
  }, []);

  async function loadLocalModel(file: File) {
    setUploadError('');
    const lower = file.name.toLowerCase();
    const ext = lower.endsWith('.stl')
      ? 'stl'
      : lower.endsWith('.glb')
        ? 'glb'
        : lower.endsWith('.vrm')
          ? 'vrm'
          : undefined;
    if (!ext) {
      setUploadError('Use um arquivo .STL, .GLB ou .VRM válido.');
      return;
    }
    if (file.size > 80 * 1024 * 1024) {
      setUploadError('Escolha um modelo 3D de até 80 MB.');
      return;
    }
    const buffer = await file.arrayBuffer();
    setHoveredRegion(null);
    setHasBrushPaint(false);
    setCustomSource({
      name: file.name.replace(/\.(stl|glb|vrm)$/i, ''),
      ext,
      buffer,
    });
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

        <label className="cel-tool-btn cel-model-upload-btn">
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
      </div>
      {uploadError && <p role="alert">{uploadError}</p>}

      <Viewport
        key={customSource ? `custom-${customSource.name}` : modelId}
        model={model}
        customSource={customSource}
        stageBg={stageBg}
        hoverHint={hoverHint}
        cameraHandleRef={cameraHandle}
        readState={{
          palettes,
          activePalette,
          activeRegion,
          angle,
          elevation,
          grayscale,
          outline,
          autoRotate,
          shaderMode,
          freeBrush,
          brushColor: activePalette[2] ?? '#ff6b4a',
          brushSize,
          onPickRegion,
          onHoverRegion: handleHover,
          onBrushStroke: handleBrushStroke,
        }}
      />

      <div
        className="cel-model-toolbar"
        role="group"
        aria-label="Controles rápidos do 3D"
      >
        <div className="cel-toolbar-group" aria-label="Câmera e enquadramento">
          <button
            type="button"
            className="cel-tool-btn"
            onClick={() => cameraHandle.current?.setView('front')}
          >
            <Focus size={14} aria-hidden="true" /> Frontal
          </button>
          <button
            type="button"
            className="cel-tool-btn"
            onClick={() => {
              setAngle(0);
              setElevation(85);
              cameraHandle.current?.setView('top');
            }}
          >
            <Sun size={14} aria-hidden="true" /> Zenital
          </button>
          <button
            type="button"
            className="cel-tool-btn"
            onClick={() => cameraHandle.current?.setView('side')}
          >
            Lateral
          </button>
          <button
            type="button"
            className="cel-tool-btn cel-tool-icon"
            aria-label="Aproximar modelo"
            onClick={() => cameraHandle.current?.zoomBy(0.84)}
          >
            <ZoomIn size={14} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="cel-tool-btn cel-tool-icon"
            aria-label="Afastar modelo"
            onClick={() => cameraHandle.current?.zoomBy(1.18)}
          >
            <ZoomOut size={14} aria-hidden="true" />
          </button>
        </div>

        <div className="cel-toolbar-group" aria-label={cs.shaderLabel}>
          {shaderModes.map((mode) => (
            <button
              key={mode}
              type="button"
              className="cel-tool-btn"
              aria-pressed={shaderMode === mode}
              onClick={() => setShaderMode(mode)}
            >
              {cs.shaders[mode]}
            </button>
          ))}
        </div>

        <div className="cel-toolbar-group" aria-label="Acabamento e palco">
          <button
            type="button"
            className="cel-tool-btn"
            aria-pressed={freeBrush}
            onClick={() => setFreeBrush((v) => !v)}
          >
            <Brush size={14} aria-hidden="true" /> {cs.freeBrush}
          </button>
          {hasBrushPaint && (
            <button
              type="button"
              className="cel-tool-btn"
              onClick={() => cameraHandle.current?.clearBrush()}
            >
              <Eraser size={14} aria-hidden="true" /> {cs.clearBrush}
            </button>
          )}
          {multiZone && (
            <button
              type="button"
              className="cel-tool-btn"
              aria-pressed={paintOnClick}
              onClick={() => {
                setFreeBrush(false);
                onPaintOnClickChange(!paintOnClick);
              }}
            >
              <Paintbrush size={14} aria-hidden="true" /> Pintar ao clicar
            </button>
          )}
          <button
            type="button"
            className="cel-tool-btn"
            aria-pressed={outline}
            onClick={() => setOutline((v) => !v)}
          >
            {cs.outlineBtn}
          </button>
          <button
            type="button"
            className="cel-tool-btn"
            aria-pressed={grayscale}
            onClick={() => setGrayscale((v) => !v)}
          >
            <Contrast size={14} aria-hidden="true" /> {cs.grayscaleBtn}
          </button>
          <button
            type="button"
            className="cel-tool-btn"
            aria-pressed={autoRotate}
            onClick={() => setAutoRotate((v) => !v)}
          >
            <RotateCw size={14} aria-hidden="true" /> {cs.rotateBtn}
          </button>
          <button
            type="button"
            className="cel-tool-btn"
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
            <Eye size={14} aria-hidden="true" />{' '}
            {stageBackgrounds.find((s) => s.id === stageBg)?.label}
          </button>
          <button
            type="button"
            className="cel-tool-btn"
            onClick={() => void cameraHandle.current?.exportGlb()}
          >
            <Download size={14} aria-hidden="true" /> {cs.exportGlb}
          </button>
        </div>
      </div>

      <div className="cel-model-sliders">
        <label className="studio-range">
          <span>
            Direção da luz <strong>{angle}°</strong>
          </span>
          <input
            type="range"
            min={-180}
            max={180}
            value={angle}
            onChange={(event) => setAngle(event.target.valueAsNumber)}
          />
        </label>
        <label className="studio-range">
          <span>
            Altura zenital <strong>{elevation}°</strong>
          </span>
          <input
            type="range"
            min={5}
            max={90}
            value={elevation}
            onChange={(event) => setElevation(event.target.valueAsNumber)}
          />
        </label>
        {freeBrush && (
          <label className="studio-range">
            <span>
              {cs.brushSize} <strong>{Math.round(brushSize * 100)}%</strong>
            </span>
            <input
              type="range"
              min={0.4}
              max={2.4}
              step={0.1}
              value={brushSize}
              onChange={(event) => setBrushSize(event.target.valueAsNumber)}
            />
          </label>
        )}
      </div>

      <p id="cel-keyboard-orbit">
        {freeBrush
          ? 'Arraste direto sobre a miniatura para pintar com a cor selecionada (ou fora dela para girar).'
          : multiZone
            ? 'Clique numa parte da peça para selecionar a região, arraste para girar ou use as setas e +/- com a prévia em foco.'
            : 'Arraste para girar, use o scroll para zoom ou as setas e +/- com a prévia em foco.'}
      </p>
      <small>
        Modelo por{' '}
        {customSource ? (
          customSource.name
        ) : model.link ? (
          <a href={model.link} target="_blank" rel="noreferrer">
            {model.credit}
          </a>
        ) : (
          model.credit
        )}
      </small>
    </div>
  );
}
