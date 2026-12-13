import { MediaCard, MediaGrid } from '../ui/media-card';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

const shortcuts = [
  { id: 'lab', image: '/artwork/laboratorio/mistura.webp' },
  { id: 'colors', image: '/artwork/laboratorio/cores.webp' },
  { id: 'ai', image: '/artwork/laboratorio/estilos-ia.webp' },
  { id: 'atelier', image: '/artwork/laboratorio/atelie.webp' },
  { id: 'cel', image: '/artwork/laboratorio/cel-shading.webp' },
] as const;

export type LabTool =
  | (typeof shortcuts)[number]['id']
  | 'costs'
  | 'laboratory'
  | 'academy';

export function StudioShortcuts({
  onOpen,
}: {
  onOpen: (tool: LabTool) => void;
}) {
  const { t } = useStudioPreferences();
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
    </div>
  );
}
