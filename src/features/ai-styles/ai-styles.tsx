import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Check,
  Copy,
  Download,
  ImagePlus,
  RotateCcw,
  Scissors,
  Sparkles,
  SwatchBook,
} from 'lucide-react';
import { isolateMiniatureSubject } from '../../infrastructure/local-background-removal';
import {
  buildStylePrompt,
  findStylePreset,
  stylePresets,
} from '../../domain/ai-styles/style-presets';
import {
  defaultAiWorkerUrl,
  generateAiStyleImage,
  readAiWorkerUrl,
  saveAiWorkerUrl,
  type AiStyleError,
} from '../../infrastructure/ai-style-client';
import { turnstileSiteKey } from '../../infrastructure/turnstile';
import { TurnstileWidget } from './turnstile-widget';
import { StudioHeading } from '../../ui/studio-heading';
import { handleArrowFocus } from '../../ui/keyboard-roving';
import { moduleGuides } from '../../domain/module-guides';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { playStudioSound } from '../../infrastructure/studio-sound';
import { loadSamplePhotoFile } from '../../infrastructure/file-io';
import {
  preparePhotoForStylize,
  renderLocalStyleStudy,
} from './local-stylizer';
import { dominantColorDetails } from '../../domain/color/image-palette';
import { PaletteActions, type PaletteTone } from '../../ui/palette-actions';
import '../../ui/tool-panels.css';
import './ai-styles.css';

type ViewMode = 'compare' | 'result' | 'original';
type ActiveSource = 'local' | 'ai';

