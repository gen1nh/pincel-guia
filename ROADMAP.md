# Roadmap — Pincel Guia

- [x] **Sprint 00:** documentação base, Vite, TypeScript estrito, lint, Vitest e CI (GitHub Actions + Lighthouse + Playwright).
- [x] **Sprint 01:** shell responsivo, tokens visuais, componentes acessíveis (`FilterBar`, diálogos, retorno contextual) e acessibilidade/idiomas (`pt.json`, `en.json`, `es.json`).
- [x] **Sprint 02:** Academia com cursos ordenados, vídeos por estilo, checklist de kit essencial, fichas/etapas de pintura, biblioteca em PDF e busca unificada.
- [x] **Sprint 03:** Laboratório de cores com `Spectral.js`, busca perceptual em 10 catálogos, catálogo completo por marca, estoque pessoal com OCR local, extração de foto e correção de mistura em Web Worker.
- [x] **Sprint 04:** Meu ateliê (comparação, caderno e fotos de bancada, backup v3), Estilos com IA (local + Cloudflare Worker), Cel Shading 2D/3D em Three.js, Orçamento em tela única (PDF + PNG WhatsApp) e Roadmap interativo em árvore genealógica (`/academia/trilha`).

## Evoluções open-source entregues
- [x] **Orçamento por `.stl` / `.3mf` no navegador:** parsing local da malha com cálculo automático de volume (mL de resina / g de filamento) e dimensões usando Three.js (`STLLoader` / `3MFLoader`).
- [x] **Pintura livre em 3D e shaders avançados:** pincelada direta sobre modelos 3D e `.stl`/`.glb` carregados pelo usuário (Vertex Color Overlay + exportação `.glb`), com shaders `Cel Toon`, `NMM Aço`, `NMM Ouro`, `Fosco` e contorno *inverted-hull*.
- [x] **IA local no navegador (WebGPU/WASM):** remoção de fundo sob demanda via `@huggingface/transformers` (`Xenova/modnet`, Apache-2.0) em *Extrair de imagem* e *Estilos com IA*.
- [x] **Equivalência cruzada e filtros por acabamento:** classificação por acabamento (`Fosca/Base`, `Metálica`, `Wash/Sombra`, `Contrast/Speedpaint`, `Air`, `Primer`) e comparativo direto de equivalentes entre as 10 marcas do catálogo.
