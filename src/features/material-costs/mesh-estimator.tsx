import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  Check,
  Droplet,
  Layers,
  RotateCcw,
  Sparkles,
  Upload,
} from 'lucide-react';
import type { BufferGeometry, Object3D } from 'three';
import {
  computeMeshMetrics,
  estimatePrintMaterial,
  isFiniteMeshMetrics,
  scaleMeshMetrics,
  type MeshMetrics,
  type MeshUnit,
  type PrintMaterialEstimate,
  type PrintTechnology,
} from '../../domain/mesh/mesh-metrics';
import { inspectThreeMfPackage } from '../../domain/mesh/threemf-archive';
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

function combineTransformedGeometries(root: Object3D): MeshMetrics {
  root.updateMatrixWorld(true);
  let triangleCount = 0;
  let volumeCm3 = 0;
  let surfaceAreaCm2 = 0;
  let minX = Infinity;
  let minY = Infinity;
  let minZ = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxZ = -Infinity;

  root.traverse((obj) => {
    const candidate = obj as {
      isMesh?: boolean;
      geometry?: BufferGeometry;
      matrixWorld?: Parameters<BufferGeometry['applyMatrix4']>[0];
    };
    if (!candidate.isMesh || !candidate.geometry) return;
    const geom = candidate.geometry.clone();
    try {
      if (candidate.matrixWorld) {
        geom.applyMatrix4(candidate.matrixWorld);
      }
      const pos = geom.getAttribute('position');
      if (!pos) return;
      const idx = geom.getIndex();
      const nextTriangles =
        triangleCount + Math.floor((idx ? idx.count : pos.count) / 3);
      if (nextTriangles > MESH_LIMITS.maxTriangles) {
        throw new RangeError('too-many-triangles');
      }
      const part = computeMeshMetrics(
        pos.array as ArrayLike<number>,
        idx?.array,
      );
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
    } finally {
      geom.dispose();
    }
  });

  const valid = Number.isFinite(minX) && triangleCount > 0;
  const combined: MeshMetrics = {
    triangleCount,
    volumeCm3,
    surfaceAreaCm2,
    widthMm: valid ? Math.max(0, maxX - minX) : 0,
    depthMm: valid ? Math.max(0, maxY - minY) : 0,
    heightMm: valid ? Math.max(0, maxZ - minZ) : 0,
  };
  if (!isFiniteMeshMetrics(combined)) {
    throw new RangeError('invalid-geometry');
  }
  return combined;
}

export type IncomingMeshHandoff = {
  id: number;
  name: string;
  ext: 'stl' | '3mf';
  buffer: ArrayBuffer;
};

async function computeStlOnMainThread(
  buffer: ArrayBuffer,
): Promise<MeshMetrics> {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js');
  const geom = new STLLoader().parse(buffer);
  try {
    const pos = geom.getAttribute('position');
    if (!pos) throw new Error('empty');
    const idx = geom.getIndex();
    const triCount = Math.floor((idx ? idx.count : pos.count) / 3);
    if (triCount <= 0 || triCount > MESH_LIMITS.maxTriangles) {
      throw new RangeError('too-many-triangles');
    }
    const base = computeMeshMetrics(pos.array as ArrayLike<number>, idx?.array);
    geom.computeBoundingBox();
    const box = geom.boundingBox;
    const computed: MeshMetrics = {
      triangleCount: base.triangleCount,
      volumeCm3: base.volumeCm3,
      surfaceAreaCm2: base.surfaceAreaCm2,
      widthMm: box ? Math.max(0, box.max.x - box.min.x) : base.widthMm,
      depthMm: box ? Math.max(0, box.max.y - box.min.y) : base.depthMm,
      heightMm: box ? Math.max(0, box.max.z - box.min.z) : base.heightMm,
    };
    if (!isFiniteMeshMetrics(computed))
      throw new RangeError('invalid-geometry');
    return computed;
  } finally {
    geom.dispose();
  }
}

