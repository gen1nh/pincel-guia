import { ChevronRight } from 'lucide-react';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

const shortcuts = [
  { id: 'lab', image: '/artwork/laboratorio/mistura.webp' },
  { id: 'colors', image: '/artwork/laboratorio/cores.webp' },
  { id: 'ai', image: '/artwork/laboratorio/estilos-ia.webp' },
  { id: 'cel', image: '/artwork/laboratorio/cel-shading.webp' },
] as const;

export type LabTool =
  | (typeof shortcuts)[number]['id']
  | 'atelier'
  | 'inventory'
  | 'wishlist'
  | 'backup'
  | 'costs'
  | 'laboratory'
  | 'academy';

export function StudioShortcuts({
  hasDraft,
  onOpen,
}: {
  hasDraft: boolean;
  onOpen: (tool: LabTool) => void;
}) {
  const { t } = useStudioPreferences();
  // Suas coisas do Figma: linhas de superficie com titulo, descricao e
  // acao a direita. Estoque e lista de compra moram em Encontrar
  // cores, sem duplicar aqui.
  const yourThings = [
    ...(hasDraft
      ? [
          {
            id: 'lab' as const,
            title: t.shortcuts.draftInProgress,
            description: t.common.savedBrowserOnly,
            action: t.home.ctaResumeMix,
          },
        ]
      : []),
    {
      id: 'atelier' as const,
      title: t.shortcuts.atelier.title,
      description: t.shortcuts.atelier.description,
      action: t.shortcuts.atelier.title,
    },
    {
      id: 'backup' as const,
      title: t.shortcuts.backup.title,
      description: t.shortcuts.backup.description,
      action: t.shortcuts.backup.title,
    },
  ];
  return (
    <div className="laboratory-hub">
      <div className="lab-tools-grid">
        {shortcuts.map(({ id, image }, index) => (
          <button
            key={id}
            type="button"
            data-tool={id}
            className="lab-tool-card"
            onClick={() => onOpen(id)}
          >
            <span className="lab-tool-cover">
              <img
                src={image}
                alt=""
                loading={index === 0 ? 'eager' : 'lazy'}
                decoding="async"
              />
            </span>
            <span className="lab-tool-copy">
              <strong>
                {t.shortcuts[id].title}
                <ChevronRight size={18} aria-hidden="true" />
              </strong>
              <small>{t.shortcuts[id].description}</small>
            </span>
          </button>
        ))}
      </div>
      <section
        className="lab-your-things"
        aria-label={t.shortcuts.yourThingsHeading}
      >
        <h2>{t.shortcuts.yourThingsHeading}</h2>
        <div className="lab-things-list">
          {yourThings.map(({ id, title, description, action }) => (
            <button
              key={id + title}
              type="button"
              data-thing={id}
              className="lab-thing-row"
              onClick={() => onOpen(id)}
            >
              <span className="lab-thing-copy">
                <strong>{title}</strong>
                <small>{description}</small>
              </span>
              <span className="lab-thing-action" aria-hidden="true">
                {id === 'lab' ? action : <ChevronRight size={20} />}
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
