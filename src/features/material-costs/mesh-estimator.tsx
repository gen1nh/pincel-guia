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
import { formatMessage, localeCodeFor } from '../../domain/i18n';
import type { BudgetBasis } from '../../domain/budget/model';
import { MESH_LIMITS } from '../../domain/site-config';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { playStudioSound } from '../../infrastructure/studio-sound';
import {
  runMeshWorker,
  type MeshWorkerJob,
} from '../../infrastructure/mesh-worker-client';
import { StudioLoader } from '../../ui/studio-loader';
import { BudgetDialog } from './budget-flow';
import {
  factorFromPercent,
  factorFromTargetHeight,
  meshFileSizeError,
  percentFromFactor,
  targetHeightFromFactor,
} from './mesh-scale';

const MAX_MESH_BYTES = MESH_LIMITS.maxEstimatorBytes;

/**
 * Streamed read into one preallocated buffer: progress feedback on
 * large files without holding chunk copies. Falls back to
 * arrayBuffer where File.stream is unavailable.
 */
async function readFileInChunks(
  file: File,
  onProgress: (fraction: number) => void,
): Promise<ArrayBuffer> {
  if (typeof file.stream !== 'function') {
    const buffer = await file.arrayBuffer();
    onProgress(1);
    return buffer;
  }
  const target = new Uint8Array(file.size);
  const reader = file.stream().getReader();
  let offset = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    target.set(value, offset);
    offset += value.byteLength;
    onProgress(file.size > 0 ? offset / file.size : 1);
  }
  return target.buffer;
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

/**
 * Fallback only when the browser has no Worker support: same pure 3MF
 * reader the worker runs, on the main thread. With a worker (the normal
 * path) parsing, timeout and cancel never touch this thread.
 */
async function compute3mfOnMainThread(buffer: ArrayBuffer) {
  await new Promise((resolve) => requestAnimationFrame(resolve));
  const [
    { unzipSync },
    { inspectThreeMfPackage },
    { parseThreeMfModelMetrics },
  ] = await Promise.all([
    import('three/examples/jsm/libs/fflate.module.js'),
    import('../../domain/mesh/threemf-archive'),
    import('../../domain/mesh/threemf-model'),
  ]);
  await inspectThreeMfPackage(buffer, MESH_LIMITS.max3mfExpandedBytes);
  const files = unzipSync(new Uint8Array(buffer), {
    filter: (file) => file.name.toLowerCase().endsWith('.model'),
  });
  return parseThreeMfModelMetrics(files, MESH_LIMITS.maxTriangles);
}

