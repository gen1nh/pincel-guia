import {
  navigateStudio,
  onStudioBack,
  readStudioHistory,
  readStudioPath,
  updateStudioHistory,
} from '../infrastructure/studio-navigation';
import {
  readMixDraft,
  writeMixDraft,
  type MixOrigin,
} from '../infrastructure/mix-draft-store';
import type { PrimerSetup } from '../domain/color/primer';
import { ConfirmDialog } from '../ui/studio-dialog';
import { StudioNoticeProvider } from '../ui/studio-notice';
import { AnimatedIcon } from '../ui/animated-icon';
import {
  type MouseEvent,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import {
  ArrowUpRight,
  BookOpen,
  Home,
  Palette,
  ReceiptText,
  Search,
} from 'lucide-react';
import { MotionConfig, motion } from 'motion/react';
import type { Preparation } from '../domain/color/dilution';
import type { RecipePaint } from '../domain/color/saved-recipe';
import type { PieceSize } from '../domain/color/paint-usage';
import './workspace.css';
import { publicPages } from './public-pages';
import { applyPageMetadata } from '../infrastructure/page-metadata';
import { StudioShortcuts, type LabTool } from './studio-shortcuts';
import { StudioHome } from './studio-home';
import { StudioLoader } from '../ui/studio-loader';
import { PageBackButton } from '../ui/page-back';
import { StudioErrorBoundary } from '../ui/error-boundary';
import { lazyWithRetry } from '../ui/lazy-retry';
import { StudioHeading } from '../ui/studio-heading';
import { AccessibilityPanel } from '../ui/accessibility-panel';
import { StudioAmbientBg } from '../ui/studio-ambient-bg';
import {
  StudioPreferencesProvider,
  useStudioPreferences,
} from '../infrastructure/studio-preferences';
import { languageOptions } from '../domain/i18n';
import { moduleGuides } from '../domain/module-guides';
import { decodeMixShareParam } from '../domain/color/share-link';
import {
  buscarTintaPath,
  canonicalPathFor,
  celModelIds,
  colorSubRoutes,
  noIndexPaths,
  ogImageForPath,
  studioPages,
} from './route-inventory';

type Page =
  | 'home'
  | 'laboratory'
  | 'academy'
  | 'search'
  | 'not-found'
  | Exclude<LabTool, 'inventory' | 'wishlist' | 'backup'>;
const loaders: Partial<Record<Page, () => Promise<unknown>>> = {
  academy: () => import('../features/academy/academy'),
  atelier: () => import('../features/paint-mixer/recipe-library'),
  lab: () => import('../features/paint-mixer/mixer'),
  colors: () => import('../features/color-tools/color-tools'),
  ai: () => import('../features/ai-styles/ai-styles'),
  cel: () => import('../features/cel-shading/cel-shading'),
  search: () => import('../features/academy/academy-search'),
  costs: () => import('../features/material-costs/material-costs'),
};
const preloadPage = (target: Page) => {
  void loaders[target]?.().catch(() => {});
};
const Academy = lazyWithRetry(() =>
  import('../features/academy/academy').then(({ Academy }) => ({
    default: Academy,
  })),
);
const RecipeLibrary = lazyWithRetry(() =>
  import('../features/paint-mixer/recipe-library').then(
    ({ RecipeLibrary }) => ({ default: RecipeLibrary }),
  ),
);
const Mixer = lazyWithRetry(() =>
  import('../features/paint-mixer/mixer').then(({ Mixer }) => ({
    default: Mixer,
  })),
);
const ColorTools = lazyWithRetry(() =>
  import('../features/color-tools/color-tools').then(({ ColorTools }) => ({
    default: ColorTools,
  })),
);
const AiStyles = lazyWithRetry(() =>
  import('../features/ai-styles/ai-styles').then(({ AiStyles }) => ({
    default: AiStyles,
  })),
);
const CelShading = lazyWithRetry(() =>
  import('../features/cel-shading/cel-shading').then(({ CelShading }) => ({
    default: CelShading,
  })),
);
const AcademySearch = lazyWithRetry(() =>
  import('../features/academy/academy-search').then(({ AcademySearch }) => ({
    default: AcademySearch,
  })),
);
const MaterialCosts = lazyWithRetry(() =>
  import('../features/material-costs/material-costs').then(
    ({ MaterialCosts }) => ({ default: MaterialCosts }),
  ),
);
const pages: Record<Page, string> = studioPages;
const routeHref = (target: Page) => '/' + pages[target];
const footerDestinations = [
  { page: 'home' },
  { page: 'academy' },
  { page: 'laboratory' },
  { page: 'costs' },
  { page: 'search' },
  { page: 'atelier' },
] as const;

function readSharedMixFromSearch() {
  try {
    const query = window.location.search;
    if (!query) return undefined;
    const raw = new URLSearchParams(query).get('m');
    return raw ? decodeMixShareParam(raw) : undefined;
  } catch {
    return undefined;
  }
}
const communityLinks = [
  {
    label: 'Instagram (@gen1nh)',
    href: 'https://www.instagram.com/gen1nh/',
  },
  {
    label: 'GitHub (@gen1nh)',
    href: 'https://github.com/gen1nh',
  },
] as const;
const colorSubRouteSet = new Set(colorSubRoutes);
const celModelIdSet = new Set(celModelIds);

function readPage(): Page {
  const path = readStudioPath().split('?')[0]!.replace(/\/+$/, '');
  const [segment, nested, third, extra] = path.split('/');
  if (segment === 'encontrar-cores') {
    if (nested === undefined) return 'colors';
    return !third && colorSubRouteSet.has(nested) ? 'colors' : 'not-found';
  }
  if (segment === 'cel-shading') {
    if (nested === undefined) return 'cel';
    if (nested === '3d' && !extra && (!third || celModelIdSet.has(third)))
      return 'cel';
    return 'not-found';
  }
  if (nested !== undefined && segment !== 'academia') return 'not-found';
  if (segment === 'custos-de-materiais') return 'costs';
  return (
    (Object.keys(pages) as Page[]).find((page) => pages[page] === segment) ??
    'not-found'
  );
}
export function App() {
  return (
    <StudioPreferencesProvider>
      <StudioApp />
    </StudioPreferencesProvider>
  );
}

function StudioApp() {
  const { prefs, t, updatePrefs } = useStudioPreferences();
  const [page, setPage] = useState(readPage);
  const [barHidden, setBarHidden] = useState(false);
  const pageRef = useRef(page);
  useEffect(() => {
    pageRef.current = page;
  }, [page]);
  useEffect(() => {
    function syncMetadata() {
      const path = '/' + readStudioPath().split('?')[0]!.replace(/\/+$/, '');
      const canonical = canonicalPathFor(path);
      const isValidCel3d =
        path.startsWith('/cel-shading/3d/') &&
        celModelIdSet.has(path.slice('/cel-shading/3d/'.length));
      const entry =
        publicPages[canonical as keyof typeof publicPages] ??
        (isValidCel3d ? publicPages['/cel-shading/3d'] : undefined);
      if (!entry && path.startsWith('/academia/')) return;
      const ogImage = ogImageForPath(canonical);
      applyPageMetadata(
        entry?.title ?? 'Página indisponível | Pincel Guia',
        entry?.description,
        entry ? canonical : undefined,
        ogImage,
        noIndexPaths.has(path) || !entry,
      );
    }
    syncMetadata();
    window.addEventListener('popstate', syncMetadata);
    window.addEventListener('hashchange', syncMetadata);
    window.addEventListener('studio-navigate', syncMetadata);
    return () => {
      window.removeEventListener('popstate', syncMetadata);
      window.removeEventListener('hashchange', syncMetadata);
      window.removeEventListener('studio-navigate', syncMetadata);
    };
  }, []);
  const [visited, setVisited] = useState(() => new Set([page]));
  const [sharedInitialMix] = useState(readSharedMixFromSearch);
  const [useSharedInitial, setUseSharedInitial] = useState(() =>
    Boolean(sharedInitialMix),
  );
  const [primerRequest, setPrimerRequest] = useState(0);
  const [initialPiece, setInitialPiece] = useState<PieceSize | undefined>();
  const [initialPrimer, setInitialPrimer] = useState<PrimerSetup | undefined>(
    () => sharedInitialMix?.primer,
  );
  const [initialPaints, setInitialPaints] = useState<RecipePaint[] | undefined>(
      () => sharedInitialMix?.paints,
    ),
    [initialPreparation, setInitialPreparation] = useState<
      Preparation | undefined
    >(() => sharedInitialMix?.preparation),
    [initialThinner, setInitialThinner] = useState(
      () => sharedInitialMix?.thinner ?? 0,
    ),
    [initialOrigin, setInitialOrigin] = useState<MixOrigin | undefined>(() =>
      sharedInitialMix
        ? {
            source: 'share',
            path: 'shared',
            targetHex: sharedInitialMix.hex,
          }
        : undefined,
    ),
    [mixVersion, setMixVersion] = useState(0);
  const [draft, setDraft] = useState(readMixDraft);
  const [aiIncomingImage, setAiIncomingImage] = useState<{
    id: number;
    dataUrl: string;
    fileName: string;
  }>();
  const [extractorIncomingImage, setExtractorIncomingImage] = useState<{
    id: number;
    dataUrl: string;
    fileName: string;
  }>();
  const [celIncomingContext, setCelIncomingContext] = useState<{
    id: number;
    hex: string;
    name?: string;
  }>();
  const [celIncomingModel, setCelIncomingModel] = useState<{
    name: string;
    ext: 'stl' | 'glb' | 'vrm';
    buffer: ArrayBuffer;
  }>();
  const [budgetIncomingMesh, setBudgetIncomingMesh] = useState<{
    id: number;
    name: string;
    ext: 'stl' | '3mf';
    buffer: ArrayBuffer;
  }>();
  const [colorRequest, setColorRequest] = useState<{
    hex: string;
    automatic: boolean;
    context?: string;
    drops?: number;
    paints?: RecipePaint[];
  }>();
  const inLabTool =
    page === 'lab' ||
    page === 'colors' ||
    page === 'ai' ||
    page === 'cel' ||
    page === 'atelier';
  const mixDirty = useRef(Boolean(draft));
  const onMixDirty = useCallback((dirty: boolean) => {
    mixDirty.current = dirty;
  }, []);
  const [pendingMix, setPendingMix] = useState<(() => void) | null>(null);
  const main = useRef<HTMLElement>(null);
  const focusHeading = useRef(false);
  useEffect(() => {
    const restore = () => {
      setPendingMix(null);
      setBarHidden(false);
      const next = readPage();
      if (next !== pageRef.current) focusHeading.current = true;
      setVisited((current) => new Set([...current, next]));
      setPage(next);
    };
    return onStudioBack(restore);
  }, []);
  useLayoutEffect(() => {
    if (!focusHeading.current) return;
    const container = main.current;
    if (!container) return;
    function focusDestination() {
      const heading = Array.from(container!.querySelectorAll('h1')).find(
        (item) => !item.closest('[hidden]') && item.getClientRects().length,
      );
      if (!heading) return false;
      focusHeading.current = false;
      const id = readStudioHistory().returnFocus;
      const trigger =
        typeof id === 'string' ? document.getElementById(id) : null;
      if (trigger?.getClientRects().length) trigger.focus();
      else {
        heading.focus({ preventScroll: true });
        window.scrollTo(0, 0);
      }
      return true;
    }
    if (focusDestination()) return;
    const observer = new MutationObserver(() => {
      if (focusDestination()) observer.disconnect();
    });
    observer.observe(container, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['style', 'hidden'],
    });
    return () => observer.disconnect();
  });
  function go(
    next: Page,
    returnFocus?: string,
    destination?: string,
    contextual = true,
  ) {
    setBarHidden(false);
    if (next === page) {
      // Same tool, different sub-route (e.g. reference -> inventory, or
      // a new ?cor= target): navigate so the URL stays the source of
      // truth for reload and deep links instead of only scrolling.
      const target = destination ?? pages[next];
      const current =
        readStudioPath().replace(/\/+$/, '') +
        (location.hash ? '' : location.search);
      if (target && current !== target) {
        if (returnFocus) updateStudioHistory({ returnFocus });
        navigateStudio('/' + target);
        window.dispatchEvent(new PopStateEvent('popstate'));
        setVisited((currentVisited) => new Set([...currentVisited, next]));
        return;
      }
      window.scrollTo(0, 0);
      return;
    }
    const path = destination ?? pages[next];
    const returnLabels: Partial<Record<Page, string>> = {
      home: t.common.backHome,
      laboratory: t.common.backLaboratory,
      costs: t.common.backBudget,
      academy: t.common.backLesson,
      lab: t.common.backMixer,
      ai: t.common.backAi,
      cel: t.common.backCel,
      colors: t.common.backColors,
      atelier: t.common.backAtelier,
    };
    const originLabel = contextual ? returnLabels[page] : undefined;
    const state =
      originLabel && next === 'academy' && destination
        ? { academyReturn: { label: originLabel } }
        : originLabel &&
            ['lab', 'colors', 'ai', 'cel', 'atelier', 'costs'].includes(next)
          ? { toolReturn: originLabel }
          : null;
    if (returnFocus) updateStudioHistory({ returnFocus });
    navigateStudio('/' + path, state);
    focusHeading.current = true;
    setVisited((current) => new Set([...current, next]));
    setPage(next);
  }
  function openLabTarget(tool: LabTool) {
    if (tool === 'inventory') {
      go('colors', undefined, 'encontrar-cores/minhas-tintas');
      return;
    }
    if (tool === 'wishlist') {
      go(
        'colors',
        undefined,
        'encontrar-cores/minhas-tintas?lista=quero-comprar',
      );
      return;
    }
    if (tool === 'backup') {
      go('atelier', undefined, 'meu-atelie?secao=backup');
      return;
    }
    go(tool);
  }
  const openAtelierTab = (tab: 'tintas' | 'quero-comprar') =>
    openInventory(tab);
  const openInventory = (tab: 'tintas' | 'quero-comprar') =>
    go(
      'colors',
      undefined,
      tab === 'quero-comprar'
        ? 'encontrar-cores/minhas-tintas?lista=quero-comprar'
        : 'encontrar-cores/minhas-tintas',
    );
  function followPage(event: MouseEvent<HTMLAnchorElement>, next: Page) {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    )
      return;
    event.preventDefault();
    go(next, undefined, undefined, false);
  }
  function openMix(
    paints: RecipePaint[],
    thinner = 0,
    preparation?: Preparation,
    primer?: PrimerSetup,
    origin?: MixOrigin,
    piece?: PieceSize,
  ) {
    function apply() {
      try {
        writeMixDraft();
      } catch {
        /* The replacement still applies to this session. */
      }
      setDraft(undefined);
      setUseSharedInitial(false);
      setInitialPaints(paints);
      setInitialThinner(thinner);
      setInitialPreparation(preparation);
      setInitialPrimer(primer);
      setInitialOrigin(origin);
      setInitialPiece(piece);
      setPrimerRequest(0);
      setMixVersion((version) => version + 1);
      go('lab', page === 'colors' ? 'color-search-results' : undefined);
    }
    if (mixDirty.current) setPendingMix(() => apply);
    else apply();
  }
  const find = (
    hex: string,
    automatic = false,
    context?: string,
    returnFocus?: string,
  ) => {
    setColorRequest({ hex, automatic, context });
    // Canonical color/HEX route with the target in the URL, so reload
    // and shared links restore it; the request only carries the label.
    go('colors', returnFocus, buscarTintaPath(hex).replace(/^\//, ''));
  };
  const navItems = [
    {
      target: 'home' as const,
      href: '/',
      current: page === 'home' ? ('page' as const) : undefined,
      label: t.nav.home,
      content: (
        <>
          <AnimatedIcon icon={Home} anim="lift" />{' '}
          <span className="nav-label-full">{t.nav.home}</span>
          <span className="nav-label-short">{t.nav.home}</span>
        </>
      ),
    },
    {
      target: 'academy' as const,
      href: '/academia',
      current: page === 'academy' ? ('page' as const) : undefined,
      label: t.nav.academy,
      content: (
        <>
          <AnimatedIcon icon={BookOpen} anim="tilt" />
          <span className="nav-label-full">{t.nav.academy}</span>
          <span className="nav-label-short">{t.nav.academy}</span>
        </>
      ),
    },
    {
      target: 'laboratory' as const,
      href: '/laboratorio',
      current:
        page === 'laboratory'
          ? ('page' as const)
          : inLabTool
            ? ('location' as const)
            : undefined,
      label: `${t.nav.laboratoryLead} · ${t.nav.laboratoryFull}`,
      content: (
        <>
          <AnimatedIcon icon={Palette} anim="tilt" />
          <span className="nav-label-full">{t.nav.laboratoryFull}</span>
          <span className="nav-label-short">{t.nav.laboratoryLead}</span>
        </>
      ),
    },
    {
      target: 'costs' as const,
      href: '/orcamento',
      current: page === 'costs' ? ('page' as const) : undefined,
      label: t.nav.costs,
      content: (
        <>
          <AnimatedIcon icon={ReceiptText} anim="lift" />{' '}
          <span className="nav-label-full">{t.nav.costs}</span>
          <span className="nav-label-short">{t.nav.costs}</span>
        </>
      ),
    },
    {
      target: 'search' as const,
      href: '/buscar',
      current: page === 'search' ? ('page' as const) : undefined,
      label: t.nav.search,
      content: (
        <>
          <AnimatedIcon icon={Search} anim="zoom" />{' '}
          <span className="nav-label-full">{t.nav.search}</span>
          <span className="nav-label-short">{t.nav.searchShort}</span>
        </>
      ),
    },
  ];
  const navRef = useRef<HTMLElement>(null);
  useEffect(() => {
    // Nav mobile no topo em duas fileiras: some ao rolar para baixo,
    // volta ao rolar para cima, no topo ou quando recebe foco.
    let lastY = window.scrollY;
    let raf = 0;
    const onScroll = () => {
      if (raf) return;
      raf = window.requestAnimationFrame(() => {
        raf = 0;
        const y = window.scrollY;
        const mobile = window.matchMedia('(max-width: 760px)').matches;
        if (!mobile || y < 80) setBarHidden(false);
        else if (y > lastY + 8) setBarHidden(true);
        else if (y < lastY - 8) setBarHidden(false);
        lastY = y;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      if (raf) window.cancelAnimationFrame(raf);
    };
  }, []);
  useEffect(() => {
    // Destino ativo inteiro à vista na fileira rolável do mobile.
    const active = navRef.current?.querySelector('[aria-current]');
    active?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  }, [page]);

  return (
    <MotionConfig
      reducedMotion={prefs.reducedMotion === 'reduce' ? 'always' : 'user'}
    >
      <div className="studio workspace">
        <StudioAmbientBg />
        <StudioNoticeProvider>
          <a
            className="skip-to-content"
            href="#conteudo"
            tabIndex={0}
            onClick={(event) => {
              event.preventDefault();
              main.current?.focus();
            }}
          >
            {t.skipToContent}
          </a>
          <a
            className="skip-to-content"
            href="#studio-nav"
            tabIndex={0}
            onClick={(event) => {
              event.preventDefault();
              navRef.current?.focus();
            }}
          >
            {t.skipToNav}
          </a>
          <header
            className={barHidden ? 'studio-bar is-hidden' : 'studio-bar'}
            onFocus={() => setBarHidden(false)}
          >
            <div className="workspace-brand">
              <a
                className="brand"
                href="/"
                onClick={(event) => followPage(event, 'home')}
              >
                <img src="/minipaint-mark.svg" alt="" width="32" height="32" />{' '}
                <span>
                  Pincel <em>Guia</em>
                </span>
              </a>
            </div>
            <nav
              id="studio-nav"
              ref={navRef}
              tabIndex={-1}
              className="studio-navigation"
              aria-label={t.navMainLabel}
            >
              {navItems.map((item) => (
                <a
                  key={item.target}
                  href={item.href}
                  aria-label={item.label}
                  aria-current={item.current}
                  onPointerEnter={() => preloadPage(item.target)}
                  onFocus={() => preloadPage(item.target)}
                  onClick={(event) => followPage(event, item.target)}
                >
                  {item.current && (
                    <motion.span
                      className="studio-nav-pill"
                      data-kind={item.current}
                      aria-hidden="true"
                      initial={{ scale: 0.92 }}
                      animate={{ scale: 1 }}
                      transition={{
                        type: 'spring',
                        stiffness: 520,
                        damping: 34,
                      }}
                    />
                  )}
                  <span className="studio-nav-label">{item.content}</span>
                </a>
              ))}
            </nav>
            <div className="studio-bar-actions">
              <AccessibilityPanel />
              <motion.button
                type="button"
                className="tool-primary studio-bar-cta"
                onPointerEnter={() => preloadPage('lab')}
                onFocus={() => preloadPage('lab')}
                onClick={() => go('lab')}
                whileHover={{ y: -1 }}
                whileTap={{ scale: 0.98 }}
              >
                <span className="cta-label-full">
                  {draft ? t.ctaResumeMix : t.ctaMix}
                </span>
                <span className="cta-label-short">
                  {draft ? t.ctaResumeShort : t.ctaMixShort}
                </span>
              </motion.button>
            </div>
          </header>
          <main
            ref={main}
            id="conteudo"
            className="workspace-content"
            tabIndex={-1}
          >
            {(inLabTool ||
              (page === 'costs' && readStudioHistory().toolReturn)) && (
              <PageBackButton
                label={
                  readStudioHistory().toolReturn ??
                  (inLabTool ? t.backToLab : t.backToHome)
                }
                onClick={() => {
                  if (readStudioHistory().toolReturn) history.back();
                  else go(inLabTool ? 'laboratory' : 'home');
                }}
              />
            )}
            <StudioErrorBoundary resetKey={page} onHome={() => go('home')}>
              <Suspense
                fallback={
                  <div className="workspace-loading">
                    <StudioLoader variant="fullscreen" label={t.loadingTool} />
                  </div>
                }
              >
                {visited.has('lab') && (
                  <div className="page-panel" hidden={page !== 'lab'}>
                    <StudioErrorBoundary
                      key="lab"
                      resetKey={page}
                      onHome={() => go('home')}
                    >
                      <Mixer
                        key={mixVersion}
                        active={page === 'lab'}
                        onDirtyChange={onMixDirty}
                        restoredDraft={draft}
                        sharedLink={useSharedInitial}
                        onDraftChange={setDraft}
                        onCorrect={(hex, drops, paints) => {
                          setColorRequest({
                            hex,
                            drops,
                            paints,
                            automatic: false,
                          });
                          go(
                            'colors',
                            'correct-current-mix',
                            'encontrar-cores/corrigir-mistura',
                          );
                        }}
                        onOpenAtelier={() => go('atelier')}
                        onOpenBudget={() => go('costs')}
                        onFindTarget={(hex, context) =>
                          find(hex, true, context)
                        }
                        onOpenCel={(hex, name) => {
                          setCelIncomingContext({
                            id: Date.now(),
                            hex,
                            name,
                          });
                          go('cel');
                        }}
                        onFindSimilar={(hex, context) =>
                          find(hex, true, context, 'mix-nearest-paint')
                        }
                        initialPaints={initialPaints}
                        initialThinner={initialThinner}
                        initialPreparation={initialPreparation}
                        initialPrimer={initialPrimer}
                        initialPiece={initialPiece}
                        initialOrigin={initialOrigin}
                        primerRequest={primerRequest}
                      />
                    </StudioErrorBoundary>
                  </div>
                )}
                {visited.has('colors') && (
                  <div className="page-panel" hidden={page !== 'colors'}>
                    <StudioErrorBoundary
                      key="colors"
                      resetKey={page}
                      onHome={() => go('home')}
                    >
                      <ColorTools
                        request={colorRequest}
                        incomingExtractorImage={extractorIncomingImage}
                        onMix={(paints, origin) =>
                          openMix(paints, 0, undefined, undefined, origin)
                        }
                        onOpenBudget={() => go('costs')}
                        onSendToAi={(img) => {
                          setAiIncomingImage({ id: Date.now(), ...img });
                          go('ai');
                        }}
                      />
                    </StudioErrorBoundary>
                  </div>
                )}
                {/* Visited AI/Cel stay mounted hidden: unmounting on route
                    change discarded the photo, AI result, brush strokes
                    and custom model (revisão 17/12). Other panels keep
                    their existing lazy/hidden behavior. */}
                {visited.has('ai') && (
                  <div className="page-panel" hidden={page !== 'ai'}>
                    <StudioErrorBoundary
                      key="ai"
                      resetKey={page}
                      onHome={() => go('home')}
                    >
                      <AiStyles
                        onCel={() => go('cel')}
                        onOpenAtelier={() => go('atelier')}
                        onOpenBudget={() => go('costs')}
                        onOpenWishlist={() => openAtelierTab('quero-comprar')}
                        incomingImage={aiIncomingImage}
                        onExtractPalette={(img) => {
                          setExtractorIncomingImage({ id: Date.now(), ...img });
                          go(
                            'colors',
                            undefined,
                            'encontrar-cores/extrair-imagem',
                          );
                        }}
                      />
                    </StudioErrorBoundary>
                  </div>
                )}
                {visited.has('cel') && (
                  <div className="page-panel" hidden={page !== 'cel'}>
                    <StudioErrorBoundary
                      key="cel"
                      resetKey={page}
                      onHome={() => go('home')}
                    >
                      <CelShading
                        incomingContext={celIncomingContext}
                        incomingCustomModel={celIncomingModel}
                        onFind={(hex, context, trigger) =>
                          find(hex, true, context, trigger)
                        }
                        onMixTone={(hex, label) =>
                          openMix(
                            [
                              {
                                name: label,
                                brand: '',
                                hex,
                                drops: 2,
                              },
                            ],
                            0,
                            undefined,
                            undefined,
                            {
                              source: 'correction',
                              path: 'mix-owned',
                              targetHex: hex,
                              targetName: label,
                            },
                          )
                        }
                        onOpenAtelier={() => go('atelier')}
                        onOpenBudget={() => go('costs')}
                        onOpenWishlist={() => openAtelierTab('quero-comprar')}
                        onOpenInBudget={(source) => {
                          if (source.ext !== 'stl') return;
                          setBudgetIncomingMesh({
                            id: Date.now(),
                            name: source.name,
                            ext: 'stl',
                            buffer: source.buffer.slice(0),
                          });
                          go('costs');
                        }}
                        onOpenCourse={(coursePath) =>
                          go(
                            'academy',
                            undefined,
                            coursePath.replace(/^\//, ''),
                          )
                        }
                      />
                    </StudioErrorBoundary>
                  </div>
                )}
                {visited.has('costs') && (
                  <div className="page-panel" hidden={page !== 'costs'}>
                    <StudioErrorBoundary
                      key="costs"
                      resetKey={page}
                      onHome={() => go('home')}
                    >
                      <MaterialCosts
                        active={page === 'costs'}
                        incomingMesh={budgetIncomingMesh}
                        onOpenIn3d={(source) => {
                          setCelIncomingModel(source);
                          go('cel', undefined, 'cel-shading/3d');
                        }}
                      />
                    </StudioErrorBoundary>
                  </div>
                )}
                <StudioErrorBoundary
                  key={`route-${page}`}
                  resetKey={page}
                  onHome={() => go('home')}
                >
                  {page === 'not-found' ? (
                    <motion.div
                      key="not-found"
                      className="page-transition-stage"
                      initial={{ scale: 0.992 }}
                      animate={{ scale: 1 }}
                      transition={{ duration: 0.16, ease: 'easeOut' }}
                    >
                      <StudioHeading
                        title={t.notFoundTitle}
                        description={t.notFoundDesc}
                      >
                        <a
                          className="tool-secondary"
                          href="/"
                          onClick={(event) => followPage(event, 'home')}
                        >
                          {t.backToHome}
                        </a>
                      </StudioHeading>
                    </motion.div>
                  ) : page === 'home' ? (
                    <motion.div
                      key="home"
                      className="page-transition-stage"
                      initial={{ scale: 0.992 }}
                      animate={{ scale: 1 }}
                      transition={{ duration: 0.16, ease: 'easeOut' }}
                    >
                      <StudioHome
                        hasDraft={Boolean(draft)}
                        onAcademy={() =>
                          go(
                            'academy',
                            'home-first-lesson',
                            'academia/cursos/fundamentos',
                          )
                        }
                        onFind={(hex) => find(hex, true)}
                        onOpen={openLabTarget}
                      />
                    </motion.div>
                  ) : page === 'search' ? (
                    <motion.div
                      key="search"
                      className="tool-page search-page"
                      initial={{ scale: 0.992 }}
                      animate={{ scale: 1 }}
                      transition={{ duration: 0.16, ease: 'easeOut' }}
                    >
                      <StudioHeading
                        title={t.pages.search.title}
                        description={t.pages.search.description}
                      />
                      <AcademySearch
                        onOpen={(path) => {
                          navigateStudio(path, {
                            academyReturn: { label: t.common.backSearch },
                          });
                          window.dispatchEvent(new PopStateEvent('popstate'));
                        }}
                      />
                    </motion.div>
                  ) : page === 'laboratory' ? (
                    <motion.div
                      key="laboratory"
                      className="tool-page laboratory-page"
                      initial={{ scale: 0.992 }}
                      animate={{ scale: 1 }}
                      transition={{ duration: 0.16, ease: 'easeOut' }}
                    >
                      <StudioHeading
                        title={t.pages.laboratory.title}
                        description={t.pages.laboratory.description}
                        guide={moduleGuides.laboratory}
                      />
                      <StudioShortcuts
                        hasDraft={Boolean(draft)}
                        onOpen={openLabTarget}
                      />
                    </motion.div>
                  ) : ['lab', 'colors', 'ai', 'cel', 'costs'].includes(
                      page,
                    ) ? null : page === 'atelier' ? (
                    <motion.div
                      key="atelier"
                      className="page-transition-stage"
                      initial={{ scale: 0.992 }}
                      animate={{ scale: 1 }}
                      transition={{ duration: 0.16, ease: 'easeOut' }}
                    >
                      <RecipeLibrary
                        onOpenInventory={openInventory}
                        onOpenBudget={() => go('costs')}
                        onOpenCel={(hex, name) => {
                          setCelIncomingContext({
                            id: Date.now(),
                            hex,
                            name,
                          });
                          go('cel');
                        }}
                        onLoad={(recipe) =>
                          openMix(
                            recipe.paints,
                            recipe.thinner,
                            recipe.preparation,
                            recipe.primer,
                            (recipe as { origin?: MixOrigin }).origin,
                            recipe.piece,
                          )
                        }
                        onMix={() => go('lab')}
                        onCorrect={(hex, drops, paints) => {
                          setColorRequest({
                            hex,
                            drops,
                            paints,
                            automatic: false,
                          });
                          go(
                            'colors',
                            'correct-saved-recipe',
                            'encontrar-cores/corrigir-mistura',
                          );
                        }}
                      />
                    </motion.div>
                  ) : (
                    <motion.div
                      key="academy"
                      className="page-transition-stage"
                      initial={{ scale: 0.992 }}
                      animate={{ scale: 1 }}
                      transition={{ duration: 0.16, ease: 'easeOut' }}
                    >
                      <Academy
                        onFind={find}
                        onPrimer={() => {
                          setPrimerRequest((request) => request + 1);
                          go('lab');
                        }}
                        onShading={() => go('cel')}
                        onMixer={() => go('lab')}
                        onAi={() => go('ai')}
                        onColors={() => go('colors')}
                        onRecipe={openMix}
                        onOpenInventory={openAtelierTab}
                        onOpenBudget={() => go('costs')}
                      />
                    </motion.div>
                  )}
                </StudioErrorBoundary>
              </Suspense>
            </StudioErrorBoundary>
          </main>
          <footer className="studio-footer">
            <div className="studio-footer-grid">
              <div className="studio-footer-about">
                <a
                  className="studio-footer-brand"
                  href={routeHref('home')}
                  onClick={(event) => followPage(event, 'home')}
                >
                  <img
                    src="/minipaint-mark.svg"
                    alt=""
                    width="28"
                    height="28"
                  />{' '}
                  Pincel <em>Guia</em>
                </a>
                <p>{t.footer.about}</p>
              </div>
              <div className="studio-footer-column">
                <h2>{t.footer.navigationTitle}</h2>
                <nav aria-label={t.navFooterLabel}>
                  {footerDestinations.map(({ page: target }) => {
                    const navText =
                      target === 'home'
                        ? t.nav.home
                        : target === 'academy'
                          ? t.nav.academy
                          : target === 'laboratory'
                            ? t.nav.laboratoryFull
                            : target === 'costs'
                              ? t.nav.costs
                              : target === 'atelier'
                                ? t.shortcuts.atelier.title
                                : t.nav.search;
                    return (
                      <a
                        key={target}
                        href={routeHref(target)}
                        onClick={(event) => followPage(event, target)}
                      >
                        {navText}
                      </a>
                    );
                  })}
                </nav>
                <div className="studio-footer-language">
                  <span>
                    {t.a11y.languageHeading}:{' '}
                    {
                      languageOptions.find((item) => item.id === prefs.language)
                        ?.label
                    }
                  </span>
                  <div
                    className="studio-footer-language-row"
                    role="group"
                    aria-label={t.a11y.languageHeading}
                  >
                    {languageOptions.map((item) => (
                      <button
                        key={item.id}
                        type="button"
                        aria-pressed={prefs.language === item.id}
                        onClick={() => updatePrefs({ language: item.id })}
                      >
                        {item.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
              <div className="studio-footer-column">
                <h2>{t.footer.communityTitle}</h2>
                <p>
                  {t.footer.communityCopyPrefix} <strong>Geninho</strong>{' '}
                  {t.footer.communityCopySuffix}
                </p>
                <ul className="studio-footer-links">
                  {communityLinks.map(({ label, href }) => (
                    <li key={href}>
                      <a href={href} target="_blank" rel="noreferrer">
                        {label}
                        <AnimatedIcon
                          icon={ArrowUpRight}
                          size={15}
                          anim="slide"
                        />
                        <span className="sr-only">{t.footer.newTabHint}</span>
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </footer>
          <ConfirmDialog
            open={pendingMix !== null}
            title={t.common.replaceMixTitle}
            description={t.common.replaceMixDesc}
            confirmLabel={t.common.replaceMixConfirm}
            onCancel={() => setPendingMix(null)}
            onConfirm={() => {
              pendingMix?.();
              setPendingMix(null);
            }}
          />
        </StudioNoticeProvider>
      </div>
    </MotionConfig>
  );
}
