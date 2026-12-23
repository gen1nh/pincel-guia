import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Check, MoreHorizontal, Plus, Trash2 } from 'lucide-react';
import {
  budgetRateKinds,
  budgetStageKinds,
  createBudgetStage,
  defaultServiceLevels,
  materialRoles,
  rateForKind,
  stagesForPreset,
  workFromProfile,
  type AtelierProfile,
  type BudgetChannel,
  type BudgetRateKind,
  type BudgetStage,
  type BudgetStageKind,
  type BudgetWork,
  type MaterialRole,
  type ServiceLevelDefinition,
} from '../../domain/budget/model';
import {
  canonicalBudgetNumber,
  parseBudgetNumber,
  type BudgetQuote,
  type BudgetWarning,
} from '../../domain/budget/quote';
import { formatMessage, type UiDictionary } from '../../domain/i18n';
import type { MaterialCostDraft } from '../../infrastructure/material-cost-draft-store';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { StudioDialog } from '../../ui/studio-dialog';

export type BudgetSave = (
  change: (current: MaterialCostDraft) => MaterialCostDraft,
) => void;

type FlowCopy = UiDictionary['budgetFlow'];

/* ------------------------------------------------------------------ */
/* Localized labels                                                    */
/* ------------------------------------------------------------------ */

const levelLabelKeys: Record<string, keyof FlowCopy> = {
  'with-supports': 'levelWithSupports',
  'raw-clean': 'levelRawClean',
  finished: 'levelFinished',
  primer: 'levelPrimer',
  'paint-simple': 'levelPaintSimple',
  'paint-detailed': 'levelPaintDetailed',
  'paint-premium': 'levelPaintPremium',
  custom: 'levelCustom',
};

const levelInclusionKeys: Record<string, keyof FlowCopy> = {
  'with-supports': 'inclusionWithSupports',
  'raw-clean': 'inclusionRawClean',
  finished: 'inclusionFinished',
  primer: 'inclusionPrimer',
  'paint-simple': 'inclusionPaintSimple',
  'paint-detailed': 'inclusionPaintDetailed',
  'paint-premium': 'inclusionPaintPremium',
  custom: 'inclusionCustom',
};

export function levelLabel(
  t: UiDictionary,
  level: ServiceLevelDefinition,
): string {
  if (level.custom && level.label?.trim()) return level.label.trim();
  const key = levelLabelKeys[level.id];
  return key
    ? String(t.budgetFlow[key])
    : level.label?.trim() || t.budgetFlow.levelCustom;
}

export function levelInclusion(
  t: UiDictionary,
  level: ServiceLevelDefinition,
): string {
  if (level.custom && level.inclusions?.trim()) return level.inclusions.trim();
  const key = levelInclusionKeys[level.id];
  return key
    ? String(t.budgetFlow[key])
    : level.inclusions?.trim() || t.budgetFlow.inclusionCustom;
}

/** Every level the user could pick, enabled or not (for labels/history). */
export function allServiceLevels(
  profile: AtelierProfile,
): ServiceLevelDefinition[] {
  return [...defaultServiceLevels, ...profile.customLevels].sort(
    (a, b) => a.rank - b.rank,
  );
}

export function findLevel(
  profile: AtelierProfile,
  work: BudgetWork,
): ServiceLevelDefinition {
  return (
    allServiceLevels(profile).find(
      (level) => level.id === work.selectedLevelId,
    ) ??
    allServiceLevels(profile).find(
      (level) => level.rank === work.selectedLevelRank,
    ) ?? {
      id: work.selectedLevelId || 'custom',
      rank: work.selectedLevelRank,
    }
  );
}

const stageKindKeys: Record<BudgetStageKind, keyof FlowCopy> = {
  preparation: 'stagePreparation',
  printing: 'stagePrinting',
  washing: 'stageWashing',
  supportRemoval: 'stageSupportRemoval',
  finishing: 'stageFinishing',
  primer: 'stagePrimer',
  painting: 'stagePainting',
  varnish: 'stageVarnish',
  packaging: 'stagePackaging',
  service: 'stageService',
  manual: 'stageManual',
  custom: 'stageCustom',
};

export function stageKindLabel(t: UiDictionary, kind: BudgetStageKind) {
  return String(t.budgetFlow[stageKindKeys[kind]]);
}

export function stageLabel(t: UiDictionary, stage: BudgetStage) {
  return stage.label.trim() || stageKindLabel(t, stage.kind);
}

const roleKeys: Record<MaterialRole, keyof FlowCopy> = {
  printing: 'rolePrinting',
  painting: 'rolePainting',
  consumable: 'roleConsumable',
  packaging: 'rolePackaging',
  other: 'roleOther',
};

export function roleLabel(t: UiDictionary, role: MaterialRole) {
  return String(t.budgetFlow[roleKeys[role]]);
}

const rateKeys: Record<Exclude<BudgetRateKind, 'fixed'>, keyof FlowCopy> = {
  machine: 'rateMachine',
  finishing: 'rateFinishing',
  painting: 'ratePainting',
  manual: 'rateManual',
};

export function rateLabel(
  t: UiDictionary,
  kind: Exclude<BudgetRateKind, 'fixed'>,
) {
  return String(t.budgetFlow[rateKeys[kind]]);
}

const warningKeys: Record<BudgetWarning, keyof FlowCopy> = {
  'estimated-price': 'warnEstimatedPrice',
  'zero-material': 'warnZeroMaterial',
  'packaging-duplicate': 'warnPackagingDuplicate',
  'consumable-overhead-duplicate': 'warnConsumableOverhead',
  'machine-consumable-duplicate': 'warnMachineConsumable',
  'stage-material-duplicate': 'warnStageMaterial',
  'failure-without-base': 'warnFailureBase',
  'failure-high': 'warnFailureHigh',
  'gross-up-high': 'warnGrossUpHigh',
  'shipping-external': 'warnShippingExternal',
  'free-shipping-applied': 'warnFreeShipping',
  'minimum-applied': 'warnMinimum',
  'no-human-time': 'warnNoHumanTime',
  'deposit-full': 'warnDepositFull',
};

export function warningText(t: UiDictionary, warning: BudgetWarning) {
  return String(t.budgetFlow[warningKeys[warning]]);
}

export function invalidFieldLabel(
  t: UiDictionary,
  field: string,
  stages: readonly BudgetStage[],
): string {
  const bf = t.budgetFlow;
  const labels: Record<string, string> = {
    pieces: t.budgetFull.pieceCount,
    setup: bf.setup,
    minimum: bf.minimum,
    failurePercent: bf.failure,
    packaging: bf.packagingCost,
    overhead: bf.overhead,
    shipping: bf.shippingCost,
    freeShippingAbove: bf.freeAbove,
    urgency: bf.urgencyEnabled,
    depositPercent: bf.depositPercent,
    channelPercent: bf.channelPercent,
    channelFixed: bf.channelFixed,
    taxPercent: bf.taxPercent,
    margin: bf.marginPercent,
    grossUp: bf.grossUpHint,
  };
  if (labels[field]) return labels[field];
  if (field.startsWith('material:')) return t.budget.itemsTitle;
  const stageMatch = /^stage:(.+):(hours|rate|fixed|label)$/.exec(field);
  if (stageMatch) {
    const stage = stages.find((item) => item.id === stageMatch[1]);
    const name = stage ? stageLabel(t, stage) : bf.flowTitle;
    const part =
      stageMatch[2] === 'hours'
        ? bf.hours
        : stageMatch[2] === 'rate'
          ? bf.rate
          : stageMatch[2] === 'fixed'
            ? bf.fixed
            : bf.stageName;
    return `${name} · ${part}`;
  }
  return bf.invalidGeneric;
}

