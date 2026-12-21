import { primers, type PrimerSetup } from '../../domain/color/primer';
import { blendAppearance, layerCoverage } from '../../domain/color/appearance';
import { formatMessage } from '../../domain/i18n';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { useState, type CSSProperties } from 'react';
import { rangeFillPercent } from '../../ui/range-fill';

/**
 * Illustrative starting point only. Real coverage depends on the
 * paint, dilution and hand, so the user adjusts it per simulation;
 * it is deliberately not persisted as if it were measured data.
 */
const defaultCoverage = 0.65;

export function PrimerPreview({
  hex,
  setup,
  onChange,
}: {
  hex: string;
  setup: PrimerSetup;
  onChange: (next: PrimerSetup) => void;
}) {
  const { t } = useStudioPreferences();
  const pp = t.primerPreview;
  const primer = primers.find((item) => item.hex === setup.hex)!;
  const primerName =
    pp.names[primer.hex as keyof typeof pp.names] ?? primer.name;
  const { layers } = setup;
  const [coverage, setCoverage] = useState(defaultCoverage);
  const result = blendAppearance(
    hex,
    primer.hex,
    layerCoverage(coverage, layers),
  );

  return (
    <div className="primer-preview">
      <div className="primer-options" role="group" aria-label={pp.ariaLabel}>
        {primers.map((option) => {
          const optName =
            pp.names[option.hex as keyof typeof pp.names] ?? option.name;
          return (
            <button
              type="button"
              key={option.hex}
              aria-pressed={primer === option}
              onClick={() => {
                if (option !== primer)
                  onChange({ ...setup, hex: option.hex, tested: false });
              }}
            >
              <span
                className="paint-chip"
                style={{ background: option.hex }}
                aria-hidden="true"
              />
              {optName}
            </button>
          );
        })}
      </div>
      <dl className="primer-comparison">
        <div>
          <dt>
            {formatMessage(pp.primerPrefix, { name: primerName.toLowerCase() })}
          </dt>
          <dd>
            <span
              className="primer-swatch"
              style={{ background: primer.hex }}
            />
          </dd>
        </div>
        <div>
          <dt>{pp.afterPainting}</dt>
          <dd>
            <span className="primer-swatch" style={{ background: result }} />
            <span className="primer-result" role="status">
              {result}
            </span>
          </dd>
        </div>
      </dl>
      <label className="studio-range">
        <span>
          {pp.paintLayers} <strong>{layers}</strong>
        </span>
        <input
          type="range"
          min={1}
          max={10}
          value={layers}
          style={
            { '--range-fill': rangeFillPercent(layers, 1, 10) } as CSSProperties
          }
          onChange={(event) =>
            onChange({
              ...setup,
              layers: Number(event.target.value),
              tested: false,
            })
          }
        />
      </label>
      <label className="studio-range">
        <span>
          {t.mixer.primerCoverageLabel}{' '}
          <strong>{Math.round(coverage * 100)}%</strong>
        </span>
        <input
          type="range"
          min={10}
          max={100}
          step={5}
          value={Math.round(coverage * 100)}
          style={
            {
              '--range-fill': rangeFillPercent(
                Math.round(coverage * 100),
                10,
                100,
              ),
            } as CSSProperties
          }
          onChange={(event) => setCoverage(Number(event.target.value) / 100)}
        />
      </label>
      <label className="inline-check">
        <input
          type="checkbox"
          checked={setup.tested}
          onChange={(event) =>
            onChange({ ...setup, tested: event.target.checked })
          }
        />
        {pp.testedOnPiece}
      </label>
      <p className="muted">{pp.visualEstimateNote}</p>
      <p className="muted">{t.mixer.primerCoverageNote}</p>
    </div>
  );
}
