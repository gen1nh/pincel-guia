import { useRef, useState } from 'react';
import {
  areaFromHeightCm,
  defaultPieceSize,
  estimatePaintUsage,
  piecePresets,
  type PiecePresetId,
  type PieceSize,
} from '../../domain/color/paint-usage';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { StudioDialog } from '../../ui/studio-dialog';

type EstimatePaint = { name: string; hex: string; drops: number };

/** Presets genéricos do frame; ids e áreas continuam os salvos. */
const genericPresets = [
  { id: 'miniatura', label: 'Peça pequena' },
  { id: 'busto', label: 'Peça média' },
  { id: 'peca-grande', label: 'Peça grande' },
] as const;

/**
 * Complement of the mixer, in a modal so the mix stays the main
 * action: how many drops to prepare for a piece of a given size.
 * It only reads the current proportion (paints + diluent) and never
 * changes the recipe drops. The size travels with the draft and the
 * saved recipe when informed; the button keeps the total visible.
 */
export function PieceEstimate({
  paints,
  thinner,
  diluentName,
  piece,
  defaultCoats,
  onChange,
}: {
  paints: EstimatePaint[];
  thinner: number;
  /** Name shown for the diluent row, when the recipe has one. */
  diluentName?: string;
  piece?: PieceSize;
  /** Coats suggested by the primer simulation, when there is one. */
  defaultCoats?: number;
  onChange: (piece: PieceSize | undefined) => void;
}) {
  const { t } = useStudioPreferences();
  const dialog = useRef<HTMLDialogElement>(null);
  const estimate = piece
    ? estimatePaintUsage(piece, paints, thinner)
    : undefined;
  const dropWord = (drops: number) =>
    drops === 1 ? t.common.dropSingular : t.common.dropsPlural;

  function update(patch: Partial<PieceSize>) {
    if (piece) onChange({ ...piece, ...patch });
  }

  return (
    <>
      <button
        type="button"
        className="tool-secondary mix-piece-open"
        aria-haspopup="dialog"
        onClick={() => {
          // Opening the complement starts from the miniature preset
          // so the person sees a result before typing anything.
          if (!piece) {
            onChange({
              ...defaultPieceSize,
              coats: defaultCoats ?? defaultPieceSize.coats,
            });
          }
          dialog.current?.showModal();
        }}
      >
        {t.mixer.pieceTitle}
        {estimate && (
          <span className="mix-piece-summary-total">
            ≈ {estimate.totalRounded} {dropWord(estimate.totalRounded)}
          </span>
        )}
      </button>
      <StudioDialog dialogRef={dialog} title={t.mixer.pieceTitle}>
        {piece && estimate && (
          <div className="mix-piece-body">
            <div className="mix-piece-fields">
              <label className="mix-piece-field mix-piece-field-wide">
                {t.mixer.pieceSize}
                <select
                  value={
                    genericPresets.some(
                      (preset) => preset.id === piece.presetId,
                    )
                      ? piece.presetId
                      : ''
                  }
                  onChange={(event) => {
                    const preset = piecePresets.find(
                      (item) =>
                        item.id === (event.target.value as PiecePresetId),
                    );
                    if (preset) {
                      update({
                        presetId: preset.id,
                        heightCm: preset.heightCm,
                        areaCm2: preset.areaCm2,
                      });
                    }
                  }}
                >
                  {!genericPresets.some(
                    (preset) => preset.id === piece.presetId,
                  ) && <option value="">{t.mixer.pieceCustom}</option>}
                  {genericPresets.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                </select>
              </label>
              <NumberField
                label={t.mixer.pieceHeight}
                value={piece.heightCm}
                min={0.5}
                max={500}
                step={0.1}
                onCommit={(heightCm) =>
                  update({
                    presetId: undefined,
                    heightCm,
                    areaCm2: areaFromHeightCm(heightCm),
                  })
                }
              />
              <NumberField
                label={t.mixer.pieceArea}
                value={piece.areaCm2}
                min={1}
                max={100000}
                step={1}
                onCommit={(areaCm2) => update({ presetId: undefined, areaCm2 })}
              />
              <NumberField
                label={t.mixer.pieceCoats}
                value={piece.coats}
                min={1}
                max={20}
                step={1}
                onCommit={(coats) => update({ coats: Math.round(coats) })}
              />
            </div>
            <ul className="mix-piece-result">
              {paints.map((paint, index) => (
                <li key={index}>
                  <span
                    className="paint-chip"
                    style={{ background: paint.hex }}
                    aria-hidden="true"
                  />
                  <span className="mix-piece-name">{paint.name}</span>
                  <strong>
                    {estimate.paints[index]!.rounded}{' '}
                    {dropWord(estimate.paints[index]!.rounded)}
                  </strong>
                </li>
              ))}
              {thinner > 0 && (
                <li>
                  <span
                    className="paint-chip mix-piece-diluent-chip"
                    aria-hidden="true"
                  />
                  <span className="mix-piece-name">
                    {diluentName ?? t.mixer.pieceDiluent}
                  </span>
                  <strong>
                    {estimate.thinner.rounded}{' '}
                    {dropWord(estimate.thinner.rounded)}
                  </strong>
                </li>
              )}
              <li className="mix-piece-total">
                <span className="mix-piece-name">{t.mixer.pieceTotal}</span>
                <strong>
                  ≈ {estimate.totalRounded} {dropWord(estimate.totalRounded)}
                </strong>
              </li>
            </ul>
            <div className="mix-piece-basis">
              <strong>{t.mixer.pieceBasis}</strong>
              <div className="mix-piece-fields">
                <NumberField
                  label={t.mixer.pieceCoverage}
                  value={piece.coverageCm2PerDrop}
                  min={0.5}
                  max={100}
                  step={0.5}
                  onCommit={(coverageCm2PerDrop) =>
                    update({ coverageCm2PerDrop })
                  }
                />
                <NumberField
                  label={t.mixer.pieceWaste}
                  value={piece.wastePercent}
                  min={0}
                  max={200}
                  step={5}
                  onCommit={(wastePercent) => update({ wastePercent })}
                />
              </div>
              <p className="muted">{t.mixer.pieceNote}</p>
            </div>
            <div className="studio-dialog-actions pg-actions pg-actions--pair">
              <button
                type="button"
                className="tool-secondary"
                onClick={() => {
                  onChange(undefined);
                  dialog.current?.close();
                }}
              >
                {t.mixer.pieceClear}
              </button>
              <button
                type="button"
                className="tool-primary"
                onClick={() => dialog.current?.close()}
              >
                {t.mixer.pieceDone}
              </button>
            </div>
          </div>
        )}
      </StudioDialog>
    </>
  );
}

function NumberField({
  label,
  value,
  min,
  max,
  step,
  onCommit,
}: {
  label: string;
  value?: number;
  min: number;
  max: number;
  step: number;
  onCommit: (value: number) => void;
}) {
  const [text, setText] = useState<string>();
  return (
    <label className="mix-piece-field">
      {label}
      <input
        type="number"
        inputMode="decimal"
        min={min}
        max={max}
        step={step}
        value={text ?? (value === undefined ? '' : String(value))}
        onChange={(event) => {
          setText(event.target.value);
          const next = Number(event.target.value.replace(',', '.'));
          if (Number.isFinite(next) && next >= min && next <= max) {
            onCommit(next);
          }
        }}
        onBlur={() => setText(undefined)}
      />
    </label>
  );
}