export function MeshEstimator({
  onApply,
  incomingMesh,
  onOpenIn3d,
}: {
  onApply: (estimate: PrintMaterialEstimate, fileName: string) => void;
  incomingMesh?: IncomingMeshHandoff;
  onOpenIn3d?: (source: {
    name: string;
    ext: 'stl';
    buffer: ArrayBuffer;
  }) => void;
}) {
  const { t } = useStudioPreferences();
  const me = t.meshEstimator;
  const [fileName, setFileName] = useState('');
  const [rawMetrics, setRawMetrics] = useState<MeshMetrics>();
  const [meshUnit, setMeshUnit] = useState<MeshUnit>('mm');
  const [unitNotice, setUnitNotice] = useState('');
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
  const runIdRef = useRef(0);
  const timeoutRef = useRef<number | null>(null);

  function abortActiveRun() {
    runIdRef.current += 1;
    if (timeoutRef.current !== null) {
      window.clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
    workerRef.current?.terminate();
    workerRef.current = null;
    delete document.body.dataset.cursorBusy;
  }

  useEffect(() => {
    return () => {
      abortActiveRun();
    };
  }, []);

  function parseStlWithWorker(
    buffer: ArrayBuffer,
    activeRunId: number,
  ): Promise<MeshMetrics> {
    if (typeof Worker === 'undefined') {
      return computeStlOnMainThread(buffer);
    }
    return new Promise((resolve, reject) => {
      let settled = false;
      const finishResolve = (metrics: MeshMetrics) => {
        if (settled) return;
        settled = true;
        resolve(metrics);
      };
      const finishReject = (reason: Error) => {
        if (settled) return;
        settled = true;
        reject(reason);
      };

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
          if (timeoutRef.current !== null) {
            window.clearTimeout(timeoutRef.current);
            timeoutRef.current = null;
          }
        };
        const onMessage = (event: MessageEvent<MeshWorkerResponse>) => {
          if (event.data.id !== id) return;
          cleanup();
          if (runIdRef.current !== activeRunId) {
            finishReject(new Error('cancelled'));
            return;
          }
          if (event.data.ok && isFiniteMeshMetrics(event.data.metrics)) {
            finishResolve(event.data.metrics);
          } else {
            finishReject(
              new Error(event.data.ok ? 'empty' : event.data.error || 'empty'),
            );
          }
        };
        const onError = () => {
          cleanup();
          workerRef.current?.terminate();
          workerRef.current = null;
          if (runIdRef.current !== activeRunId) {
            finishReject(new Error('cancelled'));
            return;
          }
          void computeStlOnMainThread(buffer).then(finishResolve, finishReject);
        };

        timeoutRef.current = window.setTimeout(() => {
          cleanup();
          workerRef.current?.terminate();
          workerRef.current = null;
          finishReject(new Error('timeout'));
        }, MESH_LIMITS.parseTimeoutMs);

        worker.addEventListener('message', onMessage);
        worker.addEventListener('error', onError);
        const copyForWorker = buffer.slice(0);
        worker.postMessage(
          { id, buffer: copyForWorker } satisfies MeshWorkerRequest,
          [copyForWorker],
        );
      } catch {
        void computeStlOnMainThread(buffer).then(finishResolve, finishReject);
      }
    });
  }

  async function processMeshBuffer(
    rawName: string,
    ext: 'stl' | '3mf',
    buffer: ArrayBuffer,
    activeRunId: number,
  ) {
    setError('');
    setUnitNotice('');
    setApplied(false);
    setLoading(true);
    document.body.dataset.cursorBusy = 'true';
    try {
      if (ext === 'stl') {
        lastStlRef.current = { name: rawName, buffer };
        const computed = await parseStlWithWorker(buffer, activeRunId);
        if (runIdRef.current !== activeRunId) return;
        setMeshUnit('mm');
        setRawMetrics(computed);
      } else {
        lastStlRef.current = null;
        const inspected = await inspectThreeMfPackage(
          buffer,
          MESH_LIMITS.max3mfExpandedBytes,
        );
        if (runIdRef.current !== activeRunId) return;
        await new Promise((resolve) => requestAnimationFrame(resolve));
        if (runIdRef.current !== activeRunId) return;
        const { ThreeMFLoader } =
          await import('three/examples/jsm/loaders/3MFLoader.js');
        const group = new ThreeMFLoader().parse(buffer);
        const computed = combineTransformedGeometries(group);
        if (runIdRef.current !== activeRunId) return;
        setMeshUnit(inspected.detectedUnit);
        if (inspected.nonStandardUnit) {
          setUnitNotice(
            formatMessage(me.unitDetectedNotice, {
              unit: inspected.nonStandardUnit,
            }),
          );
        }
        setRawMetrics(computed);
      }
      setFileName(rawName);
      playStudioSound('success');
    } catch (caught) {
      if (runIdRef.current !== activeRunId) return;
      const msg = caught instanceof Error ? caught.message : '';
      if (msg === 'cancelled') return;
      setRawMetrics(undefined);
      lastStlRef.current = null;
      playStudioSound('error');
      if (msg === 'timeout') setError(me.parseTimeoutError);
      else if (msg === 'too-many-triangles') setError(me.tooManyTrianglesError);
      else if (msg === 'invalid-geometry') setError(me.invalidGeometryError);
      else if (caught instanceof RangeError && msg) setError(msg);
      else setError(me.parseError);
    } finally {
      if (runIdRef.current === activeRunId) {
        delete document.body.dataset.cursorBusy;
        setLoading(false);
      }
    }
  }

  useEffect(() => {
    if (!incomingMesh) return;
    setDisclosureOpen(true);
    abortActiveRun();
    const nextRun = runIdRef.current;
    void processMeshBuffer(
      incomingMesh.name,
      incomingMesh.ext,
      incomingMesh.buffer,
      nextRun,
    );
    // Keyed by handoff id on purpose: a new incoming item re-runs this,
    // re-renders with the same item must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingMesh?.id]);

  const metrics = useMemo(
    () => (rawMetrics ? scaleMeshMetrics(rawMetrics, meshUnit) : undefined),
    [rawMetrics, meshUnit],
  );

  const estimate = useMemo(() => {
    if (!metrics || !isFiniteMeshMetrics(metrics)) return undefined;
    try {
      return estimatePrintMaterial(metrics, {
        technology,
        hollowResin,
        wallThicknessMm: technology === 'resin' ? 2.2 : 1.2,
        infillPct,
        supportsPct,
      });
    } catch {
      return undefined;
    }
  }, [metrics, technology, hollowResin, infillPct, supportsPct]);

  async function readMeshFile(file: File) {
    setError('');
    setUnitNotice('');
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
    if (file.size === 0 || file.size > MAX_MESH_BYTES) {
      playStudioSound('error');
      setError(me.fileTooLarge);
      return;
    }
    abortActiveRun();
    const activeRun = runIdRef.current;
    setLoading(true);
    try {
      const buffer = await file.arrayBuffer();
      if (runIdRef.current !== activeRun) return;
      const rawName = file.name.replace(/\.(stl|3mf)$/i, '');
      await processMeshBuffer(rawName, ext, buffer, activeRun);
    } catch {
      if (runIdRef.current !== activeRun) return;
      setRawMetrics(undefined);
      playStudioSound('error');
      setError(me.parseError);
      setLoading(false);
    }
  }

  function resetMesh() {
    abortActiveRun();
    setLoading(false);
    setRawMetrics(undefined);
    setMeshUnit('mm');
    setUnitNotice('');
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
          <div className="budget-mesh-loading">
            <StudioLoader
              variant="stage"
              label={me.readingFile}
              hint={me.fileHint}
            />
            <button
              type="button"
              className="tool-secondary tool-compact"
              onClick={resetMesh}
            >
              {t.common.cancel}
            </button>
          </div>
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
            {error && (
              <p className="studio-alert" role="alert">
                {error}
              </p>
            )}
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
                    {metrics.triangleCount.toLocaleString('pt-BR')}{' '}
                    {me.trianglesSuffix}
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

            {unitNotice && (
              <p className="budget-status-hint" role="status">
                {unitNotice}
              </p>
            )}
            {error && (
              <p className="studio-alert" role="alert">
                {error}
              </p>
            )}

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
                {me.unitLabel}
                <select
                  value={meshUnit}
                  onChange={(event) => {
                    setMeshUnit(event.target.value as MeshUnit);
                    setUnitNotice('');
                    setApplied(false);
                  }}
                >
                  <option value="mm">{me.unitOptions.mm}</option>
                  <option value="cm">{me.unitOptions.cm}</option>
                  <option value="in">{me.unitOptions.in}</option>
                  <option value="m">{me.unitOptions.m}</option>
                  <option value="micron">{me.unitOptions.micron}</option>
                  <option value="ft">{me.unitOptions.ft}</option>
                </select>
              </label>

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
                  <span>
                    {formatMessage(me.infillLabel, { pct: infillPct })}
                  </span>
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
                  if (
                    !isFiniteMeshMetrics(metrics) ||
                    !Number.isFinite(estimate.amount)
                  ) {
                    setError(me.invalidGeometryError);
                    return;
                  }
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
