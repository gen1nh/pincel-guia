import { ArrowUpRight, Bookmark, DatabaseBackup } from 'lucide-react';
import { AnimatedIcon } from '../ui/animated-icon';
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
  hasDraft,
  onOpen,
}: {
  hasDraft: boolean;
  onOpen: (tool: LabTool) => void;
}) {
  const { t } = useStudioPreferences();
  // Suas coisas: só Meu ateliê (receitas) e Backup promovido. Estoque e
  // lista de compra moram em Encontrar cores, sem duplicar aqui.
  const yourThings = [
    {
      id: 'atelier' as const,
      Icon: Bookmark,
      title: t.shortcuts.atelier.title,
    },
    {
      id: 'backup' as const,
      Icon: DatabaseBackup,
      title: t.shortcuts.backup.title,
    },
  ];
  return (
    <div className="laboratory-hub">
      {hasDraft && (
        <div className="lab-draft-line">
          <p>{t.shortcuts.draftInProgress}</p>
          <button
            type="button"
            className="tool-primary"
            onClick={() => onOpen('lab')}
          >
            {t.home.ctaResumeMix}
          </button>
        </div>
      )}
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
              <AnimatedIcon icon={Icon} anim="lift" />
              {title}
              <AnimatedIcon
                icon={ArrowUpRight}
                size={16}
                anim="slide"
                className="lab-thing-arrow"
              />
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}
