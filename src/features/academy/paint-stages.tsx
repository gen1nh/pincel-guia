import { formatMessage } from '../../domain/i18n';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

const stageOrder = ['primer', 'base', 'sombras', 'luzes'] as const;

export function PaintStages() {
  const { t } = useStudioPreferences();
  const ps = t.paintStages;
  return (
    <section className="academy-bench-section">
      <h2>{ps.title}</h2>
      <p className="academy-bench-subtitle">{ps.subtitle}</p>
      <ol className="academy-paint-stages">
        {stageOrder.map((id) => {
          const stage = ps.stages[id];
          return (
            <li key={id}>
              <figure>
                <img
                  src={`/artwork/academia/etapas/${id}.webp`}
                  alt={formatMessage(ps.altTemplate, {
                    name: stage.name.toLowerCase(),
                  })}
                  width={480}
                  height={640}
                  loading="lazy"
                />
                <figcaption>
                  <strong>{stage.name}</strong>
                  <p>{stage.note}</p>
                </figcaption>
              </figure>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
