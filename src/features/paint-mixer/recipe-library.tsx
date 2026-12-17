import {
  mergeOwnedPaintIds,
  ownedPaintsStorageKey,
  readOwnedPaintIds,
} from '../../infrastructure/use-owned-paints';
import {
  mergeWishlistPaintIds,
  readWishlistPaintIds,
  wishlistPaintsStorageKey,
} from '../../infrastructure/use-wishlist-paints';
import { EmptyGuideSteps } from '../../ui/empty-guide-steps';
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
import {
  importWithChunkReload,
  lazyWithRetry,
} from '../../ui/lazy-retry';
import { Archive, ArrowUpRight, Pencil, Pipette, Plus, Trash2, Upload } from 'lucide-react';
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
import { downloadBlob } from '../../infrastructure/file-io';
import {
  buildAtelierBackupBlob,
  exceedsAtelierBackupLimit,
} from '../../infrastructure/atelier-backup';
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
      {recipe.applicationNote && (
        <small className="recipe-note">{recipe.applicationNote}</small>
      )}
    </div>
  );
}

export function RecipeLibrary({
  onLoad,
  onMix,
  onCorrect,
}: {
  onLoad: (recipe: SavedRecipe) => void;
  onMix: () => void;
  onCorrect?: (hex: string, drops: number, paints: RecipePaint[]) => void;
}) {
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
  const noteDialog = useRef<HTMLDialogElement>(null);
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
      if (
        new URLSearchParams(location.search).get('secao') !== 'backup'
      )
        return;
      const details = document.getElementById(
        'backup-completo',
      ) as HTMLDetailsElement | null;
      if (!details) return;
      details.open = true;
      details.scrollIntoView({ block: 'start' });
      details.querySelector('summary')?.focus({ preventScroll: true });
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
        notify('Não foi possível atualizar as receitas locais.', true);
      }
    }

    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, [notify]);

  async function persist(
    update: (current: SavedRecipe[]) => SavedRecipe[],
    message: () => string = () => 'Receitas atualizadas.',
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
      notify('Não foi possível gravar no navegador.', true);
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
      const blob = await buildAtelierBackupBlob(
        {
          recipes: saved,
          ownedPaints: readOwnedPaintIds(),
          wishlistPaints: readWishlistPaintIds(),
          budget: readBudgetHistory(),
          academy: readAcademyBackup(),
          preferences: readPreferencesBackup(),
        },
        streamBenchBackup(saved.map(({ id }) => id)),
      );
      downloadBlob(blob, 'pincel-guia-atelie.json');
    } catch (error) {
      notify(
        error instanceof Error && error.message === 'backup-too-large'
          ? 'O backup completo excede 128 MB. Use o backup só de receitas ou reduza o tamanho das fotos.'
          : 'Não foi possível exportar o caderno. Você ainda pode exportar só as receitas.',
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
      academyRaw: Record<string, string | null>,
      preferencesRaw: string | null,
    ) => {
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
        for (const [key, value] of Object.entries(academyRaw)) {
          if (value === null) localStorage.removeItem(key);
          else localStorage.setItem(key, value);
        }
        if (preferencesRaw === null) localStorage.removeItem(preferencesStorageKey);
        else localStorage.setItem(preferencesStorageKey, preferencesRaw);
        setSaved(readRecipes());
      } catch {
        // Ignore rollback failure when storage itself is locked.
      }
    };

    try {
      if (exceedsAtelierBackupLimit(file.size)) {
        notify(
          'O arquivo de backup excede o limite seguro de 128 MB no navegador.',
          true,
        );
        return;
      }
      if (navigator.storage?.estimate) {
        const { quota, usage } = await navigator.storage.estimate();
        // Photos land decoded (~3/4 of their base64 size in the file);
        // demanding 1.25x the file size refused legitimate restores in
        // the same browser that generated the backup. Rollback covers
        // a genuine quota failure mid-import.
        if (
          typeof quota === 'number' &&
          typeof usage === 'number' &&
          quota - usage < file.size * 0.85
        ) {
          notify(
            'Espaço insuficiente no navegador para importar este backup sem perda de dados.',
            true,
          );
          return;
        }
      }
      const data = JSON.parse(await file.text());
      if (
        ![1, 2, 3, 4].includes(data.version) ||
        !Array.isArray(data.recipes) ||
        !data.recipes.every(isSavedRecipe)
      ) {
        throw new Error();
      }
      const incoming = data.recipes as SavedRecipe[];
      const benchModule =
        data.version >= 2
          ? await importWithChunkReload(
              () => import('../../infrastructure/bench-photos-store'),
            )
          : undefined;
      if (
        benchModule &&
        (!Array.isArray(data.bench) ||
          !data.bench.every(benchModule.isBenchBackupEntry))
      ) {
        throw new Error();
      }
      const budget =
        data.version >= 3 ? parseBudgetHistory(data.budget) : undefined;
      if (
        budget &&
        (!Array.isArray(data.ownedPaints) ||
          !data.ownedPaints.every((id: unknown) => typeof id === 'string'))
      ) {
        throw new Error('Backup de estoque inválido.');
      }
      if (
        data.version >= 4 &&
        ((data.academy !== undefined && !isAcademyBackupPayload(data.academy)) ||
          (data.preferences !== undefined &&
            !isStudioPreferencesBackup(data.preferences)))
      ) {
        throw new Error('Backup da Academia ou preferências inválido.');
      }

      const prevRecipesRaw = readRawRecipes();
      const prevBudgetRaw = localStorage.getItem(materialCostDraftKey);
      const prevOwnedRaw = localStorage.getItem(ownedPaintsStorageKey);
      const prevWishlistRaw = localStorage.getItem(wishlistPaintsStorageKey);
      const prevAcademyRaw: Record<string, string | null> = {
        [academyLessonsStorageKey]: localStorage.getItem(academyLessonsStorageKey),
        [skillTreeStorageKey]: localStorage.getItem(skillTreeStorageKey),
        [skillTreeStepsStorageKey]: localStorage.getItem(skillTreeStepsStorageKey),
        [checklistStorageKey]: localStorage.getItem(checklistStorageKey),
        [academyResumeStorageKey]: localStorage.getItem(academyResumeStorageKey),
      };
      const prevPreferencesRaw = localStorage.getItem(preferencesStorageKey);

      let added = 0;
      const ids = new Map<string, string>();
      const nextRecipes = await updateRecipes((current) => {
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

      let restoredBench: RestoredBenchBackup | undefined;
      try {
        if (benchModule) {
          restoredBench = await benchModule.restoreBenchBackup(
            data.bench,
            ids,
          );
        }
        if (budget) {
          await mergeBudgetHistory(budget);
          mergeOwnedPaintIds(data.ownedPaints);
        }
        if (
          Array.isArray(data.wishlistPaints) &&
          data.wishlistPaints.every((id: unknown) => typeof id === 'string')
        ) {
          mergeWishlistPaintIds(data.wishlistPaints);
        }
        if (data.version >= 4) {
          if (data.academy) restoreAcademyBackup(data.academy);
          if (data.preferences) restorePreferencesBackup(data.preferences);
        }
      } catch (restoreError) {
        // restoreBenchBackup rolls itself back; only a failed rollback
        // carries the ids that still need removing.
        if (!restoredBench && restoreError && typeof restoreError === 'object') {
          restoredBench = (
            restoreError as { restoredBench?: RestoredBenchBackup }
          ).restoredBench;
        }
        restoreSnapshot(
          prevRecipesRaw,
          prevBudgetRaw,
          prevOwnedRaw,
          prevWishlistRaw,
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
        notify(
          benchRolledBack
            ? 'Não houve espaço suficiente no navegador para restaurar fotos, estoque ou histórico. Nenhuma alteração parcial foi mantida.'
            : 'Não houve espaço suficiente no navegador para restaurar o backup. Receitas, estoque e histórico foram revertidos, mas fotos da peça importadas podem ter permanecido neste navegador.',
          true,
        );
        return;
      }

      setSaved(nextRecipes);
      setStorageError(false);
      setCompare((list) =>
        list.filter((id) => nextRecipes.some((recipe) => recipe.id === id)),
      );
      if (benchModule) {
        void requestStudioPersistence();
        notify(
          incoming.length > 0
            ? `Backup do Ateliê restaurado. Receitas adicionadas: ${added}. Duplicadas ignoradas: ${incoming.length - added}.`
            : 'Backup do Ateliê restaurado.',
        );
      } else {
        notify(
          'Receitas adicionadas: ' +
            added +
            '. Duplicadas ignoradas: ' +
            (incoming.length - added) +
            '.',
        );
      }
    } catch {
      notify('Backup inválido ou indisponível.', true);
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
      {!saved.length && !storageError && (
        <section className="tool-surface atelier-empty">
          <h2>{t.atelier.empty}</h2>
          <button className="tool-primary" onClick={onMix}>
            <Plus size={18} aria-hidden="true" /> {t.atelier.newMix}
          </button>
          <EmptyGuideSteps guide={t.guides.atelier} />
        </section>
      )}
      {storageError && (
        <section className="tool-surface">
          <p role="alert">
            Receitas locais indisponíveis. Você pode baixar os dados originais e
            recuperar os registros válidos.
          </p>
          <button
            type="button"
            className="tool-secondary"
            onClick={() => {
              try {
                const raw = readRawRecipes();
                if (raw === null)
                  notify('Nenhum dado original disponível.', true);
                else downloadBackup(raw, 'minipaint-dados-originais.json');
              } catch {
                notify('Não foi possível ler os dados originais.', true);
              }
            }}
          >
            Baixar dados originais
          </button>
          <button
            type="button"
            className="tool-secondary"
            disabled={recovering}
            onClick={() => setConfirmRecovery(true)}
          >
            Recuperar receitas válidas
          </button>
        </section>
      )}
      {!!saved.length && (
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
      {!!saved.length && !visibleRecipes.length && (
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
      {!!saved.length && (
        <div className="atelier-summary-row">
          <p className="muted" role="status">
            {compare.length === 2
              ? t.atelier.compareActive
              : t.atelier.compareHint}
          </p>
          <span className="studio-tag-pill is-neutral">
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
      {!!visibleRecipes.length && (
        <ul
          ref={listRef}
          className="atelier-cards-grid saved-swatches"
          aria-label="Receitas salvas"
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
                          onCorrect(recipe.hex, Math.max(1, totalDrops), recipe.paints)
                        }
                      >
                        <Pipette size={15} aria-hidden="true" />
                      </button>
                    )}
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
      {!!compare.length && (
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
      <details className="studio-disclosure atelier-backup" id="backup-completo">
        <summary>
          <Archive size={18} aria-hidden="true" /> {t.atelier.backupTitle}
        </summary>
        <p>{t.atelier.backupSubtitle}</p>
        {readPersistenceDenied() && (
          <p className="muted">
            <small>{t.common.storageEvictWarning}</small>
          </p>
        )}
        <button className="tool-secondary" onClick={() => void exportBackup()}>
          {t.atelier.exportFull}
        </button>
        <button
          className="tool-secondary"
          disabled={!saved.length}
          onClick={() =>
            downloadBackup(
              JSON.stringify({ version: 1, recipes: saved }),
              'minipaint-receitas.json',
            )
          }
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
      </details>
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
        title="Recuperar receitas válidas?"
        description="Uma cópia dos dados originais será guardada neste navegador. A lista voltará a mostrar os registros que puderem ser lidos."
        confirmLabel="Recuperar receitas"
        onCancel={() => setConfirmRecovery(false)}
        onConfirm={async () => {
          setConfirmRecovery(false);
          setRecovering(true);
          try {
            const recipes = await recoverRecipes();
            setSaved(recipes);
            setCompare([]);
            setStorageError(false);
            notify(String(recipes.length) + ' receita(s) recuperada(s).');
          } catch {
            notify(
              'Não foi possível recuperar as receitas neste navegador.',
              true,
            );
          } finally {
            setRecovering(false);
          }
        }}
      />
      <ConfirmDialog
        open={!!pendingDelete}
        title="Excluir receita?"
        description={pendingDelete?.name ?? ''}
        confirmLabel="Excluir receita"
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
              .catch(() =>
                notify('Não foi possível remover as fotos da peça.', true),
              );
          }
        }}
      />
    </div>
  );
}