export function MeshEstimator({
  onApply,
  incomingMesh,
  onOpenIn3d,
  estimateLines = [],
}: {
  onApply: (
    estimate: PrintMaterialEstimate,
    fileName: string,
    basis: BudgetBasis,
  ) => void;
  /** sourceKeys already present in materials, e.g. 'mesh:resin'. */
  estimateLines?: readonly string[];
  incomingMesh?: IncomingMeshHandoff;
  onOpenIn3d?: (source: {
    name: string;
    ext: 'stl';
    buffer: ArrayBuffer;
  }) => void;
}) {
  const { t, prefs } = useStudioPreferences();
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
  const [basis, setBasis] = useState<BudgetBasis>('piece');
  const [open, setOpen] = useState(false);
  const [seenIncomingId, setSeenIncomingId] = useState<number>();
  const [readProgress, setReadProgress] = useState<number | null>(null);
  const [scaleFactor, setScaleFactor] = useState(1);
  const [scalePercentText, setScalePercentText] = useState('100');
  const [targetHeightText, setTargetHeightText] = useState('');
  const [lastStl, setLastStl] = useState<{
    name: string;
    buffer: ArrayBuffer;
  } | null>(null);
  const activeJobRef = useRef<MeshWorkerJob | null>(null);
  const runIdRef = useRef(0);

  function abortActiveRun() {
    runIdRef.current += 1;
    // Terminates the worker mid-parse: cancel is immediate for STL and
    // 3MF alike, instead of waiting for a synchronous parse to finish.
    activeJobRef.current?.cancel();
    activeJobRef.current = null;
    delete document.body.dataset.cursorBusy;
  }

  useEffect(() => {
    return () => {
      abortActiveRun();
    };
  }, []);

  async function parseMesh(
    ext: 'stl' | '3mf',
    buffer: ArrayBuffer,
  ): Promise<{
    metrics: MeshMetrics;
    detectedUnit?: MeshUnit;
    nonStandardUnit?: string;
  }> {
    const job = runMeshWorker({
      kind: ext === 'stl' ? 'stl-metrics' : '3mf-metrics',
      buffer,
    });
    activeJobRef.current = job;
    try {
      const result = await job.promise;
      if (result.kind !== 'metrics' || !isFiniteMeshMetrics(result.metrics)) {
        throw new Error('empty');
      }
      return result;
    } catch (caught) {
      const msg = caught instanceof Error ? caught.message : '';
      if (msg !== 'worker-unavailable') throw caught;
      // No Worker support: same parsers on the main thread (rare path).
      if (ext === 'stl') {
        return { metrics: await computeStlOnMainThread(buffer) };
      }
      return compute3mfOnMainThread(buffer);
    } finally {
      if (activeJobRef.current === job) activeJobRef.current = null;
    }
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
      setLastStl(ext === 'stl' ? { name: rawName, buffer } : null);
      const parsed = await parseMesh(ext, buffer);
      if (runIdRef.current !== activeRunId) return;
      setMeshUnit(parsed.detectedUnit ?? 'mm');
      if (parsed.nonStandardUnit) {
        setUnitNotice(
          formatMessage(me.unitDetectedNotice, {
            unit: parsed.nonStandardUnit,
          }),
        );
      }
      setRawMetrics(parsed.metrics);
      setFileName(rawName);
      playStudioSound('success');
    } catch (caught) {
      if (runIdRef.current !== activeRunId) return;
      const msg = caught instanceof Error ? caught.message : '';
      if (msg === 'cancelled') return;
      setRawMetrics(undefined);
      setLastStl(null);
      playStudioSound('error');
      if (msg === 'timeout') setError(me.parseTimeoutError);
      else if (msg === 'too-many-triangles') setError(me.tooManyTrianglesError);
      else if (msg === 'invalid-geometry') setError(me.invalidGeometryError);
      else if (msg === '3mf-expanded-too-large') {
        setError(me.expandedTooLargeError);
      } else setError(me.parseError);
    } finally {
      if (runIdRef.current === activeRunId) {
        delete document.body.dataset.cursorBusy;
        setLoading(false);
      }
    }
  }

  if (incomingMesh && incomingMesh.id !== seenIncomingId) {
    setSeenIncomingId(incomingMesh.id);
    setOpen(true);
  }

  useEffect(() => {
    if (!incomingMesh) return;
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

  const originalMetrics = useMemo(
    () => (rawMetrics ? scaleMeshMetrics(rawMetrics, meshUnit) : undefined),
    [rawMetrics, meshUnit],
  );
  const metrics = useMemo(
    () =>
      originalMetrics
        ? scaleMeshMetrics(originalMetrics, scaleFactor)
        : undefined,
    [originalMetrics, scaleFactor],
  );

  function applyScaleFactor(factor: number) {
    setScaleFactor(factor);
    setScalePercentText(
      String(Math.round(percentFromFactor(factor) * 100) / 100),
    );
    setTargetHeightText(
      originalMetrics
        ? String(
            Math.round(
              targetHeightFromFactor(originalMetrics.heightMm, factor) * 100,
            ) / 100,
          )
        : '',
    );
    setApplied(false);
  }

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
    setOpen(true);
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
    if (file.size === 0 || meshFileSizeError(file.size, MAX_MESH_BYTES)) {
      playStudioSound('error');
      setError(me.fileTooLarge);
      return;
    }
    abortActiveRun();
    const activeRun = runIdRef.current;
    setLoading(true);
    setReadProgress(0);
    try {
      const buffer = await readFileInChunks(file, (fraction) => {
        if (runIdRef.current === activeRun) setReadProgress(fraction);
      });
      setReadProgress(null);
      if (runIdRef.current !== activeRun) return;
      const rawName = file.name.replace(/\.(stl|3mf)$/i, '');
      await processMeshBuffer(rawName, ext, buffer, activeRun);
    } catch {
      if (runIdRef.current !== activeRun) return;
      setRawMetrics(undefined);
      playStudioSound('error');
      setError(me.parseError);
      setLoading(false);
      setReadProgress(null);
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
    setLastStl(null);
    setScaleFactor(1);
    setScalePercentText('100');
    setTargetHeightText('');
    setReadProgress(null);
  }

  return (
    <>
      <button
        type="button"
        className="tool-secondary budget-mesh-open"
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Box size={16} aria-hidden="true" /> {me.summaryTitle}
      </button>
      {open && (
        <BudgetDialog
          title={me.summaryTitle}
          closeLabel={t.common.close}
          onClose={() => setOpen(false)}
        >
          <div className="budget-mesh-body">
            {loading ? (
              <div className="budget-mesh-loading">
                <StudioLoader
                  variant="stage"
                  label={
                    readProgress === null
                      ? me.readingFile
                      : formatMessage(me.readingProgress, {
                          pct: Math.round(readProgress * 100),
                        })
                  }
                  hint={me.fileHint}
                />
                {readProgress !== null && (
                  <div
                    className="budget-mesh-progress"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={Math.round(readProgress * 100)}
                    aria-label={me.readingFile}
                  >
                    <span style={{ width: `${readProgress * 100}%` }} />
                  </div>
                )}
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
                      <strong title={fileName}>{fileName}</strong>
                      <small>
                        {metrics.triangleCount.toLocaleString(
                          localeCodeFor(prefs.language),
                        )}{' '}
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
                      <Box size={14} aria-hidden="true" />{' '}
                      {scaleFactor === 1
                        ? me.originalDimensions
                        : me.scaledDimensions}
                    </dt>
                    <dd>
                      <strong>
                        {Math.round(metrics.widthMm)} ×{' '}
                        {Math.round(metrics.depthMm)} ×{' '}
                        {Math.round(metrics.heightMm)}
                      </strong>{' '}
                      mm
                      {scaleFactor !== 1 && originalMetrics && (
                        <>
                          {' · '}
                          {me.originalDimensions}:{' '}
                          {Math.round(originalMetrics.widthMm)} ×{' '}
                          {Math.round(originalMetrics.depthMm)} ×{' '}
                          {Math.round(originalMetrics.heightMm)} mm
                        </>
                      )}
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
                      <Droplet size={14} aria-hidden="true" />{' '}
                      {me.estimatedConsume}
                    </dt>
                    <dd>
                      <strong>~{estimate.amount}</strong> {estimate.unit}
                    </dd>
                  </div>
                </dl>

                <div className="budget-mesh-scale">
                  <label>
                    {me.scalePercent}
                    <input
                      inputMode="decimal"
                      value={scalePercentText}
                      onChange={(event) => {
                        setScalePercentText(event.target.value);
                        const factor = factorFromPercent(
                          Number(event.target.value.replace(',', '.')),
                        );
                        if (factor) applyScaleFactor(factor);
                      }}
                    />
                  </label>
                  <label>
                    {me.targetHeight}
                    <input
                      inputMode="decimal"
                      value={
                        targetHeightText ||
                        (originalMetrics
                          ? String(
                              Math.round(originalMetrics.heightMm * 100) / 100,
                            )
                          : '')
                      }
                      onChange={(event) => {
                        setTargetHeightText(event.target.value);
                        if (!originalMetrics) return;
                        const factor = factorFromTargetHeight(
                          originalMetrics.heightMm,
                          Number(event.target.value.replace(',', '.')),
                        );
                        if (factor) applyScaleFactor(factor);
                      }}
                    />
                  </label>
                </div>
                <p className="budget-status-hint">{me.scaleHint}</p>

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

                <div className="budget-mesh-controls">
                  <label>
                    {t.budgetFlow.estimatorBasis}
                    <select
                      value={basis}
                      onChange={(event) => {
                        setBasis(event.target.value as BudgetBasis);
                        setApplied(false);
                      }}
                    >
                      <option value="piece">{t.budgetFlow.basisPiece}</option>
                      <option value="job">{t.budgetFlow.basisJob}</option>
                    </select>
                  </label>
                </div>
                {(applied ||
                  estimateLines.includes(
                    technology === 'resin' ? 'mesh:resin' : 'mesh:filament',
                  )) && (
                  <p className="budget-status-hint" role="status">
                    {t.budgetFlow.estimatorAppliedHint}
                  </p>
                )}
                <div className="budget-mesh-actions pg-actions">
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
                      onApply(estimate, fileName, basis);
                      setApplied(true);
                    }}
                  >
                    {applied && <Check size={16} aria-hidden="true" />}
                    {applied ||
                    estimateLines.includes(
                      technology === 'resin' ? 'mesh:resin' : 'mesh:filament',
                    )
                      ? `${t.budgetFlow.estimatorUpdate} (~${estimate.amount} ${estimate.unit})`
                      : formatMessage(me.applyButton, {
                          amount: estimate.amount,
                          unit: estimate.unit,
                        })}
                  </button>
                  {onOpenIn3d && lastStl && (
                    <button
                      type="button"
                      className="tool-text-action"
                      onClick={() => {
                        onOpenIn3d({
                          name: lastStl.name,
                          ext: 'stl',
                          buffer: lastStl.buffer.slice(0),
                        });
                      }}
                    >
                      <Sparkles size={15} aria-hidden="true" />{' '}
                      {me.openIn3dButton}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </BudgetDialog>
      )}
    </>
  );
}
