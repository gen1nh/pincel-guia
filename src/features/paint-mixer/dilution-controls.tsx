import { useState } from 'react';
import { Info } from 'lucide-react';
import {
  airbrushStartingPoint,
  type Preparation,
} from '../../domain/color/dilution';
import type { RecipePaint } from '../../domain/color/saved-recipe';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import { primers, type PrimerSetup } from '../../domain/color/primer';

/**
 * Figma fechado (principal e diluição aerógrafo): Aplicação,
 * Diluente em gotas e Primer segmentado empilhados na mesma
 * largura; aerógrafo ganha aviso e pressão sugerida. O tipo de
 * diluente continua registrado abaixo das gotas.
 */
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
  primer: PrimerSetup;
  onChange: (preparation: Preparation, drops: number) => void;
  onPrimerChange: (next: PrimerSetup) => void;
}) {
  const { t } = useStudioPreferences();
  const d = t.dilution;
  const { application, diluent } = preparation;
  const tip =
    application === 'airbrush' ? airbrushStartingPoint(paints) : undefined;
  // Pressão é orientação de bancada do frame, não dado da receita:
  // fica só nesta tela, não é salva no rascunho nem na receita.
  const [pressure, setPressure] = useState('18');
  const dropOptions = Array.from({ length: 21 }, (_, drops) => drops);
  if (!dropOptions.includes(thinner)) dropOptions.push(thinner);
  // Frame: Preto · Cinza · Branco. Marrom só quando a receita
  // aberta já vem com ele, para não trocar o dado salvo.
  const primerOrder = ['#151515', '#808080', '#ffffff'];
  const primerOptions = primers
    .filter(
      (option) => primerOrder.includes(option.hex) || option.hex === primer.hex,
    )
    .sort(
      (a, b) =>
        ((primerOrder.indexOf(a.hex) + 4) % 4) -
        ((primerOrder.indexOf(b.hex) + 4) % 4),
    );
  return (
    <section className="mix-application" aria-label={d.sectionAria}>
      <div className="mix-application-fields">
        {application === 'airbrush' && (
          <p className="mix-airbrush-note" role="note">
            <Info size={18} aria-hidden="true" />
            <span>
              {tip
                ? `${tip.label} `
                : 'Teste a diluição em uma amostra antes de ir para a peça. '}
              {tip && (
                <a href={tip.source} target="_blank" rel="noreferrer">
                  {d.vallejoGuide}
                </a>
              )}
            </span>
          </p>
        )}
        <label>
          Aplicação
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
            <label>
              {d.diluentLabel}
              <select
                aria-label={`${d.diluentLabel} (${d.dropsAria})`}
                value={thinner}
                onChange={(event) => {
                  const drops = Number(event.target.value);
                  onChange(
                    {
                      application,
                      diluent:
                        diluent ??
                        (drops > 0
                          ? application === 'airbrush'
                            ? 'airbrush-thinner'
                            : 'water'
                          : undefined),
                    },
                    drops,
                  );
                }}
              >
                {dropOptions.map((drops) => (
                  <option key={drops} value={drops}>
                    {drops === 0
                      ? d.noDiluent
                      : `${drops} ${drops === 1 ? t.common.dropSingular : t.common.dropsPlural}`}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Tipo de diluente
              <select
                aria-label="Tipo de diluente"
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
            {application === 'airbrush' && (
              <label>
                Pressão sugerida
                <select
                  aria-label="Pressão sugerida (não salva na receita)"
                  value={pressure}
                  onChange={(event) => setPressure(event.target.value)}
                >
                  <option value="14">14 psi</option>
                  <option value="18">18 psi</option>
                  <option value="22">22 psi</option>
                </select>
              </label>
            )}
            <p className="muted mix-application-hint">
              {application === 'brush' ? d.brushHint : d.airbrushHint}
            </p>
            {tip && (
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
                {totalDrops < tip.parts
                  ? ` (${tip.parts} ${t.common.dropsPlural} de tinta no mínimo)`
                  : ''}
              </button>
            )}
          </>
        )}
        <div className="mix-primer-field">
          <span id="mix-primer-label">{t.mixer.primerLabel}</span>
          <div
            className="primer-options"
            role="group"
            aria-labelledby="mix-primer-label"
          >
            {primerOptions.map((option) => {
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
