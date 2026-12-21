import { StudioHeading } from '../../ui/studio-heading';
import { moduleGuides } from '../../domain/module-guides';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { useStaggerEntrance } from '../../ui/studio-motion';
import {
  Suspense,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  navigateStudio,
  onStudioBack,
  readStudioPath,
} from '../../infrastructure/studio-navigation';
import {
  ArrowLeftRight,
  ArrowUpRight,
  Bookmark,
  Check,
  Copy,
  FlaskConical,
  ImagePlus,
  Palette,
  Pipette,
  RotateCcw,
  Search,
  Share2,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  applyStoreToggle,
  closenessText,
  EquivalentsDialog,
  formatDistance,
  PaintDetailDialog,
  paintFinishLabel,
} from '../../ui/equivalents-dialog';
import type { ImageHandoffPayload } from './image-extractor';
import { useCatalog } from '../../infrastructure/use-catalog';
import { matchPaints } from '../../domain/color/match';
import { paintFinishOrder } from '../../domain/color/finish';
import { StudioLoader } from '../../ui/studio-loader';
import { CatalogStatus } from '../../ui/catalog-status';
import { usePaintCalculation } from './use-paint-calculation';
import {
  confidenceFromDistance,
  domainFeedback,
  normalizeHexParam,
  paintIdentity,
  physicalInfo,
  scaleDrops,
  simplifiedParts,
  toRecipePaint,
  type DryTestFeedback,
  type FeedbackRequest,
  type MixConfidence,
  type MixRecipeResult,
  type MixSearchRequest,
  type PaintLike,
  type UnlockRequest,
} from './paint-calculation';
import { FilterBar } from '../../ui/filter-bar';
import type {
  MixOriginNote,
  RecipePaint,
} from '../../domain/color/saved-recipe';
import { CatalogPicker } from '../../ui/catalog-picker';
import { formatPaintMeta, type CatalogPaint } from '../../domain/color/catalog';
import { PaintInventory } from './paint-inventory';
import { BrandCatalog } from './brand-catalog';
import {
  addCustomPaint,
  paintKey,
  resolveOwnedPaints,
  setOwnedPaint,
  useCustomPaints,
  useOwnedPaints,
  useSessionOwnedPaints,
} from '../../infrastructure/use-owned-paints';
import {
  setWishlistPaint,
  useWishlistPaints,
} from '../../infrastructure/use-wishlist-paints';
import { formatMessage, type UiDictionary } from '../../domain/i18n';
import { ColorField } from '../../ui/color-field';
import { importWithChunkReload, lazyWithRetry } from '../../ui/lazy-retry';
import '../../ui/tool-panels.css';
import './color-tools.css';

const loadImageExtractor = () =>
  importWithChunkReload(() => import('./image-extractor'));
const loadCorrector = () => importWithChunkReload(() => import('./corrector'));

const ImageExtractor = lazyWithRetry(() =>
  loadImageExtractor().then(({ ImageExtractor }) => ({
    default: ImageExtractor,
  })),
);
const Corrector = lazyWithRetry(() =>
  loadCorrector().then(({ Corrector }) => ({ default: Corrector })),
);

/**
 * Reference-first flow: 1 Referência (foto ou cor), 2 O que você tem
 * (inventário opcional + tintas de sessão), 3 Corrigir mistura.
 * /marcas renders the real brand catalog. Target/mode/context live in
 * the URL (?cor=rrggbb&modo=foto|cor&ctx=...) and the working state in
 * sessionStorage, so reload, deep link and share restore the task.
 */

type Mode = 'reference' | 'inventory' | 'brands' | 'correct';
type ReferenceTab = 'photo' | 'color';
type PathChoice = 'nearby' | 'buy' | undefined;
type PathKind = 'owned' | 'mix' | 'buy' | 'unlock' | 'catalogMix' | 'feedback';

const stepModes = ['reference', 'inventory', 'correct'] as const;

const modeRoutes: Record<Mode, string> = {
  reference: '/encontrar-cores/extrair-imagem',
  inventory: '/encontrar-cores/minhas-tintas',
  brands: '/encontrar-cores/marcas',
  correct: '/encontrar-cores/corrigir-mistura',
};

const SESSION_STATE_KEY = 'minipaint:color-reference-session:v1';
const SESSION_PAINTS_KEY = 'minipaint:color-session-paints:v1';
const DEFAULT_TARGET = '#d46b26';
const EMPTY_OWNED: ReadonlySet<string> = new Set();

type TestState = {
  ingredients: { paint: PaintLike; drops: number }[];
  hex: string;
  distance: number;
  confidence: MixRecipeResult['confidence'];
  path: PathKind;
  scale: number;
  primer: string;
  dilution: string;
  feedback: DryTestFeedback[];
  adjustedTarget?: string;
};

type SessionState = {
  target?: string;
  context?: string;
  refTab?: ReferenceTab;
  brand?: string;
  range?: string;
  finish?: string;
  ownedOnly?: boolean;
  advanced?: boolean;
  showMixes?: boolean;
  showAll?: boolean;
  chosen?: PaintLike[];
  pathChoice?: PathChoice;
  test?: TestState;
};

function normalizeColorPath(raw = readStudioPath()): string {
  return '/' + raw.split('?')[0]!.replace(/\/+$/, '');
}

function readUrlParams(): URLSearchParams {
  const params = new URLSearchParams(location.search);
  const hashQuery = location.hash.split('?')[1];
  if (hashQuery) {
    for (const [key, value] of new URLSearchParams(hashQuery)) {
      if (!params.has(key)) params.set(key, value);
    }
  }
  return params;
}

function readColorRoute(): { mode: Mode; refTab?: ReferenceTab } {
  const path = normalizeColorPath();
  if (path === '/encontrar-cores/buscar-tinta') {
    return { mode: 'reference', refTab: 'color' };
  }
  if (path === '/encontrar-cores/extrair-imagem') {
    return { mode: 'reference', refTab: 'photo' };
  }
  if (path === '/encontrar-cores/minhas-tintas') return { mode: 'inventory' };
  if (path === '/encontrar-cores/marcas') return { mode: 'brands' };
  if (path === '/encontrar-cores/corrigir-mistura') return { mode: 'correct' };
  return { mode: 'reference' };
}

