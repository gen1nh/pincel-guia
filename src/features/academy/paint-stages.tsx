import { useMemo, useState } from 'react';
import { ART } from '../../art-data';
import { X } from 'lucide-react';
import { useCatalog } from '../../infrastructure/use-catalog';
import { CatalogStatus } from '../../ui/catalog-status';
import type { RecipePaint } from '../../domain/color/saved-recipe';

// Bancada do Figma fechado: Busto de orc em quatro etapas, com os tons
// de cada região, a receita da pele e do metal e o estado de tom
// ausente (Verde oliva indisponível -> Substituir verde oliva).
const stages = [
  {
    id: 'primer',
    number: '01',
    name: 'Primer',
    image: ART['/artwork/academia/etapas/orc-primer.webp']!,
    alt: 'Busto de orc na etapa de primer, todo cinza',
    tones: [
      { region: 'Toda a superfície', tone: 'Primer cinza', hex: '#a9a9ae' },
    ],
    notes: [
      'Aplique uma camada fina de primer sobre a peça limpa e seca.',
      'Deixe os sulcos da barba e os rebites bem definidos.',
      'Espere secar antes de aplicar a base.',
    ],
  },
  {
    id: 'base',
    number: '02',
    name: 'Base',
    image: ART['/artwork/academia/etapas/orc-base.webp']!,
    alt: 'Busto de orc na etapa de base, pele verde oliva',
    tones: [
      { region: 'Pele e orelhas', tone: 'Verde oliva', hex: '#8a9455' },
      { region: 'Barba e cabelo', tone: 'Marrom médio', hex: '#6b4a38' },
      { region: 'Ombreiras e rebites', tone: 'Cinza metálico', hex: '#6f7278' },
      { region: 'Presas', tone: 'Marfim', hex: '#e8dcc0' },
    ],
    notes: [] as string[],
  },
  {
    id: 'sombras',
    number: '03',
    name: 'Sombras',
    image: ART['/artwork/academia/etapas/orc-sombras.webp']!,
    alt: 'Busto de orc na etapa de sombras',
    tones: [
      { region: 'Órbitas e sob o nariz', tone: 'Verde escuro', hex: '#44502e' },
      { region: 'Sulcos da barba', tone: 'Marrom escuro', hex: '#3d2a20' },
      { region: 'Juntas das placas', tone: 'Cinza azulado', hex: '#3c414d' },
      { region: 'Raiz das presas', tone: 'Ocre escuro', hex: '#8a6f4d' },
    ],
    notes: [] as string[],
  },
  {
    id: 'luzes',
    number: '04',
    name: 'Luzes',
    image: ART['/artwork/academia/etapas/orc-luzes.webp']!,
    alt: 'Busto de orc na etapa de luzes',
    tones: [
      {
        region: 'Sobrancelhas e testa',
        tone: 'Verde amarelado',
        hex: '#b7bd5a',
      },
      { region: 'Fios salientes da barba', tone: 'Caramelo', hex: '#c99a68' },
      { region: 'Bordas e rebites', tone: 'Branco frio', hex: '#e8ebee' },
      { region: 'Pontas das presas', tone: 'Marfim claro', hex: '#f2e8ce' },
    ],
    notes: [] as string[],
  },
] as const;

// Receitas reais das fichas (Acrilex), preservadas do desenho anterior.
const recipes = {
  pele: [['545', 1]],
  peleSubstituta: [
    ['545', 2],
    ['570', 1],
  ],
  metal: [
    ['530', 2],
    ['824', 1],
  ],
} as const;