/* ------------------------------------------------------------------ */
/* Client-facing proposal lines (shared by preview and exporters)      */
/* ------------------------------------------------------------------ */

export type ClientProposalLines = {
  scopeLines: string[];
  conditionLines: string[];
  details: string[];
  packages?: Array<{ label: string; total: number; selected?: boolean }>;
};

export function buildClientProposalLines({
  draft,
  levels,
  quote,
  t,
  currency,
}: {
  draft: MaterialCostDraft;
  levels: readonly ServiceLevelDefinition[];
  quote: BudgetQuote;
  t: UiDictionary;
  currency: Intl.NumberFormat;
}): ClientProposalLines {
  const bf = t.budgetFlow;
  const { work, stages, profile } = draft;
  const selected = findLevel(profile, work);
  const includedStages = stages.filter(
    (stage) => stage.enabled && stage.levelRank <= work.selectedLevelRank,
  );
  const scopeLines = [
    `${bf.serviceLevel}: ${levelLabel(t, selected)}`,
    levelInclusion(t, selected),
    ...includedStages.map((stage) => stageLabel(t, stage)),
  ];

  const conditionLines: string[] = [];
  const shippingWhere = [
    work.shippingPlatform.trim(),
    work.shippingDestination.trim(),
  ]
    .filter(Boolean)
    .join(' · ');
  if (work.shippingMode === 'external') {
    conditionLines.push(
      shippingWhere
        ? `${bf.shippingExternalLine} (${shippingWhere})`
        : bf.shippingExternalLine,
    );
  } else if (work.shippingMode === 'embedded') {
    conditionLines.push(bf.shippingIncludedLine);
  } else if (
    work.shippingMode === 'freeAbove' &&
    quote.shippingCharge === 0 &&
    quote.shippingCost > 0
  ) {
    conditionLines.push(bf.shippingFreeLine);
  } else if (quote.shippingCharge > 0) {
    conditionLines.push(
      `${bf.shippingCharge}: ${currency.format(quote.shippingCharge)}${shippingWhere ? ` (${shippingWhere})` : ''}`,
    );
  }
  if (work.depositEnabled && quote.depositAmount > 0) {
    conditionLines.push(
      formatMessage(bf.depositLine, {
        deposit: currency.format(quote.depositAmount),
        balance: currency.format(quote.balanceAmount),
        terms: work.balanceTerms.trim() ? ` (${work.balanceTerms.trim()})` : '',
      }),
    );
  } else if (work.balanceTerms.trim()) {
    conditionLines.push(work.balanceTerms.trim());
  }
  if (work.productionTime.trim()) {
    conditionLines.push(
      formatMessage(bf.productionTimeLine, {
        value: work.productionTime.trim(),
      }),
    );
  }
  if (work.revisions.trim()) {
    conditionLines.push(
      formatMessage(bf.revisionsLine, { value: work.revisions.trim() }),
    );
  }
  if (work.photoApproval) conditionLines.push(bf.photoApprovalLine);
  if (work.cancellationTerms.trim()) {
    conditionLines.push(work.cancellationTerms.trim());
  }
  if (work.licenseNote.trim()) conditionLines.push(work.licenseNote.trim());

  const packageOptions = work.compareLevels
    ? quote.packages
        .filter((pkg) => pkg.valid && pkg.total > 0)
        .map((pkg) => {
          const level =
            levels.find((item) => item.id === pkg.levelId) ??
            ({ id: pkg.levelId, rank: pkg.rank } as ServiceLevelDefinition);
          return {
            label: levelLabel(t, level),
            total: pkg.total,
            selected: pkg.levelId === work.selectedLevelId,
          };
        })
    : undefined;
  // Levels with no extra stage/material price identically; showing the
  // same total five times reads as five different offers. Keep distinct
  // totals and always keep the selected level.
  const packages = packageOptions?.reduce<typeof packageOptions>(
    (kept, pkg) => {
      const last = kept[kept.length - 1];
      if (last && last.total === pkg.total) {
        if (pkg.selected) kept[kept.length - 1] = pkg;
        return kept;
      }
      kept.push(pkg);
      return kept;
    },
    [],
  );

  return {
    scopeLines,
    conditionLines,
    details: [...scopeLines, ...conditionLines],
    packages: packages?.length ? packages : undefined,
  };
}

/* ------------------------------------------------------------------ */
/* Complement patterns: modal + segmented tabs, never accordion       */
/* ------------------------------------------------------------------ */

export function BudgetDialog({
  title,
  closeLabel,
  onClose,
  children,
}: {
  title: string;
  closeLabel: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const element = dialog.current;
    if (element && !element.open) element.showModal();
  }, []);
  return (
    <StudioDialog
      dialogRef={dialog}
      title={title}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <div className="budget-dialog-body">{children}</div>
      <div className="studio-dialog-actions">
        <button type="button" className="tool-primary" onClick={onClose}>
          {closeLabel}
        </button>
      </div>
    </StudioDialog>
  );
}

