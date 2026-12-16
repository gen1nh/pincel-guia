# Pincel Guia

Ateliê digital gratuito e de código aberto para estudar pintura de miniaturas, simular misturas espectrais de tintas, comparar catálogos comerciais e montar orçamentos de pintura e impressão 3D.

- **Site em produção:** https://pincel-guia.vercel.app
- **Repositório:** https://github.com/gen1nh/pincel-guia

---

## O que já existe no projeto

### Laboratório de Cores (`/laboratorio`)
- **Misturar tintas (`/misturar-tintas`):** simulação espectral em gotas com **Spectral.js** (Kubelka-Munk), régua de transição, diluição para pincel e aerógrafo e prévia de cobertura por demãos sobre primer branco, cinza ou preto.
- **Encontrar cores (`/encontrar-cores`):**
  - *Buscar tinta:* comparação perceptual contra **10 catálogos** (`Acrilex`, `Vallejo`, `Citadel`, `AK Interactive`, `Army Painter`, `Tamiya`, `AMMO Mig`, `Monument`, `Tom Color`, `Scale75`) com receitas sugeridas em gotas calculadas em Web Worker.
  - *Catálogo por marca:* visualização de todas as tintas em grade de cores por fabricante, filtro por acabamento (`Fosca/Base`, `Metálica`, `Wash/Sombra`, `Contrast/Speedpaint`, `Air`, `Primer`), marcação de estoque local e diálogo de **Equivalentes em outras marcas**.
  - *Minhas tintas:* gestão do estoque pessoal e **leitor de rótulos por foto (OCR local)** com `tesseract.js`.
  - *Extrair de imagem:* seleção e recorte de foto de referência, isolamento automático do fundo da miniatura via IA local (`@huggingface/transformers`), lupa de pixel e tintas equivalentes na hora.
  - *Corrigir mistura:* cálculo exato de gotas adicionais para corrigir uma tinta já misturada na paleta.
- **Estúdio IA (`/estilos-ia`):** prévia visual instantânea no navegador (`Canvas`), isolamento de fundo local via IA (`@huggingface/transformers`) e geração remota gratuita via **Cloudflare Workers AI** (`Cel Shading`, `Grimdark`, `NMM`, `OSL`, `Zenital / Slapchop`, `Estúdio / Toy Art`) com cartões visuais em miniatura, foto de exemplo e prompts prontos para copiar.
- **Pintura 2D & 3D (`/cel-shading`):** geração de paleta em 5 degraus aplicada no estudo de exemplo 2D (`cabelo`) ou em modelos 3D (`Three.js` + `@pixiv/three-vrm`), com shaders `Cel Toon`, `NMM Aço`, `NMM Ouro` e `Fosco`, rascunho automático, links compartilháveis (`?c=`), **Pincel livre 3D** direto na malha, upload de `.STL`/`.GLB`/`.VRM` próprio e exportação em `.GLB`.
- **Meu ateliê (`/meu-atelie`):** receitas salvas em cartões visuais com comparação lado a lado, caderno e fotos de bancada em `IndexedDB` (`Dexie`) e backup portátil v4 em JSON (receitas, fotos de bancada, estoque de tintas, histórico de orçamento, progresso da Academia e preferências).

### Orçamento (`/orcamento`)
- Calculadora de custos em tela única para **impressão 3D e pintura personalizada**: estimativa automática de volume/peso subindo arquivos `.STL` ou `.3MF` direto no navegador, soma resina/filamento, tintas, horas de trabalho, taxas e lucro, com logo personalizada do ateliê, 3 temas visuais (`Editorial`, `Estúdio`, `Minimal`) e exportação em **PDF** e **imagem PNG para WhatsApp**.

### Academia (`/academia`)
- **Roadmap interativo (`/academia/trilha`):** árvore genealógica animada do zero às 4 especializações (`Cel Shading`, `Realismo & NMM`, `Grimdark` e `Aerógrafo`) conectando aulas, exercícios de bancada e ferramentas com progresso salvo no navegador.
- **Cursos, Projetos por estilo, Dicas práticas, Biblioteca de PDFs e Fichas/Etapas de pintura** (`/academia/bancada`) com receitas clicáveis que abrem direto no Misturador e busca unificada (`/buscar`).

### Acessibilidade e Internacionalização
- Interface multilíngue com fonte tipada única em português (`src/domain/locales/pt.json`, emitida no build em `/locales/pt.json`) e dicionários externos `public/locales/{en,es}.json` carregados sob demanda, alternância de idioma em tempo real, ajuste de escala tipográfica, alto contraste, espaçamento ampliado, redução de movimento (via Web Animations API e CSS), **sons sutis opcionais via Web Audio**, manifesto instalável (`public/manifest.webmanifest`, sem Service Worker) e navegação por teclado.
- Integração direta entre módulos: envie arquivos `.STL` entre **Orçamento** e **Cel shading 3D**, passe referências entre **Estúdio IA** e **Extrair de imagem**, envie tons do Cel shading ao **Misturador**, compartilhe misturas e tons via link curto (`?m=` / `?c=`) e abra receitas salvas direto no **Corretor de mistura**.

---

## Como rodar localmente

Requer **Node.js 22+**.

```bash
npm install
npm run dev
```

### Scripts de verificação

```bash
npm run lint          # ESLint
npm run typecheck     # TypeScript estrito (tsc --noEmit)
npm test              # Testes unitários (Vitest)
npm run build         # Build de produção + geração de rotas públicas/SEO
npm run test:e2e      # Testes ponta a ponta e acessibilidade (Playwright + axe-core)
```

---

## Documentação e governança

- [Arquitetura](ARCHITECTURE.md)
- [Design](DESIGN.md)
- [Regras para agentes](AGENTS.md)
- [Roadmap](ROADMAP.md)
- [Referências](REFERENCES.md)
- [Contribuição](CONTRIBUTING.md)
- [Política de conteúdo](docs/content-policy.md)
- [Worker gratuito de IA (Cloudflare)](cloudflare/ai-style-worker/README.md)

Licença do código: [MIT](LICENSE). Ativos, fontes, dados de tintas e conteúdos educacionais de terceiros mantêm suas licenças e atribuições próprias descritas em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
