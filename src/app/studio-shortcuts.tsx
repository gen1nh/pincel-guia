import {
  Archive,
  ArrowUpRight,
  Bookmark,
  Heart,
  Package,
  ReceiptText,
} from 'lucide-react';
import { MediaCard, MediaGrid } from '../ui/media-card';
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
  onOpen,
}: {
  onOpen: (tool: LabTool) => void;
}) {
  const { t } = useStudioPreferences();
  const yourThings = [
    {
      id: 'atelier' as const,
      Icon: Bookmark,
      title: t.shortcuts.atelier.title,
      description: t.shortcuts.atelier.description,
    },
    {
      id: 'inventory' as const,
      Icon: Package,
      title: t.shortcuts.inventory.title,
      description: t.shortcuts.inventory.description,
    },
    {
      id: 'wishlist' as const,
      Icon: Heart,
      title: t.shortcuts.wishlist.title,
      description: t.shortcuts.wishlist.description,
    },
    {
      id: 'costs' as const,
      Icon: ReceiptText,
      title: t.shortcuts.costs.title,
      description: t.shortcuts.costs.description,
    },
    {
      id: 'backup' as const,
      Icon: Archive,
      title: t.shortcuts.backup.title,
      description: t.shortcuts.backup.description,
    },
  ];
  return (
    <div className="laboratory-hub">
      <MediaGrid compact data-location="lab">
        {shortcuts.map(({ id, image }, index) => (
          <MediaCard
            data-tool={id}
            key={id}
            onClick={() => onOpen(id)}
            image={image}
            priority={index === 0}
            title={t.shortcuts[id].title}
            description={t.shortcuts[id].description}
          />
        ))}
      </MediaGrid>
      <section className="lab-your-things" aria-labelledby="lab-things-title">
        <h2 id="lab-things-title" className="lab-things-heading">
          {t.shortcuts.yourThingsHeading}
        </h2>
        <div className="lab-things-grid">
          {yourThings.map(({ id, Icon, title, description }) => (
            <button
              key={id}
              type="button"
              data-thing={id}
              className="tool-surface lab-thing-card"
              onClick={() => onOpen(id)}
            >
              <span className="lab-thing-icon" aria-hidden="true">
                <Icon size={18} />
              </span>
              <span className="lab-thing-copy">
                <strong>{title}</strong>
                <span>{description}</span>
              </span>
              <ArrowUpRight size={16} className="lab-thing-arrow" aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