function readSessionState(): SessionState {
  try {
    const raw = sessionStorage.getItem(SESSION_STATE_KEY);
    const parsed = raw ? (JSON.parse(raw) as SessionState) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function isPaintLike(value: unknown): value is PaintLike {
  if (!value || typeof value !== 'object') return false;
  const paint = value as PaintLike;
  return (
    typeof paint.name === 'string' &&
    typeof paint.brand === 'string' &&
    typeof paint.hex === 'string' &&
    /^#[0-9a-fA-F]{6}$/.test(paint.hex)
  );
}

function readSessionPaints(): PaintLike[] {
  try {
    const raw = sessionStorage.getItem(SESSION_PAINTS_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed)
      ? parsed.filter(isPaintLike).map((paint) => ({
          ...paint,
          code: paint.code ?? '',
          range: paint.range ?? '',
        }))
      : [];
  } catch {
    return [];
  }
}

function closestDistinctPaints(
  hex: string,
  paints: readonly CatalogPaint[],
  limit = 3,
) {
  if (!paints.length) return [];
  const ranked = matchPaints(hex, paints, Math.max(limit * 6, 18));
  const seen = new Set<string>();
  const unique: typeof ranked = [];
  for (const item of ranked) {
    const key = paintIdentity(item.paint);
    if (seen.has(key)) continue;
    seen.add(key);
    unique.push(item);
    if (unique.length >= limit) break;
  }
  return unique;
}

function confidenceText(
  t: UiDictionary,
  confidence: MixRecipeResult['confidence'],
): string {
  return confidence === 'good'
    ? t.colorSearch.confidenceGood
    : confidence === 'approximation'
      ? t.colorSearch.confidenceApproximation
      : t.colorSearch.confidenceFar;
}

function directionText(t: UiDictionary, recipe: MixRecipeResult): string {
  const labels: Record<string, string> = {
    lighter: t.colorSearch.directionLighter,
    darker: t.colorSearch.directionDarker,
    moreVivid: t.colorSearch.directionMoreVivid,
    lessSaturated: t.colorSearch.directionLessSaturated,
    warmer: t.colorSearch.directionWarmer,
    cooler: t.colorSearch.directionCooler,
    close: t.colorSearch.directionClose,
  };
  return recipe.errorDirection.map((key) => labels[key] ?? key).join(' · ');
}

function feedbackText(t: UiDictionary, feedback: DryTestFeedback): string {
  const labels: Record<DryTestFeedback, string> = {
    lighter: t.colorSearch.feedbackLighter,
    darker: t.colorSearch.feedbackDarker,
    moreVivid: t.colorSearch.feedbackMoreVivid,
    lessSaturated: t.colorSearch.feedbackLessSaturated,
    warmer: t.colorSearch.feedbackWarmer,
    cooler: t.colorSearch.feedbackCooler,
  };
  return labels[feedback];
}

function pathOriginLabel(t: UiDictionary, path: PathKind): string {
  const labels: Record<PathKind, string> = {
    owned: t.colorSearch.originOwned,
    mix: t.colorSearch.originMix,
    buy: t.colorSearch.originBuy,
    unlock: t.colorSearch.originUnlock,
    catalogMix: t.colorSearch.originCatalogMix,
    feedback: t.colorSearch.originFeedback,
  };
  return labels[path];
}

/**
 * Origin handed to the Mixer, aligned with the integrated
 * MixOriginNote contract (source find-colors, MixOriginPath,
 * MixConfidence, last dry-test feedback), with path/distance/
 * confidence also readable in targetName today.
 */
function makeOrigin(
  t: UiDictionary,
  target: string,
  path: PathKind,
  distance: number,
  confidence: MixConfidence,
  feedback?: DryTestFeedback[],
): MixOriginNote {
  const domainPath = {
    owned: 'owned-paint',
    mix: 'mix-owned',
    buy: 'buy-paint',
    unlock: 'unlock-paint',
    catalogMix: 'fresh-mix',
    feedback: 'mix-owned',
  }[path];
  const lastFeedback = feedback?.[feedback.length - 1];
  return {
    source: 'find-colors',
    targetHex: target,
    targetName: formatMessage(t.colorSearch.originName, {
      path: pathOriginLabel(t, path),
      distance: formatDistance(distance),
      confidence: confidenceText(t, confidence),
    }),
    path: domainPath,
    distance,
    confidence,
    ...(lastFeedback
      ? { testFeedback: domainFeedback(lastFeedback), feedback }
      : {}),
  } as unknown as MixOriginNote;
}

function RecipeCard({
  recipe,
  target,
  onTest,
  onOpenMixer,
}: {
  recipe: MixRecipeResult;
  target: string;
  onTest: (recipe: MixRecipeResult) => void;
  onOpenMixer: (recipe: MixRecipeResult) => void;
}) {
  const { t } = useStudioPreferences();
  const parts = simplifiedParts(recipe.ingredients.map((item) => item.drops));
  return (
    <li className="reference-recipe-card">
      <div className="image-match-swatches" aria-hidden="true">
        <span style={{ background: target }} />
        <span style={{ background: recipe.hex }} />
      </div>
      <div className="reference-recipe-meta">
        <p className="reference-recipe-head">
          <strong>
            {formatMessage(t.colorSearch.predictedHex, {
              hex: recipe.hex.toUpperCase(),
            })}
          </strong>
          <span
            className={`studio-tag-pill${
              recipe.confidence === 'far' ? ' is-warning' : ' is-sky'
            }`}
          >
            {confidenceText(t, recipe.confidence)} ·{' '}
            {formatMessage(t.colorSearch.distanceLabel, {
              distance: formatDistance(recipe.distance),
            })}
          </span>
        </p>
        <small>
          {formatMessage(t.colorSearch.directionLabel, {
            direction: directionText(t, recipe),
          })}{' '}
          ·{' '}
          {formatMessage(t.colorSearch.partsLabel, {
            parts: parts.join(':'),
          })}{' '}
          ·{' '}
          {formatMessage(t.colorSearch.totalDrops, {
            count: recipe.totalDrops,
          })}
        </small>
        <ul className="reference-recipe-ingredients">
          {recipe.ingredients.map(({ paint, drops }) => (
            <li key={paintIdentity(paint)}>
              <span
                className="catalog-swatch"
                style={{ background: paint.hex }}
                aria-hidden="true"
              />
              <strong>
                {drops}{' '}
                {drops === 1 ? t.common.dropSingular : t.common.dropsPlural}
              </strong>
              <span>
                {paint.brand === 'Personalizada'
                  ? t.colorSearch.sessionCustomBrand
                  : paint.brand}{' '}
                {paint.name}
                {[paint.range, paint.code].filter(Boolean).length
                  ? ` · ${[paint.range, paint.code].filter(Boolean).join(' · ')}`
                  : ''}{' '}
                · {paintFinishLabel(t, paint)}
              </span>
            </li>
          ))}
        </ul>
        {recipe.confidence === 'far' && (
          <p className="reference-recipe-warning" role="status">
            {t.colorSearch.farWarning}
          </p>
        )}
        {recipe.physicalRisk && (
          <p className="reference-recipe-warning" role="status">
            {t.colorSearch.physicalRiskWarning}
          </p>
        )}
        <div className="color-result-tools">
          <button
            type="button"
            className="tool-primary tool-compact"
            onClick={() => onTest(recipe)}
          >
            <FlaskConical size={14} aria-hidden="true" />{' '}
            {t.colorSearch.testThisRecipe}
          </button>
          <button
            type="button"
            className="tool-secondary tool-compact"
            onClick={() => onOpenMixer(recipe)}
          >
            {t.colorSearch.openInMixer}{' '}
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </div>
      </div>
    </li>
  );
}

function CatalogPaintRow({
  paint,
  distance,
  isOwned,
  isWanted,
  onDetail,
  onToggleOwned,
  onToggleWanted,
  onEquivalents,
}: {
  paint: CatalogPaint;
  distance: number;
  isOwned: boolean;
  isWanted: boolean;
  onDetail: (paint: CatalogPaint, distance: number) => void;
  onToggleOwned: (paint: CatalogPaint, value: boolean) => void;
  onToggleWanted: (paint: CatalogPaint, value: boolean) => void;
  onEquivalents: (paint: CatalogPaint) => void;
}) {
  const { t } = useStudioPreferences();
  return (
    <li className="color-result-item">
      <button
        type="button"
        className="swatch-action color-swatch-row"
        aria-label={formatMessage(t.colorSearch.paintDetailLabel, {
          name: paint.name,
        })}
        onClick={() => onDetail(paint, distance)}
      >
        <span
          className="swatch-block"
          style={{ background: paint.hex }}
          aria-hidden="true"
        />
        <span className="color-swatch-meta">
          <strong>{paint.name}</strong>
          <small className="muted">
            {[paint.code, paint.range].filter(Boolean).join(' · ') ||
              paint.brand}{' '}
            · <code>{paint.hex.toUpperCase()}</code> ·{' '}
            {paintFinishLabel(t, paint)}
          </small>
          <small className="image-match-badge">
            {closenessText(t, distance)} ·{' '}
            {formatMessage(t.colorSearch.distanceLabel, {
              distance: formatDistance(distance),
            })}
            {isOwned ? ` · ${t.colorSearch.inStockShort}` : ''}
          </small>
        </span>
        <ArrowUpRight
          className="color-swatch-arrow"
          size={15}
          aria-hidden="true"
        />
      </button>
      <div className="color-result-tools">
        <button
          type="button"
          className={`paint-square-action${isOwned ? ' is-wanted' : ''}`}
          aria-pressed={isOwned}
          aria-label={`${t.colorSearch.markOwned}: ${paint.name}`}
          onClick={() => onToggleOwned(paint, !isOwned)}
        >
          <Check size={12} aria-hidden="true" /> {t.colorSearch.markOwned}
        </button>
        <button
          type="button"
          className={`paint-square-action${isWanted ? ' is-wanted' : ''}`}
          aria-pressed={isWanted}
          aria-label={`${
            isWanted ? t.colorSearch.inBuyListLabel : t.colorSearch.wantBuyLabel
          }: ${paint.name}`}
          onClick={() => onToggleWanted(paint, !isWanted)}
        >
          <Bookmark size={12} aria-hidden="true" />
          {isWanted ? t.colorSearch.inBuyListLabel : t.colorSearch.wantBuyLabel}
        </button>
        <button
          type="button"
          className="paint-square-action"
          aria-label={`${t.brandCatalog.equivalentsBtn}: ${paint.name}`}
          onClick={() => onEquivalents(paint)}
        >
          <ArrowLeftRight size={12} aria-hidden="true" />
          {t.brandCatalog.equivalentsShort}
        </button>
      </div>
    </li>
  );
}

export function ColorTools({
  request,
  incomingExtractorImage,
  onMix,
  onSendToAi,
  onOpenBudget,
}: {
  request?: {
    hex: string;
    automatic: boolean;
    context?: string;
    drops?: number;
    paints?: RecipePaint[];
  };
  incomingExtractorImage?: ImageHandoffPayload;
  onMix: (paints: RecipePaint[], origin?: MixOriginNote) => void;
  onSendToAi?: (image: { dataUrl: string; fileName: string }) => void;
  onOpenBudget?: () => void;
}) {
  const { t } = useStudioPreferences();
  const { paints, status, brands, retry, loading: catalogLoading, error: catalogError, rejectedCount } = useCatalog();
  const customPaints = useCustomPaints();
  const wishlist = useWishlistPaints();
  const owned = useOwnedPaints();
  const [equivPaint, setEquivPaint] = useState<CatalogPaint>();
  const equivDialog = useRef<HTMLDialogElement>(null);
  const [detail, setDetail] = useState<{
    paint: CatalogPaint;
    distance?: number;
  }>();
  const detailDialog = useRef<HTMLDialogElement>(null);
  const photoSnapshotRef = useRef<
    (() => { dataUrl: string; fileName: string } | null) | null
  >(null);
  const [photoReady, setPhotoReady] = useState(false);
  const [notice, setNotice] = useState('');
  const [storeError, setStoreError] = useState('');
  const buySectionRef = useRef<HTMLElement>(null);
  const testSectionRef = useRef<HTMLElement>(null);
  const stepRefs = useRef(new Map<string, HTMLButtonElement>());
  const subTabRefs = useRef(new Map<string, HTMLButtonElement>());

  const [initial] = useState(() => {
    const route = readColorRoute();
    const params = readUrlParams();
    const session = readSessionState();
    const urlTarget = normalizeHexParam(params.get('cor'));
    const modo = params.get('modo');
    return {
      route,
      session,
      urlTarget,
      refTab:
        route.refTab ??
        (modo === 'cor' ? 'color' : modo === 'foto' ? 'photo' : undefined) ??
        session.refTab ??
        'photo',
      context: params.get('ctx')?.slice(0, 80) || session.context,
    };
  });

  const [localCorrectorRequest, setLocalCorrectorRequest] = useState<{
    id: string;
    origin: 'search' | 'image';
    hex: string;
    targetHex?: string;
    drops?: number;
    paints?: RecipePaint[];
  }>();

  const [{ mode, refTab, opened }, setTool] = useState<{
    mode: Mode;
    refTab: ReferenceTab;
    opened: ReadonlySet<Mode>;
  }>(() => ({
    mode: initial.route.mode,
    refTab: initial.refTab,
    opened: new Set([initial.route.mode]),
  }));

  const [target, setTarget] = useState(
    request?.hex ??
      initial.urlTarget ??
      normalizeHexParam(initial.session.target) ??
      DEFAULT_TARGET,
  );
  const [targetChosen, setTargetChosen] = useState(
    Boolean(request?.hex || initial.urlTarget),
  );
  const [context, setContext] = useState<string | undefined>(
    request?.context ?? initial.context,
  );
  const [ownedOnly, setOwnedOnly] = useState(
    initial.session.ownedOnly ?? false,
  );
  const [advanced, setAdvanced] = useState(initial.session.advanced ?? false);
  const [brand, setBrand] = useState(initial.session.brand ?? '');
  const [range, setRange] = useState(initial.session.range ?? '');
  const [finish, setFinish] = useState(initial.session.finish ?? '');
  const [showAll, setShowAll] = useState(
    initial.session.showAll ?? !request?.automatic,
  );
  const [showMixes, setShowMixes] = useState(
    initial.session.showMixes ?? false,
  );
  const [chosen, setChosen] = useState<PaintLike[]>(
    (initial.session.chosen ?? []).filter(isPaintLike).slice(0, 4),
  );
  const [pathChoice, setPathChoice] = useState<PathChoice>(
    initial.session.pathChoice,
  );
  const [test, setTest] = useState<TestState | undefined>(initial.session.test);
  const [mixMessage, setMixMessage] = useState('');
  const sessionOwned = useSessionOwnedPaints();
  const filterGroup = useRef<HTMLDivElement>(null);
  const mixesListRef = useRef<HTMLUListElement>(null);

  const deferredTarget = useDeferredValue(target);

  const setMode = useCallback(
    (next: Mode, syncUrl = true, nextRefTab?: ReferenceTab) => {
      if (syncUrl) {
        const current = normalizeColorPath();
        const nextRoute =
          next === 'reference'
            ? (nextRefTab ?? 'photo') === 'color'
              ? '/encontrar-cores/buscar-tinta'
              : '/encontrar-cores/extrair-imagem'
            : modeRoutes[next];
        if (current.startsWith('/encontrar-cores') && current !== nextRoute) {
          navigateStudio(nextRoute);
        }
      }
      setTool((current) => ({
        mode: next,
        refTab: nextRefTab ?? current.refTab,
        opened: current.opened.has(next)
          ? current.opened
          : new Set([...current.opened, next]),
      }));
      if (next !== 'correct') setLocalCorrectorRequest(undefined);
    },
    [setLocalCorrectorRequest],
  );

  useEffect(() => {
    function syncFromRoute() {
      const current = normalizeColorPath();
      if (!current.startsWith('/encontrar-cores')) return;
      const parsed = readColorRoute();
      const params = readUrlParams();
      const urlTarget = normalizeHexParam(params.get('cor'));
      if (urlTarget) {
        setTarget(urlTarget);
        setTargetChosen(true);
      }
      const ctx = params.get('ctx');
      if (ctx) setContext(ctx.slice(0, 80));
      setMode(parsed.mode, false, parsed.refTab);
    }
    const offBack = onStudioBack(syncFromRoute);
    window.addEventListener('studio-navigate', syncFromRoute);
    return () => {
      offBack();
      window.removeEventListener('studio-navigate', syncFromRoute);
    };
  }, [setMode]);

  useEffect(() => {
    if (mode !== 'reference') return;
    // Never write the placeholder target into the URL: an unchosen
    // default in ?cor= would come back as a chosen color on back,
    // reload or share, and pollutes the clean canonical entry.
    if (!targetChosen && !context) return;
    const timer = window.setTimeout(() => {
      const path = normalizeColorPath();
      if (!path.startsWith('/encontrar-cores')) return;
      const params = new URLSearchParams();
      if (targetChosen) params.set('cor', target.replace('#', ''));
      params.set('modo', refTab === 'color' ? 'cor' : 'foto');
      if (context) params.set('ctx', context.slice(0, 80));
      const route =
        refTab === 'color'
          ? '/encontrar-cores/buscar-tinta'
          : path === '/encontrar-cores'
            ? '/encontrar-cores'
            : '/encontrar-cores/extrair-imagem';
      const url = location.hash.startsWith('#/')
        ? `#${route}?${params}`
        : `${route}?${params}`;
      if (`${location.pathname}${location.search}${location.hash}` !== url) {
        history.replaceState(history.state, '', url);
      }
    }, 250);
    return () => window.clearTimeout(timer);
  }, [mode, refTab, target, targetChosen, context]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const state: SessionState = {
          target,
          context,
          refTab,
          brand,
          range,
          finish,
          ownedOnly,
          advanced,
          showMixes,
          showAll,
          chosen,
          pathChoice,
          test,
        };
        sessionStorage.setItem(SESSION_STATE_KEY, JSON.stringify(state));
      } catch {
        /* session storage is best-effort */
      }
    }, 200);
    return () => window.clearTimeout(timer);
  }, [
    target,
    context,
    refTab,
    brand,
    range,
    finish,
    ownedOnly,
    advanced,
    showMixes,
    showAll,
    chosen,
    pathChoice,
    test,
  ]);


  useEffect(() => {
    const legacy = readSessionPaints();
    if (!legacy.length) return;
    for (const paint of legacy) {
      if (paint.brand === 'Personalizada') {
        addCustomPaint(
          { name: paint.name, hex: paint.hex },
          { persist: false },
        );
      } else {
        setOwnedPaint(paint, true, { persist: false });
      }
    }
    try {
      sessionStorage.removeItem(SESSION_PAINTS_KEY);
    } catch {
      /* best effort */
    }
  }, []);

  const updateTarget = useCallback((hex: string, label?: string) => {
    setTarget(hex);
    setTargetChosen(true);
    setContext(label);
  }, []);

  function resetSearch() {
    setTarget(DEFAULT_TARGET);
    setTargetChosen(false);
    setContext(undefined);
    setBrand('');
    setRange('');
    setFinish('');
    setOwnedOnly(false);
    setAdvanced(false);
    setChosen([]);
    setMixMessage('');
    setShowMixes(false);
    setShowAll(true);
    setPathChoice(undefined);
    setTest(undefined);
  }

  const [prevRequest, setPrevRequest] = useState<typeof request>(undefined);
  if (request !== prevRequest) {
    setPrevRequest(request);
    if (request) {
      setLocalCorrectorRequest(undefined);
      const nextMode: Mode =
        request.drops === undefined ? 'reference' : 'correct';
      setTool((current) => ({
        mode: nextMode,
        refTab: nextMode === 'reference' ? 'color' : current.refTab,
        opened: current.opened.has(nextMode)
          ? current.opened
          : new Set([...current.opened, nextMode]),
      }));
      if (request.drops === undefined) {
        setTarget(request.hex);
        setTargetChosen(true);
        setContext(request.context);
        setShowAll(!request.automatic);
      }
    }
  }

  const [prevIncomingImage, setPrevIncomingImage] = useState<
    ImageHandoffPayload | undefined
  >(undefined);
  if (incomingExtractorImage !== prevIncomingImage) {
    setPrevIncomingImage(incomingExtractorImage);
    if (incomingExtractorImage) {
      setTool((current) => ({
        mode: 'reference',
        refTab: 'photo',
        opened: current.opened.has('reference')
          ? current.opened
          : new Set([...current.opened, 'reference']),
      }));
    }
  }

  const ownedPaints = useMemo(
    () => resolveOwnedPaints(paints, owned, customPaints.paints),
    [paints, owned, customPaints.paints],
  );

  const benchPaints = ownedPaints;

  const showPaths = refTab === 'color' || photoReady || targetChosen;

  const ownedDirectMatches = useMemo(() => {
    if (!benchPaints.length || !showPaths) return [];
    return closestDistinctPaints(deferredTarget, benchPaints, 3);
  }, [deferredTarget, benchPaints, showPaths]);

  // Single source for the owned-mix calculation: this parent. The image
  // extractor receives an empty owned set so it never recalculates it.
  const ownedMixRequest = useMemo<MixSearchRequest | null>(() => {
    if (mode !== 'reference' || !showPaths || benchPaints.length < 2) {
      return null;
    }
    return {
      type: 'mix',
      target: deferredTarget,
      paints: benchPaints,
      selected: false,
      advanced: true,
    };
  }, [mode, showPaths, deferredTarget, benchPaints]);

  const {
    results: ownedRecipes = [],
    loading: ownedMixing,
    failed: ownedMixFailed,
    retry: retryOwnedMix,
  } = usePaintCalculation(ownedMixRequest);

  const ranges = useMemo(
    () =>
      [
        ...new Set(
          paints
            .filter((paint) => !brand || paint.brand === brand)
            .map((paint) => paint.range)
            .filter(Boolean),
        ),
      ].sort(),
    [paints, brand],
  );

  const pool = useMemo(
    () =>
      paints.filter(
        (paint) =>
          (!range || paint.range === range) &&
          (!finish || physicalInfo(paint).finish === finish) &&
          (!ownedOnly || owned.has(paintKey(paint))),
      ),
    [paints, range, finish, ownedOnly, owned],
  );

  const catalogGroups = useMemo(() => {
    if (!paints.length || !showPaths) return [];
    if (!showAll) {
      const scoped = brand
        ? pool.filter((paint) => paint.brand === brand)
        : pool;
      const [best] = matchPaints(deferredTarget, scoped, 1);
      return best ? [[best.paint.brand, [best]] as const] : [];
    }
    if (brand) {
      const scoped = pool.filter((paint) => paint.brand === brand);
      const items = matchPaints(deferredTarget, scoped, 12);
      return items.length ? [[brand, items] as const] : [];
    }
    const byBrand = new Map<string, CatalogPaint[]>();
    for (const paint of pool) {
      const list = byBrand.get(paint.brand) ?? [];
      list.push(paint);
      byBrand.set(paint.brand, list);
    }
    return [...byBrand.entries()]
      .map(
        ([catalogBrand, brandPaints]) =>
          [catalogBrand, matchPaints(deferredTarget, brandPaints, 3)] as const,
      )
      .filter(([, items]) => items.length)
      .sort((a, b) => a[1][0]!.distance - b[1][0]!.distance);
  }, [paints.length, showPaths, showAll, brand, pool, deferredTarget]);

  const catalogMatchCount = catalogGroups.reduce(
    (sum, [, items]) => sum + items.length,
    0,
  );

  const bestOwnedDistance =
    ownedRecipes[0]?.distance ?? ownedDirectMatches[0]?.distance;
  const needsUnlock =
    showPaths &&
    benchPaints.length >= 1 &&
    paints.length > 0 &&
    pathChoice !== 'nearby' &&
    (benchPaints.length < 2 ||
      ownedMixFailed ||
      (!ownedMixing &&
        (!ownedRecipes.length || ownedRecipes[0]!.confidence === 'far')));

  const unlockRequest = useMemo<UnlockRequest | null>(() => {
    if (mode !== 'reference' || !needsUnlock) return null;
    return {
      type: 'unlock',
      target: deferredTarget,
      owned: benchPaints,
      catalog: paints.filter(
        (paint) =>
          (!brand || paint.brand === brand) &&
          (!finish || physicalInfo(paint).finish === finish),
      ),
      currentDistance: bestOwnedDistance,
    };
  }, [
    mode,
    needsUnlock,
    deferredTarget,
    benchPaints,
    paints,
    brand,
    finish,
    bestOwnedDistance,
  ]);

  const {
    results: unlock,
    loading: unlocking,
    failed: unlockFailed,
    retry: retryUnlock,
  } = usePaintCalculation(unlockRequest);

  const mixRequest = useMemo<MixSearchRequest | null>(() => {
    if (
      mode !== 'reference' ||
      !showPaths ||
      !showMixes ||
      !paints.length ||
      chosen.length === 1
    )
      return null;
    return {
      type: 'mix',
      target: deferredTarget,
      paints: chosen.length
        ? chosen
        : brand
          ? pool.filter((paint) => paint.brand === brand)
          : pool,
      selected: chosen.length > 0,
      advanced,
    };
  }, [
    mode,
    showPaths,
    showMixes,
    paints.length,
    deferredTarget,
    pool,
    brand,
    advanced,
    chosen,
  ]);

  const {
    results: recipes = [],
    loading: mixing,
    failed: mixFailed,
    retry: retryMixes,
  } = usePaintCalculation(mixRequest);

  useStaggerEntrance(
    mixesListRef,
    ':scope > li',
    recipes.map((recipe) => recipe.hex).join(','),
  );

  const [pendingFeedback, setPendingFeedback] = useState<{
    feedback: DryTestFeedback;
    request: FeedbackRequest;
  }>();
  const {
    results: feedbackResult,
    loading: feedbackLoading,
    failed: feedbackFailed,
  } = usePaintCalculation(pendingFeedback?.request ?? null);
  const appliedFeedbackRef = useRef<unknown>(undefined);

  useEffect(() => {
    if (!pendingFeedback || !feedbackResult) return;
    if (appliedFeedbackRef.current === feedbackResult) return;
    appliedFeedbackRef.current = feedbackResult;
    const recipe = feedbackResult.recipes[0];
    setTest((current) =>
      current
        ? {
            ...current,
            ...(recipe
              ? {
                  ingredients: recipe.ingredients,
                  hex: recipe.hex,
                  distance: recipe.distance,
                  confidence: recipe.confidence,
                }
              : {}),
            adjustedTarget: feedbackResult.adjustedTarget,
            feedback: [...current.feedback, pendingFeedback.feedback],
          }
        : current,
    );
    setPendingFeedback(undefined);
  }, [pendingFeedback, feedbackResult]);

  const handlePhotoReadyChange = useCallback(
    (
      isReady: boolean,
      getSnapshot: () => { dataUrl: string; fileName: string } | null,
    ) => {
      setPhotoReady(isReady);
      photoSnapshotRef.current = getSnapshot;
    },
    [],
  );

  function toggleOwned(paint: CatalogPaint, value: boolean) {
    setStoreError('');
    applyStoreToggle(
      setOwnedPaint,
      paint,
      value,
      setStoreError,
      t.colorSearch.storeError,
    );
  }

  function toggleWanted(paint: CatalogPaint, value: boolean) {
    setStoreError('');
    applyStoreToggle(
      setWishlistPaint,
      paint,
      value,
      setStoreError,
      t.colorSearch.storeError,
    );
  }

  function toggleSessionPaint(paint: CatalogPaint) {
    setStoreError('');
    const result = setOwnedPaint(paint, !sessionOwned.has(paintKey(paint)), {
      persist: false,
    });
    if (!result.ok) setStoreError(t.colorSearch.storeError);
  }

  function openDetail(paint: CatalogPaint, distance?: number) {
    setDetail({ paint, distance });
    detailDialog.current?.showModal();
  }

  function openEquivalents(paint: CatalogPaint) {
    setEquivPaint(paint);
    equivDialog.current?.showModal();
  }

  function findNearby(hex: string, name: string) {
    updateTarget(hex, formatMessage(t.colorSearch.nearbyOf, { name }));
    setShowAll(true);
    setMode('reference', true, 'color');
  }

  function startTest(recipe: MixRecipeResult, path: PathKind) {
    setTest({
      ingredients: recipe.ingredients,
      hex: recipe.hex,
      distance: recipe.distance,
      confidence: recipe.confidence,
      path,
      scale: 1,
      primer: 'none',
      dilution: 'none',
      feedback: [],
    });
    requestAnimationFrame(() => {
      testSectionRef.current?.scrollIntoView({
        behavior: 'smooth',
        block: 'nearest',
      });
      testSectionRef.current?.querySelector<HTMLElement>('h2, h3')?.focus?.();
    });
  }

  function openRecipeInMixer(recipe: MixRecipeResult, path: PathKind) {
    onMix(
      recipe.ingredients.map(({ paint, drops }) => toRecipePaint(paint, drops)),
      makeOrigin(t, target, path, recipe.distance, recipe.confidence),
    );
  }

  async function copyText(text: string, success: string) {
    try {
      await navigator.clipboard.writeText(text);
      setNotice(success);
    } catch {
      setNotice(t.colorSearch.copyFailed);
    }
  }

  function shareUrl(): string {
    const params = new URLSearchParams({
      cor: target.replace('#', ''),
      modo: refTab === 'color' ? 'cor' : 'foto',
    });
    if (context) params.set('ctx', context.slice(0, 80));
    const route =
      refTab === 'color'
        ? '/encontrar-cores/buscar-tinta'
        : '/encontrar-cores/extrair-imagem';
    return `${location.origin}${route}?${params}`;
  }

  async function shareResult() {
    const url = shareUrl();
    const text = formatMessage(t.colorSearch.shareText, {
      hex: target.toUpperCase(),
    });
    if (navigator.share) {
      try {
        await navigator.share({ title: text, text, url });
        return;
      } catch {
        /* dismissed: fall back to copy */
      }
    }
    await copyText(url, t.colorSearch.shareCopied);
  }

  const activeChips: { key: string; label: string; clear: () => void }[] = [
    ...(brand
      ? [
          {
            key: 'brand',
            label: formatMessage(t.colorSearch.chipBrand, { value: brand }),
            clear: () => {
              setBrand('');
              setRange('');
            },
          },
        ]
      : []),
    ...(range
      ? [
          {
            key: 'range',
            label: formatMessage(t.colorSearch.chipRange, { value: range }),
            clear: () => setRange(''),
          },
        ]
      : []),
    ...(finish
      ? [
          {
            key: 'finish',
            label: `${t.brandCatalog.finishLabel}: ${
              t.brandCatalog.finishes[
                finish as keyof typeof t.brandCatalog.finishes
              ] ?? finish
            }`,
            clear: () => setFinish(''),
          },
        ]
      : []),
    ...(ownedOnly
      ? [
          {
            key: 'ownedOnly',
            label: t.colorSearch.chipOwnedOnly,
            clear: () => setOwnedOnly(false),
          },
        ]
      : []),
    ...(advanced
      ? [
          {
            key: 'advanced',
            label: t.colorSearch.chipAdvanced,
            clear: () => setAdvanced(false),
          },
        ]
      : []),
  ];

  const routePath = normalizeColorPath();
  const headingTitle =
    mode === 'brands'
      ? t.colorModes.brands
      : mode === 'inventory'
        ? t.colorModes.inventory
        : mode === 'correct'
          ? t.colorModes.correct
          : refTab === 'color'
            ? t.colorModes.search
            : routePath === '/encontrar-cores/extrair-imagem'
              ? t.colorModes.image
              : t.pages.colorTools.title;
  const headingDescription =
    mode === 'brands'
      ? t.colorModeHints.brands
      : mode === 'inventory'
        ? t.colorModeHints.inventory
        : mode === 'correct'
          ? t.colorModeHints.correct
          : refTab === 'color'
            ? t.colorModeHints.search
            : routePath === '/encontrar-cores/extrair-imagem'
              ? t.colorModeHints.image
              : t.colorModeHints.reference;
  const headingGuide =
    mode === 'brands'
      ? moduleGuides.colorBrands
      : mode === 'reference'
        ? refTab === 'photo'
          ? moduleGuides.colorImage
          : moduleGuides.colorSearch
        : mode === 'correct'
          ? moduleGuides.colorCorrect
          : moduleGuides.colorInventory;

  function onStepKeyDown(event: React.KeyboardEvent) {
    const keys = ['ArrowRight', 'ArrowLeft', 'Home', 'End'];
    if (!keys.includes(event.key)) return;
    const currentIndex = stepModes.indexOf(mode as (typeof stepModes)[number]);
    if (currentIndex < 0) return;
    event.preventDefault();
    const nextIndex =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? stepModes.length - 1
          : (currentIndex +
              (event.key === 'ArrowRight' ? 1 : -1) +
              stepModes.length) %
            stepModes.length;
    const next = stepModes[nextIndex]!;
    setMode(next, true, next === 'reference' ? refTab : undefined);
    requestAnimationFrame(() => stepRefs.current.get(next)?.focus());
  }

  function onSubTabKeyDown(event: React.KeyboardEvent) {
    if (!['ArrowRight', 'ArrowLeft'].includes(event.key)) return;
    event.preventDefault();
    const next: ReferenceTab = refTab === 'photo' ? 'color' : 'photo';
    setMode('reference', true, next);
    requestAnimationFrame(() => subTabRefs.current.get(next)?.focus());
  }

  const stepLabels: Record<(typeof stepModes)[number], string> = {
    reference: t.colorModes.reference,
    inventory: t.colorModes.whatYouHave,
    correct: t.colorModes.correct,
  };
  const stepIcons = {
    reference: ImagePlus,
    inventory: SlidersHorizontal,
    correct: Pipette,
  } as const;

  return (
    <div className="tool-page color-tool">
      <StudioHeading
        title={headingTitle}
        description={headingDescription}
        guide={headingGuide}
      />

      <div className="color-studio-dock">
        <div
          className="tool-modes color-mode-tabs"
          role="tablist"
          aria-label={t.colorModesLabel}
          onKeyDown={onStepKeyDown}
        >
          {stepModes.map((id, index) => {
            const Icon = stepIcons[id];
            const selected = mode === id;
            return (
              <button
                key={id}
                ref={(element) => {
                  if (element) stepRefs.current.set(id, element);
                  else stepRefs.current.delete(id);
                }}
                type="button"
                role="tab"
                id={`color-step-tab-${id}`}
                aria-selected={selected}
                aria-controls={`color-step-panel-${id}`}
                tabIndex={selected || mode === 'brands' ? 0 : -1}
                onPointerEnter={() => {
                  if (id === 'reference') void loadImageExtractor();
                  if (id === 'correct') void loadCorrector();
                }}
                onFocus={() => {
                  if (id === 'reference') void loadImageExtractor();
                  if (id === 'correct') void loadCorrector();
                }}
                onClick={() =>
                  setMode(id, true, id === 'reference' ? refTab : undefined)
                }
              >
                <span className="color-step-num" aria-hidden="true">
                  {index + 1}
                </span>
                <Icon size={16} aria-hidden="true" />
                {stepLabels[id]}
                {id === 'inventory' && benchPaints.length > 0 && (
                  <span className="color-mode-count" aria-hidden="true">
                    {benchPaints.length}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <div className="color-dock-actions">
          <button
            type="button"
            className="color-bench-badge"
            aria-pressed={mode === 'brands'}
            onClick={() => setMode('brands')}
          >
            <Palette size={14} aria-hidden="true" />
            <span>{t.colorSearch.brandsLink}</span>
          </button>
          <button
            type="button"
            className="color-bench-badge"
            onClick={() => setMode('inventory')}
          >
            <SlidersHorizontal size={14} aria-hidden="true" />
            <span>
              {benchPaints.length > 0
                ? formatMessage(t.colorSearch.benchBadgeCount, {
                    count: benchPaints.length,
                  })
                : t.colorSearch.benchBadgeEmpty}
            </span>
          </button>
        </div>
      </div>

      <p className="muted color-step-hint">
        {t.colorSearch.whatYouHaveStepHint}
      </p>
      {storeError && (
        <p className="studio-alert" role="alert">
          {storeError}
        </p>
      )}
      {notice && (
        <p className="color-notice" role="status">
          {notice}
        </p>
      )}

      {opened.has('brands') && (
        <section aria-label={t.colorModes.brands} hidden={mode !== 'brands'}>
          <BrandCatalog
            paints={paints}
            brands={brands}
            owned={owned}
            status={status}
            retry={retry}
            onMix={onMix}
            onFindSimilar={findNearby}
          />
        </section>
      )}

      {opened.has('inventory') && (
        <div
          role="tabpanel"
          id="color-step-panel-inventory"
          aria-labelledby="color-step-tab-inventory"
          className="color-inventory-stack"
          hidden={mode !== 'inventory'}
        >
          <PaintInventory
            paints={paints}
            brands={brands}
            status={status}
            retry={retry}
            catalogLoading={catalogLoading}
            catalogError={Boolean(catalogError)}
            rejectedCount={rejectedCount}
            onRetryCatalog={retry}
            onMix={onMix}
            onFindSimilar={findNearby}
            onEquivalents={openEquivalents}
            onExtractImage={() => setMode('reference', true, 'photo')}
            onOpenColorPicker={() => setMode('reference', true, 'color')}
            onOpenBudget={onOpenBudget}
          />
        </div>
      )}

      {opened.has('reference') && (
        <div
          role="tabpanel"
          id="color-step-panel-reference"
          aria-labelledby="color-step-tab-reference"
          className="color-search-workbench reference-workbench"
          hidden={mode !== 'reference'}
        >
          <section className="tool-surface reference-input-panel">
            <div
              className="tool-modes reference-input-switch"
              role="tablist"
              aria-label={t.colorModes.reference}
              onKeyDown={onSubTabKeyDown}
            >
              {(
                [
                  ['photo', ImagePlus, t.colorModes.image],
                  ['color', Palette, t.colorModes.search],
                ] as const
              ).map(([id, Icon, label]) => (
                <button
                  key={id}
                  ref={(element) => {
                    if (element) subTabRefs.current.set(id, element);
                    else subTabRefs.current.delete(id);
                  }}
                  type="button"
                  role="tab"
                  id={`reference-tab-${id}`}
                  aria-selected={refTab === id}
                  aria-controls={`reference-panel-${id}`}
                  tabIndex={refTab === id ? 0 : -1}
                  onClick={() => setMode('reference', true, id)}
                >
                  <Icon size={15} aria-hidden="true" /> {label}
                </button>
              ))}
            </div>

            <div
              role="tabpanel"
              id="reference-panel-photo"
              aria-labelledby="reference-tab-photo"
              hidden={refTab !== 'photo'}
            >
              <Suspense
                fallback={
                  <div className="reference-loader">
                    <p role="status" className="muted">
                      {t.imageExtractor.extractorLoading}
                    </p>
                  </div>
                }
              >
                <ImageExtractor
                  stageOnly
                  paints={paints}
                  owned={EMPTY_OWNED}
                  incomingImage={incomingExtractorImage}
                  target={targetChosen ? target : null}
                  catalogLoading={catalogLoading}
                  catalogError={Boolean(catalogError)}
                  rejectedCount={rejectedCount}
                  onRetryCatalog={retry}
                  onOpenInventory={() => setMode('inventory')}
                  onLivePick={(hex) => {
                    if (hex) updateTarget(hex, undefined);
                    else {
                      setTargetChosen(false);
                      setPhotoReady(false);
                    }
                  }}
                  onNoTarget={() => {
                    setTargetChosen(false);
                    setPhotoReady(false);
                  }}
                  onReadyChange={handlePhotoReadyChange}
                  onPick={(hex) => updateTarget(hex, undefined)}
                  onMix={onMix}
                />
              </Suspense>
            </div>

            {refTab === 'color' && (
              <div
                role="tabpanel"
                id="reference-panel-color"
                aria-labelledby="reference-tab-color"
                className="reference-color-controls"
              >
                <div className="color-search-top">
                  <ColorField
                    label={t.colorSearch.targetLabel}
                    hex={target}
                    onChange={(hex) => updateTarget(hex, undefined)}
                  />
                  <div className="color-search-copy">
                    <h2>{t.colorSearch.heading}</h2>
                    {context && <p className="muted">{context}</p>}
                  </div>
                </div>
                <div className="color-search-actions">
                  <button
                    type="button"
                    className="tool-secondary"
                    onClick={resetSearch}
                  >
                    <RotateCcw size={15} aria-hidden="true" /> {t.common.reset}
                  </button>
                </div>
              </div>
            )}

            <div
              ref={filterGroup}
              className="color-filters-open"
              role="group"
              aria-label={t.colorSearch.brandLabel}
            >
              <FilterBar
                as="div"
                variant="inline"
                resetLabel={t.common.clearFilters}
                selects={[
                  {
                    label: t.colorSearch.brandLabel,
                    value: brand,
                    emptyLabel: t.colorSearch.allBrands,
                    options: brands,
                    onChange: (next) => {
                      setBrand(next);
                      setRange('');
                      setShowAll(true);
                    },
                  },
                  {
                    label: t.colorSearch.rangeLabel,
                    value: range,
                    emptyLabel: t.colorSearch.allRanges,
                    options: ranges,
                    onChange: (next) => {
                      setRange(next);
                      setShowAll(true);
                    },
                  },
                  {
                    label: t.brandCatalog.finishLabel,
                    value: finish,
                    emptyLabel: t.brandCatalog.allFinishes,
                    options: paintFinishOrder.map((value) => ({
                      value,
                      label: t.brandCatalog.finishes[value],
                    })),
                    onChange: (next) => {
                      setFinish(next);
                      setShowAll(true);
                    },
                  },
                ]}
                toggles={[
                  {
                    label: t.colorSearch.onlyOwned,
                    checked: ownedOnly,
                    onChange: (checked) => {
                      setOwnedOnly(checked);
                      setShowAll(true);
                    },
                  },
                  {
                    label: t.colorSearch.includeThree,
                    checked: advanced,
                    onChange: setAdvanced,
                  },
                ]}
                onReset={
                  activeChips.length
                    ? () => {
                        setBrand('');
                        setRange('');
                        setFinish('');
                        setAdvanced(false);
                        setOwnedOnly(false);
                        setShowAll(true);
                        filterGroup.current
                          ?.querySelector<HTMLSelectElement>('select')
                          ?.focus();
                      }
                    : undefined
                }
              />
            </div>
          </section>

          <div className="color-search-results reference-results-col">
            <p className="sr-only" aria-live="polite">
              {showPaths
                ? formatMessage(t.colorSearch.resultsAnnouncement, {
                    hex: deferredTarget.toUpperCase(),
                    count: catalogMatchCount,
                  })
                : ''}
            </p>

            {showPaths && (
              <section className="tool-surface reference-target-summary">
                {refTab === 'photo' ? (
                  <ColorField
                    label={t.imageExtractor.selectedPointLabel}
                    hex={target}
                    onChange={(hex) => updateTarget(hex, undefined)}
                  />
                ) : (
                  <div className="reference-target-summary-head">
                    <span
                      className="catalog-swatch"
                      style={{ background: target }}
                      aria-hidden="true"
                    />
                    <div>
                      <strong>{t.colorSearch.targetLabel}</strong>
                      <code>{target.toUpperCase()}</code>
                      {context && <small className="muted">{context}</small>}
                    </div>
                  </div>
                )}
                <div className="reference-target-shortcuts">
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() =>
                      void copyText(
                        target.toUpperCase(),
                        t.colorSearch.hexCopied,
                      )
                    }
                  >
                    <Copy size={14} aria-hidden="true" />{' '}
                    {t.colorSearch.copyHex}
                  </button>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() => void shareResult()}
                  >
                    <Share2 size={14} aria-hidden="true" />{' '}
                    {t.colorSearch.shareResult}
                  </button>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() => {
                      setLocalCorrectorRequest({
                        id: `local-${Date.now()}`,
                        origin: refTab === 'photo' ? 'image' : 'search',
                        hex: target,
                        targetHex: target,
                      });
                      setMode('correct');
                    }}
                  >
                    <Pipette size={14} aria-hidden="true" />{' '}
                    {t.imageExtractor.correctThisColor}
                  </button>
                  {onSendToAi && photoReady && (
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={() => {
                        const snap = photoSnapshotRef.current?.();
                        if (snap) onSendToAi(snap);
                      }}
                    >
                      <Sparkles size={14} aria-hidden="true" />{' '}
                      {t.imageExtractor.sendToAiBtn}
                    </button>
                  )}
                </div>
              </section>
            )}

            {activeChips.length > 0 && (
              <div
                className="reference-filter-chips"
                role="group"
                aria-label={t.colorSearch.activeFilters}
              >
                <span className="muted">{t.colorSearch.activeFilters}:</span>
                {activeChips.map((chip) => (
                  <button
                    key={chip.key}
                    type="button"
                    className="reference-filter-chip"
                    aria-label={formatMessage(t.colorSearch.removeFilter, {
                      label: chip.label,
                    })}
                    onClick={chip.clear}
                  >
                    {chip.label} <X size={12} aria-hidden="true" />
                  </button>
                ))}
              </div>
            )}

            {showPaths && benchPaints.length === 0 && !pathChoice && (
              <section className="tool-surface reference-question">
                <h2>{t.colorSearch.questionTitle}</h2>
                <p className="muted">{t.colorSearch.questionHint}</p>
                <div className="reference-question-actions">
                  <button
                    type="button"
                    className="tool-primary tool-compact"
                    onClick={() => setMode('inventory')}
                  >
                    {t.colorSearch.questionListOwned}
                  </button>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() => {
                      setPathChoice('nearby');
                      buySectionRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'nearest',
                      });
                    }}
                  >
                    {t.colorSearch.questionOnlyNearby}
                  </button>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() => {
                      setPathChoice('buy');
                      buySectionRef.current?.scrollIntoView({
                        behavior: 'smooth',
                        block: 'nearest',
                      });
                    }}
                  >
                    <Bookmark size={14} aria-hidden="true" />{' '}
                    {t.colorSearch.questionWantBuy}
                  </button>
                </div>
              </section>
            )}

            <section className="tool-surface reference-owned-card">
              <div className="studio-card-head">
                <h2>{t.imageExtractor.ownedSectionTitle}</h2>
                <span className="studio-tag-pill is-sky">
                  {benchPaints.length}{' '}
                  {benchPaints.length === 1
                    ? t.common.paintSingular
                    : t.common.paintsPlural}
                </span>
              </div>

              {owned.size > 0 && !paints.length ? (
                <CatalogStatus status={status} retry={retry} />
              ) : benchPaints.length === 0 ? (
                <div className="reference-owned-empty">
                  <p className="muted">{t.imageExtractor.ownedEmptyHint}</p>
                  <button
                    type="button"
                    className="tool-primary tool-compact"
                    onClick={() => setMode('inventory')}
                  >
                    {t.imageExtractor.listOwnedBtn}
                  </button>
                </div>
              ) : !showPaths ? (
                <div className="reference-owned-empty">
                  <div className="inventory-swatch-preview" aria-hidden="true">
                    {benchPaints.slice(0, 14).map((paint) => (
                      <span
                        key={paintIdentity(paint)}
                        style={{ background: paint.hex }}
                        title={`${paint.name} (${paint.brand})`}
                      />
                    ))}
                  </div>
                  <p className="muted">
                    {formatMessage(t.inventory.readyWithStock, {
                      count: benchPaints.length,
                    })}
                  </p>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() => setMode('inventory')}
                  >
                    <SlidersHorizontal size={14} aria-hidden="true" />{' '}
                    {t.imageExtractor.listOwnedBtn}
                  </button>
                </div>
              ) : (
                <>
                  <h3>{t.colorSearch.pathOwnedTitle}</h3>
                  <p className="muted reference-path-hint">
                    {t.colorSearch.pathOwnedHint}
                  </p>
                  <ul className="image-match-list">
                    {ownedDirectMatches.map(({ paint, distance }) => (
                      <li key={`owned-${paintIdentity(paint)}`}>
                        <button
                          type="button"
                          className="image-match-main"
                          aria-label={formatMessage(
                            t.colorSearch.paintDetailLabel,
                            { name: paint.name },
                          )}
                          onClick={() => openDetail(paint, distance)}
                        >
                          <span
                            className="image-match-swatches"
                            aria-hidden="true"
                          >
                            <span style={{ background: deferredTarget }} />
                            <span style={{ background: paint.hex }} />
                          </span>
                          <span className="image-match-meta">
                            <strong title={paint.name}>{paint.name}</strong>
                            <small title={formatPaintMeta(paint)}>
                              {formatPaintMeta(paint)} ·{' '}
                              <code>{paint.hex.toUpperCase()}</code> ·{' '}
                              {paintFinishLabel(t, paint)}
                            </small>
                            <small className="image-match-badge">
                              {closenessText(t, distance)} ·{' '}
                              {formatMessage(t.colorSearch.distanceLabel, {
                                distance: formatDistance(distance),
                              })}{' '}
                              · {t.imageExtractor.inStockBadge}
                            </small>
                          </span>
                        </button>
                        <div className="image-match-actions">
                          <button
                            type="button"
                            className="tool-secondary image-match-btn"
                            onClick={() =>
                              onMix(
                                [toRecipePaint(paint, 1)],
                                makeOrigin(
                                  t,
                                  target,
                                  'owned',
                                  distance,
                                  confidenceFromDistance(distance),
                                ),
                              )
                            }
                          >
                            {t.imageExtractor.openMixBtn}{' '}
                            <ArrowUpRight size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  <h3>{t.colorSearch.pathMixTitle}</h3>
                  <p className="muted reference-path-hint">
                    {t.colorSearch.pathMixHint}
                  </p>
                  {benchPaints.length === 1 ? (
                    <p className="muted image-owned-note">
                      {t.imageExtractor.ownedMixNeedTwo}
                    </p>
                  ) : (
                    <div className="image-owned-recipe-box">
                      {ownedMixing && (
                        <StudioLoader
                          label={t.imageExtractor.ownedMixCalculating}
                        />
                      )}
                      {!ownedMixing && ownedMixFailed && (
                        <p role="alert">
                          {t.colorSearch.mixFailed}{' '}
                          <button
                            type="button"
                            className="tool-secondary tool-compact"
                            onClick={retryOwnedMix}
                          >
                            {t.common.retry}
                          </button>
                        </p>
                      )}
                      {!ownedMixing &&
                        !ownedMixFailed &&
                        ownedRecipes.length > 0 && (
                          <ul className="reference-recipe-list">
                            {ownedRecipes.slice(0, 3).map((recipe) => (
                              <RecipeCard
                                key={`${recipe.hex}-${recipe.ingredients
                                  .map((item) => paintIdentity(item.paint))
                                  .join('|')}`}
                                recipe={recipe}
                                target={deferredTarget}
                                onTest={(entry) => startTest(entry, 'mix')}
                                onOpenMixer={(entry) =>
                                  openRecipeInMixer(entry, 'mix')
                                }
                              />
                            ))}
                          </ul>
                        )}
                      {!ownedMixing &&
                        !ownedMixFailed &&
                        !ownedRecipes.length && (
                          <p className="muted image-owned-note">
                            {t.colorSearch.mixNoneOwned}
                          </p>
                        )}
                    </div>
                  )}
                </>
              )}
            </section>

            {needsUnlock && (
              <section className="tool-surface reference-unlock-card">
                <h2>{t.colorSearch.pathUnlockTitle}</h2>
                <p className="muted reference-path-hint">
                  {t.colorSearch.pathUnlockHint}
                </p>
                {unlocking && (
                  <StudioLoader label={t.colorSearch.unlockLoading} />
                )}
                {!unlocking && unlockFailed && (
                  <p role="alert">
                    {t.colorSearch.unlockFailed}{' '}
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={retryUnlock}
                    >
                      {t.common.retry}
                    </button>
                  </p>
                )}
                {!unlocking && !unlockFailed && unlock === null && (
                  <p className="muted" role="status">
                    {t.colorSearch.unlockNone}
                  </p>
                )}
                {!unlocking && unlock && (
                  <div className="reference-unlock-body">
                    <button
                      type="button"
                      className="image-match-main"
                      aria-label={formatMessage(
                        t.colorSearch.paintDetailLabel,
                        { name: unlock.paint.name },
                      )}
                      onClick={() => openDetail(unlock.paint, unlock.distance)}
                    >
                      <span className="image-match-swatches" aria-hidden="true">
                        <span style={{ background: deferredTarget }} />
                        <span style={{ background: unlock.paint.hex }} />
                      </span>
                      <span className="image-match-meta">
                        <strong>{unlock.paint.name}</strong>
                        <small>
                          {formatPaintMeta(unlock.paint)} ·{' '}
                          <code>{unlock.paint.hex.toUpperCase()}</code> ·{' '}
                          {paintFinishLabel(t, unlock.paint)}
                        </small>
                        {unlock.distance !== undefined && (
                          <small className="image-match-badge">
                            {formatMessage(t.colorSearch.unlockResultDistance, {
                              distance: formatDistance(unlock.distance),
                            })}
                            {unlock.improvement !== undefined &&
                            unlock.improvement > 0
                              ? ` · ${formatMessage(
                                  t.colorSearch.unlockImprovement,
                                  {
                                    distance: formatDistance(
                                      unlock.improvement,
                                    ),
                                  },
                                )}`
                              : ''}
                          </small>
                        )}
                      </span>
                    </button>
                    {unlock.recipe && (
                      <ul className="reference-recipe-list">
                        <RecipeCard
                          recipe={unlock.recipe}
                          target={deferredTarget}
                          onTest={(entry) => startTest(entry, 'unlock')}
                          onOpenMixer={(entry) =>
                            openRecipeInMixer(entry, 'unlock')
                          }
                        />
                      </ul>
                    )}
                    <div className="color-result-tools">
                      <button
                        type="button"
                        className={`paint-square-action${
                          wishlist.has(paintKey(unlock.paint))
                            ? ' is-wanted'
                            : ''
                        }`}
                        aria-pressed={wishlist.has(paintKey(unlock.paint))}
                        onClick={() =>
                          toggleWanted(
                            unlock.paint,
                            !wishlist.has(paintKey(unlock.paint)),
                          )
                        }
                      >
                        <Bookmark size={12} aria-hidden="true" />
                        {wishlist.has(paintKey(unlock.paint))
                          ? t.colorSearch.inBuyListLabel
                          : t.colorSearch.wantBuyLabel}
                      </button>
                      <button
                        type="button"
                        className="paint-square-action"
                        onClick={() => openEquivalents(unlock.paint)}
                      >
                        <ArrowLeftRight size={12} aria-hidden="true" />
                        {t.brandCatalog.equivalentsShort}
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {showPaths && (
              <section
                ref={buySectionRef}
                className={`tool-surface color-catalog-results${
                  pathChoice === 'buy' ? ' is-highlighted' : ''
                }`}
              >
                <div className="color-results-head">
                  <div className="color-results-title">
                    <h2 id="color-search-results" tabIndex={-1}>
                      {t.colorSearch.pathBuyTitle}
                    </h2>
                    {catalogMatchCount > 0 && (
                      <small className="color-results-count">
                        {showAll && !brand
                          ? `${t.colorSearch.buyCountHonest} · `
                          : ''}
                        {`${catalogMatchCount} ${
                          catalogMatchCount === 1
                            ? t.common.paintSingular
                            : t.common.paintsPlural
                        } · ${catalogGroups.length} ${
                          catalogGroups.length === 1
                            ? t.colorSearch.catalogSingular
                            : t.colorSearch.catalogsPlural
                        }`}
                      </small>
                    )}
                  </div>
                  <div className="reference-catalog-toggles">
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      aria-expanded={showMixes}
                      onClick={() => setShowMixes((visible) => !visible)}
                    >
                      <Search size={14} aria-hidden="true" />{' '}
                      {showMixes
                        ? t.colorSearch.hideMixes
                        : t.colorSearch.showMixes}
                    </button>
                    {catalogMatchCount > 0 && (
                      <button
                        type="button"
                        className="tool-secondary tool-compact color-more-btn"
                        onClick={() => setShowAll((current) => !current)}
                      >
                        {showAll
                          ? t.colorSearch.showOnlyClosest
                          : t.colorSearch.showMorePaints}
                      </button>
                    )}
                  </div>
                </div>
                <p className="muted reference-path-hint">
                  {t.colorSearch.pathBuyHint} {t.colorSearch.wishlistNote}
                </p>

                <CatalogStatus status={status} retry={retry} />

                {paints.length > 0 && catalogMatchCount === 0 && (
                  <div className="inventory-empty-box">
                    <p>
                      {ownedOnly && !owned.size
                        ? t.colorSearch.emptyCatalogOwnedOnly
                        : t.colorSearch.emptyCatalog}
                    </p>
                    {ownedOnly && !owned.size && (
                      <button
                        type="button"
                        className="tool-secondary tool-compact"
                        onClick={() => setMode('inventory')}
                      >
                        <SlidersHorizontal size={15} aria-hidden="true" />{' '}
                        {t.colorSearch.goToInventory}
                      </button>
                    )}
                  </div>
                )}

                {catalogMatchCount > 0 && (
                  <div
                    className={
                      catalogGroups.length === 1
                        ? 'color-catalog-groups is-single'
                        : 'color-catalog-groups'
                    }
                  >
                    {catalogGroups.map(([catalogBrand, items]) => (
                      <section
                        className="color-catalog-group"
                        key={catalogBrand}
                        aria-label={catalogBrand}
                      >
                        <div className="color-catalog-group-head">
                          <h3>{catalogBrand}</h3>
                          <span>
                            {items.length}{' '}
                            {items.length === 1
                              ? t.common.paintSingular
                              : t.common.paintsPlural}
                          </span>
                        </div>
                        <ul
                          className={
                            catalogGroups.length === 1
                              ? 'color-catalog-list is-single-columns'
                              : 'color-catalog-list'
                          }
                        >
                          {items.map(({ paint, distance }) => (
                            <CatalogPaintRow
                              key={paintIdentity(paint)}
                              paint={paint}
                              distance={distance}
                              isOwned={owned.has(paintKey(paint))}
                              isWanted={wishlist.has(paintKey(paint))}
                              onDetail={openDetail}
                              onToggleOwned={toggleOwned}
                              onToggleWanted={toggleWanted}
                              onEquivalents={openEquivalents}
                            />
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                )}
              </section>
            )}

            {showPaths && showMixes && (
              <section className="tool-surface color-mixes-card">
                <div className="color-mixes-bar">
                  <div>
                    <h2>{t.colorSearch.mixesTitle}</h2>
                    <p className="muted">{t.colorSearch.mixesDesc}</p>
                  </div>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    aria-expanded={showMixes}
                    onClick={() => setShowMixes(false)}
                  >
                    {t.colorSearch.hideMixes}
                  </button>
                </div>
                <details className="studio-disclosure" open={chosen.length > 0}>
                  <summary>{t.colorSearch.chosenTitle}</summary>
                  <ul className="reference-chosen-list">
                    {chosen.map((paint) => (
                      <li key={paintIdentity(paint)}>
                        <span
                          className="catalog-swatch"
                          style={{ background: paint.hex }}
                          aria-hidden="true"
                        />
                        {paint.name} · {paint.brand} ·{' '}
                        {paintFinishLabel(t, paint)}
                        <button
                          type="button"
                          className="tool-secondary tool-compact"
                          aria-label={formatMessage(
                            t.colorSearch.chosenRemove,
                            { name: paint.name },
                          )}
                          onClick={() => {
                            setChosen((current) =>
                              current.filter(
                                (item) =>
                                  paintIdentity(item) !== paintIdentity(paint),
                              ),
                            );
                            setMixMessage('');
                          }}
                        >
                          {t.colorSearch.chosenRemoveShort}
                        </button>
                      </li>
                    ))}
                  </ul>
                  {chosen.length < 4 ? (
                    <CatalogPicker
                      selected={{
                        name: t.colorSearch.chosenSelect,
                        hex: '#808080',
                        brand: '',
                      }}
                      action={t.colorSearch.chosenAdd}
                      onSelect={(paint) => {
                        if (
                          chosen.some(
                            (item) =>
                              paintIdentity(item) === paintIdentity(paint),
                          )
                        ) {
                          setMixMessage(t.colorSearch.chosenDuplicate);
                          return;
                        }
                        setChosen((current) =>
                          current.length >= 4 ? current : [...current, paint],
                        );
                        setMixMessage('');
                      }}
                    />
                  ) : (
                    <p className="muted" role="status">
                      {t.colorSearch.chosenMax}
                    </p>
                  )}
                  {mixMessage && <p role="status">{mixMessage}</p>}
                </details>
                {mixing && (
                  <StudioLoader label={t.colorSearch.calculatingMixes} />
                )}
                {!mixing && mixFailed && (
                  <p role="alert">
                    {t.colorSearch.mixFailed}{' '}
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={retryMixes}
                    >
                      {t.common.retry}
                    </button>
                  </p>
                )}
                {!mixing && !mixFailed && !recipes.length && (
                  <p role="status">
                    {chosen.length === 1
                      ? t.colorSearch.chosenNeedOneMore
                      : t.colorSearch.mixesNone}
                  </p>
                )}
                {!mixing && !mixFailed && recipes.length > 0 && (
                  <ul ref={mixesListRef} className="reference-recipe-list">
                    {recipes.map((recipe) => (
                      <RecipeCard
                        key={`${recipe.hex}-${recipe.ingredients
                          .map((item) => paintIdentity(item.paint))
                          .join('|')}`}
                        recipe={recipe}
                        target={deferredTarget}
                        onTest={(entry) => startTest(entry, 'catalogMix')}
                        onOpenMixer={(entry) =>
                          openRecipeInMixer(entry, 'catalogMix')
                        }
                      />
                    ))}
                  </ul>
                )}
              </section>
            )}

            {test && (
              <section
                ref={testSectionRef}
                className="tool-surface reference-dry-test"
                aria-label={t.colorSearch.dryTestTitle}
              >
                <div className="studio-card-head">
                  <h2 tabIndex={-1}>{t.colorSearch.dryTestTitle}</h2>
                  <span
                    className={`studio-tag-pill${
                      test.confidence === 'far' ? ' is-warning' : ' is-sky'
                    }`}
                  >
                    {confidenceText(t, test.confidence)} ·{' '}
                    {formatMessage(t.colorSearch.distanceLabel, {
                      distance: formatDistance(test.distance),
                    })}
                  </span>
                </div>
                <p className="muted">{t.colorSearch.dryTestHint}</p>
                <div className="image-match-swatches" aria-hidden="true">
                  <span style={{ background: test.adjustedTarget ?? target }} />
                  <span style={{ background: test.hex }} />
                </div>
                <p>
                  {formatMessage(t.colorSearch.targetHex, {
                    hex: target.toUpperCase(),
                  })}{' '}
                  ·{' '}
                  {formatMessage(t.colorSearch.predictedHex, {
                    hex: test.hex.toUpperCase(),
                  })}
                  {test.adjustedTarget &&
                    ` · ${formatMessage(t.colorSearch.feedbackAdjustedTarget, {
                      hex: test.adjustedTarget.toUpperCase(),
                    })}`}
                </p>

                <div
                  className="reference-test-scale"
                  role="group"
                  aria-label={t.colorSearch.dryTestScale}
                >
                  <span>{t.colorSearch.dryTestScale}:</span>
                  {[0.5, 1, 2, 3].map((factor) => (
                    <button
                      key={factor}
                      type="button"
                      className="tool-secondary tool-compact"
                      aria-pressed={test.scale === factor}
                      onClick={() =>
                        setTest((current) =>
                          current ? { ...current, scale: factor } : current,
                        )
                      }
                    >
                      {factor}×
                    </button>
                  ))}
                  <span className="muted">
                    {formatMessage(t.colorSearch.partsLabel, {
                      parts: simplifiedParts(
                        test.ingredients.map((item) => item.drops),
                      ).join(':'),
                    })}
                  </span>
                </div>

                <ul className="reference-recipe-ingredients">
                  {test.ingredients.map(({ paint, drops }) => {
                    const scaled = scaleDrops(drops, test.scale);
                    return (
                      <li key={paintIdentity(paint)}>
                        <span
                          className="catalog-swatch"
                          style={{ background: paint.hex }}
                          aria-hidden="true"
                        />
                        <strong>
                          {scaled}{' '}
                          {scaled === 1
                            ? t.common.dropSingular
                            : t.common.dropsPlural}
                        </strong>
                        <span>
                          {paint.brand === 'Personalizada'
                            ? t.colorSearch.sessionCustomBrand
                            : paint.brand}{' '}
                          {paint.name} · {paintFinishLabel(t, paint)}
                        </span>
                      </li>
                    );
                  })}
                </ul>

                <div className="reference-test-context">
                  <label>
                    <span>{t.colorSearch.dryTestPrimer}</span>
                    <select
                      value={test.primer}
                      onChange={(event) =>
                        setTest((current) =>
                          current
                            ? { ...current, primer: event.target.value }
                            : current,
                        )
                      }
                    >
                      <option value="none">{t.colorSearch.primerNone}</option>
                      <option value="light">{t.colorSearch.primerLight}</option>
                      <option value="gray">{t.colorSearch.primerGray}</option>
                      <option value="dark">{t.colorSearch.primerDark}</option>
                    </select>
                  </label>
                  <label>
                    <span>{t.colorSearch.dryTestDilution}</span>
                    <select
                      value={test.dilution}
                      onChange={(event) =>
                        setTest((current) =>
                          current
                            ? { ...current, dilution: event.target.value }
                            : current,
                        )
                      }
                    >
                      <option value="none">{t.colorSearch.dilutionNone}</option>
                      <option value="light">
                        {t.colorSearch.dilutionLight}
                      </option>
                      <option value="heavy">
                        {t.colorSearch.dilutionHeavy}
                      </option>
                    </select>
                  </label>
                </div>
                <p className="muted">{t.colorSearch.dryTestContextNote}</p>

                <h3>{t.colorSearch.feedbackTitle}</h3>
                {test.feedback.length > 0 && (
                  <p className="muted" role="status">
                    {formatMessage(t.colorSearch.feedbackHistory, {
                      list: test.feedback
                        .map((entry) => feedbackText(t, entry))
                        .join(' · '),
                    })}
                  </p>
                )}
                <div className="reference-feedback-actions">
                  {(
                    [
                      'lighter',
                      'darker',
                      'moreVivid',
                      'lessSaturated',
                      'warmer',
                      'cooler',
                    ] as DryTestFeedback[]
                  ).map((feedback) => (
                    <button
                      key={feedback}
                      type="button"
                      className="tool-secondary tool-compact"
                      disabled={feedbackLoading}
                      onClick={() =>
                        setPendingFeedback({
                          feedback,
                          request: {
                            type: 'feedback',
                            target: test.adjustedTarget ?? target,
                            paints: test.ingredients.map((item) => item.paint),
                            feedback,
                          },
                        })
                      }
                    >
                      {feedbackText(t, feedback)}
                    </button>
                  ))}
                </div>
                {feedbackLoading && (
                  <StudioLoader label={t.colorSearch.feedbackLoading} />
                )}
                {pendingFeedback && feedbackFailed && (
                  <p role="alert">
                    {t.colorSearch.feedbackFailed}{' '}
                    <button
                      type="button"
                      className="tool-secondary tool-compact"
                      onClick={() => setPendingFeedback(undefined)}
                    >
                      {t.common.close}
                    </button>
                  </p>
                )}

                <div className="color-result-tools">
                  <button
                    type="button"
                    className="tool-primary tool-compact"
                    onClick={() =>
                      onMix(
                        test.ingredients.map(({ paint, drops }) =>
                          toRecipePaint(paint, scaleDrops(drops, test.scale)),
                        ),
                        makeOrigin(
                          t,
                          target,
                          test.feedback.length ? 'feedback' : test.path,
                          test.distance,
                          test.confidence,
                          test.feedback,
                        ),
                      )
                    }
                  >
                    {t.colorSearch.dryTestOpenMixerSave}{' '}
                    <ArrowUpRight size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() =>
                      void copyText(
                        [
                          formatMessage(t.colorSearch.targetHex, {
                            hex: target.toUpperCase(),
                          }),
                          ...test.ingredients.map(
                            ({ paint, drops }) =>
                              `${scaleDrops(drops, test.scale)} ${paint.brand} ${paint.name} ${paint.hex.toUpperCase()}`,
                          ),
                        ].join('\n'),
                        t.colorSearch.recipeCopied,
                      )
                    }
                  >
                    <Copy size={14} aria-hidden="true" />{' '}
                    {t.colorSearch.dryTestCopyRecipe}
                  </button>
                  <button
                    type="button"
                    className="tool-secondary tool-compact"
                    onClick={() => setTest(undefined)}
                  >
                    {t.colorSearch.dryTestClose}
                  </button>
                </div>
              </section>
            )}

            <p className="muted">{t.colorSearch.approxNote}</p>
          </div>
        </div>
      )}

      {opened.has('correct') && (
        <div
          role="tabpanel"
          id="color-step-panel-correct"
          aria-labelledby="color-step-tab-correct"
          hidden={mode !== 'correct'}
        >
          <Suspense
            fallback={
              <section className="tool-surface">
                <p role="status" className="muted">
                  {t.imageExtractor.correctorLoading}
                </p>
              </section>
            }
          >
            <Corrector
              request={
                localCorrectorRequest ??
                (request?.drops === undefined
                  ? undefined
                  : {
                      id: `external-${request.hex}-${request.drops}-${request.paints?.length ?? 0}`,
                      origin: 'mixer',
                      ...request,
                    })
              }
              onRequestConsumed={(id) => {
                if (localCorrectorRequest?.id === id) {
                  setLocalCorrectorRequest(undefined);
                }
              }}
              onMix={onMix}
            />
          </Suspense>
        </div>
      )}

      <PaintDetailDialog
        dialogRef={detailDialog}
        paint={detail?.paint}
        target={target}
        distance={detail?.distance}
        inSession={
          detail ? sessionOwned.has(paintKey(detail.paint)) : false
        }
        onClose={() => setDetail(undefined)}
        onMix={(mixPaints) =>
          onMix(
            mixPaints,
            makeOrigin(
              t,
              target,
              'buy',
              detail?.distance ?? 0,
              confidenceFromDistance(detail?.distance ?? 0),
            ),
          )
        }
        onFindSimilar={findNearby}
        onEquivalents={openEquivalents}
        onUseSession={toggleSessionPaint}
        onError={setStoreError}
      />
      <EquivalentsDialog
        dialogRef={equivDialog}
        paint={equivPaint}
        paints={paints}
        onClose={() => setEquivPaint(undefined)}
        onMix={(mixPaints) => onMix(mixPaints)}
        onFindSimilar={findNearby}
        onError={setStoreError}
      />
    </div>
  );
}
