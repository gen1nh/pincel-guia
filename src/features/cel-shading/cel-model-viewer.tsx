import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Contrast,
  Eye,
  Focus,
  Paintbrush,
  RotateCw,
  Sun,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  mountCelModel,
  type CelModelCameraHandle,
  type CelModelReadState,
} from './cel-model';
import type { Region, RegionPalettes, CelModelEntry } from './model-catalog';
import { celModels } from './model-catalog';

const stageBackgrounds = [
  { id: 'dark', label: 'Fundo escuro', css: '#131316' },
  { id: 'neutral', label: 'Fundo cinza', css: '#35363c' },
  { id: 'light', label: 'Fundo claro', css: '#d8d5cc' },
] as const;

type StageBackground = (typeof stageBackgrounds)[number]['id'];

function Viewport({
  model,
  readState,
  stageBg,
  hoverHint,
  cameraHandleRef,
}: {
  model: CelModelEntry;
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
      );
    } catch {
      setStatus('error');
    }
  }, [model, attempt, cameraHandleRef]);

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
  const [angle, setAngle] = useState(30);
  const [elevation, setElevation] = useState(38);
  const [grayscale, setGrayscale] = useState(false);
  const [outline, setOutline] = useState(false);
  const [autoRotate, setAutoRotate] = useState(false);
  const [stageBg, setStageBg] = useState<StageBackground>('dark');
  const [hoveredRegion, setHoveredRegion] = useState<Region | null>(null);
  const cameraHandle = useRef<CelModelCameraHandle | null>(null);
  const model = celModels.find((item) => item.id === modelId) ?? celModels[0]!;
  const multiZone = model.zones.length > 1;
  const hoveredLabel = hoveredRegion
    ? model.zones.find((zone) => zone.id === hoveredRegion)?.label
    : undefined;
  const hoverHint = hoveredLabel
    ? paintOnClick
      ? `Clicar para aplicar "${activeLabel}" em ${hoveredLabel}`
      : `Clicar para selecionar: ${hoveredLabel}`
    : undefined;
  const handleHover = useCallback((region: Region | null) => {
    setHoveredRegion(region);
  }, []);

  return (
    <div className="cel-model">
      <label className="cel-model-select-label">
        Modelo 3D
        <select
          value={model.id}
          onChange={(event) => {
            setHoveredRegion(null);
            onModelChange(event.target.value);
          }}
        >
          {celModels.map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
      </label>

      <Viewport
        key={modelId}
        model={model}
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
          onPickRegion,
          onHoverRegion: handleHover,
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

        <div className="cel-toolbar-group" aria-label="Acabamento e palco">
          <button
            type="button"
            className="cel-tool-btn"
            aria-pressed={autoRotate}
            onClick={() => setAutoRotate((v) => !v)}
          >
            <RotateCw size={14} aria-hidden="true" /> Girar
          </button>
          <button
            type="button"
            className="cel-tool-btn"
            aria-pressed={outline}
            onClick={() => setOutline((v) => !v)}
          >
            Contorno
          </button>
          {multiZone && (
            <button
              type="button"
              className="cel-tool-btn"
              aria-pressed={paintOnClick}
              onClick={() => onPaintOnClickChange(!paintOnClick)}
            >
              <Paintbrush size={14} aria-hidden="true" /> Pintar ao clicar
            </button>
          )}
          <button
            type="button"
            className="cel-tool-btn"
            aria-pressed={grayscale}
            onClick={() => setGrayscale((v) => !v)}
          >
            <Contrast size={14} aria-hidden="true" /> P&B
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
      </div>

      <p id="cel-keyboard-orbit">
        {multiZone
          ? 'Clique numa parte da peça para selecionar a região, arraste para girar ou use as setas e +/- com a prévia em foco.'
          : 'Arraste para girar, use o scroll para zoom ou as setas e +/- com a prévia em foco.'}
      </p>
      <small>
        Modelo por{' '}
        {model.link ? (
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
