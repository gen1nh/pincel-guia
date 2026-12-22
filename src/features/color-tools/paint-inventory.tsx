import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  Camera,
  Copy,
  Palette,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  formatPaintMeta,
  legacyPaintKey,
  searchCatalog,
  type CatalogPaint,
} from '../../domain/color/catalog';
import {
  classifyPaintFinish,
  paintFinishOrder,
  type PaintFinish,
} from '../../domain/color/finish';
import { IMAGE_LIMITS } from '../../domain/site-config';
import {
  copyTextToClipboard,
  downscaleImageFile,
  loadSamplePhotoFile,
} from '../../infrastructure/file-io';
import { CatalogStatus } from '../../ui/catalog-status';
import { StudioLoader } from '../../ui/studio-loader';
import {
  customPaintKinds,
  migrateAllPaintSelections,
  paintKey,
  replacePaintSelectionId,
  usePaintSelection,
  type CustomPaintKind,
  type PaintSelectionMode,
} from '../../infrastructure/use-owned-paints';
import type { StorageWriteResult } from '../../infrastructure/local-string-list';
import { isHeicFile } from './canvas-sample';
import {
  navigateStudio,
  readStudioHistory,
  readStudioPath,
} from '../../infrastructure/studio-navigation';
import { formatMessage } from '../../domain/i18n';
import { addPaintsToBudgetDraft } from '../../infrastructure/material-cost-draft-store';
import { formatWishlistExportText } from '../../infrastructure/use-wishlist-paints';
import { useStudioNotice } from '../../ui/studio-notice';
import { FilterBar } from '../../ui/filter-bar';
import { StudioDialog } from '../../ui/studio-dialog';
import type {
  MixOriginNote,
  RecipePaint,
} from '../../domain/color/saved-recipe';
import { PaintSwatchGrid } from './brand-catalog';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

function normalizeOcrInput(file: File): Promise<Blob | File> {
  return downscaleImageFile(file, 1600, IMAGE_LIMITS.maxBytes);
}

type InventoryUiState = {
  query: string;
  brand: string;
  range: string;
  finish: string;
  onlyOwned: boolean;
  limit: number;
  ocrText: string;
  ocrCandidateIds: string[];
};

const inventoryUiKey = 'minipaint:inventory-ui:v1';

function readInventoryUiState(): Partial<InventoryUiState> {
  try {
    const raw = sessionStorage.getItem(inventoryUiKey);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Partial<InventoryUiState>;
    return {
      query: typeof parsed.query === 'string' ? parsed.query : '',
      brand: typeof parsed.brand === 'string' ? parsed.brand : '',
      range: typeof parsed.range === 'string' ? parsed.range : '',
      finish: typeof parsed.finish === 'string' ? parsed.finish : '',
      onlyOwned: parsed.onlyOwned === true,
      limit:
        typeof parsed.limit === 'number' && parsed.limit > 0
          ? parsed.limit
          : 48,
      ocrText: typeof parsed.ocrText === 'string' ? parsed.ocrText : '',
      ocrCandidateIds: Array.isArray(parsed.ocrCandidateIds)
        ? parsed.ocrCandidateIds.filter(
            (id): id is string => typeof id === 'string',
          )
        : [],
    };
  } catch {
    return {};
  }
}

