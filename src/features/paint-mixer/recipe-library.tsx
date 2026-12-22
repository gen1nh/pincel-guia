import {
  customPaintsStorageKey,
  mergeCustomPaints,
  mergeOwnedPaintIds,
  ownedPaintsStorageKey,
  readBackupCustomPaints,
  readEffectiveCustomPaints,
  readOwnedPaintIds,
} from '../../infrastructure/use-owned-paints';
import {
  mergeWishlistPaintIds,
  readWishlistPaintIds,
  wishlistPaintsStorageKey,
} from '../../infrastructure/use-wishlist-paints';
import {
  materialCostDraftKey,
  mergeBudgetHistory,
  parseBudgetHistory,
  readBudgetHistory,
} from '../../infrastructure/material-cost-draft-store';
import { primers } from '../../domain/color/primer';
import { ConfirmDialog, StudioDialog } from '../../ui/studio-dialog';
import { useStudioNotice } from '../../ui/studio-notice';
import { StudioHeading } from '../../ui/studio-heading';
import {
  isStudioPreferencesBackup,
  preferencesStorageKey,
  readPreferencesBackup,
  restorePreferencesBackup,
  useStudioPreferences,
} from '../../infrastructure/studio-preferences';
import {
  academyLessonsStorageKey,
  academyResumeStorageKey,
  checklistStorageKey,
  isAcademyBackupPayload,
  readAcademyBackup,
  restoreAcademyBackup,
  skillTreeStepsStorageKey,
  skillTreeStorageKey,
} from '../../infrastructure/academy-progress-store';
import { formatMessage } from '../../domain/i18n';
import { useFlipGrid } from '../../ui/studio-motion';
import { FilterBar } from '../../ui/filter-bar';
import { searchTerms, searchText } from '../../domain/search-text';
import { paintBrandLabel } from '../../domain/color/saved-recipe';
import { Suspense, useEffect, useRef, useState } from 'react';
import { importWithChunkReload, lazyWithRetry } from '../../ui/lazy-retry';
import {
  Archive,
  ArrowUpRight,
  Calculator,
  Link2,
  Paintbrush,
  Pencil,
  Pipette,
  Plus,
  Trash2,
  Upload,
} from 'lucide-react';
import { AtelierPaints, type AtelierTab } from './atelier-paints';
import { navigateStudio } from '../../infrastructure/studio-navigation';
import { encodeMixShareParam } from '../../domain/color/share-link';
import { addPaintsToBudgetDraft } from '../../infrastructure/material-cost-draft-store';
import {
  isSavedRecipe,
  mergeRecipeBackup,
  recipeKey,
  type RecipePaint,
  type SavedRecipe,
} from '../../domain/color/saved-recipe';
import {
  readRecipes,
  readRawRecipes,
  recoverRecipes,
  recipeStorageKey,
  updateRecipes,
} from '../../infrastructure/recipe-store';
import {
  copyTextToClipboard,
  downloadBlob,
} from '../../infrastructure/file-io';
import {
  backupReportHasInvalid,
  buildAtelierBackupBlob,
  exceedsAtelierBackupLimit,
  readBackupPaintIds,
  type AtelierBackupSection,
  type AtelierBackupSectionReport,
} from '../../infrastructure/atelier-backup';
import {
  isMixOrigin,
  type MixOrigin,
} from '../../infrastructure/mix-draft-store';
import '../../ui/tool-panels.css';
import './atelier.css';
import type { RestoredBenchBackup } from '../../infrastructure/bench-photos-store';
import {
  readPersistenceDenied,
  requestStudioPersistence,
} from '../../infrastructure/storage-persist';

const BenchPhotos = lazyWithRetry(() => import('./bench-photos'));

function downloadBackup(content: string, name: string) {
  downloadBlob(new Blob([content], { type: 'application/json' }), name);
}