export function BenchPainting({
  onRecipe,
  onBackToMaterials,
}: {
  onRecipe: (paints: RecipePaint[]) => void;
  onBackToMaterials: () => void;
}) {
  const { paints, status, retry } = useCatalog();
  const [missingOlive, setMissingOlive] = useState(false);
  const [zoomStage, setZoomStage] = useState<(typeof stages)[number]>();

  const resolve = useMemo(
    () =>
      (formula: readonly (readonly [string, number])[]): RecipePaint[] =>
        formula.flatMap(([code, drops]) => {
          const paint = paints.find(
            (item) => item.brand === 'Acrilex' && item.code === code,
          );
          return paint ? [{ ...paint, drops }] : [];
        }),
    [paints],
  );
  // Sem a tinta no catálogo, o tom está ausente de verdade.
  const oliveUnavailable =
    missingOlive ||
    (paints.length > 0 &&
      !paints.some((item) => item.brand === 'Acrilex' && item.code === '545'));

  return (
    <div className="academy-bench-stack">
      <CatalogStatus status={status} retry={retry} />
      <ol className="academy-orc-stages">
        {stages.map((stage) => (
          <li key={stage.id} className="academy-orc-stage">
            <h2>
              <span>{stage.number}</span> {stage.name}
            </h2>
            <button
              type="button"
              className="academy-orc-photo"
              aria-label={`Ver a aplicação da etapa ${stage.name}`}
              onClick={() => setZoomStage(stage)}
            >
              <img
                src={stage.image}
                alt={stage.alt}
                width={384}
                height={256}
                loading="lazy"
              />
            </button>
            <ul className="academy-orc-tones">
              {stage.tones.map((tone) => (
                <li key={tone.region}>
                  <span
                    className="academy-orc-swatch"
                    style={{ background: tone.hex }}
                    aria-hidden="true"
                  />
                  <span className="academy-orc-tone-copy">
                    <span>{tone.region}</span>
                    <strong>{tone.tone}</strong>
                    {stage.id === 'base' &&
                      tone.tone === 'Verde oliva' &&
                      oliveUnavailable && (
                        <span className="academy-orc-missing">
                          Verde oliva indisponível
                        </span>
                      )}
                  </span>
                </li>
              ))}
            </ul>
            {stage.notes.map((note) => (
              <p key={note} className="academy-orc-note">
                {note}
              </p>
            ))}
            {stage.id === 'base' &&
              (oliveUnavailable ? (
                <button
                  type="button"
                  className="tool-primary academy-orc-action"
                  onClick={() => onRecipe(resolve(recipes.peleSubstituta))}
                >
                  Substituir verde oliva
                </button>
              ) : (
                <button
                  type="button"
                  className="tool-secondary academy-orc-action"
                  onClick={() => setMissingOlive(true)}
                >
                  Não tenho verde oliva
                </button>
              ))}
          </li>
        ))}
      </ol>
      <div className="academy-orc-footer">
        <button
          type="button"
          className="tool-secondary"
          onClick={() => onRecipe(resolve(recipes.pele))}
        >
          Mistura da pele
        </button>
        <button
          type="button"
          className="tool-secondary"
          onClick={() => onRecipe(resolve(recipes.metal))}
        >
          Mistura do metal
        </button>
        <button
          type="button"
          className="tool-secondary"
          onClick={onBackToMaterials}
        >
          Voltar à aula de materiais
        </button>
      </div>
      {zoomStage && (
        <div
          className="academy-orc-zoom"
          role="dialog"
          aria-modal="true"
          aria-label={`Etapa ${zoomStage.name}`}
          onClick={() => setZoomStage(undefined)}
        >
          <div
            className="academy-orc-zoom-card"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="academy-orc-zoom-head">
              <h2>
                {zoomStage.number} · {zoomStage.name}
              </h2>
              <button
                type="button"
                className="skill-inspector-close"
                aria-label="Fechar foto da etapa"
                onClick={() => setZoomStage(undefined)}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </div>
            <img src={zoomStage.image} alt={zoomStage.alt} />
            <ul className="academy-orc-tones">
              {zoomStage.tones.map((tone) => (
                <li key={tone.region}>
                  <span
                    className="academy-orc-swatch"
                    style={{ background: tone.hex }}
                    aria-hidden="true"
                  />
                  <span className="academy-orc-tone-copy">
                    <span>{tone.region}</span>
                    <strong>{tone.tone}</strong>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}
