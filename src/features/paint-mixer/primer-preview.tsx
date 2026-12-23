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

/** Tons do frame diluição: do preto ao branco, mistura por cima. */
const primerTones = [
  { name: 'preto', hex: '#151515' },
  { name: 'cinza escuro', hex: '#3a3a3d' },
  { name: 'cinza', hex: '#808080' },
  { name: 'cinza claro', hex: '#c9c4bb' },
  { name: 'branco', hex: '#ffffff' },
] as const;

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
      <div
        className="primer-tones"
        role="img"
        aria-label={`Mistura ${hex.toUpperCase()} sobre primer ${primerName.toLowerCase()}: ${result.toUpperCase()}`}
      >
        {primerTones.map((tone) => (
          <span
            key={tone.hex}
            style={{
              background: blendAppearance(
                hex,
                tone.hex,
                layerCoverage(coverage, layers),
              ),
            }}
            aria-hidden="true"
          />
        ))}
      </div>
      <p className="primer-tones-note">
        Tons do primer, do preto ao branco: preto, cinza escuro, cinza, cinza
        claro e branco. Selecionado: {primerName} · mistura {hex.toUpperCase()}{' '}
        sobre primer {primerName.toLowerCase()} fica {result.toUpperCase()}.
        Preto escurece e branco clareia a mesma mistura.
      </p>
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
      <p className="sr-only" role="status">
        {formatMessage(pp.primerPrefix, { name: primerName.toLowerCase() })}{' '}
        {pp.afterPainting} {result}
      </p>
    </div>
  );
}