function RecipeApplication({ recipe }: { recipe: SavedRecipe }) {
  const { t } = useStudioPreferences();
  const appLabels = {
    color: t.dilution.optionColor,
    brush: t.dilution.optionBrush,
    airbrush: t.dilution.optionAirbrush,
  };
  const dilLabels = {
    water: t.dilution.waterOption,
    medium: t.dilution.mediumOption,
    'airbrush-thinner': t.dilution.airbrushThinnerOption,
  };
  const { preparation, thinner, primer } = recipe;
  const application = [
    preparation && appLabels[preparation.application],
    preparation?.diluent && dilLabels[preparation.diluent],
    thinner > 0 &&
      thinner +
        ' ' +
        (thinner === 1 ? t.common.dropSingular : t.common.dropsPlural) +
        (preparation?.diluent ? '' : ''),
  ]
    .filter(Boolean)
    .join(' · ');
  const primerName =
    (primer &&
      t.primerPreview.names[
        primer.hex as keyof typeof t.primerPreview.names
      ]) ||
    primers.find((item) => item.hex === primer?.hex)?.name;
  return (
    <div className="recipe-application">
      {application && <small>{application}</small>}
      {primer && (
        <small>
          {formatMessage(t.primerPreview.primerPrefix, {
            name: primerName?.toLowerCase() ?? '',
          })}{' '}
          · {primer.layers}{' '}
          {primer.layers === 1
            ? t.primerPreview.layerSingular
            : t.primerPreview.layersPlural}{' '}
          ·{' '}
          {primer.tested
            ? t.primerPreview.testedStatus
            : t.primerPreview.simulatedStatus}
        </small>
      )}
      {recipe.piece && (
        <small>
          Peça de {recipe.piece.areaCm2} cm² · {recipe.piece.coats}{' '}
          {recipe.piece.coats === 1 ? 'demão' : 'demãos'}
        </small>
      )}
      {recipe.applicationNote && (
        <small className="recipe-note">{recipe.applicationNote}</small>
      )}
      {(() => {
        const origin = (recipe as { origin?: MixOrigin }).origin;
        if (!origin) return null;
        const pathLabel = origin.path
          ? {
              'owned-paint': t.mixer.originPathOwned,
              'mix-owned': t.mixer.originPathMix,
              'buy-paint': t.mixer.originPathBuy,
              'unlock-paint': t.mixer.originPathUnlock,
              correction: t.mixer.originPathCorrection,
              'fresh-mix': t.mixer.originPathMix,
              shared: t.mixer.originPathShare,
            }[origin.path]
          : undefined;
        return (
          <small className="recipe-origin">
            {formatMessage(t.atelier.originTarget, {
              target: origin.targetName
                ? `${origin.targetName} (${origin.targetHex.toUpperCase()})`
                : origin.targetHex.toUpperCase(),
            })}
            {pathLabel ? ` · ${pathLabel}` : ''}
            {typeof origin.distance === 'number'
              ? ` · ${formatMessage(t.mixer.originDistance, {
                  distance: origin.distance.toFixed(1),
                })}`
              : ''}
          </small>
        );
      })()}
    </div>
  );
}

function readAtelierTab(): AtelierTab {
  const aba = new URLSearchParams(location.search).get('aba');
  return aba === 'tintas' || aba === 'quero-comprar' ? aba : 'receitas';
}