export function PaintInventory({
  paints,
  brands,
  status,
  retry,
  catalogLoading,
  catalogError,
  rejectedCount = 0,
  onRetryCatalog,
  onMix,
  onFindSimilar,
  onEquivalents,
  onExtractImage,
  onOpenColorPicker,
  onOpenBudget,
}: {
  paints: CatalogPaint[];
  brands: readonly string[];
  status?: string;
  retry?: () => void;
  catalogLoading?: boolean;
  catalogError?: boolean;
  rejectedCount?: number;
  onRetryCatalog?: () => void;
  onMix?: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onFindSimilar?: (hex: string, name: string) => void;
  onEquivalents?: (paint: CatalogPaint) => void;
  onExtractImage?: () => void;
  onOpenColorPicker?: () => void;
  onOpenBudget?: () => void;
}) {
  const { t } = useStudioPreferences();
  const notify = useStudioNotice();
  const selection = usePaintSelection();
  const ids = selection.ownedIds;
  const wantedIds = selection.wishlistIds;
  const [initialUi] = useState(readInventoryUiState);
  const [listMode, setListMode] = useState<'owned' | 'wishlist'>(() =>
    new URLSearchParams(location.search).get('lista') === 'quero-comprar'
      ? 'wishlist'
      : 'owned',
  );
  useEffect(() => {
    function syncListFromUrl() {
      if (!location.pathname.endsWith('/minhas-tintas')) return;
      setListMode(
        new URLSearchParams(location.search).get('lista') === 'quero-comprar'
          ? 'wishlist'
          : 'owned',
      );
    }
    window.addEventListener('studio-navigate', syncListFromUrl);
    window.addEventListener('popstate', syncListFromUrl);
    return () => {
      window.removeEventListener('studio-navigate', syncListFromUrl);
      window.removeEventListener('popstate', syncListFromUrl);
    };
  }, []);
  const filterRef = useRef<HTMLDivElement>(null);
  const customDialogRef = useRef<HTMLDialogElement>(null);
  const [query, setQuery] = useState(initialUi.query ?? '');
  const [selectedBrand, setSelectedBrand] = useState(initialUi.brand ?? '');
  const [selectedRange, setSelectedRange] = useState(initialUi.range ?? '');
  const [selectedFinish, setSelectedFinish] = useState<'' | PaintFinish>(
    (initialUi.finish as PaintFinish | undefined) ?? '',
  );
  const [onlyOwned, setOnlyOwned] = useState(initialUi.onlyOwned ?? false);
  const [limit, setLimit] = useState(Math.min(initialUi.limit ?? 24, 24));
  const [reading, setReading] = useState(false);
  const [ocrProgress, setOcrProgress] = useState<number | null>(null);
  const [ocrText, setOcrText] = useState(initialUi.ocrText ?? '');
  const [ocrCandidateIds, setOcrCandidateIds] = useState<string[]>(
    initialUi.ocrCandidateIds ?? [],
  );
  const [message, setMessage] = useState('');
  const [storageMessage, setStorageMessage] = useState('');
  const ocrGeneration = useRef(0);
  const ocrWorker = useRef<{ terminate: () => Promise<unknown> } | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customHex, setCustomHex] = useState('#3366aa');
  const [customKind, setCustomKind] = useState<CustomPaintKind>('standard');
  const [customStrength, setCustomStrength] = useState('');
  const [customPersist, setCustomPersist] = useState<boolean | null>(null);
  const customPersistValue = customPersist ?? selection.mode === 'saved';

  // Preserve search/filters/OCR across step switches even when the
  // parent unmounts this panel: sessionStorage round-trip.
  useEffect(() => {
    try {
      const state: InventoryUiState = {
        query,
        brand: selectedBrand,
        range: selectedRange,
        finish: selectedFinish,
        onlyOwned,
        limit,
        ocrText,
        ocrCandidateIds,
      };
      sessionStorage.setItem(inventoryUiKey, JSON.stringify(state));
    } catch {
      // Session persistence is best-effort.
    }
  }, [
    query,
    selectedBrand,
    selectedRange,
    selectedFinish,
    onlyOwned,
    limit,
    ocrText,
    ocrCandidateIds,
  ]);

  // Lossless legacy migration whenever the catalog (re)arrives here.
  useEffect(() => {
    if (paints.length) migrateAllPaintSelections(paints);
  }, [paints]);

  const loading = catalogLoading ?? Boolean(status && !retry);
  const hasCatalogError = catalogError ?? Boolean(retry);
  const retryCatalog = onRetryCatalog ?? retry;
  const catalogReady = !loading && !hasCatalogError;

  function switchList(mode: 'owned' | 'wishlist') {
    setListMode(mode);
    setLimit(24);
    try {
      const [path = '', queryString = ''] = readStudioPath().split('?');
      const params = new URLSearchParams(queryString);
      if (mode === 'wishlist') params.set('lista', 'quero-comprar');
      else params.delete('lista');
      const suffix = params.toString();
      const base = location.hash.startsWith('#/') ? `#/${path}` : `/${path}`;
      navigateStudio(
        suffix ? `${base}?${suffix}` : base,
        readStudioHistory(),
        true,
      );
    } catch {
      // URL sync is progressive enhancement.
    }
  }

  function reportStorage(result: StorageWriteResult) {
    if (result.ok) {
      setStorageMessage('');
      return true;
    }
    setStorageMessage(
      result.error === 'quota'
        ? t.inventory.storageQuotaError
        : t.inventory.storageError,
    );
    return false;
  }

  function toggleOwned(paint: CatalogPaint, checked: boolean) {
    const result = selection.setOwned(paint, checked);
    if (!reportStorage(result)) return;
    setMessage(
      checked && result.removedFromWishlist
        ? formatMessage(t.inventory.removedFromWishlist, {
            name: paint.name,
          })
        : '',
    );
  }

  function toggleWanted(paint: CatalogPaint, wanted: boolean) {
    const result = selection.setWanted(paint, wanted);
    if (!reportStorage(result)) return;
    setMessage(
      wanted && result.removedFromOwned
        ? formatMessage(t.inventory.removedFromOwned, { name: paint.name })
        : '',
    );
  }

  function changeMode(mode: PaintSelectionMode) {
    if (!reportStorage(selection.setMode(mode))) return;
    setMessage(
      mode === 'session'
        ? t.inventory.modeSessionHint
        : t.inventory.modeSavedHint,
    );
  }

  function saveSession() {
    if (!reportStorage(selection.saveSessionSelection())) return;
    selection.setMode('saved');
    setMessage(t.inventory.modeSavedHint);
  }

  function kindLabel(kind: CustomPaintKind): string {
    switch (kind) {
      case 'metallic':
        return t.inventory.customKindMetallic;
      case 'wash':
        return t.inventory.customKindWash;
      case 'contrast':
        return t.inventory.customKindContrast;
      case 'primer':
        return t.inventory.customKindPrimer;
      case 'air':
        return t.inventory.customKindAir;
      case 'technical':
        return t.inventory.customKindTechnical;
      case 'spray':
        return t.inventory.customKindSpray;
      case 'gloss':
        return t.inventory.customKindGloss;
      case 'unknown':
        return t.inventory.customKindUnknown;
      default:
        return t.inventory.customKindStandard;
    }
  }

  function submitCustom() {
    const strengthText = customStrength.trim().replace(',', '.');
    const result = selection.addCustomPaint(
      {
        name: customName,
        hex: customHex,
        kind: customKind,
        strength: strengthText ? Number(strengthText) : undefined,
      },
      customPersistValue,
    );
    if (!result.ok || !result.paint) {
      if (result.errorField === 'name') {
        setMessage(t.inventory.customInvalidName);
      } else if (result.errorField === 'hex') {
        setMessage(t.inventory.customInvalidHex);
      } else if (result.errorField === 'strength') {
        setMessage(t.inventory.customInvalidStrength);
      } else {
        reportStorage(result);
      }
      return;
    }
    setStorageMessage('');
    setMessage(
      formatMessage(t.inventory.customAdded, { name: result.paint.name }),
    );
    setCustomName('');
    setCustomStrength('');
  }

  const brandSummaries = useMemo(() => {
    const map = new Map<string, CatalogPaint[]>();
    for (const paint of paints) {
      const list = map.get(paint.brand) ?? [];
      list.push(paint);
      map.set(paint.brand, list);
    }
    return brands.map((brand) => ({
      brand,
      count: (map.get(brand) ?? []).length,
    }));
  }, [paints, brands]);

  const ranges = useMemo(
    () =>
      [
        ...new Set(
          paints
            .filter((paint) => !selectedBrand || paint.brand === selectedBrand)
            .map((paint) => paint.range)
            .filter(Boolean),
        ),
      ].sort(),
    [paints, selectedBrand],
  );

  const wishlistItems = useMemo(
    () => paints.filter((paint) => wantedIds.has(paintKey(paint))),
    [paints, wantedIds],
  );
  const ownedItems = useMemo(
    () => paints.filter((paint) => ids.has(paintKey(paint))),
    [paints, ids],
  );

  const filteredCatalog = useMemo(() => {
    const source = listMode === 'wishlist' ? wishlistItems : paints;
    const searched = query.trim()
      ? searchCatalog(source, query, Number.POSITIVE_INFINITY)
      : source;
    const seenKeys = new Set<string>();
    const next: CatalogPaint[] = [];
    for (const paint of searched) {
      if (
        (selectedBrand && paint.brand !== selectedBrand) ||
        (selectedRange && paint.range !== selectedRange) ||
        (selectedFinish && classifyPaintFinish(paint) !== selectedFinish) ||
        (listMode === 'owned' && onlyOwned && !ids.has(paintKey(paint)))
      ) {
        continue;
      }
      const key = `${paintKey(paint)}|${paint.name}|${paint.hex}`;
      if (seenKeys.has(key)) continue;
      seenKeys.add(key);
      next.push(paint);
    }
    return next;
  }, [
    listMode,
    wishlistItems,
    paints,
    query,
    selectedBrand,
    selectedRange,
    selectedFinish,
    onlyOwned,
    ids,
  ]);

  const hasFilters = Boolean(
    query.trim() ||
    selectedBrand ||
    selectedRange ||
    selectedFinish ||
    onlyOwned,
  );
  const activeFilterCount =
    (selectedBrand ? 1 : 0) +
    (selectedRange ? 1 : 0) +
    (selectedFinish ? 1 : 0) +
    (onlyOwned ? 1 : 0);
  const showCatalogList = listMode === 'wishlist' || hasFilters;
  const showOwnedShelfTop =
    listMode === 'owned' && ownedItems.length > 0 && !hasFilters;
  const catalogGridItems = showOwnedShelfTop
    ? filteredCatalog.filter((paint) => !ids.has(paintKey(paint)))
    : filteredCatalog;
  const visibleCatalog = catalogGridItems.slice(0, limit);

  const unresolvedCount = useMemo(() => {
    if (!paints.length) return 0;
    const known = new Set(paints.map(paintKey));
    for (const custom of selection.customPaints) known.add(custom.id);
    let count = 0;
    for (const id of ids) if (!known.has(id)) count += 1;
    for (const id of wantedIds) if (!known.has(id)) count += 1;
    return count;
  }, [paints, ids, wantedIds, selection.customPaints]);

  const ambiguousGroups = useMemo(() => {
    const stored = new Set([...ids, ...wantedIds]);
    const byLegacy = new Map<string, CatalogPaint[]>();
    for (const paint of paints) {
      const legacy = legacyPaintKey(paint);
      if (!stored.has(legacy)) continue;
      const group = byLegacy.get(legacy) ?? [];
      group.push(paint);
      byLegacy.set(legacy, group);
    }
    return [...byLegacy.entries()].filter(([, group]) => group.length > 1);
  }, [paints, ids, wantedIds]);

  const sessionOnlyCount = useMemo(() => {
    const sessionIds = new Set(selection.sessionOwnedIds);
    for (const custom of selection.sessionCustomPaints) {
      if (
        !selection.savedCustomPaints.some((saved) => saved.id === custom.id)
      ) {
        sessionIds.add(custom.id);
      }
    }
    return sessionIds.size;
  }, [
    selection.sessionOwnedIds,
    selection.sessionCustomPaints,
    selection.savedCustomPaints,
  ]);

  const ocrCandidates = useMemo(() => {
    const byId = new Map(paints.map((paint) => [paintKey(paint), paint]));
    return ocrCandidateIds
      .map((id) => byId.get(id))
      .filter((paint): paint is CatalogPaint => Boolean(paint));
  }, [paints, ocrCandidateIds]);

  const visibleCustomPaints = useMemo(() => {
    if (listMode !== 'owned') return [];
    return selection.customPaints.filter((custom) => {
      if (onlyOwned && !ids.has(custom.id)) return false;
      if (selectedBrand || selectedRange || selectedFinish) return false;
      if (!query.trim()) return true;
      return custom.name.toLowerCase().includes(query.trim().toLowerCase());
    });
  }, [
    listMode,
    selection.customPaints,
    onlyOwned,
    ids,
    selectedBrand,
    selectedRange,
    selectedFinish,
    query,
  ]);

  function handleBrandSelect(next: string) {
    setSelectedBrand(next);
    setSelectedRange('');
    setLimit(24);
  }

  function cancelOcr() {
    ocrGeneration.current += 1;
    const worker = ocrWorker.current;
    ocrWorker.current = null;
    if (worker) void worker.terminate().catch(() => undefined);
    setReading(false);
    setOcrProgress(null);
    setMessage(t.inventory.ocrCancelled);
  }

  async function readLabel(file: File) {
    const request = ++ocrGeneration.current;
    setReading(true);
    setOcrProgress(0);
    setMessage('');
    try {
      const input = await normalizeOcrInput(file);
      if (request !== ocrGeneration.current) return;
      const [{ createWorker }, { default: workerPath }, { default: corePath }] =
        await Promise.all([
          import('tesseract.js'),
          import('tesseract.js/dist/worker.min.js?url'),
          import('tesseract.js-core/tesseract-core-lstm.wasm.js?url'),
        ]);
      const worker = await createWorker('eng', 1, {
        workerPath,
        corePath: new URL(corePath, location.origin).href,
        langPath: new URL('/ocr', location.origin).href,
        workerBlobURL: false,
        logger: (entry: { status?: string; progress?: number }) => {
          if (request !== ocrGeneration.current) return;
          if (
            entry.status === 'recognizing text' &&
            typeof entry.progress === 'number'
          ) {
            setOcrProgress(Math.round(entry.progress * 100));
          }
        },
      });
      ocrWorker.current = worker;
      try {
        const result = await worker.recognize(input);
        if (request !== ocrGeneration.current) return;
        const text = result.data.text.replace(/\s+/g, ' ').trim();
        setOcrText(text);
        if (!text) {
          setOcrCandidateIds([]);
          setMessage(t.inventory.ocrNoText);
          return;
        }
        const lines = result.data.text
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length >= 2);
        const tokens = text.split(' ').filter((token) => token.length >= 3);
        const queries = [...new Set([...lines, ...tokens])].slice(0, 24);
        const scored = new Map<
          string,
          { paint: CatalogPaint; score: number }
        >();
        for (const candidateQuery of queries) {
          const normalizedQuery = candidateQuery.toLowerCase();
          for (const paint of searchCatalog(paints, candidateQuery, 6)) {
            let score = Math.min(normalizedQuery.length, 20);
            if (paint.code && paint.code.toLowerCase() === normalizedQuery) {
              score += 100;
            } else if (paint.name.toLowerCase() === normalizedQuery) {
              score += 80;
            }
            if (/\d/.test(candidateQuery)) score += 10;
            const id = paintKey(paint);
            const previous = scored.get(id);
            if (!previous || score > previous.score) {
              scored.set(id, { paint, score });
            }
          }
        }
        const candidates = [...scored.values()]
          .sort((a, b) => b.score - a.score)
          .slice(0, 6)
          .map((entry) => paintKey(entry.paint));
        setOcrCandidateIds(candidates);
        setMessage(
          formatMessage(t.inventory.ocrReadText, {
            text: text.slice(0, 120),
          }),
        );
      } finally {
        if (ocrWorker.current === worker) ocrWorker.current = null;
        await worker.terminate().catch(() => undefined);
      }
    } catch (error) {
      if (request !== ocrGeneration.current) return;
      if (isHeicFile(file)) setMessage(t.inventory.ocrHeicError);
      else if (error instanceof RangeError) {
        setMessage(t.imageExtractor.errorTooLarge);
      } else setMessage(t.inventory.ocrError);
    } finally {
      if (request === ocrGeneration.current) {
        setReading(false);
        setOcrProgress(null);
      }
    }
  }

  return (
    <div className="inventory-workbench">
      <section className="tool-surface inventory-stage">
        <div className="inventory-controls">
          <div
            className="tool-modes inventory-tabs"
            role="group"
            aria-label={t.inventory.title}
          >
            <button
              type="button"
              aria-pressed={listMode === 'owned'}
              onClick={() => switchList('owned')}
            >
              {t.wishlist.tabOwned} ({ids.size})
            </button>
            <button
              type="button"
              aria-pressed={listMode === 'wishlist'}
              onClick={() => switchList('wishlist')}
            >
              {t.wishlist.tabWishlist} ({wantedIds.size})
            </button>
          </div>
          <div className="inventory-persistence">
            <div
              className="tool-modes"
              role="group"
              aria-label={t.inventory.selectionModeLabel}
            >
              <button
                type="button"
                aria-pressed={selection.mode === 'session'}
                onClick={() => changeMode('session')}
              >
                {t.inventory.modeSession}
              </button>
              <button
                type="button"
                aria-pressed={selection.mode === 'saved'}
                onClick={() => changeMode('saved')}
              >
                {t.inventory.modeSaved}
              </button>
            </div>
            <p className="muted inventory-persistence-note">
              {selection.mode === 'session'
                ? t.inventory.modeSessionHint
                : t.inventory.modeSavedHint}
              {sessionOnlyCount > 0
                ? ` · ${formatMessage(t.inventory.sessionSelectionCount, { count: sessionOnlyCount })}`
                : ''}
            </p>
            {sessionOnlyCount > 0 && (
              <button
                type="button"
                className="tool-secondary tool-compact"
                onClick={saveSession}
              >
                {t.inventory.saveSessionBtn}
              </button>
            )}
          </div>
        </div>

        {listMode === 'owned' && (
          <div className="pg-actions pg-actions--row inventory-scan-actions">
            <label className="image-upload is-loaded inventory-upload tool-primary">
              <span className="image-upload-badge" aria-hidden="true">
                <Camera size={15} />
              </span>
              <strong>
                {reading ? t.inventory.readingLabel : t.inventory.readLabel}
              </strong>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                aria-label={t.inventory.readLabel}
                disabled={reading}
                onChange={(event) => {
                  const file = event.currentTarget.files?.[0];
                  if (file) void readLabel(file);
                  event.currentTarget.value = '';
                }}
              />
            </label>
            <button
              type="button"
              className="tool-secondary"
              aria-haspopup="dialog"
              onClick={() => customDialogRef.current?.showModal()}
            >
              <Plus size={15} aria-hidden="true" /> {t.inventory.customTitle}
            </button>
            {ids.size === 0 && (
              <button
                type="button"
                className="tool-secondary"
                disabled={reading}
                onClick={() => {
                  void loadSamplePhotoFile(
                    '/artwork/laboratorio/mistura.webp',
                    'frascos-exemplo.webp',
                  )
                    .then(readLabel)
                    .catch(() => setMessage(t.inventory.samplePhotoError));
                }}
              >
                <Sparkles size={14} aria-hidden="true" />{' '}
                {t.common.trySamplePhoto}
              </button>
            )}
            {reading && (
              <button
                type="button"
                className="tool-secondary"
                onClick={cancelOcr}
              >
                {t.inventory.ocrCancel}
              </button>
            )}
          </div>
        )}

        {listMode === 'owned' && !reading && !message && (
          <small className="muted">{t.inventory.privacyBeforeUpload}</small>
        )}

        {loading && (
          <p role="status" className="muted">
            {t.inventory.catalogLoading}
          </p>
        )}
        {hasCatalogError && (
          <p role="alert" className="muted">
            {t.inventory.catalogError}{' '}
            {retryCatalog && (
              <button
                type="button"
                className="tool-secondary tool-compact"
                onClick={retryCatalog}
              >
                {t.common.retry}
              </button>
            )}
          </p>
        )}
        {catalogReady && rejectedCount > 0 && (
          <p role="status" className="muted">
            {formatMessage(t.inventory.catalogRejected, {
              count: rejectedCount,
            })}
          </p>
        )}
        {catalogReady && unresolvedCount > 0 && (
          <p role="status" className="muted">
            {formatMessage(t.inventory.unresolvedSaved, {
              count: unresolvedCount,
            })}
          </p>
        )}
        {catalogReady && ambiguousGroups.length > 0 && (
          <div
            className="inventory-ambiguous"
            role="group"
            aria-label={t.inventory.ambiguousTitle}
          >
            <p role="status">{t.inventory.ambiguousTitle}</p>
            {ambiguousGroups.map(([legacy, group]) => (
              <ul key={legacy}>
                {group.map((paint) => (
                  <li key={paintKey(paint)}>
                    <span
                      className="catalog-swatch"
                      style={{ background: paint.hex }}
                      aria-hidden="true"
                    />
                    <span>
                      {paint.name} · {formatPaintMeta(paint)} ·{' '}
                      <code>{paint.hex.toUpperCase()}</code>
                    </span>
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={() =>
                        reportStorage(
                          replacePaintSelectionId(legacy, paintKey(paint)),
                        )
                      }
                    >
                      {t.inventory.ambiguousChoose}
                    </button>
                  </li>
                ))}
              </ul>
            ))}
          </div>
        )}

        <div className="color-search-first inventory-search-row">
          <FilterBar
            as="div"
            variant="inline"
            ariaLabel={t.inventory.searchLabel}
            search={{
              id: 'inventory-search',
              label: t.inventory.searchLabel,
              ariaLabel: t.inventory.searchLabel,
              placeholder: t.inventory.searchPlaceholder,
              value: query,
              onChange: (value) => {
                setQuery(value);
                setLimit(24);
              },
              onClear: () => {
                setQuery('');
                setLimit(24);
              },
            }}
          />
          <button
            type="button"
            className="tool-secondary color-filters-toggle"
            aria-expanded={filtersOpen}
            onClick={() => setFiltersOpen((open) => !open)}
          >
            <SlidersHorizontal size={15} aria-hidden="true" />
            {t.colorSearch.activeFilters}
            {activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
          </button>
        </div>

        {filtersOpen && (
          <div ref={filterRef} className="color-filters-panel">
            <FilterBar
              as="div"
              variant="inline"
              ariaLabel={t.colorSearch.activeFilters}
              resetLabel={t.common.clearFilters}
              selects={[
                {
                  label: t.colorSearch.brandLabel,
                  value: selectedBrand,
                  emptyLabel: t.brandCatalog.allBrands,
                  options: brands,
                  onChange: handleBrandSelect,
                },
                ...(ranges.length > 1
                  ? [
                      {
                        label: t.brandCatalog.lineLabel,
                        value: selectedRange,
                        emptyLabel: t.brandCatalog.allLines,
                        options: ranges,
                        onChange: (value: string) => {
                          setSelectedRange(value);
                          setLimit(24);
                        },
                      },
                    ]
                  : []),
                {
                  label: t.brandCatalog.finishLabel,
                  value: selectedFinish,
                  emptyLabel: t.brandCatalog.allFinishes,
                  options: paintFinishOrder.map((finish) => ({
                    value: finish,
                    label: t.brandCatalog.finishes[finish],
                  })),
                  onChange: (value: string) => {
                    setSelectedFinish(value as '' | PaintFinish);
                    setLimit(24);
                  },
                },
              ]}
              toggles={
                listMode === 'owned' && ids.size > 0
                  ? [
                      {
                        label: `${t.brandCatalog.onlyStock} (${ids.size})`,
                        checked: onlyOwned,
                        onChange: (checked) => {
                          setOnlyOwned(checked);
                          setLimit(24);
                        },
                      },
                    ]
                  : []
              }
              onReset={
                activeFilterCount > 0
                  ? () => {
                      setSelectedBrand('');
                      setSelectedRange('');
                      setSelectedFinish('');
                      setOnlyOwned(false);
                      setLimit(24);
                      filterRef.current
                        ?.querySelector<HTMLSelectElement>('select')
                        ?.focus();
                    }
                  : undefined
              }
            />
          </div>
        )}

        {reading && (
          <>
            <StudioLoader label={t.inventory.readingStatus} />
            <div
              role="progressbar"
              aria-label={t.inventory.readingLabel}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={ocrProgress ?? 0}
            >
              <small className="muted">
                {formatMessage(t.inventory.ocrProgress, {
                  percent: ocrProgress ?? 0,
                })}
              </small>
            </div>
          </>
        )}
        {!reading && message && (
          <p role="status" aria-live="polite">
            {message}
          </p>
        )}
        {storageMessage && <p role="alert">{storageMessage}</p>}
        {ocrCandidates.length > 0 && (
          <div className="pg-panel inventory-ocr-check">
            <h3>{t.inventory.ocrCandidatesTitle}</h3>
            {ocrText && (
              <p className="muted">
                {formatMessage(t.inventory.ocrReadText, {
                  text: ocrText.slice(0, 120),
                })}
              </p>
            )}
            <ul className="inventory-list">
              {ocrCandidates.map((paint) => {
                const alreadyOwned = ids.has(paintKey(paint));
                return (
                  <li key={paintKey(paint)}>
                    <span
                      className="inventory-swatch pg-swatch-fill"
                      style={{ background: paint.hex }}
                      aria-hidden="true"
                    />
                    <span>
                      <strong>{paint.name}</strong>
                      <small>{formatPaintMeta(paint)}</small>
                      <small>
                        <code>{paint.hex.toUpperCase()}</code>
                      </small>
                    </span>
                    <span className="pg-actions pg-actions--pair inventory-ocr-actions">
                      <button
                        type="button"
                        className="tool-primary"
                        disabled={alreadyOwned}
                        onClick={() => toggleOwned(paint, true)}
                      >
                        {alreadyOwned
                          ? t.imageExtractor.inStockBadge
                          : t.inventory.ocrConfirmRead}
                      </button>
                      <label className="tool-secondary inventory-ocr-retry">
                        {t.inventory.ocrRetryPhoto}
                        <input
                          type="file"
                          accept="image/*"
                          capture="environment"
                          className="sr-only"
                          aria-label={t.inventory.ocrRetryPhoto}
                          disabled={reading}
                          onChange={(event) => {
                            const file = event.currentTarget.files?.[0];
                            if (file) void readLabel(file);
                            event.currentTarget.value = '';
                          }}
                        />
                      </label>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
        <CatalogStatus status={status} retry={retry} />

        {showOwnedShelfTop && (
          <div className="inventory-section-block">
            <div className="color-results-head">
              <h3>{t.wishlist.tabOwned}</h3>
              <small className="color-results-count">
                {ownedItems.length}{' '}
                {ownedItems.length === 1
                  ? t.common.paintSingular
                  : t.common.paintsPlural}
              </small>
            </div>
            <PaintSwatchGrid
              items={ownedItems}
              owned={ids}
              wanted={wantedIds}
              onToggleOwned={toggleOwned}
              onToggleWanted={toggleWanted}
              onEquivalents={onEquivalents}
              onMix={onMix}
              onFindSimilar={onFindSimilar}
              onError={setStorageMessage}
            />
          </div>
        )}

        {catalogReady &&
          showCatalogList &&
          !filteredCatalog.length &&
          !visibleCustomPaints.length && (
            <div className="inventory-empty-box">
              <p className="muted">
                {hasFilters
                  ? t.inventory.emptySearch
                  : listMode === 'wishlist'
                    ? t.wishlist.emptyWishlist
                    : t.inventory.emptyOwned}
              </p>
              {hasFilters ? (
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => {
                    setQuery('');
                    setSelectedBrand('');
                    setSelectedRange('');
                    setSelectedFinish('');
                    setOnlyOwned(false);
                  }}
                >
                  {t.common.clearFilters}
                </button>
              ) : (
                <span className="pg-actions pg-actions--pair">
                  <button
                    type="button"
                    className="tool-primary"
                    onClick={onOpenColorPicker}
                  >
                    {t.colorModes.search}
                  </button>
                  <button
                    type="button"
                    className="tool-secondary"
                    onClick={() => navigateStudio('/encontrar-cores/marcas')}
                  >
                    {t.colorModes.brands}
                  </button>
                </span>
              )}
            </div>
          )}

        {listMode === 'owned' && !hasFilters && catalogReady && (
          <div className="inventory-section-block">
            <h3>{t.colorSearch.brandLabel}</h3>
            <ul className="brand-row-list">
              {brandSummaries.map(({ brand, count }) => (
                <li key={brand}>
                  <button
                    type="button"
                    className="brand-row"
                    onClick={() => handleBrandSelect(brand)}
                  >
                    <strong>{brand}</strong>
                    <span className="brand-row-count">
                      {count}{' '}
                      {count === 1
                        ? t.common.paintSingular
                        : t.common.paintsPlural}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {showCatalogList && catalogGridItems.length > 0 && (
          <div className="inventory-section-block">
            <div className="color-results-head">
              <h3>
                {selectedBrand ||
                  (listMode === 'wishlist'
                    ? t.wishlist.tabWishlist
                    : t.brandCatalog.allBrands)}
              </h3>
              <small className="color-results-count">
                {catalogGridItems.length}{' '}
                {catalogGridItems.length === 1
                  ? t.common.paintSingular
                  : t.common.paintsPlural}
              </small>
            </div>
            <PaintSwatchGrid
              items={visibleCatalog}
              owned={ids}
              wanted={wantedIds}
              onToggleOwned={toggleOwned}
              onToggleWanted={toggleWanted}
              onEquivalents={onEquivalents}
              onMix={onMix}
              onFindSimilar={onFindSimilar}
              onError={setStorageMessage}
            />
            {catalogGridItems.length > visibleCatalog.length && (
              <div className="brand-catalog-more">
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => setLimit((current) => current + 24)}
                >
                  {formatMessage(t.brandCatalog.loadMoreBtn, {
                    shown: visibleCatalog.length,
                    total: catalogGridItems.length,
                  })}
                </button>
              </div>
            )}
          </div>
        )}

        {visibleCustomPaints.length > 0 && (
          <div className="inventory-section-block">
            <h3>{t.inventory.customTitle}</h3>
            <ul className="inventory-list">
              {visibleCustomPaints.map((custom) => {
                const saved = selection.savedCustomPaints.some(
                  (item) => item.id === custom.id,
                );
                return (
                  <li key={custom.id}>
                    <span
                      className="inventory-swatch"
                      style={{ background: custom.hex }}
                      aria-hidden="true"
                    />
                    <span>
                      <strong>{custom.name}</strong>
                      <small>
                        {kindLabel(custom.kind)} ·{' '}
                        <code>{custom.hex.toUpperCase()}</code>
                        {custom.strength ? ` · ×${custom.strength}` : ''}
                      </small>
                      <small>
                        {saved
                          ? t.inventory.customSavedBadge
                          : t.inventory.customSessionBadge}
                      </small>
                    </span>
                    {!saved && (
                      <button
                        type="button"
                        className="tool-secondary tool-compact"
                        onClick={() =>
                          reportStorage(selection.saveCustomPaint(custom.id))
                        }
                      >
                        {t.inventory.customSaveBtn}
                      </button>
                    )}
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      aria-label={formatMessage(t.inventory.customRemoveBtn, {
                        name: custom.name,
                      })}
                      onClick={() =>
                        reportStorage(selection.removeCustomPaint(custom.id))
                      }
                    >
                      <Trash2 size={14} aria-hidden="true" /> {t.common.remove}
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {listMode === 'owned' && (
          <>
            <StudioDialog
              dialogRef={customDialogRef}
              title={t.inventory.customTitle}
            >
              <div className="inventory-section-block">
                <small className="muted">{t.inventory.customHint}</small>
                <label>
                  {t.inventory.customNameLabel}
                  <input
                    type="text"
                    value={customName}
                    maxLength={80}
                    placeholder={t.inventory.customNamePlaceholder}
                    onChange={(event) => setCustomName(event.target.value)}
                  />
                </label>
                <label>
                  {t.inventory.customHexLabel}
                  <span className="inventory-scan-actions">
                    <input
                      type="color"
                      aria-label={t.inventory.customHexLabel}
                      value={
                        /^#[0-9a-f]{6}$/i.test(customHex)
                          ? customHex
                          : '#3366aa'
                      }
                      onChange={(event) => setCustomHex(event.target.value)}
                    />
                    <input
                      type="text"
                      value={customHex}
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      onChange={(event) => setCustomHex(event.target.value)}
                    />
                  </span>
                </label>
                <label>
                  {t.inventory.customKindLabel}
                  <select
                    value={customKind}
                    onChange={(event) =>
                      setCustomKind(event.target.value as CustomPaintKind)
                    }
                  >
                    {customPaintKinds.map((kind) => (
                      <option key={kind} value={kind}>
                        {kindLabel(kind)}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  {t.inventory.customStrengthLabel}
                  <input
                    type="text"
                    inputMode="decimal"
                    value={customStrength}
                    placeholder="1"
                    onChange={(event) => setCustomStrength(event.target.value)}
                  />
                  <small className="muted">
                    {t.inventory.customStrengthHint}
                  </small>
                </label>
                <div
                  className="tool-modes"
                  role="group"
                  aria-label={t.inventory.selectionModeLabel}
                >
                  <button
                    type="button"
                    aria-pressed={!customPersistValue}
                    onClick={() => setCustomPersist(false)}
                  >
                    {t.inventory.modeSession}
                  </button>
                  <button
                    type="button"
                    aria-pressed={customPersistValue}
                    onClick={() => setCustomPersist(true)}
                  >
                    {t.inventory.modeSaved}
                  </button>
                </div>
                <button
                  type="button"
                  className="tool-primary tool-compact"
                  onClick={submitCustom}
                >
                  <Plus size={15} aria-hidden="true" />{' '}
                  {t.inventory.customAddBtn}
                </button>
              </div>
            </StudioDialog>
          </>
        )}
      </section>

      <aside
        className="tool-surface inventory-bench-rail"
        aria-label={t.inventory.title}
      >
        <div className="studio-card-head">
          <h2>
            {listMode === 'wishlist'
              ? t.wishlist.tabWishlist
              : t.inventory.title}
          </h2>
          <span className="color-results-count">
            {listMode === 'wishlist' ? wantedIds.size : ids.size}{' '}
            {(listMode === 'wishlist' ? wantedIds.size : ids.size) === 1
              ? t.common.paintSingular
              : t.common.paintsPlural}
          </span>
        </div>

        {listMode === 'owned' ? (
          <div className="pg-actions inventory-rail-actions">
            {onExtractImage && (
              <button
                type="button"
                className="tool-primary"
                onClick={onExtractImage}
              >
                {t.inventory.nextStepExtract}{' '}
                <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
            {onOpenColorPicker && (
              <button
                type="button"
                className="tool-secondary"
                onClick={onOpenColorPicker}
              >
                <Palette size={15} aria-hidden="true" />{' '}
                {t.inventory.nextStepSearch}
              </button>
            )}
          </div>
        ) : (
          <div className="pg-actions inventory-rail-actions">
            {onOpenBudget && wishlistItems.length > 0 && (
              <button
                type="button"
                className="tool-primary"
                onClick={async () => {
                  try {
                    const { added, estimated } =
                      await addPaintsToBudgetDraft(wishlistItems);
                    notify(
                      formatMessage(
                        estimated > 0
                          ? t.wishlist.sentToBudgetEstimateNotice
                          : t.wishlist.sentToBudgetNotice,
                        { count: added },
                      ),
                    );
                    onOpenBudget();
                  } catch {
                    notify(t.wishlist.sendToBudgetError, true);
                  }
                }}
              >
                <Calculator size={15} aria-hidden="true" />{' '}
                {t.wishlist.sendToBudgetBtn}
              </button>
            )}
            {wishlistItems.length > 0 && (
              <div className="pg-actions wishlist-actions">
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={async () => {
                    try {
                      await copyTextToClipboard(
                        formatWishlistExportText(wishlistItems),
                      );
                      notify(t.wishlist.copiedNotice);
                    } catch {
                      notify(t.wishlist.copyError, true);
                    }
                  }}
                >
                  <Copy size={14} aria-hidden="true" /> {t.wishlist.copyListBtn}
                </button>
              </div>
            )}
            {onExtractImage && (
              <button
                type="button"
                className="tool-secondary"
                onClick={onExtractImage}
              >
                {t.inventory.nextStepExtract}{' '}
                <ArrowRight size={15} aria-hidden="true" />
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
