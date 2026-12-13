# Roadmap — Pincel Guia

- [x] **Sprint 00:** documentação base, Vite, TypeScript estrito, lint, Vitest e CI (GitHub Actions + Lighthouse + Playwright).
- [x] **Sprint 01:** shell responsivo, tokens visuais, componentes acessíveis (`FilterBar`, diálogos, retorno contextual) e acessibilidade/idiomas (`pt.json`, `en.json`, `es.json`).
- [x] **Sprint 02:** Academia com cursos ordenados, vídeos por estilo, checklist de kit essencial, fichas/etapas de pintura, biblioteca em PDF e busca unificada.
- [x] **Sprint 03:** Laboratório de cores com `Spectral.js`, busca perceptual em 10 catálogos, catálogo completo por marca, estoque pessoal com OCR local, extração de foto e correção de mistura em Web Worker.
- [x] **Sprint 04:** Meu ateliê (comparação, caderno e fotos de bancada, backup v3), Estilos com IA (local + Cloudflare Worker), Cel Shading 2D/3D em Three.js, Orçamento em tela única (PDF + PNG WhatsApp) e Roadmap interativo em árvore genealógica (`/academia/trilha`).

## Próximas evoluções planejadas (open source)
- [ ] **Orçamento por `.stl` / `.3mf` no navegador:** parsing local da malha com cálculo automático de volume (mL de resina / g de filamento) e dimensões usando Three.js (`STLLoader`), inspirado em projetos como `open3dcalc`.
- [ ] **Pintura livre em 3D e shaders avançados:** pincelada direta sobre modelos 3D no navegador (raycasting + UV/Vertex Painting) com shaders Toon de contorno fino e MatCaps para estudo de NMM/ouro/couro.
- [ ] **IA local no navegador (WebGPU/WASM):** remoção automática de fundo da miniatura (`@imgly/background-removal`) antes de extrair paletas e estimativa de profundidade (`Transformers.js` / Depth Anything V2) para iluminação zenital local sem depender de cota de servidor.
- [ ] **Equivalência cruzada e filtros por acabamento:** suporte dedicado para tintas metálicas, washes, contrast/speedpaints e tabela comparativa direta entre marcas (após auditoria de licença de cada base aberta).