export function RecipeLibrary({
  onLoad,
  onMix,
  onCorrect,
  onOpenInventory,
  onOpenBudget,
  onOpenCel,
}: {
  onLoad: (recipe: SavedRecipe) => void;
  onMix: () => void;
  onCorrect?: (hex: string, drops: number, paints: RecipePaint[]) => void;
  onOpenInventory?: (tab: Exclude<AtelierTab, 'receitas'>) => void;
  onOpenBudget?: () => void;
  onOpenCel?: (hex: string, name?: string) => void;
}) {
  const [tab, setTab] = useState<AtelierTab>(readAtelierTab);
  useEffect(() => {
    const syncTab = () => setTab(readAtelierTab());
    window.addEventListener('studio-navigate', syncTab);
    window.addEventListener('popstate', syncTab);
    return () => {
      window.removeEventListener('studio-navigate', syncTab);
      window.removeEventListener('popstate', syncTab);
    };
  }, []);
  function selectTab(next: AtelierTab) {
    setTab(next);
    navigateStudio(
      next === 'receitas' ? '/meu-atelie' : `/meu-atelie?aba=${next}`,
      null,
      true,
    );
  }
  const { t } = useStudioPreferences();
  const [initial] = useState(() => {
    try {
      return { recipes: readRecipes(), storageError: false };
    } catch {
      return { recipes: [], storageError: true };
    }
  });
  const [saved, setSaved] = useState(initial.recipes);
  const [storageError, setStorageError] = useState(initial.storageError);
  const [recovering, setRecovering] = useState(false);
  const [confirmRecovery, setConfirmRecovery] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [query, setQuery] = useState('');
  const searchField = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const notify = useStudioNotice();
  const [pendingDelete, setPendingDelete] = useState<SavedRecipe>();
  const [importReport, setImportReport] = useState<{
    aborted: boolean;
    entries: AtelierBackupSectionReport[];
  }>();
  const noteDialog = useRef<HTMLDialogElement>(null);
  const backupDialog = useRef<HTMLDialogElement>(null);
  const [noteRecipe, setNoteRecipe] = useState<SavedRecipe>();
  const [note, setNote] = useState('');
  const [savingNote, setSavingNote] = useState(false);
  const terms = searchTerms(query);
  const visibleRecipes = saved.filter((recipe) => {
    const text = searchText(
      [
        recipe.name,
        recipe.applicationNote ?? '',
        ...recipe.paints.flatMap((paint) => [
          paint.name,
          paintBrandLabel(paint.brand),
          paint.code ?? '',
        ]),
      ].join(' '),
    );
    return terms.every((term) => text.includes(term));
  });

  useEffect(() => {
    function openBackupFromUrl() {
      if (new URLSearchParams(location.search).get('secao') !== 'backup')
        return;
      const dialog = backupDialog.current;
      if (dialog && !dialog.open) dialog.showModal();
    }
    openBackupFromUrl();
    window.addEventListener('studio-navigate', openBackupFromUrl);
    window.addEventListener('popstate', openBackupFromUrl);
    return () => {
      window.removeEventListener('studio-navigate', openBackupFromUrl);
      window.removeEventListener('popstate', openBackupFromUrl);
    };
  }, []);

  useEffect(() => {
    function sync(event: StorageEvent) {
      if (
        event.storageArea !== localStorage ||
        (event.key !== recipeStorageKey && event.key !== null)
      )
        return;
      try {
        const latest = readRecipes();
        setSaved(latest);
        setStorageError(false);
        setCompare((ids) =>
          ids.filter((id) => latest.some((recipe) => recipe.id === id)),
        );
      } catch {
        setStorageError(true);
        notify(t.atelier.syncError, true);
      }
    }

    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [notify, t.atelier.syncError]);

  async function persist(
    update: (current: SavedRecipe[]) => SavedRecipe[],
    message: () => string = () => t.atelier.recipesUpdated,
  ) {
    try {
      const next = await updateRecipes(update);
      setSaved(next);
      setStorageError(false);
      setCompare((ids) =>
        ids.filter((id) => next.some((recipe) => recipe.id === id)),
      );
      notify(message());
      return true;
    } catch {
      notify(t.atelier.persistError, true);
      return false;
    }
  }

  async function exportBackup() {
    try {
      const { streamBenchBackup } = await importWithChunkReload(
        () => import('../../infrastructure/bench-photos-store'),
      );
      // Bench photos stream one entry at a time into Blob parts; the
      // 128 MB ceiling aborts before converting the remaining photos
      // instead of after building one giant string.
      // Re-read every store at export time: another tab may have
      // changed recipes since this panel rendered.
      const freshRecipes = readRecipes();
      setSaved(freshRecipes);
      const blob = await buildAtelierBackupBlob(
        {
          recipes: freshRecipes,
          ownedPaints: readOwnedPaintIds(),
          wishlistPaints: readWishlistPaintIds(),
          customPaints: readEffectiveCustomPaints(),
          budget: readBudgetHistory(),
          academy: readAcademyBackup(),
          preferences: readPreferencesBackup(),
        },
        streamBenchBackup(freshRecipes.map(({ id }) => id)),
      );
      downloadBlob(blob, 'pincel-guia-atelie.json');
    } catch (error) {
      notify(
        error instanceof Error && error.message === 'backup-too-large'
          ? t.atelier.backupTooLarge
          : t.atelier.exportError,
        true,
      );
    }
  }

  async function importBackup(file: File) {
    const restoreSnapshot = (
      recipesRaw: string | null,
      budgetRaw: string | null,
      ownedRaw: string | null,
      wishlistRaw: string | null,
      customRaw: string | null,
      academyRaw: Record<string, string | null>,
      preferencesRaw: string | null,
    ): boolean => {
      try {
        if (recipesRaw === null) localStorage.removeItem(recipeStorageKey);
        else localStorage.setItem(recipeStorageKey, recipesRaw);
        if (budgetRaw === null) localStorage.removeItem(materialCostDraftKey);
        else localStorage.setItem(materialCostDraftKey, budgetRaw);
        if (ownedRaw === null) localStorage.removeItem(ownedPaintsStorageKey);
        else localStorage.setItem(ownedPaintsStorageKey, ownedRaw);
        if (wishlistRaw === null)
          localStorage.removeItem(wishlistPaintsStorageKey);
        else localStorage.setItem(wishlistPaintsStorageKey, wishlistRaw);
        if (customRaw === null) localStorage.removeItem(customPaintsStorageKey);
        else localStorage.setItem(customPaintsStorageKey, customRaw);
        for (const [key, value] of Object.entries(academyRaw)) {
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        }
        if (preferencesRaw === null)
          localStorage.removeItem(preferencesStorageKey);
        else localStorage.setItem(preferencesStorageKey, preferencesRaw);
        setSaved(readRecipes());
        return true;
      } catch {
        return false;
      }
    };

    try {
      if (exceedsAtelierBackupLimit(file.size)) {
        notify(t.atelier.importTooLarge, true);
        return;
      }
      if (navigator.storage?.estimate) {
        const { quota, usage } = await navigator.storage.estimate();
        if (
          typeof quota === 'number' &&
          typeof usage === 'number' &&
          quota - usage < file.size * 0.85
        ) {
          notify(t.atelier.importNoSpace, true);
          return;
        }
      }
      const data = JSON.parse(await file.text());
      const entries: AtelierBackupSectionReport[] = [];
      const section = (
        name: AtelierBackupSection,
        status: AtelierBackupSectionReport['status'],
        count = 0,
      ) => entries.push({ section: name, status, count });

      const versionOk = [1, 2, 3, 4].includes(data?.version);
      const recipesOk =
        versionOk &&
        Array.isArray(data.recipes) &&
        data.recipes.every(
          (recipe: unknown) =>
            isSavedRecipe(recipe) &&
            ((recipe as { origin?: unknown }).origin === undefined ||
              isMixOrigin((recipe as { origin?: unknown }).origin)),
        );
      section(
        'recipes',
        recipesOk ? 'restored' : 'invalid',
        recipesOk ? data.recipes.length : 0,
      );
      const incoming = (recipesOk ? data.recipes : []) as SavedRecipe[];

      const benchModule =
        data?.bench !== undefined
          ? await importWithChunkReload(
              () => import('../../infrastructure/bench-photos-store'),
            )
          : undefined;
      if (data?.bench === undefined) {
        section('bench', 'absent');
      } else if (
        benchModule &&
        Array.isArray(data.bench) &&
        data.bench.every(benchModule.isBenchBackupEntry)
      ) {
        section('bench', 'restored', data.bench.length);
      } else {
        section('bench', 'invalid');
      }

      const owned =
        data?.ownedPaints === undefined
          ? undefined
          : readBackupPaintIds(data.ownedPaints);
      if (data?.ownedPaints === undefined) section('owned', 'absent');
      else if (owned && owned.invalidCount === 0)
        section('owned', 'restored', owned.ids.length);
      else section('owned', 'invalid', owned?.invalidCount ?? 0);

      const wishlist =
        data?.wishlistPaints === undefined
          ? undefined
          : readBackupPaintIds(data.wishlistPaints);
      if (data?.wishlistPaints === undefined) section('wishlist', 'absent');
      else if (wishlist && wishlist.invalidCount === 0)
        section('wishlist', 'restored', wishlist.ids.length);
      else section('wishlist', 'invalid', wishlist?.invalidCount ?? 0);

      const custom =
        data?.customPaints === undefined
          ? undefined
          : readBackupCustomPaints(data.customPaints);
      if (data?.customPaints === undefined) section('custom', 'absent');
      else if (custom && custom.invalidCount === 0)
        section('custom', 'restored', custom.paints.length);
      else section('custom', 'invalid', custom?.invalidCount ?? 0);

      let budget: ReturnType<typeof parseBudgetHistory> | undefined;
      if (data?.budget === undefined) {
        section('budget', 'absent');
      } else {
        try {
          budget = parseBudgetHistory(data.budget);
          section(
            'budget',
            'restored',
            budget.presets.length + budget.archive.length,
          );
        } catch {
          section('budget', 'invalid');
        }
      }

      if (data?.academy === undefined) section('academy', 'absent');
      else if (isAcademyBackupPayload(data.academy))
        section('academy', 'restored', 1);
      else section('academy', 'invalid');

      if (data?.preferences === undefined) section('preferences', 'absent');
      else if (isStudioPreferencesBackup(data.preferences))
        section('preferences', 'restored', 1);
      else section('preferences', 'invalid');

      // Every present section is validated before anything is
      // written: an invalid wishlist (or any other section) aborts
      // the whole import with a per-section report instead of
      // vanishing inside a success message.
      if (backupReportHasInvalid(entries)) {
        setImportReport({ aborted: true, entries });
        notify(t.atelier.invalidBackup, true);
        return;
      }

      const prevRecipesRaw = readRawRecipes();
      const prevBudgetRaw = localStorage.getItem(materialCostDraftKey);
      const prevOwnedRaw = localStorage.getItem(ownedPaintsStorageKey);
      const prevWishlistRaw = localStorage.getItem(wishlistPaintsStorageKey);
      const prevCustomRaw = localStorage.getItem(customPaintsStorageKey);
      const prevAcademyRaw: Record<string, string | null> = {
        [academyLessonsStorageKey]: localStorage.getItem(
          academyLessonsStorageKey,
        ),
        [skillTreeStorageKey]: localStorage.getItem(skillTreeStorageKey),
        [skillTreeStepsStorageKey]: localStorage.getItem(
          skillTreeStepsStorageKey,
        ),
        [checklistStorageKey]: localStorage.getItem(checklistStorageKey),
        [academyResumeStorageKey]: localStorage.getItem(
          academyResumeStorageKey,
        ),
      };
      const prevPreferencesRaw = localStorage.getItem(preferencesStorageKey);

      let added = 0;
      let nextRecipes: SavedRecipe[] = [];
      let restoredBench: RestoredBenchBackup | undefined;
      try {
        const ids = new Map<string, string>();
        nextRecipes = await updateRecipes((current) => {
          const merged = mergeRecipeBackup(current, incoming, () =>
            crypto.randomUUID(),
          );
          const byKey = new Map(
            merged.map((recipe) => [recipeKey(recipe), recipe.id]),
          );
          incoming.forEach((recipe) => {
            const destination = byKey.get(recipeKey(recipe));
            if (destination) ids.set(recipe.id, destination);
          });
          added = merged.length - current.length;
          return merged;
        });
        if (benchModule && data.bench !== undefined) {
          restoredBench = await benchModule.restoreBenchBackup(data.bench, ids);
        }
        if (budget) await mergeBudgetHistory(budget);
        if (owned) mergeOwnedPaintIds(owned.ids);
        if (wishlist) mergeWishlistPaintIds(wishlist.ids);
        if (custom) {
          const result = mergeCustomPaints(custom.paints);
          if (!result.ok) throw new Error(result.message);
        }
        if (data.academy) restoreAcademyBackup(data.academy);
        if (data.preferences) restorePreferencesBackup(data.preferences);
      } catch (restoreError) {
        if (
          !restoredBench &&
          restoreError &&
          typeof restoreError === 'object'
        ) {
          restoredBench = (
            restoreError as { restoredBench?: RestoredBenchBackup }
          ).restoredBench;
        }
        const snapshotRestored = restoreSnapshot(
          prevRecipesRaw,
          prevBudgetRaw,
          prevOwnedRaw,
          prevWishlistRaw,
          prevCustomRaw,
          prevAcademyRaw,
          prevPreferencesRaw,
        );
        let benchRolledBack = true;
        if (benchModule && restoredBench) {
          try {
            await benchModule.removeRestoredBenchBackup(restoredBench);
          } catch {
            benchRolledBack = false;
          }
        }
        setImportReport({ aborted: true, entries });
        notify(
          snapshotRestored && benchRolledBack
            ? t.atelier.restoreNoSpace
            : t.atelier.restorePartial,
          true,
        );
        return;
      }

      setSaved(nextRecipes);
      setStorageError(false);
      setCompare((list) =>
        list.filter((id) => nextRecipes.some((recipe) => recipe.id === id)),
      );
      setImportReport({
        aborted: false,
        entries: entries.map((entry) =>
          entry.section === 'recipes' ? { ...entry, count: added } : entry,
        ),
      });
      if (benchModule) {
        void requestStudioPersistence();
        notify(
          incoming.length > 0
            ? formatMessage(t.atelier.restoredWithCounts, {
                added,
                duplicates: incoming.length - added,
              })
            : t.atelier.restored,
        );
      } else {
        notify(
          formatMessage(t.atelier.addedCounts, {
            added,
            duplicates: incoming.length - added,
          }),
        );
      }
    } catch {
      notify(t.atelier.invalidBackup, true);
    }
  }

  useFlipGrid(
    listRef,
    'li',
    visibleRecipes.map((recipe) => recipe.id).join(','),
  );

  return (
    <div className="tool-page atelier-page">
      <StudioHeading
        title={t.pages.atelier.title}
        description={t.pages.atelier.description}
        guide={t.guides.atelier}
      >
        {saved.length > 0 && (
          <button className="tool-primary" onClick={onMix}>
            <Plus size={18} aria-hidden="true" /> {t.atelier.newMix}
          </button>
        )}
      </StudioHeading>
      <div
        className="tool-modes atelier-tabs"
        role="group"
        aria-label="Seções do Meu ateliê"
      >
        {(
          [
            ['receitas', 'Receitas'],
            ['tintas', t.shortcuts.inventory.title],
            ['quero-comprar', t.shortcuts.wishlist.title],
          ] as const
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => selectTab(value)}
          >
            {label}
          </button>
        ))}
      </div>
      {tab !== 'receitas' && (
        <AtelierPaints
          tab={tab}
          onOpenInventory={onOpenInventory}
          onOpenBudget={onOpenBudget}
        />
      )}
      {tab === 'receitas' && !saved.length && !storageError && (
        <section className="tool-surface atelier-empty">
          <h2>{t.atelier.empty}</h2>
          <p className="muted">
            Receitas salvas ficam aqui. Suas tintas e a lista Quero comprar
            estão nas abas acima.
          </p>
          <button className="tool-primary" onClick={onMix}>
            <Plus size={18} aria-hidden="true" /> {t.atelier.newMix}
          </button>
        </section>
      )}
      {tab === 'receitas' && storageError && (
        <section className="tool-surface">
          <p role="alert">{t.atelier.storageUnavailable}</p>
          <button
            type="button"
            className="tool-secondary"
            onClick={() => {
              try {
                const raw = readRawRecipes();
                if (raw === null) notify(t.atelier.noOriginalData, true);
                else downloadBackup(raw, 'minipaint-dados-originais.json');
              } catch {
                notify(t.atelier.readOriginalError, true);
              }
            }}
          >
            {t.atelier.downloadOriginal}
          </button>
          <button
            type="button"
            className="tool-secondary"
            disabled={recovering}
            onClick={() => setConfirmRecovery(true)}
          >
            {t.atelier.recoverValid}
          </button>
        </section>
      )}
      {tab === 'receitas' && !!saved.length && (
        <FilterBar
          variant="panel"
          ariaLabel={t.atelier.searchLabel}
          search={{
            inputRef: searchField,
            id: 'atelier-recipe-search',
            label: t.atelier.searchLabel,
            value: query,
            onChange: setQuery,
            onClear: () => setQuery(''),
            clearLabel: t.common.clearFilter,
            placeholder: t.atelier.searchPlaceholder,
          }}
        />
      )}
      {tab === 'receitas' && !!saved.length && !visibleRecipes.length && (
        <div className="atelier-empty-search">
          <p role="status">{t.atelier.emptySearch}</p>
          <button
            type="button"
            className="tool-secondary"
            onClick={() => setQuery('')}
          >
            {t.common.clearFilter}
          </button>
        </div>
      )}
      {tab === 'receitas' && !!saved.length && (
        <div className="atelier-summary-row">
          <p className="muted" role="status">
            {compare.length === 2
              ? t.atelier.compareActive
              : t.atelier.compareHint}
          </p>
          <span className="atelier-summary-count">
            {query.trim()
              ? formatMessage(t.atelier.savedSummaryFiltered, {
                  filtered: visibleRecipes.length,
                  total: saved.length,
                })
              : formatMessage(t.atelier.savedSummaryAll, {
                  count: saved.length,
                  unit:
                    saved.length === 1
                      ? t.atelier.recipeSingular
                      : t.atelier.recipesPlural,
                })}
          </span>
        </div>
      )}
      {tab === 'receitas' && !!visibleRecipes.length && (
        <ul
          ref={listRef}
          className="atelier-cards-grid saved-swatches"
          aria-label={t.atelier.savedRecipesLabel}
        >
          {visibleRecipes.map((recipe) => {
            const totalDrops = recipe.paints.reduce(
              (sum, paint) => sum + paint.drops,
              0,
            );
            return (
              <li key={recipe.id} className="atelier-recipe-card">
                <button
                  className="atelier-card-hero"
                  onClick={() => onLoad(recipe)}
                >
                  <div
                    className="atelier-card-swatch"
                    style={{ background: recipe.hex }}
                    aria-hidden="true"
                  >
                    <span className="paint-square-hex">
                      {recipe.hex.toUpperCase()} · {totalDrops}{' '}
                      {totalDrops === 1
                        ? t.common.dropSingular
                        : t.common.dropsPlural}
                    </span>
                  </div>
                  <div className="atelier-card-body">
                    <strong>
                      {recipe.name}
                      <span className="sr-only"> · </span>
                    </strong>
                    <div className="atelier-pigment-strip" aria-hidden="true">
                      {recipe.paints.slice(0, 5).map((paint, idx) => (
                        <span
                          key={idx}
                          className="atelier-pigment-chip"
                          title={`${paint.drops}× ${paint.name}`}
                        >
                          <i style={{ background: paint.hex }} />
                          {paint.drops}× {paint.name}
                        </span>
                      ))}
                    </div>
                    <RecipeApplication recipe={recipe} />
                    <span className="swatch-link">
                      {t.atelier.openInMixer}{' '}
                      <ArrowUpRight size={15} aria-hidden="true" />
                    </span>
                  </div>
                </button>
                <div className="saved-actions">
                  <label className="studio-filter-toggle atelier-compare-toggle">
                    <input
                      type="checkbox"
                      checked={compare.includes(recipe.id)}
                      disabled={
                        compare.length >= 2 && !compare.includes(recipe.id)
                      }
                      onChange={(event) =>
                        setCompare((old) =>
                          event.target.checked
                            ? [...old, recipe.id]
                            : old.filter((id) => id !== recipe.id),
                        )
                      }
                    />{' '}
                    {t.atelier.compareToggle}
                  </label>
                  <div className="atelier-icon-actions">
                    {onCorrect && (
                      <button
                        type="button"
                        className="paint-square-action"
                        aria-label={`${t.mixer.correctThisMix}: ${recipe.name}`}
                        title={t.mixer.correctThisMix}
                        onClick={() =>
                          onCorrect(
                            recipe.hex,
                            Math.max(1, totalDrops),
                            recipe.paints,
                          )
                        }
                      >
                        <Pipette size={15} aria-hidden="true" />
                      </button>
                    )}
                    {onOpenCel && (
                      <button
                        type="button"
                        className="paint-square-action"
                        aria-label={`Ver ${recipe.name} em Pintura 2D e 3D`}
                        title="Pintura 2D & 3D"
                        onClick={() => onOpenCel(recipe.hex, recipe.name)}
                      >
                        <Paintbrush size={15} aria-hidden="true" />
                      </button>
                    )}
                    <button
                      type="button"
                      className="paint-square-action"
                      aria-label={`Compartilhar ${recipe.name}`}
                      title="Copiar link da receita"
                      onClick={async () => {
                        try {
                          const url = `${window.location.origin}/misturar-tintas?m=${encodeMixShareParam(recipe)}`;
                          await copyTextToClipboard(url);
                          notify('Link da receita copiado.');
                        } catch {
                          notify('Não foi possível copiar o link.', true);
                        }
                      }}
                    >
                      <Link2 size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="paint-square-action"
                      aria-label={`Levar tintas de ${recipe.name} ao Orçamento`}
                      title="Levar tintas ao Orçamento"
                      onClick={async () => {
                        try {
                          const result = await addPaintsToBudgetDraft(
                            recipe.paints.map((paint) => ({
                              brand: paint.brand || recipe.name,
                              name: paint.name,
                              code: paint.code,
                              range: paint.range,
                            })),
                          );
                          notify(
                            result.added
                              ? 'Tintas da receita nos materiais do Orçamento.'
                              : 'Essas tintas já estão no Orçamento.',
                          );
                          onOpenBudget?.();
                        } catch {
                          notify(
                            'Não foi possível atualizar o Orçamento.',
                            true,
                          );
                        }
                      }}
                    >
                      <Calculator size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="paint-square-action"
                      aria-haspopup="dialog"
                      aria-label={formatMessage(t.atelier.editNotesAria, {
                        name: recipe.name,
                      })}
                      title={formatMessage(t.atelier.editNotesAria, {
                        name: recipe.name,
                      })}
                      onClick={() => {
                        setNoteRecipe(recipe);
                        setNote(recipe.applicationNote ?? '');
                        noteDialog.current?.showModal();
                      }}
                    >
                      <Pencil size={15} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="paint-square-action"
                      aria-label={t.atelier.deleteRecipeAria}
                      title={`${t.atelier.deleteTitle}: ${recipe.name}`}
                      onClick={() => setPendingDelete(recipe)}
                    >
                      <Trash2 size={15} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {tab === 'receitas' && !!compare.length && (
        <section className="tool-results">
          <h2>{t.atelier.compareTitle}</h2>
          <div className="comparison-swatches">
            {saved
              .filter((recipe) => compare.includes(recipe.id))
              .map((recipe) => (
                <section key={recipe.id}>
                  <div
                    className="swatch-block"
                    style={{ background: recipe.hex }}
                    aria-hidden="true"
                  />
                  <h3>{recipe.name}</h3>
                  <ul>
                    {recipe.paints.map((paint, index) => (
                      <li key={index}>
                        {paint.drops}{' '}
                        {paint.drops === 1
                          ? t.common.dropSingular
                          : t.common.dropsPlural}{' '}
                        ·{' '}
                        {[paintBrandLabel(paint.brand), paint.name]
                          .filter(Boolean)
                          .join(' ')}
                      </li>
                    ))}
                  </ul>
                  <RecipeApplication recipe={recipe} />
                </section>
              ))}
          </div>
        </section>
      )}
      <div className="atelier-backup-row">
        <button
          type="button"
          className="tool-secondary"
          aria-haspopup="dialog"
          onClick={() => backupDialog.current?.showModal()}
        >
          <Archive size={18} aria-hidden="true" /> {t.atelier.backupTitle}
        </button>
      </div>
      <StudioDialog dialogRef={backupDialog} title={t.atelier.backupTitle}>
        <div className="atelier-backup-body">
          <p>{t.atelier.backupSubtitle}</p>
          {readPersistenceDenied() && (
            <p className="muted">
              <small>{t.common.storageEvictWarning}</small>
            </p>
          )}
          <button
            className="tool-secondary"
            onClick={() => void exportBackup()}
          >
            {t.atelier.exportFull}
          </button>
          <button
            className="tool-secondary"
            disabled={!saved.length}
            onClick={() => {
              try {
                const fresh = readRecipes();
                setSaved(fresh);
                downloadBackup(
                  JSON.stringify({ version: 1, recipes: fresh }),
                  'minipaint-receitas.json',
                );
              } catch {
                notify(t.atelier.exportError, true);
              }
            }}
          >
            {t.atelier.exportRecipesOnly}
          </button>
          <label className="tool-secondary studio-file-btn">
            <Upload size={14} aria-hidden="true" />
            <span>{t.atelier.importBackup}</span>
            <input
              type="file"
              className="sr-only"
              accept=".json,application/json"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void importBackup(file);
                event.target.value = '';
              }}
            />
          </label>
          {importReport && (
            <section aria-live="polite" className="atelier-import-report">
              <h3>{t.atelier.importReportTitle}</h3>
              {importReport.aborted && (
                <p role="alert">{t.atelier.importReportAborted}</p>
              )}
              <ul>
                {importReport.entries.map((entry) => {
                  const sectionLabel = {
                    recipes: t.atelier.sectionRecipes,
                    bench: t.atelier.sectionBench,
                    owned: t.atelier.sectionOwned,
                    wishlist: t.atelier.sectionWishlist,
                    custom: t.atelier.sectionCustom,
                    budget: t.atelier.sectionBudget,
                    academy: t.atelier.sectionAcademy,
                    preferences: t.atelier.sectionPreferences,
                  }[entry.section];
                  return (
                    <li key={entry.section}>
                      {entry.status === 'restored'
                        ? formatMessage(t.atelier.importReportRestored, {
                            section: sectionLabel,
                            count: entry.count,
                          })
                        : entry.status === 'absent'
                          ? formatMessage(t.atelier.importReportAbsent, {
                              section: sectionLabel,
                            })
                          : formatMessage(t.atelier.importReportInvalid, {
                              section: sectionLabel,
                            })}
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
          <div className="studio-dialog-actions">
            <button
              type="button"
              className="tool-primary"
              onClick={() => backupDialog.current?.close()}
            >
              Pronto
            </button>
          </div>
        </div>
      </StudioDialog>
      <StudioDialog
        dialogRef={noteDialog}
        title={t.atelier.editNotesTitle}
        onCancel={(event) => {
          if (savingNote) event.preventDefault();
        }}
      >
        <form
          onSubmit={async (event) => {
            event.preventDefault();
            if (!noteRecipe || savingNote) return;
            setSavingNote(true);
            const result = await persist((current) => {
              if (!current.some((recipe) => recipe.id === noteRecipe.id)) {
                throw new Error('Recipe no longer exists');
              }
              return current.map((recipe) =>
                recipe.id === noteRecipe.id
                  ? { ...recipe, applicationNote: note.trim() || undefined }
                  : recipe,
              );
            });
            setSavingNote(false);
            if (result) noteDialog.current?.close();
          }}
        >
          <label>
            {t.atelier.editNotesLabel}
            <textarea
              value={note}
              rows={2}
              maxLength={240}
              onChange={(event) => setNote(event.target.value)}
            />
          </label>
          {noteRecipe && (
            <Suspense fallback={<p role="status">{t.loadingTool}</p>}>
              <BenchPhotos key={noteRecipe.id} recipeId={noteRecipe.id} />
            </Suspense>
          )}
          <div className="studio-dialog-actions">
            <button
              type="button"
              className="tool-secondary"
              disabled={savingNote}
              onClick={() => noteDialog.current?.close()}
            >
              {t.common.cancel}
            </button>
            <button
              type="submit"
              className="tool-primary"
              disabled={savingNote}
            >
              {t.atelier.saveNotesButton}
            </button>
          </div>
        </form>
      </StudioDialog>
      <ConfirmDialog
        open={confirmRecovery}
        title={t.atelier.recoverTitle}
        description={t.atelier.recoverDesc}
        confirmLabel={t.atelier.recoverConfirm}
        onCancel={() => setConfirmRecovery(false)}
        onConfirm={async () => {
          setConfirmRecovery(false);
          setRecovering(true);
          try {
            const recipes = await recoverRecipes();
            setSaved(recipes);
            setCompare([]);
            setStorageError(false);
            notify(
              formatMessage(t.atelier.recoveredCount, {
                count: recipes.length,
              }),
            );
          } catch {
            notify(t.atelier.recoverError, true);
          } finally {
            setRecovering(false);
          }
        }}
      />
      <ConfirmDialog
        open={!!pendingDelete}
        title={t.atelier.deleteRecipeTitle}
        description={pendingDelete?.name ?? ''}
        confirmLabel={t.atelier.deleteRecipeConfirm}
        onCancel={() => setPendingDelete(undefined)}
        onConfirm={() => {
          const id = pendingDelete?.id;
          setPendingDelete(undefined);
          if (id) {
            void persist((current) => current.filter((item) => item.id !== id))
              .then(async (result) => {
                if (!result) return;
                const { deleteBenchPhotos } = await importWithChunkReload(
                  () => import('../../infrastructure/bench-photos-store'),
                );
                await deleteBenchPhotos(id);
              })
              .catch(() => notify(t.atelier.benchDeleteError, true));
          }
        }}
      />
    </div>
  );
}
