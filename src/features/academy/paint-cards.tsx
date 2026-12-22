import { useMemo, useRef } from 'react';
import { useStaggerEntrance } from '../../ui/studio-motion';
import { useCatalog } from '../../infrastructure/use-catalog';
import { CatalogStatus } from '../../ui/catalog-status';
import { formatMessage } from '../../domain/i18n';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';
import type { RecipePaint } from '../../domain/color/saved-recipe';
import { mixPigments } from '../../domain/color/spectral-mix';

const cardSpecs = [
  {
    id: 'orc',
    tones: [
      [
        ['513', 3],
        ['520', 1],
      ],
      [['545', 1]],
      [
        ['545', 2],
        ['570', 1],
      ],
    ],
  },
  {
    id: 'armor',
    tones: [
      [
        ['520', 3],
        ['824', 1],
      ],
      [
        ['530', 2],
        ['824', 1],
      ],
      [
        ['933', 2],
        ['530', 1],
      ],
    ],
  },
  {
    id: 'horns',
    tones: [
      [
        ['551', 2],
        ['819', 1],
      ],
      [
        ['819', 2],
        ['904', 1],
      ],
      [
        ['835', 2],
        ['903', 1],
      ],
    ],
  },
  {
    id: 'leather',
    tones: [
      [['520', 1]],
      [
        ['520', 2],
        ['530', 1],
      ],
      [
        ['530', 1],
        ['933', 1],
      ],
    ],
  },
] as const;

export function PaintCards({
  onRecipe,
}: {
  onRecipe: (paints: RecipePaint[]) => void;
}) {
  const { t } = useStudioPreferences();
  const pc = t.paintCards;
  const { paints, status, retry } = useCatalog();
  const cardsGridRef = useRef<HTMLDivElement>(null);

  const resolvedCards = useMemo(
    () =>
      cardSpecs.map((card) => {
        const copy = pc.cards[card.id];
        const resolvedTones = card.tones.flatMap((formula, index) => {
          const role = pc.roles[index]!;
          const ingredients = formula.flatMap(([code, drops]) => {
            const paint = paints.find(
              (item) => item.brand === 'Acrilex' && item.code === code,
            );
            return paint ? [{ ...paint, drops }] : [];
          });
          if (ingredients.length !== formula.length) return [];
          return [
            {
              role,
              hex: mixPigments(ingredients),
              amounts: ingredients
                .map(({ name, drops }) => `${drops} × ${name}`)
                .join(' · '),
              ingredients,
            },
          ];
        });
        return { ...card, ...copy, resolvedTones };
      }),
    [paints, pc],
  );

  useStaggerEntrance(
    cardsGridRef,
    '.academy-paint-card',
    resolvedCards.reduce((sum, item) => sum + item.resolvedTones.length, 0),
  );

  return (
    <section className="tool-surface">
      <h2>{pc.title}</h2>
      <p>{pc.subtitle}</p>
      <CatalogStatus status={status} retry={retry} />
      <div ref={cardsGridRef} className="academy-paint-card-grid">
        {resolvedCards.map((card) => (
          <article
            className="academy-lesson-block academy-paint-card"
            key={card.id}
          >
            <div className="academy-paint-card-head">
              <div>
                <span className="academy-paint-region">{card.region}</span>
                <h3>{card.name}</h3>
              </div>
              {card.resolvedTones.length === 3 && (
                <div className="academy-paint-triad" aria-hidden="true">
                  {card.resolvedTones.map((tone) => (
                    <span
                      key={tone.role}
                      style={{ background: tone.hex }}
                      title={`${tone.role}: ${tone.hex}`}
                    />
                  ))}
                </div>
              )}
            </div>
            <p>{card.note}</p>
            {paints.length > 0 && card.resolvedTones.length < 3 && (
              <p className="studio-alert" role="status">
                {t.paintCards.missingToneNotice}
              </p>
            )}
            <ul className="catalog-results">
              {card.resolvedTones.map((tone) => (
                <li key={tone.role}>
                  <button
                    type="button"
                    onClick={() => onRecipe(tone.ingredients)}
                  >
                    <span
                      className="catalog-swatch"
                      style={{ background: tone.hex }}
                      aria-hidden="true"
                    />
                    <span>
                      <strong>{tone.role}</strong>
                      <small>{tone.amounts}</small>
                      <span className="sr-only">
                        {formatMessage(pc.openSr, {
                          role: tone.role.toLowerCase(),
                          card: card.name,
                        })}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