export function AiStyles({
  onCel,
  incomingImage,
  onExtractPalette,
  onOpenAtelier,
  onOpenBudget,
  onOpenWishlist,
}: {
  onCel: () => void;
  incomingImage?: { id: number; dataUrl: string; fileName: string };
  onExtractPalette?: (image: { dataUrl: string; fileName: string }) => void;
  onOpenAtelier?: () => void;
  onOpenBudget?: () => void;
  onOpenWishlist?: () => void;
}) {
  const { t, prefs } = useStudioPreferences();
  const [presetId, setPresetId] = useState<string>(stylePresets[0]!.id);
  const [note, setNote] = useState('');
  const [source, setSource] = useState<{
    previewUrl: string;
    aiBase64: string;
    fileName: string;
    width: number;
    height: number;
  } | null>(null);
  const [localUrl, setLocalUrl] = useState('');
  const [aiResult, setAiResult] = useState<{
    imageDataUrl: string;
    provider: string;
    presetLabel: string;
  } | null>(null);
  const [activeSource, setActiveSource] = useState<ActiveSource>('local');
  const [viewMode, setViewMode] = useState<ViewMode>('compare');
  const [workerUrl, setWorkerUrl] = useState(readAiWorkerUrl);
  const [disclosureOpen, setDisclosureOpen] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [busyLocal, setBusyLocal] = useState(false);
  const [busyPhoto, setBusyPhoto] = useState(false);
  const [busyAi, setBusyAi] = useState(false);
  const [aiStageIndex, setAiStageIndex] = useState(0);
  const [statusMessage, setStatusMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileState, setTurnstileState] = useState<
    'pending' | 'ready' | 'expired' | 'error'
  >('pending');
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const [isolating, setIsolating] = useState(false);
  const [studyTones, setStudyTones] = useState<{
    url: string;
    tones: PaletteTone[];
  } | null>(null);
  const [readingTones, setReadingTones] = useState(false);

  const localRunId = useRef(0);
  const photoRunId = useRef(0);
  const selectedPresetId = useRef(presetId);
  const aiAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      aiAbortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!busyAi) return;
    const timer = window.setInterval(() => {
      setAiStageIndex((prev) => (prev + 1) % 3);
    }, 1800);
    return () => window.clearInterval(timer);
  }, [busyAi]);

  async function applyLocalPreview(previewUrl: string, targetPresetId: string) {
    const id = ++localRunId.current;
    const chosen = findStylePreset(targetPresetId);
    setBusyLocal(true);
    setErrorMessage('');
    try {
      const styled = await renderLocalStyleStudy(
        previewUrl,
        chosen.localEffect,
      );
      if (localRunId.current !== id) return;
      setLocalUrl(styled);
      setActiveSource((prev) => (prev === 'ai' && aiResult ? 'ai' : 'local'));
      setStatusMessage(
        `Prévia local em "${chosen.label}" atualizada no navegador.`,
      );
    } catch (error) {
      if (localRunId.current !== id) return;
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Não foi possível processar a prévia local desta imagem.',
      );
      setStatusMessage('');
    } finally {
      if (localRunId.current === id) setBusyLocal(false);
    }
  }

  async function handleFileSelect(file: File) {
    const id = ++photoRunId.current;
    localRunId.current++;
    setBusyLocal(false);
    aiAbortRef.current?.abort();
    setBusyAi(false);
    setErrorMessage('');
    setStatusMessage(`Carregando "${file.name}"...`);
    setBusyPhoto(true);
    try {
      const prepared = await preparePhotoForStylize(file);
      if (photoRunId.current !== id) return;
      setAiResult(null);
      setActiveSource('local');
      setLocalUrl('');
      setSource({
        previewUrl: prepared.previewUrl,
        aiBase64: prepared.aiBase64,
        fileName: file.name,
        width: prepared.width,
        height: prepared.height,
      });
      setViewMode('compare');
      await applyLocalPreview(prepared.previewUrl, selectedPresetId.current);
    } catch (error) {
      if (photoRunId.current !== id) return;
      playStudioSound('error');
      setStatusMessage('');
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'Não foi possível abrir esta foto. Tente um PNG, JPEG ou WebP.',
      );
    } finally {
      if (photoRunId.current === id) setBusyPhoto(false);
    }
  }

  useEffect(() => {
    if (!incomingImage) return;
    let active = true;
    void fetch(incomingImage.dataUrl)
      .then((res) => res.blob())
      .then((blob) => {
        if (!active) return;
        const file = new File(
          [blob],
          incomingImage.fileName || 'referencia.png',
          { type: blob.type || 'image/png' },
        );
        void handleFileSelect(file);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
    // Keyed by handoff id on purpose: a new incoming item re-runs this,
    // re-renders with the same item must not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingImage?.id]);

  const preset = findStylePreset(presetId);
  const presetLabel =
    t.aiStyles.presets[preset.id as keyof typeof t.aiStyles.presets]?.label ??
    preset.label;
  const fullPrompt = buildStylePrompt(preset.id, note);
  const isCustomWorker = workerUrl.trim() !== defaultAiWorkerUrl;
  const exceedsAiAspectRatio = Boolean(
    source &&
    Math.max(source.width, source.height) /
      Math.min(source.width, source.height) >
      3.05,
  );

  function selectPreset(nextId: string) {
    aiAbortRef.current?.abort();
    setBusyAi(false);
    setAiResult(null);
    setActiveSource('local');
    selectedPresetId.current = nextId;
    setPresetId(nextId);
    if (source && !busyPhoto) {
      void applyLocalPreview(source.previewUrl, nextId);
    }
  }

  function resetTurnstile() {
    // Tokens are single-use: mint a fresh one after every attempt.
    setTurnstileToken('');
    setTurnstileState('pending');
    setTurnstileResetSignal((prev) => prev + 1);
  }

  async function handleGenerateAi() {
    if (!source) {
      setErrorMessage('Envie primeiro uma foto da miniatura ou peça 3D.');
      return;
    }
    if (exceedsAiAspectRatio) {
      setErrorMessage(t.aiStyles.aspectRatioExceeded);
      return;
    }
    if (turnstileSiteKey && !turnstileToken) {
      setErrorMessage(
        turnstileState === 'expired'
          ? t.aiStyles.turnstileExpired
          : turnstileState === 'error'
            ? t.aiStyles.turnstileError
            : t.aiStyles.turnstileRequired,
      );
      return;
    }
    const cleanWorker = workerUrl.trim() || defaultAiWorkerUrl;
    aiAbortRef.current?.abort();
    const controller = new AbortController();
    aiAbortRef.current = controller;
    if (viewMode === 'original') setViewMode('compare');
    setAiStageIndex(0);
    setBusyAi(true);
    setErrorMessage('');
    setStatusMessage(`Gerando estudo "${preset.label}" com IA...`);
    try {
      const generated = await generateAiStyleImage({
        workerUrl: cleanWorker,
        imageBase64: source.aiBase64,
        styleId: preset.id,
        note,
        width: source.width,
        height: source.height,
        turnstileToken: turnstileToken || undefined,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setAiResult({
        imageDataUrl: generated.imageDataUrl,
        provider: generated.provider,
        presetLabel: preset.label,
      });
      setActiveSource('ai');
      setViewMode('compare');
      playStudioSound('complete');
      setStatusMessage(
        `Estudo "${preset.label}" gerado com IA (${generated.provider}).`,
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      playStudioSound('error');
      setErrorMessage(
        (error as AiStyleError)?.code === 'turnstile_failed'
          ? t.aiStyles.turnstileExpired
          : error instanceof Error
            ? error.message
            : 'Falha ao gerar imagem na IA.',
      );
      setStatusMessage('');
    } finally {
      if (!controller.signal.aborted) {
        setBusyAi(false);
        if (turnstileSiteKey) resetTurnstile();
      }
    }
  }

  function resetAiStyles() {
    aiAbortRef.current?.abort();
    ++localRunId.current;
    ++photoRunId.current;
    setPresetId(stylePresets[0]!.id);
    selectedPresetId.current = stylePresets[0]!.id;
    setNote('');
    setSource(null);
    setLocalUrl('');
    setAiResult(null);
    setActiveSource('local');
    setViewMode('compare');
    setBusyAi(false);
    setBusyLocal(false);
    setBusyPhoto(false);
    setStatusMessage('');
    setErrorMessage('');
  }

  async function handleCopyPrompt() {
    try {
      await navigator.clipboard.writeText(fullPrompt);
      setCopiedPrompt(true);
      setTimeout(() => setCopiedPrompt(false), 1800);
    } catch {
      setErrorMessage(
        'Não foi possível copiar automaticamente. Selecione o texto do prompt abaixo.',
      );
    }
  }

  async function handleIsolateBackground() {
    if (!source || isolating) return;
    setIsolating(true);
    setErrorMessage('');
    setStatusMessage(
      `${t.imageExtractor.isolatingBtn} (~40 MB na primeira vez)`,
    );
    try {
      const isolated = await isolateMiniatureSubject(source.previewUrl, {
        fileName: `isolated-${source.fileName.replace(/\.[^.]+$/, '')}.png`,
        onProgress: ({ phase, pct }) => {
          if (phase === 'downloading') {
            setStatusMessage(
              pct !== undefined && pct > 0
                ? `Baixando recorte local (~40 MB na 1ª vez)… ${pct}%`
                : 'Baixando recorte local (~40 MB na 1ª vez)…',
            );
          } else {
            setStatusMessage(t.imageExtractor.isolatingBtn);
          }
        },
      });
      await handleFileSelect(isolated);
    } catch {
      setErrorMessage(t.imageExtractor.isolateError);
      setStatusMessage('');
    } finally {
      setIsolating(false);
    }
  }

  const displayedResultUrl =
    activeSource === 'ai' && aiResult ? aiResult.imageDataUrl : localUrl;
  async function readStudyTones(url: string) {
    setReadingTones(true);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const scale = Math.min(1, 180 / Math.max(image.naturalWidth, 1));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('canvas');
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
      const tones = dominantColorDetails(pixels.data, 5).map(
        (entry, index) => ({
          label: `Cor ${index + 1}`,
          hex: entry.hex,
        }),
      );
      setStudyTones({ url, tones });
    } catch {
      setStudyTones({ url, tones: [] });
    } finally {
      setReadingTones(false);
    }
  }

  const displayedResultLabel =
    activeSource === 'ai' && aiResult
      ? `IA · ${aiResult.presetLabel}`
      : `Prévia local · ${preset.label}`;
  const isGenerating = busyPhoto || busyAi || (busyLocal && !localUrl);

  return (
    <div className="tool-page ai-styles-page">
      <StudioHeading
        title={t.pages.aiStyles.title}
        description={t.pages.aiStyles.description}
        guide={moduleGuides.aiStyles}
      />

      <div className="ai-styles-workbench">
        <div className="ai-styles-controls">
          <section
            className="tool-surface ai-styles-card"
            aria-label="Foto da peça"
          >
            <div className="studio-card-head">
              <h2>{t.aiStyles.step1Title}</h2>
            </div>

            {source ? (
              <div className="ai-styles-photo-bar">
                <div className="ai-styles-photo-meta">
                  <img
                    className="ai-styles-photo-thumb"
                    src={source.previewUrl}
                    alt=""
                  />
                  <div className="ai-styles-photo-text">
                    <strong title={source.fileName}>{source.fileName}</strong>
                    <small>
                      {source.width} × {source.height} px
                    </small>
                  </div>
                </div>
                <div className="ai-styles-photo-actions">
                  <button
                    type="button"
                    className="tool-secondary"
                    disabled={isolating || busyPhoto}
                    onClick={() => void handleIsolateBackground()}
                  >
                    <Scissors size={15} aria-hidden="true" />{' '}
                    {isolating
                      ? t.imageExtractor.isolatingBtn
                      : t.imageExtractor.isolateBtn}
                  </button>
                  <label className="image-upload is-loaded">
                    <span className="image-upload-badge" aria-hidden="true">
                      <ImagePlus size={16} />
                    </span>
                    <strong>{t.aiStyles.changePhoto}</strong>
                    <input
                      type="file"
                      aria-label="Foto da miniatura ou peça"
                      accept="image/png,image/jpeg,image/webp,image/*"
                      onChange={(event) => {
                        const file = event.target.files?.[0];
                        if (file) void handleFileSelect(file);
                        event.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>
            ) : (
              <div className="ai-styles-upload-stack">
                <p className="muted upload-privacy-note">
                  {t.aiStyles.privacyBeforeUpload}
                </p>
                <label className="image-upload ai-styles-upload-compact">
                  <span className="image-upload-badge" aria-hidden="true">
                    <ImagePlus size={22} />
                  </span>
                  <strong>{t.aiStyles.pickPhoto}</strong>
                  <small>{t.aiStyles.photoHint}</small>
                  <input
                    type="file"
                    aria-label="Foto da miniatura ou peça"
                    accept="image/png,image/jpeg,image/webp,image/*"
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) void handleFileSelect(file);
                      event.target.value = '';
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="tool-secondary tool-compact"
                  disabled={busyPhoto}
                  onClick={() => {
                    void loadSamplePhotoFile(
                      '/artwork/home-hero-480.webp',
                      'busto-orc-exemplo.webp',
                    )
                      .then(handleFileSelect)
                      .catch(() =>
                        setErrorMessage(t.aiStyles.samplePhotoError),
                      );
                  }}
                >
                  <Sparkles size={14} aria-hidden="true" />{' '}
                  {t.common.trySamplePhoto}
                </button>
              </div>
            )}
          </section>

          <section
            className="tool-surface ai-styles-card"
            aria-label="Estilo e geração"
          >
            <div className="studio-card-head">
              <h2>{t.aiStyles.step2Title}</h2>
              <div className="ai-styles-head-actions">
                {(source || note || presetId !== stylePresets[0]!.id) && (
                  <button
                    type="button"
                    className="tool-secondary ai-styles-reset-btn"
                    onClick={resetAiStyles}
                  >
                    <RotateCcw size={14} aria-hidden="true" /> {t.common.reset}
                  </button>
                )}
              </div>
            </div>

            <div
              className="ai-style-presets"
              role="group"
              aria-label={t.aiStyles.step2Title}
              onKeyDown={(event) => handleArrowFocus(event)}
            >
              {stylePresets.map((item) => {
                const localized = t.aiStyles.presets[item.id];
                return (
                  <button
                    key={item.id}
                    type="button"
                    className="ai-style-preset"
                    aria-pressed={preset.id === item.id}
                    onClick={() => selectPreset(item.id)}
                  >
                    <img
                      className="ai-style-preset-thumb"
                      src={item.image}
                      alt=""
                      width={240}
                      height={150}
                      loading="lazy"
                    />
                    <span className="ai-style-preset-head">
                      <strong>{localized.label}</strong>
                      <span className="ai-style-swatches" aria-hidden="true">
                        {item.swatches.map((hex) => (
                          <span key={hex} style={{ background: hex }} />
                        ))}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <p className="ai-styles-note">
              {t.aiStyles.presets[preset.id].description}
            </p>

            <label className="ai-styles-field">
              <span>{t.aiStyles.noteLabel}</span>
              <input
                type="text"
                maxLength={140}
                placeholder={t.aiStyles.notePlaceholder}
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
            </label>

            <details
              className="studio-disclosure ai-worker-disclosure"
              open={disclosureOpen}
              onToggle={(event) => setDisclosureOpen(event.currentTarget.open)}
            >
              <summary>
                <span>{t.aiStyles.promptSummary}</span>
              </summary>
              <div className="ai-worker-body">
                <div className="ai-worker-prompt-head">
                  <span>Prompt</span>
                  <button
                    type="button"
                    className="tool-secondary"
                    onClick={() => void handleCopyPrompt()}
                  >
                    {copiedPrompt ? (
                      <>
                        <Check size={14} aria-hidden="true" />{' '}
                        {t.aiStyles.copiedPrompt}
                      </>
                    ) : (
                      <>
                        <Copy size={14} aria-hidden="true" />{' '}
                        {t.aiStyles.copyPrompt}
                      </>
                    )}
                  </button>
                </div>
                <textarea
                  aria-label={t.aiStyles.promptAria}
                  rows={4}
                  readOnly
                  value={fullPrompt}
                />
                <p className="ai-styles-note">{t.aiStyles.aiLimitNote}</p>

                <div className="ai-worker-advanced">
                  <button
                    type="button"
                    className="ai-worker-advanced-toggle"
                    aria-expanded={advancedOpen}
                    onClick={() => setAdvancedOpen((prev) => !prev)}
                  >
                    {advancedOpen
                      ? t.aiStyles.advancedHide
                      : t.aiStyles.advancedShow}
                  </button>

                  {advancedOpen && (
                    <div className="ai-worker-advanced-fields">
                      <label className="ai-styles-field">
                        <span>{t.aiStyles.workerUrlLabel}</span>
                        <input
                          type="url"
                          placeholder={defaultAiWorkerUrl}
                          value={workerUrl}
                          onChange={(event) => {
                            const next = event.target.value;
                            setWorkerUrl(next);
                            saveAiWorkerUrl(next);
                          }}
                        />
                      </label>
                      {isCustomWorker && (
                        <button
                          type="button"
                          className="tool-secondary"
                          onClick={() => {
                            setWorkerUrl(defaultAiWorkerUrl);
                            saveAiWorkerUrl('');
                          }}
                        >
                          {t.aiStyles.restoreWorker}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </details>

            {turnstileSiteKey && (
              <div className="ai-turnstile">
                <span className="ai-turnstile-label">
                  {t.aiStyles.turnstileLabel}
                </span>
                <TurnstileWidget
                  siteKey={turnstileSiteKey}
                  language={prefs.language}
                  resetSignal={turnstileResetSignal}
                  onToken={(token) => {
                    setTurnstileToken(token);
                    setTurnstileState('ready');
                  }}
                  onExpire={() => {
                    setTurnstileToken('');
                    setTurnstileState('expired');
                  }}
                  onError={() => {
                    setTurnstileToken('');
                    setTurnstileState('error');
                  }}
                />
                <p
                  className="ai-styles-note"
                  role={turnstileState === 'error' ? 'alert' : undefined}
                >
                  {turnstileState === 'expired'
                    ? t.aiStyles.turnstileExpired
                    : turnstileState === 'error'
                      ? t.aiStyles.turnstileError
                      : t.aiStyles.turnstileHint}
                </p>
                {(turnstileState === 'expired' ||
                  turnstileState === 'error') && (
                  <button
                    type="button"
                    className="tool-secondary"
                    onClick={resetTurnstile}
                  >
                    <RotateCcw size={14} aria-hidden="true" />{' '}
                    {t.aiStyles.turnstileRetry}
                  </button>
                )}
              </div>
            )}

            {exceedsAiAspectRatio && (
              <p className="ai-styles-note" role="alert">
                {t.aiStyles.aspectRatioExceeded}
              </p>
            )}
            <div
              className={
                busyAi ? 'ai-style-actions' : 'ai-style-actions is-single'
              }
            >
              <button
                type="button"
                className="tool-primary ai-btn-generate"
                disabled={
                  !source ||
                  busyPhoto ||
                  busyLocal ||
                  busyAi ||
                  exceedsAiAspectRatio ||
                  Boolean(turnstileSiteKey && !turnstileToken)
                }
                aria-describedby="ai-upload-destination"
                onClick={() => void handleGenerateAi()}
              >
                <Sparkles size={16} aria-hidden="true" />
                {busyAi ? t.aiStyles.imaginingBtn : t.aiStyles.imagineBtn}
              </button>
              {busyAi && (
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => {
                    aiAbortRef.current?.abort();
                    setBusyAi(false);
                    setStatusMessage(t.common.close);
                  }}
                >
                  {t.common.cancel}
                </button>
              )}
            </div>
            <p className="ai-styles-note" id="ai-upload-destination">
              {t.aiStyles.autoPreviewHint}{' '}
              {isCustomWorker ? workerUrl : 'Cloudflare Workers AI'}.
            </p>
          </section>

          <section
            className="tool-surface ai-styles-bridge"
            aria-label={t.aiStyles.bridgeBtn}
          >
            <div className="ai-styles-bridge-copy">
              <strong>{t.aiStyles.bridgeTitle}</strong>
              <span>{t.aiStyles.bridgeDesc}</span>
            </div>
            <button type="button" className="tool-secondary" onClick={onCel}>
              {t.aiStyles.bridgeBtn}{' '}
              <ArrowUpRight size={16} aria-hidden="true" />
            </button>
          </section>
        </div>

        <section
          className="tool-surface ai-styles-stage"
          aria-label={t.aiStyles.stageTitle}
        >
          <div className="studio-card-head">
            <h2>{t.aiStyles.stageTitle}</h2>
            {source && (
              <div className="ai-styles-stage-controls">
                <div
                  className="tool-modes"
                  role="group"
                  aria-label={t.aiStyles.stageTitle}
                  onKeyDown={(event) => handleArrowFocus(event)}
                >
                  {(
                    [
                      ['compare', t.aiStyles.viewCompare],
                      ['result', t.aiStyles.viewResult],
                      ['original', t.aiStyles.viewOriginal],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      aria-pressed={viewMode === mode}
                      onClick={() => setViewMode(mode)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {aiResult && (
                  <div
                    className="tool-modes"
                    role="group"
                    aria-label={t.aiStyles.sourceAi}
                  >
                    <button
                      type="button"
                      aria-pressed={activeSource === 'local'}
                      onClick={() => setActiveSource('local')}
                    >
                      {t.aiStyles.sourceLocal}
                    </button>
                    <button
                      type="button"
                      aria-pressed={activeSource === 'ai'}
                      onClick={() => setActiveSource('ai')}
                    >
                      {t.aiStyles.sourceAi}
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {errorMessage && (
            <p className="ai-styles-alert" role="alert">
              {errorMessage}
            </p>
          )}
          {statusMessage && !errorMessage && !isGenerating && (
            <p className="ai-styles-status" role="status">
              {statusMessage}
            </p>
          )}

          {!source ? (
            <div className="ai-styles-empty">
              <h3>{t.aiStyles.emptyTitle}</h3>
              <p>{t.aiStyles.emptyDesc}</p>
            </div>
          ) : (
            <>
              <div
                className={
                  viewMode === 'compare'
                    ? 'ai-styles-gallery is-compare'
                    : 'ai-styles-gallery'
                }
              >
                {(viewMode === 'compare' || viewMode === 'original') && (
                  <figure className="ai-styles-frame">
                    <div className="ai-styles-media-slot">
                      <img
                        src={source.previewUrl}
                        alt={t.aiStyles.originalAlt}
                        loading="eager"
                      />
                    </div>
                    <figcaption>
                      <span>{t.aiStyles.originalLabel}</span>
                      <span>{source.fileName}</span>
                    </figcaption>
                  </figure>
                )}

                {(viewMode === 'compare' || viewMode === 'result') && (
                  <figure
                    className={
                      isGenerating
                        ? 'ai-styles-frame is-loading'
                        : 'ai-styles-frame'
                    }
                  >
                    <div className="ai-styles-media-slot">
                      {(displayedResultUrl || source.previewUrl) && (
                        <img
                          className={isGenerating ? 'is-ghost' : undefined}
                          src={displayedResultUrl || source.previewUrl}
                          alt={
                            isGenerating
                              ? ''
                              : t.aiStyles.studyAlt.replace(
                                  '{preset}',
                                  presetLabel,
                                )
                          }
                          loading="eager"
                        />
                      )}
                      {isGenerating && (
                        <>
                          <div
                            className="ai-styles-loading-sheen"
                            aria-hidden="true"
                          />
                          <div
                            className="ai-styles-loading-pill"
                            role="status"
                            aria-live="polite"
                          >
                            <Sparkles
                              className="ai-styles-loading-icon"
                              size={16}
                              aria-hidden="true"
                            />
                            <span>
                              {busyAi
                                ? (t.aiStyles.loadingStages[aiStageIndex] ??
                                  t.aiStyles.loadingStages[0])
                                : t.aiStyles.loadingLocal}
                            </span>
                            <span
                              className="ai-styles-loading-track"
                              aria-hidden="true"
                            />
                          </div>
                        </>
                      )}
                    </div>
                    <figcaption>
                      <span>
                        {busyAi
                          ? t.aiStyles.generatingTitle.replace(
                              '{preset}',
                              presetLabel,
                            )
                          : displayedResultLabel}
                      </span>
                    </figcaption>
                  </figure>
                )}
              </div>

              <div className="ai-styles-footer">
                <p className="ai-styles-disclaimer">
                  {t.aiStyles.footerDisclaimer}
                </p>
                <div className="ai-styles-footer-actions">
                  {(displayedResultUrl || source.previewUrl) &&
                    !isGenerating && (
                      <button
                        type="button"
                        className="tool-secondary"
                        disabled={readingTones}
                        onClick={() =>
                          void readStudyTones(
                            displayedResultUrl || source.previewUrl,
                          )
                        }
                      >
                        <SwatchBook size={16} aria-hidden="true" />{' '}
                        {readingTones ? 'Lendo cores…' : 'Tintas deste estudo'}
                      </button>
                    )}
                  {onExtractPalette &&
                    (displayedResultUrl || source.previewUrl) &&
                    !isGenerating && (
                      <button
                        type="button"
                        className="tool-secondary"
                        onClick={() =>
                          onExtractPalette({
                            dataUrl: displayedResultUrl || source.previewUrl,
                            fileName: `${preset.id}-${source.fileName}`,
                          })
                        }
                      >
                        <SwatchBook size={16} aria-hidden="true" />{' '}
                        {t.aiStyles.extractPaletteBtn}
                      </button>
                    )}
                  {displayedResultUrl && !isGenerating && (
                    <a
                      className="tool-secondary"
                      href={displayedResultUrl}
                      download={`estudo-${preset.id}.png`}
                    >
                      <Download size={16} aria-hidden="true" />{' '}
                      {t.aiStyles.downloadStudy}
                    </a>
                  )}
                </div>
              </div>
              {studyTones &&
                studyTones.url ===
                  (displayedResultUrl || source.previewUrl) && (
                  <div className="ai-study-tones">
                    {studyTones.tones.length ? (
                      <>
                        <div
                          className="ai-study-tone-strip"
                          aria-label="Cores principais do estudo"
                        >
                          {studyTones.tones.map((tone) => (
                            <span
                              key={tone.label + tone.hex}
                              style={{ background: tone.hex }}
                              title={`${tone.label} · ${tone.hex}`}
                            />
                          ))}
                        </div>
                        <PaletteActions
                          tones={studyTones.tones}
                          paletteName={`Estudo IA · ${presetLabel}`}
                          baseHex={studyTones.tones[0]!.hex}
                          onOpenAtelier={onOpenAtelier}
                          onOpenBudget={onOpenBudget}
                          onOpenWishlist={onOpenWishlist}
                        />
                      </>
                    ) : (
                      <p className="muted" role="status">
                        Não deu para ler as cores deste estudo aqui. Use Extrair
                        paleta para abrir a imagem no extrator.
                      </p>
                    )}
                  </div>
                )}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
