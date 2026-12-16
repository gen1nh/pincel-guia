# Worker gratuito de IA (Cloudflare Workers AI)

Este Worker permite gerar variações *foto -> estilo* (`@cf/black-forest-labs/flux-2-klein-9b`, com fallback para `flux-2-klein-4b` apenas em instabilidade temporária e somente com Turnstile obrigatório ligado) usando o plano gratuito da Cloudflare (**10.000 Neurons/dia**, renovados diariamente, sem cobrança por padrão).

## Segurança e limites incluídos

- **Origens exatas (`ALLOWED_ORIGINS`)**: bloqueia com `403` antes de chamar a IA qualquer requisição sem `Origin` autorizado ou fora da lista exata. Atenção: `Origin` é um header comum — script fora do navegador consegue forjar. Origem exata **não** é autenticação; quem autentica o cliente é o Turnstile abaixo.
- **Turnstile anti-bot**: o front (Estúdio IA) renderiza o widget quando `VITE_TURNSTILE_SITE_KEY` está definida na Vercel e envia o token (uso único, expira em ~5 min) no header `X-Turnstile-Token`. O Worker verifica o token na Cloudflare antes de gastar Neurons sempre que `TURNSTILE_SECRET` está definido, e exige o secret quando `REQUIRE_TURNSTILE=true` (sem secret, responde `503` — nunca gera sem validação). Token inválido/expirado responde `403` com `code: "turnstile_failed"`, e o front pede uma nova confirmação. A site key é pública e pode ir no bundle; o secret **nunca** vai para o front.
- **Enquanto o Turnstile não estiver obrigatório** (`REQUIRE_TURNSTILE` diferente de `true`): os limites por IP são reduzidos no código para no máximo **3/min e 10/hora** (mesmo que as vars digam mais) e o **fallback 4B não roda** — assim, um bot forjando `Origin` drena só uma fração pequena da cota diária. Sem site key no front, o widget não aparece, a prévia local funciona igual e a geração segue nesses limites reduzidos.
- **Rate limit global por IP (`RateLimiterDO`)**: Durable Object com SQLite (incluído no plano gratuito) contando **todas as tentativas** antes da chamada ao modelo, por minuto (`MINUTE_LIMIT`) e por hora (`HOURLY_LIMIT`). **Fail-closed**: exceção no Durable Object, binding ausente ou limite inválido/NaN respondem `503` (`code: "rate_limiter_unavailable"`) sem chamar a IA — nunca gera sem limite.
- **Teto de payload (`413`)**: rejeita requisições maiores que ~2,6 MB antes do parse JSON.
- **CSP**: o `vercel.json` já permite `https://challenges.cloudflare.com` em `script-src` e `frame-src` (o mínimo para o widget); nada além disso é liberado para o Turnstile.

## Checklist para ligar o Turnstile em produção (Genisson)

A ordem importa: primeiro o front com a site key, depois o Worker exigindo token — inverter quebra a geração legítima no intervalo entre os deploys.

- [x] 1. No painel da Cloudflare (Turnstile → Add widget), criar um widget **Managed** para o domínio `pincel-guia.vercel.app` (e o domínio final, se houver) e copiar **site key** e **secret key**.
- [x] 2. Na Vercel, definir `VITE_TURNSTILE_SITE_KEY=<site key>` (Production) e fazer deploy do front (merge na `main`). Conferir em `/estilos-ia` que o widget aparece e a geração ainda funciona (Worker ainda não exige token, mas já valida se o secret estiver definido).
- [x] 3. No Worker, definir o secret: `cd cloudflare/ai-style-worker && wrangler secret put TURNSTILE_SECRET` (colar a secret key; nunca commitar).
- [x] 4. Em `wrangler.toml`, trocar `REQUIRE_TURNSTILE = "false"` por `"true"`. Opcional, já com Turnstile ligado: subir `MINUTE_LIMIT`/`HOURLY_LIMIT` (ex.: `6`/`30`) e `ENABLE_4B_FALLBACK = "true"`.
- [x] 5. Publicar o Worker (deploy separado do da Vercel): `wrangler deploy`.
- [ ] 6. Verificação ao vivo: (a) geração pelo site com o widget confirmado → gera normalmente (testar no navegador em `/estilos-ia`); (b) requisição sem token (ex.: `curl` com `Origin` forjado) → `403 turnstile_failed`, sem gastar Neurons (verificado); (c) prévia local intacta ao trocar de estilo, mesmo sem confirmar o widget.

> Nada no repositório prova que o Worker publicado é esta versão — a etapa só fecha com a verificação ao vivo do passo 6.

## Como publicar (primeira vez)

1. Crie uma conta gratuita em https://dash.cloudflare.com e instale a CLI:
   ```bash
   npm install -g wrangler
   wrangler login
   ```
2. Publique o Worker:
   ```bash
   cd cloudflare/ai-style-worker
   wrangler deploy
   ```
3. Copie a URL exibida no terminal (ex.: `https://pincel-guia-ai-style.<seu-subdominio>.workers.dev`) e configure na Vercel (ou em `.env.local`):
   ```env
   VITE_AI_WORKER_URL=https://pincel-guia-ai-style.<seu-subdominio>.workers.dev
   VITE_TURNSTILE_SITE_KEY=<site key pública do Turnstile>
   ```
   Ou informe a URL diretamente no painel **Prompt pronto e IA gratuita (Cloudflare)** na página **Estilos com IA** do site.
