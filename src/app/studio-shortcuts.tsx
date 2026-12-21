import { ArrowUpRight, Bookmark, Heart, Package } from 'lucide-react';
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
  // Suas coisas é atalho, não card: Orçamento já está no topo e o
  // Backup mora no Meu ateliê, então sobram os três destinos pessoais
  // numa fileira compacta.
  const yourThings = [
    {
      id: 'atelier' as const,
      Icon: Bookmark,
      title: t.shortcuts.atelier.title,
    },
    {
      id: 'inventory' as const,
      Icon: Package,
      title: t.shortcuts.inventory.title,
    },
    {
      id: 'wishlist' as const,
      Icon: Heart,
      title: t.shortcuts.wishlist.title,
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
      <section
        className="lab-your-things"
        aria-label={t.shortcuts.yourThingsHeading}
      >
        <div className="lab-things-row">
          {yourThings.map(({ id, Icon, title }) => (
            <button
              key={id}
              type="button"
              data-thing={id}
              className="lab-thing-shortcut"
              onClick={() => onOpen(id)}
            >
              <Icon size={18} aria-hidden="true" />
              {title}
              <ArrowUpRight
                size={16}
                className="lab-thing-arrow"
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
