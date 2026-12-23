// Hero do frame principal do Figma (dragão vermelho à direita).
// Asset recortado do print do frame fechado em 23/12/2026 porque o
// arquivo original do dragão não está no repo; substituir pelo
// original em alta resolução quando ele for exportado do Figma.
import { ART } from '../art-data';

export const studioHeroMedia = {
  src: ART['/artwork/home-hero-dragon.webp']!,
  srcSet: `${ART['/artwork/home-hero-dragon.webp']} 786w`,
  sizes:
    '(max-width: 960px) calc(100vw - 32px), (max-width: 1360px) 55vw, 786px',
};
