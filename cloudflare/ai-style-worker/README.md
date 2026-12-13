# Worker gratuito de IA (Cloudflare Workers AI)

Este Worker permite gerar variações *foto -> estilo* (`@cf/black-forest-labs/flux-2-klein-9b`, com fallback para `flux-2-klein-4b` apenas em instabilidade temporária) usando o plano gratuito da Cloudflare (**10.000 Neurons/dia**, renovados diariamente, sem cobrança por padrão).

## Segurança e limites incluídos

- **Origens exatas (`ALLOWED_ORIGINS`)**: bloqueia com `403` antes de chamar a IA qualquer requisição sem `Origin` autorizado ou fora da lista exata.
- **Rate limit global por IP (`RateLimiterDO`)**: usa Durable Object com SQLite (incluído no plano gratuito) contando **todas as tentativas** antes da chamada ao modelo, por minuto (`MINUTE_LIMIT`) e por hora (`HOURLY_LIMIT`).
- **Teto de payload (`413`)**: rejeita requisições maiores que ~2,6 MB antes do parse JSON.
- **Turnstile anti-bot (opcional/recomendado)**: ao definir o secret `TURNSTILE_SECRET` (`wrangler secret put TURNSTILE_SECRET`) e `VITE_TURNSTILE_SITE_KEY` no front-end, toda geração exige token válido verificado na Cloudflare antes de gastar Neurons.

## Como publicar

1. Crie uma conta gratuita em https://dash.cloudflare.com e instale a CLI:
   ```bash
   npm install -g wrangler
   wrangler login
   ```
2. (Recomendado) Configure o secret do Cloudflare Turnstile (ou token de app):
   ```bash
   cd cloudflare/ai-style-worker
   wrangler secret put TURNSTILE_SECRET
   ```
3. Publique o Worker:
   ```bash
   wrangler deploy
   ```
4. Copie a URL exibida no terminal (ex.: `https://pincel-guia-ai-style.<seu-subdominio>.workers.dev`) e configure na Vercel (ou em `.env.local`):
   ```env
   VITE_AI_WORKER_URL=https://pincel-guia-ai-style.<seu-subdominio>.workers.dev
   VITE_TURNSTILE_SITE_KEY=<sua-site-key-turnstile-opcional>
   ```
   Ou informe a URL diretamente no painel **Prompt pronto e IA gratuita (Cloudflare)** na página **Estilos com IA** do site.
