import { Droplet } from 'lucide-react';
import {
  airbrushStartingPoint,
  type Preparation,
} from '../../domain/color/dilution';
import type { RecipePaint } from '../../domain/color/saved-recipe';
import { formatMessage } from '../../domain/i18n';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { DropStepper } from './drop-stepper';
import { primers, type PrimerSetup } from '../../domain/color/primer';

export function DilutionControls({
  paints,
  totalDrops,
  preparation,
  thinner,
  primer,
  onChange,
  onPrimerChange,
}: {
  paints: RecipePaint[];
  totalDrops: number;
  preparation: Preparation;
  thinner: number;
  /** Current primer setup; the single segmented control lives here. */
  primer: PrimerSetup;
  onChange: (preparation: Preparation, drops: number) => void;
  onPrimerChange: (next: PrimerSetup) => void;
}) {
  const { t } = useStudioPreferences();
  const d = t.dilution;
  const { application, diluent } = preparation;
  const tip =
    application === 'airbrush' ? airbrushStartingPoint(paints) : undefined;
  return (
    <section className="mix-application" aria-label={d.sectionAria}>
      <div className="mix-application-fields">
        <label>
          {d.applyPrompt}
          <select
            value={application}
            onChange={(event) =>
              onChange(
                {
                  application: event.target.value as Preparation['application'],
                },
                0,
              )
            }
          >
            <option value="color">{d.optionColor}</option>
            <option value="brush">{d.optionBrush}</option>
            <option value="airbrush">{d.optionAirbrush}</option>
          </select>
        </label>
        {application !== 'color' && (
          <>
            <p className="muted">
              {application === 'brush' ? d.brushHint : d.airbrushHint}
            </p>
            <label>
              {d.diluentLabel}
              <select
                aria-label={d.diluentLabel}
                value={diluent ?? (thinner > 0 ? 'unrecorded' : '')}
                onChange={(event) => {
                  const next = (event.target.value ||
                    undefined) as Preparation['diluent'];
                  onChange({ application, diluent: next }, next ? thinner : 0);
                }}
              >
                <option value="">{d.noDiluent}</option>
                {thinner > 0 && !diluent && (
                  <option value="unrecorded" disabled>
                    {d.unrecordedDiluent}
                  </option>
                )}
                {application === 'brush' ? (
                  <>
                    <option value="water">{d.waterOption}</option>
                    <option value="medium">{d.mediumOption}</option>
                  </>
                ) : (
                  <option value="airbrush-thinner">
                    {d.airbrushThinnerOption}
                  </option>
                )}
              </select>
            </label>
            {tip && (
              <div className="mix-dilution-tip">
                <p>
                  {tip.label}{' '}
                  <a href={tip.source} target="_blank" rel="noreferrer">
                    {d.vallejoGuide}
                  </a>
                </p>
                {totalDrops < tip.parts && (
                  <p className="muted">
                    {formatMessage(d.minDropsHint, { parts: tip.parts })}
                  </p>
                )}
                <button
                  type="button"
                  disabled={totalDrops < tip.parts}
                  className="tool-secondary mix-dilution-apply"
                  onClick={() =>
                    onChange(
                      { application, diluent: 'airbrush-thinner' },
                      Math.min(
                        10000,
                        Math.max(1, Math.round(totalDrops / tip.parts)),
                      ),
                    )
                  }
                >
                  {d.useStartingPoint}
                </button>
              </div>
            )}
            {(diluent || thinner > 0) && (
              <div className="mix-dilution">
                <div className="mix-dilution-label">
                  <Droplet size={18} aria-hidden="true" />
                  <h3>{d.diluentLabel}</h3>
                </div>
                <DropStepper
                  value={thinner}
                  min={0}
                  label={d.dropsAria}
                  decreaseLabel={d.decreaseDiluent}
                  increaseLabel={d.increaseDiluent}
                  onChange={(drops) => onChange(preparation, drops)}
                />
              </div>
            )}
          </>
        )}
        <div className="mix-primer-field">
          <span id="mix-primer-label">{t.primerPreview.ariaLabel}</span>
          <div
            className="primer-options"
            role="group"
            aria-labelledby="mix-primer-label"
          >
            {primers.map((option) => {
              const name =
                t.primerPreview.names[
                  option.hex as keyof typeof t.primerPreview.names
                ] ?? option.name;
              return (
                <button
                  type="button"
                  key={option.hex}
                  aria-pressed={primer.hex === option.hex}
                  onClick={() => {
                    if (option.hex !== primer.hex)
                      onPrimerChange({
                        ...primer,
                        hex: option.hex,
                        tested: false,
                      });
                  }}
                >
                  <span
                    className="paint-chip"
                    style={{ background: option.hex }}
                    aria-hidden="true"
                  />
                  {name}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </section>
  );
}
