import { Droplet } from 'lucide-react';
import {
  airbrushStartingPoint,
  type Preparation,
} from '../../domain/color/dilution';
import type { RecipePaint } from '../../domain/color/saved-recipe';
import { formatMessage } from '../../domain/i18n';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { DropStepper } from './drop-stepper';

export function DilutionControls({
  paints,
  totalDrops,
  preparation,
  thinner,
  onChange,
}: {
  paints: RecipePaint[];
  totalDrops: number;
  preparation: Preparation;
  thinner: number;
  onChange: (preparation: Preparation, drops: number) => void;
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
                  className="tool-secondary"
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
      </div>
    </section>
  );
}