export function BudgetTabs<T extends string>({
  tabs,
  active,
  onChange,
  label,
  numbered,
}: {
  tabs: readonly { id: T; label: string }[];
  active: T;
  onChange: (id: T) => void;
  label: string;
  /** Figma StepperEtapas: "2 Etapas", "3 Materiais"; the first step
      carries a check once it is no longer the active one. */
  numbered?: boolean;
}) {
  return (
    <div
      className={numbered ? 'budget-tabs is-stepper' : 'budget-tabs'}
      role="tablist"
      aria-label={label}
    >
      {tabs.map((tab, index) => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          aria-selected={active === tab.id}
          className={active === tab.id ? 'is-active' : undefined}
          onClick={() => onChange(tab.id)}
        >
          {numbered && index === 0 && active !== tab.id && (
            <Check size={16} aria-hidden="true" className="budget-step-check" />
          )}
          {numbered && index > 0 && <span aria-hidden="true">{index + 1}</span>}
          {tab.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Field primitives                                                    */
/* ------------------------------------------------------------------ */

/**
 * A field only wears the error outline after the person touched it (or
 * typed something invalid). Presets create empty hours/rate on purpose;
 * painting those red punishes the shortcut that was meant to help.
 */
function useShowInvalid(invalid: boolean | undefined, value: string) {
  const [touched, setTouched] = useState(false);
  return {
    show: Boolean(invalid && (touched || value.trim() !== '')),
    markTouched: () => setTouched(true),
  };
}

function NumField({
  label,
  value,
  onChange,
  invalid,
  suffix,
  prefix,
  placeholder,
  hint,
  ariaLabel,
  hideLabel,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  suffix?: string;
  /** Money fields read "R$ 0,00" in the Figma, never a bare number. */
  prefix?: string;
  placeholder?: string;
  hint?: string;
  ariaLabel?: string;
  /** Column header already names the field; keep the label for AT only. */
  hideLabel?: boolean;
}) {
  const { show, markTouched } = useShowInvalid(invalid, value);
  return (
    <label className="budget-flow-field">
      <span className={hideLabel ? 'sr-only' : undefined}>{label}</span>
      <span className="budget-flow-input">
        {prefix && (
          <span className="budget-flow-prefix" aria-hidden="true">
            {prefix}
          </span>
        )}
        <input
          inputMode="decimal"
          value={value}
          placeholder={placeholder}
          aria-label={ariaLabel}
          aria-invalid={show || undefined}
          onBlur={markTouched}
          onChange={(event) => onChange(event.target.value)}
        />
        {suffix && <span aria-hidden="true">{suffix}</span>}
      </span>
      {hint && <small>{hint}</small>}
    </label>
  );
}

function TextField({
  label,
  value,
  onChange,
  invalid,
  placeholder,
  wide,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  placeholder?: string;
  wide?: boolean;
}) {
  const { show, markTouched } = useShowInvalid(invalid, value);
  return (
    <label className={`budget-flow-field${wide ? ' is-wide' : ''}`}>
      <span>{label}</span>
      <span className="budget-flow-input">
        <input
          type="text"
          value={value}
          placeholder={placeholder}
          aria-invalid={show || undefined}
          onBlur={markTouched}
          onChange={(event) => onChange(event.target.value)}
        />
      </span>
    </label>
  );
}

function AreaField({
  label,
  value,
  onChange,
  hint,
  wide = true,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  wide?: boolean;
}) {
  return (
    <label className={`budget-flow-field${wide ? ' is-wide' : ''}`}>
      <span>{label}</span>
      <textarea
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint && <small>{hint}</small>}
    </label>
  );
}

function SelectField({
  label,
  value,
  onChange,
  invalid,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  invalid?: boolean;
  children: ReactNode;
}) {
  const { show, markTouched } = useShowInvalid(invalid, '');
  return (
    <label className="budget-flow-field">
      <span>{label}</span>
      <select
        value={value}
        aria-invalid={show || undefined}
        onBlur={markTouched}
        onChange={(event) => onChange(event.target.value)}
      >
        {children}
      </select>
    </label>
  );
}

function CheckField({
  label,
  checked,
  onChange,
  hint,
  wide,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  hint?: string;
  wide?: boolean;
}) {
  return (
    <label className={`budget-flow-check${wide ? ' is-wide' : ''}`}>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
    </label>
  );
}

/* ------------------------------------------------------------------ */
/* Service level + stages                                              */
/* ------------------------------------------------------------------ */

export function ServiceFlowSection({
  draft,
  levels,
  quote,
  save,
  currency,
  part,
}: {
  draft: MaterialCostDraft;
  levels: readonly ServiceLevelDefinition[];
  quote: BudgetQuote;
  save: BudgetSave;
  currency: Intl.NumberFormat;
  /** Free steps: 'work' = pieces + service level, 'stages' = stage rows. */
  part: 'work' | 'stages';
}) {
  const { t } = useStudioPreferences();
  const bf = t.budgetFlow;
  const { work, stages, profile, batch } = draft;
  const [pendingPreset, setPendingPreset] = useState<
    'resin' | 'print' | 'paint' | null
  >(null);
  const [openStageId, setOpenStageId] = useState<string | null>(null);
  const [activePreset, setActivePreset] = useState<
    'resin' | 'print' | 'paint' | null
  >(null);
  const invalid = new Set(quote.invalidFields);

  const selectableLevels = levels.some(
    (level) => level.id === work.selectedLevelId,
  )
    ? levels
    : [...levels, findLevel(profile, work)].sort((a, b) => a.rank - b.rank);

  function patchWork(patch: Partial<BudgetWork>) {
    save((current) => ({ ...current, work: { ...current.work, ...patch } }));
  }

  function patchStage(id: string, patch: Partial<BudgetStage>) {
    save((current) => ({
      ...current,
      stages: current.stages.map((stage) =>
        stage.id === id ? { ...stage, ...patch } : stage,
      ),
    }));
  }

  /**
   * One mechanism for "what is included": the marked stage. The service
   * level is only a shortcut that marks every stage up to its rank, in
   * plain sight; stages above the rank stay enabled in the data so the
   * comparative packages keep pricing them, they just show unmarked.
   */
  function applyLevel(level: ServiceLevelDefinition) {
    save((current) => ({
      ...current,
      work: {
        ...current.work,
        selectedLevelId: level.id,
        selectedLevelRank: level.rank,
      },
      stages: current.stages.map((stage) =>
        stage.levelRank <= level.rank && !stage.enabled
          ? { ...stage, enabled: true }
          : stage,
      ),
    }));
  }

  function toggleStage(stage: BudgetStage, included: boolean) {
    if (!included) {
      patchStage(stage.id, { enabled: false });
      return;
    }
    if (stage.levelRank <= work.selectedLevelRank) {
      patchStage(stage.id, { enabled: true });
      return;
    }
    // Marking a stage above the current level raises the level to it,
    // so "marked" always means "included" and the proposal label stays
    // honest about the scope that was just added.
    const level = [...selectableLevels]
      .filter((item) => item.rank >= stage.levelRank)
      .sort((a, b) => a.rank - b.rank)[0];
    const rank = level?.rank ?? stage.levelRank;
    save((current) => ({
      ...current,
      work: {
        ...current.work,
        selectedLevelId: level?.id ?? current.work.selectedLevelId,
        selectedLevelRank: rank,
      },
      stages: current.stages.map((item) =>
        item.id === stage.id || item.levelRank <= rank
          ? { ...item, enabled: true }
          : item,
      ),
    }));
  }

  function requestPreset(preset: 'resin' | 'print' | 'paint') {
    // Replacing the stage list is destructive only when the person
    // already typed hours or values; confirm exactly then (C11/C39).
    const hasTypedValues = stages.some(
      (stage) =>
        stage.hours.trim() !== '' ||
        stage.fixed.trim() !== '' ||
        stage.rate.trim() !== '',
    );
    if (hasTypedValues) setPendingPreset(preset);
    else applyPreset(preset);
  }

  function applyPreset(preset: 'resin' | 'print' | 'paint') {
    setPendingPreset(null);
    setActivePreset(preset);
    const preferredId = preset === 'print' ? 'raw-clean' : 'paint-simple';
    const preferred = levels.find((level) => level.id === preferredId);
    setOpenStageId(null);
    save((current) => ({
      ...current,
      stages: stagesForPreset(preset, current.profile),
      work: preferred
        ? {
            ...current.work,
            selectedLevelId: preferred.id,
            selectedLevelRank: preferred.rank,
          }
        : current.work,
    }));
  }

  const pendingStages = stages.filter(
    (stage) =>
      stage.enabled &&
      stage.levelRank <= work.selectedLevelRank &&
      (invalid.has(`stage:${stage.id}:hours`) ||
        invalid.has(`stage:${stage.id}:rate`) ||
        invalid.has(`stage:${stage.id}:fixed`)),
  );
  const allMissingHoursAndRate =
    pendingStages.length > 0 &&
    pendingStages.every(
      (stage) =>
        invalid.has(`stage:${stage.id}:hours`) &&
        invalid.has(`stage:${stage.id}:rate`),
    );
  const pendingNote =
    pendingStages.length === 0
      ? null
      : allMissingHoursAndRate
        ? pendingStages.length === 1
          ? bf.missingHoursRateOne
          : formatMessage(bf.missingHoursRateMany, {
              count: pendingStages.length,
            })
        : pendingStages.length === 1
          ? bf.missingStageValuesOne
          : formatMessage(bf.missingStageValuesMany, {
              count: pendingStages.length,
            });

  return (
    <section
      className="tool-surface budget-flow"
      aria-labelledby="budget-flow-title"
    >
      <h2 id="budget-flow-title">
        {part === 'work' ? bf.stepWork : bf.stepStages}
      </h2>
      {part === 'work' && (
        <>
          <div className="budget-flow-top">
            <NumField
              label={t.budgetFull.pieceCount}
              value={batch}
              invalid={invalid.has('pieces')}
              suffix={t.budgetFull.unitPieceShort}
              onChange={(value) =>
                save((current) => ({ ...current, batch: value }))
              }
            />
            <SelectField
              label={bf.serviceLevel}
              value={work.selectedLevelId}
              onChange={(id) => {
                const level = selectableLevels.find((item) => item.id === id);
                if (level) applyLevel(level);
              }}
            >
              {selectableLevels.map((level) => (
                <option key={level.id} value={level.id}>
                  {levelLabel(t, level)}
                </option>
              ))}
            </SelectField>
          </div>
          {findLevel(profile, work).id !== 'custom' && (
            <p className="budget-status-hint">
              {levelInclusion(t, findLevel(profile, work))}
            </p>
          )}
          {!quote.validPieces && (
            <p className="budget-status-hint is-pending">
              {t.budgetFull.invalidPiecesHint}
            </p>
          )}
        </>
      )}
      {part === 'stages' && (
        <>
          <div
            className="budget-flow-presets"
            role="group"
            aria-label={bf.presetLabel}
          >
            <span className="budget-flow-presets-label" aria-hidden="true">
              {bf.presetLabel}
            </span>
            <div className="budget-preset-segmented">
              <button
                type="button"
                className={
                  activePreset === 'resin'
                    ? 'budget-preset-btn is-active'
                    : 'budget-preset-btn'
                }
                aria-pressed={activePreset === 'resin'}
                aria-label={bf.presetResin}
                onClick={() => requestPreset('resin')}
              >
                {bf.presetResinShort}
              </button>
              <button
                type="button"
                className={
                  activePreset === 'print'
                    ? 'budget-preset-btn is-active'
                    : 'budget-preset-btn'
                }
                aria-pressed={activePreset === 'print'}
                aria-label={bf.presetPrint}
                onClick={() => requestPreset('print')}
              >
                {bf.presetPrintShort}
              </button>
              <button
                type="button"
                className={
                  activePreset === 'paint'
                    ? 'budget-preset-btn is-active'
                    : 'budget-preset-btn'
                }
                aria-pressed={activePreset === 'paint'}
                aria-label={bf.presetPaint}
                onClick={() => requestPreset('paint')}
              >
                {bf.presetPaintShort}
              </button>
            </div>
          </div>

          {pendingPreset && (
            <BudgetDialog
              title={bf.presetLabel}
              closeLabel={t.common.close}
              onClose={() => setPendingPreset(null)}
            >
              <p className="budget-status-hint">{bf.presetHint}</p>
              <div className="pg-actions pg-actions--pair">
                <button
                  type="button"
                  className="tool-secondary"
                  onClick={() => setPendingPreset(null)}
                >
                  {t.common.cancel}
                </button>
                <button
                  type="button"
                  className="tool-danger"
                  onClick={() => applyPreset(pendingPreset)}
                >
                  {bf.presetLabel}
                </button>
              </div>
            </BudgetDialog>
          )}
          {pendingNote && (
            <p className="budget-calm-note" role="status">
              {pendingNote}
            </p>
          )}

          {stages.length === 0 ? (
            <p className="budget-empty-banner">{bf.noStages}</p>
          ) : (
            <div className="budget-stage-stack">
              {stages.map((stage, index) => {
                const cost = quote.stageCosts[index];
                const included =
                  stage.enabled && stage.levelRank <= work.selectedLevelRank;
                const name = stageLabel(t, stage);
                return (
                  <article
                    key={stage.id}
                    className="budget-stage-card"
                    data-inactive={!included || undefined}
                    aria-label={name}
                  >
                    <div className="budget-stage-row">
                      <label className="budget-stage-include">
                        <input
                          type="checkbox"
                          checked={included}
                          aria-label={`${bf.stageEnabled}: ${name}`}
                          onChange={(event) =>
                            toggleStage(stage, event.target.checked)
                          }
                        />
                        <span className="budget-stage-name">{name}</span>
                      </label>
                      {stage.billing === 'hourly' ? (
                        <>
                          <NumField
                            hideLabel
                            label={bf.hours}
                            ariaLabel={`${bf.hours}: ${name}`}
                            value={stage.hours}
                            suffix="h"
                            invalid={invalid.has(`stage:${stage.id}:hours`)}
                            onChange={(value) =>
                              patchStage(stage.id, { hours: value })
                            }
                          />
                          <NumField
                            hideLabel
                            label={bf.rateShort}
                            ariaLabel={`${bf.rate}: ${name}`}
                            value={stage.rate}
                            prefix="R$"
                            suffix="/h"
                            invalid={invalid.has(`stage:${stage.id}:rate`)}
                            onChange={(value) =>
                              patchStage(stage.id, { rate: value })
                            }
                          />
                        </>
                      ) : (
                        <NumField
                          hideLabel
                          label={bf.fixed}
                          ariaLabel={`${bf.fixed}: ${name}`}
                          value={stage.fixed}
                          prefix="R$"
                          placeholder="0,00"
                          invalid={invalid.has(`stage:${stage.id}:fixed`)}
                          onChange={(value) =>
                            patchStage(stage.id, { fixed: value })
                          }
                        />
                      )}
                      <span
                        className="budget-stage-cost"
                        title={included ? undefined : bf.notInLevel}
                      >
                        {included
                          ? cost !== undefined && cost > 0
                            ? currency.format(cost)
                            : currency.format(0)
                          : 'Fora do nível'}
                      </span>
                      <button
                        type="button"
                        className="budget-icon-btn"
                        aria-haspopup="dialog"
                        aria-label={`${bf.stageAdjustments}: ${name}`}
                        title={bf.stageAdjustmentsShort}
                        onClick={() => setOpenStageId(stage.id)}
                      >
                        <MoreHorizontal size={18} aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
          {(() => {
            const stage = stages.find((item) => item.id === openStageId);
            if (!stage) return null;
            const fixedMaterialKind = [
              'primer',
              'varnish',
              'packaging',
            ].includes(stage.kind);
            return (
              <BudgetDialog
                title={`${bf.stageAdjustments}: ${stageLabel(t, stage)}`}
                closeLabel={t.common.close}
                onClose={() => setOpenStageId(null)}
              >
                <div className="budget-stage-adjustments">
                  <div className="budget-flow-grid">
                    <TextField
                      label={bf.stageName}
                      value={stage.label}
                      placeholder={stageKindLabel(t, stage.kind)}
                      invalid={invalid.has(`stage:${stage.id}:label`)}
                      onChange={(value) =>
                        patchStage(stage.id, { label: value })
                      }
                    />
                    <SelectField
                      label={bf.stageKind}
                      value={stage.kind}
                      onChange={(kind) => {
                        const nextKind = kind as BudgetStageKind;
                        const probe = createBudgetStage(nextKind, profile);
                        patchStage(stage.id, {
                          kind: nextKind,
                          rateKind: probe.rateKind,
                          rate:
                            stage.billing === 'hourly'
                              ? rateForKind(profile, probe.rateKind) ||
                                stage.rate
                              : stage.rate,
                        });
                      }}
                    >
                      {budgetStageKinds.map((kind) => (
                        <option key={kind} value={kind}>
                          {stageKindLabel(t, kind)}
                        </option>
                      ))}
                    </SelectField>
                    <SelectField
                      label={bf.basis}
                      value={stage.basis}
                      onChange={(basis) =>
                        patchStage(stage.id, {
                          basis: basis as BudgetStage['basis'],
                        })
                      }
                    >
                      <option value="job">{bf.basisJob}</option>
                      <option value="piece">{bf.basisPiece}</option>
                    </SelectField>
                    <SelectField
                      label={bf.billing}
                      value={stage.billing}
                      onChange={(billing) =>
                        patchStage(stage.id, {
                          billing: billing as BudgetStage['billing'],
                        })
                      }
                    >
                      <option value="hourly">{bf.billingHourly}</option>
                      <option value="fixed">{bf.billingFixed}</option>
                    </SelectField>
                    {stage.billing === 'hourly' && (
                      <SelectField
                        label={bf.rateKind}
                        value={stage.rateKind}
                        onChange={(kind) => {
                          const rateKind = kind as BudgetRateKind;
                          patchStage(stage.id, {
                            rateKind,
                            rate: rateForKind(profile, rateKind) || stage.rate,
                          });
                        }}
                      >
                        {budgetRateKinds
                          .filter((kind) => kind !== 'fixed')
                          .map((kind) => (
                            <option key={kind} value={kind}>
                              {rateLabel(
                                t,
                                kind as Exclude<BudgetRateKind, 'fixed'>,
                              )}
                            </option>
                          ))}
                      </SelectField>
                    )}
                    <SelectField
                      label={bf.fromLevel}
                      value={String(stage.levelRank)}
                      onChange={(rank) =>
                        patchStage(stage.id, { levelRank: Number(rank) })
                      }
                    >
                      <option value="0">{bf.alwaysIncluded}</option>
                      {selectableLevels.map((level) => (
                        <option key={level.id} value={level.rank}>
                          {levelLabel(t, level)}
                        </option>
                      ))}
                    </SelectField>
                  </div>
                  {stage.billing === 'fixed' && fixedMaterialKind && (
                    <>
                      <CheckField
                        label={bf.includesMaterial}
                        checked={Boolean(stage.includesMaterial)}
                        onChange={(checked) =>
                          patchStage(stage.id, {
                            includesMaterial: checked,
                          })
                        }
                      />
                      {!stage.includesMaterial && (
                        <p className="budget-status-hint">{bf.laborOnlyHint}</p>
                      )}
                    </>
                  )}
                  <button
                    type="button"
                    className="budget-text-btn is-destructive"
                    onClick={() => {
                      setOpenStageId(null);
                      save((current) => ({
                        ...current,
                        stages: current.stages.filter(
                          (item) => item.id !== stage.id,
                        ),
                      }));
                    }}
                  >
                    <Trash2 size={15} aria-hidden="true" /> {bf.removeStage}
                  </button>
                </div>
              </BudgetDialog>
            );
          })()}
          <div className="budget-flow-add">
            <button
              type="button"
              className="tool-primary"
              onClick={() =>
                save((current) => ({
                  ...current,
                  stages: [
                    ...current.stages,
                    createBudgetStage('manual', current.profile, 0),
                  ],
                }))
              }
            >
              {bf.addStage}
            </button>
          </div>
          <CheckField
            label={bf.compareLevels}
            checked={work.compareLevels}
            onChange={(checked) => patchWork({ compareLevels: checked })}
          />
        </>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Closing + client conditions                                         */
/* ------------------------------------------------------------------ */

export function ClosingSection({
  draft,
  quote,
  save,
  terms,
  onTermsChange,
  onOpenProfile,
  children,
}: {
  draft: MaterialCostDraft;
  quote: BudgetQuote;
  save: BudgetSave;
  /** Free-text observation for the client; conditions live only here. */
  terms: string;
  onTermsChange: (value: string) => void;
  onOpenProfile: () => void;
  /** Step title + segmented tabs, inside the first Figma panel. */
  children?: ReactNode;
}) {
  const { t } = useStudioPreferences();
  const bf = t.budgetFlow;
  const { work, profile } = draft;
  const invalid = new Set(quote.invalidFields);
  const grossUpInvalid = invalid.has('grossUp');

  function patch(patch: Partial<BudgetWork>) {
    save((current) => ({ ...current, work: { ...current.work, ...patch } }));
  }
  function patchChannelField(fields: Partial<BudgetWork>) {
    patch({ ...fields, channelId: '' });
  }

  return (
    <div className="budget-closing-stack">
      <section className="tool-surface budget-flow budget-closing">
        {children}
        <div className="budget-flow-grid">
          <NumField
            label={bf.marginPercent}
            value={work.margin}
            suffix="%"
            invalid={invalid.has('margin') || grossUpInvalid}
            onChange={(value) => patch({ margin: value })}
          />
          <NumField
            label={bf.setup}
            value={work.setup}
            prefix="R$"
            placeholder="0,00"
            invalid={invalid.has('setup')}
            onChange={(value) => patch({ setup: value })}
          />
          <NumField
            label={bf.minimum}
            value={work.minimum}
            prefix="R$"
            placeholder="0,00"
            invalid={invalid.has('minimum')}
            onChange={(value) => patch({ minimum: value })}
          />
          <SelectField
            label={bf.shippingMode}
            value={work.shippingMode}
            onChange={(mode) =>
              patch({ shippingMode: mode as BudgetWork['shippingMode'] })
            }
          >
            <option value="separate">{bf.shippingSeparate}</option>
            <option value="embedded">{bf.shippingEmbedded}</option>
            <option value="freeAbove">{bf.shippingFreeAbove}</option>
            <option value="external">{bf.shippingExternal}</option>
          </SelectField>
          {work.shippingMode !== 'external' && (
            <NumField
              label={bf.shippingCost}
              value={work.shipping}
              prefix="R$"
              placeholder="0,00"
              invalid={invalid.has('shipping')}
              onChange={(value) => patch({ shipping: value })}
            />
          )}
          {work.shippingMode === 'freeAbove' && (
            <NumField
              label={bf.freeAbove}
              value={work.freeShippingAbove}
              prefix="R$"
              placeholder="0,00"
              invalid={invalid.has('freeShippingAbove')}
              onChange={(value) => patch({ freeShippingAbove: value })}
            />
          )}
          <CheckField
            wide
            label={bf.depositEnabled}
            checked={work.depositEnabled}
            onChange={(checked) => patch({ depositEnabled: checked })}
          />
          <CheckField
            wide
            label={bf.urgencyEnabled}
            checked={work.urgencyEnabled}
            onChange={(checked) => patch({ urgencyEnabled: checked })}
          />
          {work.depositEnabled && (
            <>
              <NumField
                label={bf.depositPercent}
                value={work.depositPercent}
                suffix="%"
                invalid={invalid.has('depositPercent')}
                onChange={(value) => patch({ depositPercent: value })}
              />
              <TextField
                label={bf.balanceTerms}
                value={work.balanceTerms}
                onChange={(value) => patch({ balanceTerms: value })}
              />
            </>
          )}
          {work.urgencyEnabled && (
            <>
              <NumField
                label={bf.urgencyPercent}
                value={work.urgencyPercent}
                suffix="%"
                invalid={
                  invalid.has('urgency') || invalid.has('urgencyPercent')
                }
                onChange={(value) => patch({ urgencyPercent: value })}
              />
              <NumField
                label={bf.urgencyFixed}
                value={work.urgencyFixed}
                prefix="R$"
                placeholder="0,00"
                invalid={invalid.has('urgency') || invalid.has('urgencyFixed')}
                onChange={(value) => patch({ urgencyFixed: value })}
              />
            </>
          )}
        </div>
        {(work.shippingMode === 'external' ||
          work.shippingMode === 'freeAbove') && (
          <p className="budget-status-hint">{bf.shippingRuleHint}</p>
        )}
        {grossUpInvalid && (
          <p className="budget-status-hint is-pending" role="alert">
            {t.budgetFull.excessiveFeeMarginError}
          </p>
        )}
      </section>
      <section className="tool-surface budget-flow">
        <h3 className="budget-flow-subtitle">
          {`${bf.channel}, ${bf.packagingMode.toLowerCase()} e reserva`}
        </h3>
        <div className="budget-flow-grid">
          <SelectField
            label={bf.channel}
            value={work.channelId}
            onChange={(id) => {
              const channel = profile.channels.find((item) => item.id === id);
              if (!channel) {
                patch({ channelId: '' });
                return;
              }
              patch({
                channelId: channel.id,
                channelName: channel.name,
                channelPercent: channel.percent,
                channelFixed: channel.fixed,
                channelFeeOnShipping: channel.feeOnShipping,
              });
            }}
          >
            <option value="">{bf.channelCustom}</option>
            {profile.channels.map((channel) => (
              <option key={channel.id} value={channel.id}>
                {channel.name || bf.channelCustom}
              </option>
            ))}
          </SelectField>
          <NumField
            label={bf.channelPercent}
            value={work.channelPercent}
            suffix="%"
            invalid={invalid.has('channelPercent') || grossUpInvalid}
            onChange={(value) => patchChannelField({ channelPercent: value })}
          />
          <NumField
            label={bf.taxPercent}
            value={work.taxPercent}
            suffix="%"
            invalid={invalid.has('taxPercent') || grossUpInvalid}
            onChange={(value) => patch({ taxPercent: value })}
          />
          <NumField
            hint={bf.failureHint}
            label={bf.failure}
            value={work.failurePercent}
            suffix="%"
            invalid={invalid.has('failurePercent')}
            onChange={(value) => patch({ failurePercent: value })}
          />
          <SelectField
            label={bf.packagingMode}
            value={work.packagingMode}
            onChange={(mode) =>
              patch({ packagingMode: mode as BudgetWork['packagingMode'] })
            }
          >
            <option value="separate">{bf.packagingSeparate}</option>
            <option value="materials">{bf.packagingMaterials}</option>
            <option value="included">{bf.packagingIncluded}</option>
            <option value="none">{bf.packagingNone}</option>
          </SelectField>
          <NumField
            hint={bf.overheadHint}
            label={bf.overhead}
            value={work.overhead}
            prefix="R$"
            placeholder="0,00"
            invalid={invalid.has('overhead')}
            onChange={(value) => patch({ overhead: value })}
          />
          <TextField
            label={bf.channelName}
            value={work.channelName}
            onChange={(value) => patchChannelField({ channelName: value })}
          />
          <NumField
            label={bf.channelFixed}
            value={work.channelFixed}
            prefix="R$"
            placeholder="0,00"
            invalid={invalid.has('channelFixed')}
            onChange={(value) => patchChannelField({ channelFixed: value })}
          />
          <CheckField
            wide
            label={bf.channelFeeOnShipping}
            checked={work.channelFeeOnShipping}
            onChange={(checked) =>
              patchChannelField({ channelFeeOnShipping: checked })
            }
          />
          <SelectField
            label={bf.basis}
            value={work.setupBasis}
            onChange={(basis) =>
              patch({ setupBasis: basis as BudgetWork['setupBasis'] })
            }
          >
            <option value="job">{bf.basisJob}</option>
            <option value="piece">{bf.basisPiece}</option>
          </SelectField>
          <SelectField
            label={bf.minimumScope}
            value={work.minimumScope}
            onChange={(scope) =>
              patch({ minimumScope: scope as BudgetWork['minimumScope'] })
            }
          >
            <option value="order">{bf.minimumOrder}</option>
            <option value="service">{bf.minimumService}</option>
          </SelectField>
          {work.packagingMode === 'separate' && (
            <NumField
              label={bf.packagingCost}
              value={work.packaging}
              prefix="R$"
              placeholder="0,00"
              invalid={invalid.has('packaging')}
              onChange={(value) => patch({ packaging: value })}
            />
          )}
          <TextField
            label={bf.shippingPlatform}
            value={work.shippingPlatform}
            onChange={(value) => patch({ shippingPlatform: value })}
          />
          <TextField
            label={bf.shippingDestination}
            value={work.shippingDestination}
            onChange={(value) => patch({ shippingDestination: value })}
          />
          <button
            type="button"
            className="budget-text-action is-wide"
            onClick={onOpenProfile}
          >
            Editar canais salvos em Minhas taxas
          </button>
        </div>
        <p className="budget-status-hint">{bf.grossUpHint}</p>
      </section>
      <section className="tool-surface budget-flow">
        <h3 className="budget-flow-subtitle">{bf.conditionsTitle}</h3>
        <div className="budget-flow-grid">
          <TextField
            label={bf.productionTime}
            value={work.productionTime}
            onChange={(value) => patch({ productionTime: value })}
          />
          <TextField
            label={bf.revisions}
            value={work.revisions}
            onChange={(value) => patch({ revisions: value })}
          />
          <AreaField
            wide={false}
            label={bf.cancellation}
            value={work.cancellationTerms}
            onChange={(value) => patch({ cancellationTerms: value })}
          />
          <AreaField
            wide={false}
            hint={bf.licenseHint}
            label={bf.licenseNote}
            value={work.licenseNote}
            onChange={(value) => patch({ licenseNote: value })}
          />
          <AreaField
            label={bf.clientObservation}
            value={terms}
            onChange={onTermsChange}
          />
          <CheckField
            wide
            label={bf.photoApproval}
            checked={work.photoApproval}
            onChange={(checked) => patch({ photoApproval: checked })}
          />
        </div>
      </section>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Atelier profile                                                     */
/* ------------------------------------------------------------------ */

export function ProfileSection({
  draft,
  save,
  currency,
}: {
  draft: MaterialCostDraft;
  save: BudgetSave;
  currency: Intl.NumberFormat;
}) {
  const { t } = useStudioPreferences();
  const bf = t.budgetFlow;
  const { profile } = draft;
  const [tab, setTab] = useState<'rates' | 'channels' | 'levels'>('rates');
  const [customName, setCustomName] = useState('');
  const [customInclusions, setCustomInclusions] = useState('');
  const [confirmApply, setConfirmApply] = useState(false);

  function patch(patch: Partial<AtelierProfile>) {
    save((current) => ({
      ...current,
      profile: { ...current.profile, ...patch },
    }));
  }

  function patchChannel(id: string, patch: Partial<BudgetChannel>) {
    save((current) => ({
      ...current,
      profile: {
        ...current.profile,
        channels: current.profile.channels.map((channel) =>
          channel.id === id ? { ...channel, ...patch } : channel,
        ),
      },
    }));
  }

  const goal = parseBudgetNumber(profile.beginner.monthlyGoal);
  const sellable = parseBudgetNumber(profile.beginner.sellableHours);
  const calculatedRate =
    Number.isFinite(goal) &&
    goal > 0 &&
    Number.isFinite(sellable) &&
    sellable > 0
      ? goal / sellable
      : undefined;

  function applyCalculatedRate() {
    if (calculatedRate === undefined) return;
    const value = canonicalBudgetNumber(calculatedRate);
    const field = {
      machine: 'machineRate',
      finishing: 'finishingRate',
      painting: 'paintingRate',
      manual: 'manualRate',
    }[profile.beginner.applyTo] as keyof AtelierProfile;
    patch({ [field]: value } as Partial<AtelierProfile>);
  }

  function applyProfile() {
    setConfirmApply(false);
    save((current) => {
      const fromProfile = workFromProfile(current.profile);
      return {
        ...current,
        work: {
          ...current.work,
          setup: fromProfile.setup,
          minimum: fromProfile.minimum,
          depositEnabled: fromProfile.depositEnabled,
          depositPercent: fromProfile.depositPercent,
          urgencyEnabled:
            current.profile.urgencyPercent.trim() !== ''
              ? true
              : current.work.urgencyEnabled,
          urgencyPercent: fromProfile.urgencyPercent,
          revisions: fromProfile.revisions,
          licenseNote: fromProfile.licenseNote,
          channelId: fromProfile.channelId,
          channelName: fromProfile.channelName,
          channelPercent: fromProfile.channelPercent,
          channelFixed: fromProfile.channelFixed,
          channelFeeOnShipping: fromProfile.channelFeeOnShipping,
        },
        stages: current.stages.map((stage) => {
          const rate = rateForKind(current.profile, stage.rateKind);
          return rate ? { ...stage, rate } : stage;
        }),
        proposal: current.profile.defaultConditions.trim()
          ? { ...current.proposal, terms: current.profile.defaultConditions }
          : current.proposal,
      };
    });
  }

  const levels = allServiceLevels(profile);

  return (
    <section
      className="tool-surface budget-flow budget-profile-panel"
      aria-labelledby="budget-profile-title"
    >
      <h2 id="budget-profile-title">
        {tab === 'channels'
          ? bf.channelsTitle
          : tab === 'levels'
            ? bf.levelsTitle
            : bf.profileTitle}
      </h2>
      {tab === 'rates' && (
        <>
          <p className="budget-status-hint">{bf.profileHint}</p>
          <p className="budget-status-hint">
            Canais salvos se editam aqui. No Fechamento você escolhe um canal
            salvo ou personaliza só neste trabalho.
          </p>
        </>
      )}
      {tab === 'channels' && (
        <>
          <p className="budget-status-hint">
            Edite aqui o canal que o Fechamento usa. Mudar a taxa aqui não muda
            orçamentos já salvos no histórico.
          </p>
          <button
            type="button"
            className="budget-profile-back"
            onClick={() => setTab('rates')}
          >
            Voltar para Taxas e padrões
          </button>
        </>
      )}
      <BudgetTabs
        label={bf.profileTitle}
        active={tab}
        onChange={setTab}
        tabs={[
          { id: 'rates', label: bf.ratesTitle },
          { id: 'channels', label: bf.channelsTitle },
          { id: 'levels', label: bf.levelsTitle },
        ]}
      />
      {tab === 'rates' && (
        <div className="budget-tab-panel">
          <div className="budget-flow-grid">
            <NumField
              label={bf.machineRate}
              value={profile.machineRate}
              prefix="R$"
              placeholder="0,00"
              onChange={(value) => patch({ machineRate: value })}
            />
            <NumField
              label={bf.finishingRate}
              value={profile.finishingRate}
              prefix="R$"
              placeholder="0,00"
              onChange={(value) => patch({ finishingRate: value })}
            />
            <NumField
              label={bf.paintingRate}
              value={profile.paintingRate}
              prefix="R$"
              placeholder="0,00"
              onChange={(value) => patch({ paintingRate: value })}
            />
            <NumField
              label={bf.manualRate}
              value={profile.manualRate}
              prefix="R$"
              placeholder="0,00"
              onChange={(value) => patch({ manualRate: value })}
            />
          </div>
          <div className="budget-flow-grid">
            <NumField
              label={bf.profileSetup}
              value={profile.setup}
              prefix="R$"
              placeholder="0,00"
              onChange={(value) => patch({ setup: value })}
            />
            <NumField
              label={bf.profileMinimum}
              value={profile.minimum}
              prefix="R$"
              placeholder="0,00"
              onChange={(value) => patch({ minimum: value })}
            />
            <NumField
              label={bf.profileDeposit}
              value={profile.depositPercent}
              suffix="%"
              onChange={(value) => patch({ depositPercent: value })}
            />
            <NumField
              label={bf.profileUrgency}
              value={profile.urgencyPercent}
              suffix="%"
              onChange={(value) => patch({ urgencyPercent: value })}
            />
            <TextField
              label={bf.profileRevisions}
              value={profile.revisions}
              onChange={(value) => patch({ revisions: value })}
            />
            <AreaField
              label={bf.defaultConditions}
              value={profile.defaultConditions}
              onChange={(value) => patch({ defaultConditions: value })}
            />
          </div>
          <fieldset className="budget-flow-fieldset">
            <legend>{bf.machineIncludes}</legend>
            <div className="budget-flow-checks">
              {(
                [
                  ['energy', bf.machineEnergy],
                  ['consumables', bf.machineConsumables],
                  ['maintenance', bf.machineMaintenance],
                  ['depreciation', bf.machineDepreciation],
                ] as const
              ).map(([key, label]) => (
                <CheckField
                  key={key}
                  label={label}
                  checked={profile.machineIncludes[key]}
                  onChange={(checked) =>
                    patch({
                      machineIncludes: {
                        ...profile.machineIncludes,
                        [key]: checked,
                      },
                    })
                  }
                />
              ))}
            </div>
          </fieldset>
          <h3 className="budget-flow-subtitle">{bf.beginnerTitle}</h3>
          <p className="budget-status-hint">{bf.beginnerHint}</p>
          <div className="budget-flow-grid">
            <NumField
              label={bf.monthlyGoal}
              value={profile.beginner.monthlyGoal}
              onChange={(value) =>
                patch({
                  beginner: { ...profile.beginner, monthlyGoal: value },
                })
              }
            />
            <NumField
              label={bf.sellableHours}
              value={profile.beginner.sellableHours}
              suffix="h"
              onChange={(value) =>
                patch({
                  beginner: { ...profile.beginner, sellableHours: value },
                })
              }
            />
            <SelectField
              label={bf.applyRateTo}
              value={profile.beginner.applyTo}
              onChange={(kind) =>
                patch({
                  beginner: {
                    ...profile.beginner,
                    applyTo: kind as AtelierProfile['beginner']['applyTo'],
                  },
                })
              }
            >
              {budgetRateKinds
                .filter((kind) => kind !== 'fixed')
                .map((kind) => (
                  <option key={kind} value={kind}>
                    {rateLabel(t, kind as Exclude<BudgetRateKind, 'fixed'>)}
                  </option>
                ))}
            </SelectField>
          </div>
          {calculatedRate !== undefined && (
            <div className="budget-flow-inline">
              <span>
                {formatMessage(bf.calculatedRate, {
                  value: currency.format(calculatedRate),
                })}
              </span>
              <button
                type="button"
                className="tool-secondary"
                onClick={applyCalculatedRate}
              >
                {bf.applyCalculatedRate}
              </button>
            </div>
          )}
        </div>
      )}
      {tab === 'channels' && (
        <div className="budget-tab-panel">
          {profile.channels.length > 0 && (
            <div className="budget-stage-stack">
              {profile.channels.map((channel) => (
                <article
                  key={channel.id}
                  className="budget-subcard"
                  aria-label={channel.name || bf.channelCustom}
                >
                  <div className="budget-flow-grid">
                    <TextField
                      label={bf.channelName}
                      value={channel.name}
                      onChange={(value) =>
                        patchChannel(channel.id, { name: value })
                      }
                    />
                    <NumField
                      label={bf.channelPercent}
                      value={channel.percent}
                      suffix="%"
                      onChange={(value) =>
                        patchChannel(channel.id, { percent: value })
                      }
                    />
                    <NumField
                      label={bf.channelFixed}
                      value={channel.fixed}
                      prefix="R$"
                      placeholder="0,00"
                      onChange={(value) =>
                        patchChannel(channel.id, { fixed: value })
                      }
                    />
                    <CheckField
                      label={bf.channelFeeOnShipping}
                      checked={channel.feeOnShipping}
                      onChange={(checked) =>
                        patchChannel(channel.id, { feeOnShipping: checked })
                      }
                    />
                  </div>
                  <button
                    type="button"
                    className="budget-icon-btn is-destructive"
                    aria-label={`${bf.removeChannel}: ${channel.name || bf.channelCustom}`}
                    title={bf.removeChannel}
                    onClick={() =>
                      patch({
                        channels: profile.channels.filter(
                          (item) => item.id !== channel.id,
                        ),
                      })
                    }
                  >
                    <Trash2 size={16} aria-hidden="true" />
                  </button>
                </article>
              ))}
            </div>
          )}
          <button
            type="button"
            className="tool-secondary"
            onClick={() =>
              patch({
                channels: [
                  ...profile.channels,
                  {
                    id: `channel-${Date.now().toString(36)}-${profile.channels.length}`,
                    name: '',
                    percent: '',
                    fixed: '',
                    feeOnShipping: false,
                  },
                ],
              })
            }
          >
            <Plus size={16} aria-hidden="true" /> {bf.addChannel}
          </button>
        </div>
      )}
      {tab === 'levels' && (
        <div className="budget-tab-panel">
          <p className="budget-status-hint">{bf.levelsHint}</p>
          <div className="budget-level-list">
            {levels.map((level) => (
              <div key={level.id} className="budget-level-row">
                <CheckField
                  label={levelLabel(t, level)}
                  checked={profile.enabledLevelIds.includes(level.id)}
                  onChange={(checked) =>
                    patch({
                      enabledLevelIds: checked
                        ? [...profile.enabledLevelIds, level.id]
                        : profile.enabledLevelIds.filter(
                            (id) => id !== level.id,
                          ),
                    })
                  }
                />
                {level.custom && (
                  <>
                    <div className="budget-flow-grid">
                      <TextField
                        label={bf.customLevelName}
                        value={level.label ?? ''}
                        onChange={(value) =>
                          patch({
                            customLevels: profile.customLevels.map((item) =>
                              item.id === level.id
                                ? { ...item, label: value }
                                : item,
                            ),
                          })
                        }
                      />
                      <TextField
                        label={bf.customLevelInclusions}
                        value={level.inclusions ?? ''}
                        onChange={(value) =>
                          patch({
                            customLevels: profile.customLevels.map((item) =>
                              item.id === level.id
                                ? { ...item, inclusions: value }
                                : item,
                            ),
                          })
                        }
                      />
                    </div>
                    <button
                      type="button"
                      className="budget-icon-btn is-destructive"
                      aria-label={`${bf.removeLevel}: ${levelLabel(t, level)}`}
                      title={bf.removeLevel}
                      onClick={() =>
                        patch({
                          customLevels: profile.customLevels.filter(
                            (item) => item.id !== level.id,
                          ),
                          enabledLevelIds: profile.enabledLevelIds.filter(
                            (id) => id !== level.id,
                          ),
                        })
                      }
                    >
                      <Trash2 size={16} aria-hidden="true" />
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
          <div className="budget-flow-grid">
            <TextField
              label={bf.customLevelName}
              value={customName}
              onChange={setCustomName}
            />
            <TextField
              label={bf.customLevelInclusions}
              value={customInclusions}
              onChange={setCustomInclusions}
            />
          </div>
          <button
            type="button"
            className="tool-secondary"
            disabled={!customName.trim()}
            onClick={() => {
              const rank =
                Math.max(0, ...levels.map((level) => level.rank)) + 10;
              const id = `custom-level-${Date.now().toString(36)}`;
              patch({
                customLevels: [
                  ...profile.customLevels,
                  {
                    id,
                    rank,
                    label: customName.trim(),
                    inclusions: customInclusions.trim(),
                    custom: true,
                  },
                ],
                enabledLevelIds: [...profile.enabledLevelIds, id],
              });
              setCustomName('');
              setCustomInclusions('');
            }}
          >
            <Plus size={16} aria-hidden="true" /> {bf.addCustomLevel}
          </button>
        </div>
      )}

      <div className="budget-flow-inline budget-profile-apply">
        <p className="budget-status-hint">{bf.applyProfileHint}</p>
        <button
          type="button"
          className="tool-primary"
          onClick={() => setConfirmApply(true)}
        >
          {bf.applyProfile}
        </button>
      </div>
      {confirmApply && (
        <BudgetDialog
          title={bf.applyProfile}
          closeLabel={t.common.close}
          onClose={() => setConfirmApply(false)}
        >
          <p className="budget-status-hint">{bf.applyProfileHint}</p>
          <div className="pg-actions pg-actions--pair">
            <button
              type="button"
              className="tool-secondary"
              onClick={() => setConfirmApply(false)}
            >
              {t.common.cancel}
            </button>
            <button
              type="button"
              className="tool-danger"
              onClick={applyProfile}
            >
              {bf.applyProfile}
            </button>
          </div>
        </BudgetDialog>
      )}
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Planned vs actual                                                   */
/* ------------------------------------------------------------------ */

export function ActualsSection({
  draft,
  quote,
  save,
  currency,
}: {
  draft: MaterialCostDraft;
  quote: BudgetQuote;
  save: BudgetSave;
  currency: Intl.NumberFormat;
}) {
  const { t } = useStudioPreferences();
  const bf = t.budgetFlow;
  const { actuals } = draft;

  function patch(patch: Partial<typeof actuals>) {
    save((current) => ({
      ...current,
      // The real total is the sum of the parts; a legacy hand-typed
      // total must not keep overriding them after any part changes.
      actuals: { ...current.actuals, ...patch, totalCost: '' },
    }));
  }

  return (
    <div className="budget-flow">
      <p className="budget-status-hint">{bf.actualHint}</p>
      <div className="budget-flow-grid">
        <NumField
          label={bf.actualMaterials}
          value={actuals.materials}
          prefix="R$"
          placeholder="0,00"
          onChange={(value) => patch({ materials: value })}
        />
        <NumField
          label={bf.actualStages}
          value={actuals.stages}
          prefix="R$"
          placeholder="0,00"
          onChange={(value) => patch({ stages: value })}
        />
        <NumField
          label={bf.actualExtras}
          value={actuals.extras}
          prefix="R$"
          placeholder="0,00"
          onChange={(value) => patch({ extras: value })}
        />
        <NumField
          label={bf.actualShipping}
          value={actuals.shipping}
          prefix="R$"
          placeholder="0,00"
          onChange={(value) => patch({ shipping: value })}
        />
        <NumField
          label={bf.actualHoursTotal}
          value={actuals.hours}
          suffix="h"
          onChange={(value) => patch({ hours: value })}
        />
      </div>
      {quote.actual.entered && (
        <dl className="budget-breakdown-list budget-summary-lines">
          <div>
            <dt>{bf.plannedCost}</dt>
            <dd>{currency.format(quote.productionCost)}</dd>
          </div>
          <div>
            <dt>{bf.actualTotal}</dt>
            <dd>{currency.format(quote.actual.totalCost)}</dd>
          </div>
          <div>
            <dt>{bf.variance}</dt>
            <dd>
              {currency.format(quote.actual.variance)}
              {quote.actual.variancePercent !== undefined &&
                ` (${quote.actual.variancePercent}%)`}
            </dd>
          </div>
          <div>
            <dt>{bf.humanHours}</dt>
            <dd>
              {quote.humanHours + quote.machineHours}h → {quote.actual.hours}h
            </dd>
          </div>
        </dl>
      )}
    </div>
  );
}

export { materialRoles };
