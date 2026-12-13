import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Check, Droplet, Layers, RotateCcw, Sparkles, Upload } from 'lucide-react';
import type { BufferGeometry, Object3D } from 'three';
import {
  computeMeshMetrics,
  estimatePrintMaterial,
  type MeshMetrics,
  type PrintMaterialEstimate,
  type PrintTechnology,
} from '../../domain/mesh/mesh-metrics';
import { formatMessage } from '../../domain/i18n';
import { MESH_LIMITS } from '../../domain/site-config';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { playStudioSound } from '../../infrastructure/studio-sound';
import type {
  MeshWorkerRequest,
  MeshWorkerResponse,
} from '../../infrastructure/mesh-worker';
import { StudioLoader } from '../../ui/studio-loader';

const MAX_MESH_BYTES = MESH_LIMITS.maxEstimatorBytes;

function combineMeshMetrics(geometries: BufferGeometry[]): MeshMetrics {
  let triangleCount = 0;
  let volumeCm3 = 0;
  let surfaceAreaCm2 = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  for (const geom of geometries) {
    const pos = geom.getAttribute('position');
    if (!pos) continue;
    const idx = geom.getIndex();
    const part = computeMeshMetrics(pos.array as Float32Array, idx?.array);
    triangleCount += part.triangleCount;
    volumeCm3 += part.volumeCm3;
    surfaceAreaCm2 += part.surfaceAreaCm2;
    geom.computeBoundingBox();
    if (geom.boundingBox) {
      minX = Math.min(minX, geom.boundingBox.min.x);
      minY = Math.min(minY, geom.boundingBox.min.y);
      minZ = Math.min(minZ, geom.boundingBox.min.z);
      maxX = Math.max(maxX, geom.boundingBox.max.x);
      maxY = Math.max(maxY, geom.boundingBox.max.y);
      maxZ = Math.max(maxZ, geom.boundingBox.max.z);
    }
    geom.dispose();
  }

  const valid = Number.isFinite(minX);
  return {
    triangleCount,
    volumeCm3,
    surfaceAreaCm2,
    widthMm: valid ? Math.max(0, maxX - minX) : 0,
    depthMm: valid ? Math.max(0, maxY - minY) : 0,
    heightMm: valid ? Math.max(0, maxZ - minZ) : 0,
  };
}

function collectGeometries(root: Object3D): BufferGeometry[] {
  const result: BufferGeometry[] = [];
  root.traverse((obj) => {
    const candidate = obj as { isMesh?: boolean; geometry?: BufferGeometry };
    if (candidate.isMesh && candidate.geometry) {
      result.push(candidate.geometry);
    }
  });
  return result;
}

export type IncomingMeshHandoff = {
  id: number;
  name: string;
  ext: 'stl' | '3mf';
  buffer: ArrayBuffer;
};

async function computeStlOnMainThread(buffer: ArrayBuffer): Promise<MeshMetrics> {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
  const geom = new STLLoader().parse(buffer);
  const computed = combineMeshMetrics([geom]);
  if (computed.triangleCount === 0) throw new Error('empty');
  return computed;
}

