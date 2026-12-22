# Pincel Guia

Ateliê digital gratuito e de código aberto para estudar pintura de miniaturas, simular misturas espectrais de tintas, comparar catálogos comerciais e montar orçamentos de pintura e impressão 3D.

- **Site em produção:** https://pincel-guia.vercel.app
- **Repositório:** https://github.com/gen1nh/pincel-guia

---

## O que já existe no projeto

### Laboratório (`/laboratorio`)
- **Misturar tintas (`/misturar-tintas`):** simulação espectral em gotas com **Spectral.js** (Kubelka-Munk), régua de transição, diluição para pincel e aerógrafo e prévia de cobertura por demãos sobre primer branco, cinza ou preto.
- **Encontrar cores (`/encontrar-cores`):** começa pela referência (foto ou cor/HEX), sem conta e sem inventário obrigatório, e mostra caminhos para chegar perto: usar a tinta que você já tem, misturar com o que você tem (solver de 2 a 4 tintas compatíveis em Web Worker), comprar a certa ou comprar uma que destrava a mistura. Tudo é aproximação para testar, com distância digital e confiança, nunca receita exata. O alvo fica na URL (`?cor=rrggbb`) para recarregar e compartilhar.
  - *Buscar tinta (`/encontrar-cores/buscar-tinta`):* busca canônica por cor/HEX contra os catálogos comerciais, com tipo físico e acabamento visíveis.
  - *Catálogo por marca (`/encontrar-cores/marcas`):* todas as tintas por fabricante, com equivalentes em outras marcas.
  - *Minhas tintas (`/encontrar-cores/minhas-tintas`):* inventário local opcional e leitor de rótulos por foto (OCR local), para o caminho de misturar com o que você tem.
  - *Extrair de imagem:* paleta e amostragem de foto de referência, tudo local no navegador.
  - *Corrigir mistura:* gotas adicionais sugeridas para aproximar uma mistura da cor desejada, com teste seco e ajuste guiado no Misturador.
- **Estúdio IA (`/estilos-ia`):** prévia visual instantânea no navegador (`Canvas`), isolamento de fundo local via IA (`@huggingface/transformers`) e geração remota gratuita via **Cloudflare Workers AI** (`Cel Shading`, `Grimdark`, `NMM`, `OSL`, `Zenital / Slapchop`, `Estúdio / Toy Art`) com cartões visuais em miniatura, foto de exemplo e prompts prontos para copiar.
- **Pintura 2D & 3D (`/cel-shading`):** geração de paleta em 5 degraus aplicada no estudo de exemplo 2D (`cabelo`) ou em modelos 3D (`Three.js` + `@pixiv/three-vrm`), com shaders `Cel Toon`, `NMM Aço`, `NMM Ouro` e `Fosco`, rascunho automático, links compartilháveis (`?c=`), **Pincel livre 3D** direto na malha, upload de `.STL`/`.GLB`/`.VRM` próprio e exportação em `.GLB`.
- **Meu ateliê (`/meu-atelie`):** receitas salvas em cartões visuais com comparação lado a lado, fotos e notas da peça em `IndexedDB` (`Dexie`) e backup portátil v4 em JSON (receitas, fotos da peça, estoque de tintas, histórico de orçamento, progresso da Academia e preferências).

### Orçamento (`/orcamento`)
- Calculadora configurável em tela única para **impressão 3D, acabamento e pintura**: perfil local do ateliê com taxas próprias, etapas separadas, níveis de serviço ativáveis e pacotes comparativos, materiais por trabalho ou por peça, estimativa `.STL`/`.3MF` sinalizada, setup/mínimo/falha/frete/urgência/entrada/canal/imposto/margem explícitos, previsto x realizado, logo personalizada, 3 temas visuais e exportação em **PDF** e **imagem PNG para WhatsApp**. Nenhum preço de mercado vem travado; também funciona só para pintura ou materiais genéricos.

### Academia (`/academia`)
- **Roadmap interativo (`/academia/trilha`):** caminho animado do zero às 4 especializações (`Cel Shading`, `Realismo & NMM`, `Grimdark` e `Aerógrafo`) conectando aulas, exercícios práticos e ferramentas com progresso salvo no navegador.
- **Cursos, Projetos por estilo, Dicas práticas (com Manuais em PDF) e Fichas e etapas de pintura** (`/academia/bancada`) com receitas clicáveis que abrem direto em Misturar tintas e busca unificada (`/buscar`).

### Acessibilidade e Internacionalização
- Interface multilíngue com fonte tipada única em português (`src/domain/locales/pt.json`, emitida no build em `/locales/pt.json`) e dicionários externos `public/locales/{en,es}.json` carregados sob demanda, alternância de idioma em tempo real, ajuste de escala tipográfica, alto contraste, espaçamento ampliado, redução de movimento (via Web Animations API e CSS), **sons sutis opcionais via Web Audio**, manifesto instalável (`public/manifest.webmanifest`, sem Service Worker) e navegação por teclado.
- Integração direta entre módulos: envie arquivos `.STL` entre **Orçamento** e **Pintura 2D & 3D**, passe referências entre **Estúdio IA** e **Extrair de imagem**, envie tons de Pintura 2D & 3D para **Misturar tintas**, compartilhe misturas e tons via link curto (`?m=` / `?c=`) e abra receitas salvas direto em **Corrigir mistura**.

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