export function MeshEstimator({
  onApply,
  incomingMesh,
  onOpenIn3d,
}: {
  onApply: (estimate: PrintMaterialEstimate, fileName: string) => void;
  incomingMesh?: IncomingMeshHandoff;
  onOpenIn3d?: (source: { name: string; ext: 'stl'; buffer: ArrayBuffer }) => void;
}) {
  const { t } = useStudioPreferences();
  const me = t.meshEstimator;
  const [fileName, setFileName] = useState('');
  const [metrics, setMetrics] = useState<MeshMetrics>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [technology, setTechnology] = useState<PrintTechnology>('resin');
  const [hollowResin, setHollowResin] = useState(false);
  const [infillPct, setInfillPct] = useState(15);
  const [supportsPct, setSupportsPct] = useState(15);
  const [applied, setApplied] = useState(false);
  const [disclosureOpen, setDisclosureOpen] = useState(Boolean(incomingMesh));
  const lastStlRef = useRef<{ name: string; buffer: ArrayBuffer } | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const workerReqId = useRef(0);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  function parseStlWithWorker(buffer: ArrayBuffer): Promise<MeshMetrics> {
    if (typeof Worker === 'undefined') {
      return computeStlOnMainThread(buffer);
    }
    return new Promise((resolve, reject) => {
      try {
        if (!workerRef.current) {
          workerRef.current = new Worker(
            new URL('../../infrastructure/mesh-worker.ts', import.meta.url),
            { type: 'module' },
          );
        }
        const worker = workerRef.current;
        const id = ++workerReqId.current;
        const cleanup = () => {
          worker.removeEventListener('message', onMessage);
          worker.removeEventListener('error', onError);
        };
        const onMessage = (event: MessageEvent<MeshWorkerResponse>) => {
          if (event.data.id !== id) return;
          cleanup();
          if (event.data.ok && event.data.metrics.triangleCount > 0) {
            resolve(event.data.metrics);
          } else {
            reject(new Error('empty'));
          }
        };
        const onError = () => {
          cleanup();
          workerRef.current?.terminate();
          workerRef.current = null;
          void computeStlOnMainThread(buffer).then(resolve, reject);
        };
        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', onError);
        const copyForWorker = buffer.slice(0);
        worker.postMessage(
          { id, buffer: copyForWorker } satisfies MeshWorkerRequest,
          [copyForWorker],
        );
      } catch {
        void computeStlOnMainThread(buffer).then(resolve, reject);
      }
    });
  }

  async function processMeshBuffer(
    rawName: string,
    ext: 'stl' | '3mf',
    buffer: ArrayBuffer,
  ) {
    setError('');
    setApplied(false);
    setLoading(true);
    document.body.dataset.cursorBusy = 'true';
    try {
      if (ext === 'stl') {
        lastStlRef.current = { name: rawName, buffer };
        const computed = await parseStlWithWorker(buffer);
        setMetrics(computed);
      } else {
        lastStlRef.current = null;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const { ThreeMFLoader } = await import(
          'three/examples/jsm/loaders/3MFLoader.js'
        );
        const group = new ThreeMFLoader().parse(buffer);
        const geometries = collectGeometries(group);
        if (geometries.length === 0) throw new Error('empty');
        const computed = combineMeshMetrics(geometries);
        if (computed.triangleCount === 0) throw new Error('empty');
        setMetrics(computed);
      }
      setFileName(rawName);
      playStudioSound('success');
    } catch {
      setMetrics(undefined);
      lastStlRef.current = null;
      playStudioSound('error');
      setError(me.parseError);
    } finally {
      delete document.body.dataset.cursorBusy;
      setLoading(false);
    }
  }

  useEffect(() => {
    if (!incomingMesh) return;
    setDisclosureOpen(true);
    void processMeshBuffer(incomingMesh.name, incomingMesh.ext, incomingMesh.buffer);
  }, [incomingMesh?.id]);

  const estimate = useMemo(
    () =>
      metrics
        ? estimatePrintMaterial(metrics, {
            technology,
            hollowResin,
            wallThicknessMm: technology === 'resin' ? 2.2 : 1.2,
            infillPct,
            supportsPct,
          })
        : undefined,
    [metrics, technology, hollowResin, infillPct, supportsPct],
  );

  async function readMeshFile(file: File) {
    setError('');
    setApplied(false);
    const lower = file.name.toLowerCase();
    const ext = lower.endsWith('.stl')
      ? 'stl'
      : lower.endsWith('.3mf')
        ? '3mf'
        : undefined;
    if (!ext) {
      playStudioSound('error');
      setError(me.invalidFormat);
      return;
    }
    if (file.size > MAX_MESH_BYTES) {
      playStudioSound('error');
      setError(me.fileTooLarge);
      return;
    }
    setLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      const rawName = file.name.replace(/\.(stl|3mf)$/i, '');
      await processMeshBuffer(rawName, ext, buffer);
    } catch {
      setMetrics(undefined);
      playStudioSound('error');
      setError(me.parseError);
      setLoading(false);
    }
  }

  function resetMesh() {
    setMetrics(undefined);
    setFileName('');
    setError('');
    setApplied(false);
    lastStlRef.current = null;
  }

  return (
    <details
      className="studio-disclosure budget-mesh-disclosure"
      open={disclosureOpen}
      onToggle={(event) => setDisclosureOpen(event.currentTarget.open)}
    >
      <summary>
        <span>
          <Box size={16} aria-hidden="true" /> {me.summaryTitle}
        </span>
      </summary>
      <div className="budget-mesh-body">
        {loading ? (
          <StudioLoader
            variant="stage"
            label={me.readingFile}
            hint={me.fileHint}
          />
        ) : !metrics || !estimate ? (
          <>
            <p className="budget-status-hint">{me.description}</p>
            <label className="image-upload budget-mesh-drop">
              <span className="image-upload-badge" aria-hidden="true">
                <Upload size={22} />
              </span>
              <strong>{me.pickFile}</strong>
              <small>{me.fileHint}</small>
              <input
                type="file"
                accept=".stl,.3mf"
                disabled={loading}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) void readMeshFile(file);
                  event.target.value = '';
                }}
              />
            </label>
            {error && <p className="studio-alert" role="alert">{error}</p>}
          </>
        ) : (
          <div className="budget-mesh-card">
            <div className="budget-mesh-filebar">
              <div className="budget-mesh-filemeta">
                <span className="budget-mesh-fileicon" aria-hidden="true">
                  <Box size={16} />
                </span>
                <div>
                  <strong>{fileName}</strong>
                  <small>
                    {metrics.triangleCount.toLocaleString('pt-BR')} {me.trianglesSuffix}
                  </small>
                </div>
              </div>
              <div className="budget-mesh-fileactions">
                <label
                  className="tool-secondary tool-compact studio-file-btn"
                  aria-label={me.pickFile}
                >
                  <Upload size={14} aria-hidden="true" />
                  <span>{me.changeFile}</span>
                  <input
                    type="file"
                    className="sr-only"
                    accept=".stl,.3mf"
                    disabled={loading}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void readMeshFile(file);
                      event.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="tool-secondary tool-compact"
                  aria-label={t.common.reset}
                  title={t.common.reset}
                  onClick={resetMesh}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                </button>
              </div>
            </div>

            {error && <p className="studio-alert" role="alert">{error}</p>}

            <dl className="budget-mesh-metrics">
              <div>
                <dt>
                  <Box size={14} aria-hidden="true" /> {me.dimensions}
                </dt>
                <dd>
                  <strong>
                    {Math.round(metrics.widthMm)} ×{' '}
                    {Math.round(metrics.depthMm)} ×{' '}
                    {Math.round(metrics.heightMm)}
                  </strong>{' '}
                  mm
                </dd>
              </div>
              <div>
                <dt>
                  <Layers size={14} aria-hidden="true" /> {me.meshVolume}
                </dt>
                <dd>
                  <strong>{metrics.volumeCm3.toFixed(1)}</strong> cm³
                </dd>
              </div>
              <div>
                <dt>
                  <Droplet size={14} aria-hidden="true" /> {me.estimatedConsume}
                </dt>
                <dd>
                  <strong>~{estimate.amount}</strong> {estimate.unit}
                </dd>
              </div>
            </dl>

            <div className="budget-mesh-controls">
              <label>
                {me.technology}
                <select
                  value={technology}
                  onChange={(event) => {
                    setTechnology(event.target.value as PrintTechnology);
                    setApplied(false);
                  }}
                >
                  <option value="resin">{me.techOptions.resin}</option>
                  <option value="pla">{me.techOptions.pla}</option>
                  <option value="petg">{me.techOptions.petg}</option>
                  <option value="abs">{me.techOptions.abs}</option>
                </select>
              </label>

              <label className="studio-range">
                <span>
                  {formatMessage(me.supportsLabel, { pct: supportsPct })}
                </span>
                <input
                  type="range"
                  min={0}
                  max={40}
                  step={5}
                  value={supportsPct}
                  onChange={(event) => {
                    setSupportsPct(Number(event.target.value));
                    setApplied(false);
                  }}
                />
              </label>

              {technology === 'resin' ? (
                <label className="inline-check budget-mesh-hollow">
                  <input
                    type="checkbox"
                    checked={hollowResin}
                    onChange={(event) => {
                      setHollowResin(event.target.checked);
                      setApplied(false);
                    }}
                  />
                  {me.hollowLabel}
                </label>
              ) : (
                <label className="studio-range">
                  <span>{formatMessage(me.infillLabel, { pct: infillPct })}</span>
                  <input
                    type="range"
                    min={5}
                    max={100}
                    step={5}
                    value={infillPct}
                    onChange={(event) => {
                      setInfillPct(Number(event.target.value));
                      setApplied(false);
                    }}
                  />
                </label>
              )}
            </div>

            <div className="budget-mesh-actions">
              <button
                type="button"
                className="tool-primary"
                onClick={() => {
                  onApply(estimate, fileName);
                  setApplied(true);
                }}
              >
                {applied && <Check size={16} aria-hidden="true" />}
                {formatMessage(me.applyButton, {
                  amount: estimate.amount,
                  unit: estimate.unit,
                })}
              </button>
              {onOpenIn3d && lastStlRef.current && (
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => {
                    const current = lastStlRef.current;
                    if (current) {
                      onOpenIn3d({
                        name: current.name,
                        ext: 'stl',
                        buffer: current.buffer.slice(0),
                      });
                    }
                  }}
                >
                  <Sparkles size={15} aria-hidden="true" /> {me.openIn3dButton}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </details>
  );
}
