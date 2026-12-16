/**
 * Cloudflare Workers AI proxy for Pincel Guia (img2img free tier).
 * Uses only trusted server-side style presets, enforces exact-origin CORS + 403
 * rejection before touching AI, supports Turnstile/app-token checks, counts all
 * attempts atomically via a SQLite Durable Object, preserves input aspect ratio
 * in FLUX.2 dimensions, and refuses fallback on quota/content-filter errors.
 * Fail-closed: a broken/missing rate limiter or an invalid limit denies the
 * generation instead of running the AI unbounded. While Turnstile is not
 * required (REQUIRE_TURNSTILE != 'true') the per-IP caps are clamped to
 * 3/min and 10/hour and the 4B fallback never runs, so a bot forging the
 * Origin header can only drain a small slice of the daily free quota.
 */

export const MODELS = [
  '@cf/black-forest-labs/flux-2-klein-9b',
  '@cf/black-forest-labs/flux-2-klein-4b',
];

const MAX_REQUEST_BYTES = 2_600_000;
const MAX_IMAGE_BASE64_CHARS = 2_000_000;
const MAX_DECODED_IMAGE_BYTES = 1_500_000;
const FLUX_MIN_EDGE = 256;
const FLUX_MAX_EDGE = 640;
const FLUX_PANO_MAX_EDGE = 768;
const FLUX_MAX_PIXELS = 640 * 640;

export const PRESETS = {
  'cel-shading': {
    prompt:
      'Strictly preserve the exact miniature character in input_image_0 with identical camera angle, framing, facial features, eyes, expression, hair strands, pose, clothing folds, accessories and EVERY existing base color hue and placement (do NOT recolor hair, skin or outfit unless explicitly requested); apply ONLY matte hand-painted anime cel shading over the exact original colors with clean stepped shadow planes and subtle delicate recess lines over a clean neutral dark studio background',
    negative_prompt:
      'recolored areas, invented colors, zoomed out, changed pose, changed face, thick heavy black outlines, watermark, text',
  },
  grimdark: {
    prompt:
      'Strictly preserve the exact miniature character in input_image_0 with identical camera angle, framing, facial features, eyes, pose, accessories and original base color hues (do NOT replace the original outfit or skin colors); apply ONLY grimdark oil-wash miniature shading over the existing colors with deep recess contrast and weathered edges over a clean neutral dark studio background',
    negative_prompt:
      'changed base color scheme, zoomed out, changed pose, changed face, bright neon, cartoon cel shading, watermark, text',
  },
  nmm: {
    prompt:
      'Strictly preserve the exact miniature character in input_image_0 with identical camera angle, framing, facial features, eyes, pose, accessories and existing base color regions; apply ONLY crisp Non-Metallic Metal NMM specular highlights and smooth matte shadow transitions respecting the exact original color palette over a clean neutral dark studio background',
    negative_prompt:
      'recolored clothes or armor, zoomed out, changed pose, grainy photo, blurry highlights, watermark, text',
  },
  osl: {
    prompt:
      'Strictly preserve the exact miniature character in input_image_0 with identical camera angle, framing, facial features, eyes, pose, accessories and original base colors; add ONLY subtle directional Object Source Lighting OSL rim highlights on one side against cool shadow on the opposite side while keeping true base hues intact over a clean neutral dark studio background',
    negative_prompt:
      'washed out whole figure in orange, changed base colors, zoomed out, changed pose, flat lighting, watermark, text',
  },
  slapchop: {
    prompt:
      'Strictly preserve the exact miniature character in input_image_0 with identical camera angle, framing, facial features, eyes, pose, accessories and original color placement; apply ONLY zenithal slapchop drybrushed edge highlights and translucent glaze shadows over the exact original hues over a clean neutral dark studio background',
    negative_prompt:
      'grayscale monotone figure, erased colors, zoomed out, changed pose, muddy low contrast, watermark, text',
  },
  'toy-pastel': {
    prompt:
      'Strictly preserve the exact miniature character in input_image_0 with identical camera angle, framing, facial features, eyes, pose, accessories and every original color hue; render ONLY an ultra-clean matte studio paint finish with soft diffused lighting and smooth shading transitions over those exact original colors over a clean neutral dark studio background',
    negative_prompt:
      'recolored zones, zoomed out, changed pose, gritty dirt, harsh black lines, watermark, text',
  },
};

export function parseAllowedOrigins(raw) {
  return String(raw || 'https://pincel-guia.vercel.app')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
}

export function isAllowedOrigin(origin, allowedOrigins, allowLocalDev = false) {
  if (!origin || typeof origin !== 'string') return false;
  if (allowedOrigins.includes(origin)) return true;
  if (allowLocalDev) {
    return /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);
  }
  return false;
}

export function corsHeaders(origin, allowedOrigins, allowLocalDev = false) {
  const ok = isAllowedOrigin(origin, allowedOrigins, allowLocalDev);
  const headers = {
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers':
      'Content-Type, X-Turnstile-Token, X-App-Token, Authorization',
    Vary: 'Origin',
  };
  if (ok) {
    headers['Access-Control-Allow-Origin'] = origin;
  }
  return headers;
}

const UNPROTECTED_MINUTE_CAP = 3;
const UNPROTECTED_HOURLY_CAP = 10;

function parsePositiveIntLimit(raw, fallback) {
  if (raw === undefined || raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 1) return null;
  return value;
}

/**
 * Resolves the effective per-IP caps, or null when a configured limit is
 * invalid (NaN, zero, fractional) — the caller must deny the generation.
 * Without required Turnstile the caps are clamped down regardless of vars.
 */
export function resolveRateLimits(env) {
  const hourly = parsePositiveIntLimit(env?.HOURLY_LIMIT, 30);
  const minute = parsePositiveIntLimit(env?.MINUTE_LIMIT, 6);
  if (hourly === null || minute === null) return null;
  const turnstileRequired = env?.REQUIRE_TURNSTILE === 'true';
  return {
    hourlyCap: turnstileRequired
      ? hourly
      : Math.min(hourly, UNPROTECTED_HOURLY_CAP),
    minuteCap: turnstileRequired
      ? minute
      : Math.min(minute, UNPROTECTED_MINUTE_CAP),
    turnstileRequired,
  };
}

function timingSafeEqual(a, b) {
  const left = String(a || '');
  const right = String(b || '');
  if (!left || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) {
    diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  }
  return diff === 0;
}

function base64ToBlob(b64) {
  const clean = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  return new Blob([bytes], { type: isPng ? 'image/png' : 'image/jpeg' });
}

/**
 * Fits output dimensions to FLUX.2 Klein limits (256..768px, multiples of 16)
 * while preserving the photo's original aspect ratio and bounding total pixel
 * count (~640x640 max) to keep daily Neuron usage low.
 */
export function fitFluxDimensions(rawWidth, rawHeight) {
  const w = Number(rawWidth);
  const h = Number(rawHeight);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return { width: 512, height: 512 };
  }
  const minEdge = Math.min(w, h);
  const maxEdge = Math.max(w, h);
  let scale = maxEdge > FLUX_MAX_EDGE ? FLUX_MAX_EDGE / maxEdge : 1;

  if (minEdge * scale < FLUX_MIN_EDGE) {
    scale = Math.min(FLUX_PANO_MAX_EDGE / maxEdge, FLUX_MIN_EDGE / minEdge);
  }

  const pixelCapScale = Math.sqrt(FLUX_MAX_PIXELS / (w * h));
  if (w * scale * (h * scale) > FLUX_MAX_PIXELS) {
    scale = Math.min(scale, pixelCapScale);
  }

  const snap16 = (val, ceiling) =>
    Math.min(ceiling, Math.max(FLUX_MIN_EDGE, Math.round(val / 16) * 16));

  return {
    width: snap16(w * scale, FLUX_PANO_MAX_EDGE),
    height: snap16(h * scale, FLUX_PANO_MAX_EDGE),
  };
}

/**
 * Prevents burning fallback 4B Neurons on deterministic client errors,
 * safety blocks, or exhausted daily Neuron quota.
 */
export function isNonRetryableAiError(rawMessage) {
  const lower = String(rawMessage || '').toLowerCase();
  return (
    lower.includes('4006') ||
    lower.includes('allocation') ||
    lower.includes('10,000 neurons') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('429') ||
    lower.includes('flagged') ||
    lower.includes('3030') ||
    lower.includes('invalid') ||
    lower.includes('400') ||
    lower.includes('413') ||
    lower.includes('422')
  );
}

export function mapFriendlyError(rawErrors) {
  const joined = rawErrors.join(' | ').toLowerCase();
  if (
    joined.includes('4006') ||
    joined.includes('allocation') ||
    joined.includes('10,000 neurons') ||
    joined.includes('quota') ||
    joined.includes('429')
  ) {
    return {
      status: 429,
      error:
        'A cota diária gratuita da IA na Cloudflare (10.000 Neurons) acabou por hoje — ela renova automaticamente às 21h (horário de Brasília). Use a prévia local ou copie o prompt pronto acima.',
    };
  }
  if (joined.includes('flagged') || joined.includes('3030')) {
    return {
      status: 422,
      error:
        'O filtro automático da Cloudflare bloqueou essa foto ou estilo (pode ocorrer em esculturas com muita pele exposta). Tente outro ângulo, outro estilo ou use a prévia local gratuita.',
    };
  }
  return {
    status: 503,
    error:
      'O servidor gratuito de IA da Cloudflare está temporariamente instável. Tente novamente em instantes ou use a prévia local gratuita.',
  };
}

/**
 * Global per-IP SQLite-backed Durable Object rate limiter (Workers Free tier).
 */
export class RateLimiterDO {
  constructor(state) {
    this.state = state;
    this.ready = false;
  }

  ensureTable() {
    if (this.ready || !this.state?.storage?.sql) return;
    this.state.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS rate_counters (
        bucket_key TEXT PRIMARY KEY,
        count INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      )`,
    );
    this.ready = true;
  }

  async consumeWindow(bucketKey, limit, windowMs, nowMs) {
    if (this.state?.storage?.sql) {
      this.ensureTable();
      this.state.storage.sql.exec(
        'DELETE FROM rate_counters WHERE expires_at <= ?',
        nowMs,
      );
      const rows = [
        ...this.state.storage.sql.exec(
          'SELECT count, expires_at FROM rate_counters WHERE bucket_key = ?',
          bucketKey,
        ),
      ];
      const existing = rows[0];
      const count = existing ? Number(existing.count) : 0;
      const expiresAt = existing ? Number(existing.expires_at) : nowMs + windowMs;
      if (count >= limit) {
        return {
          allowed: false,
          retryAfter: Math.max(1, Math.ceil((expiresAt - nowMs) / 1000)),
        };
      }
      this.state.storage.sql.exec(
        `INSERT INTO rate_counters (bucket_key, count, expires_at)
         VALUES (?, 1, ?)
         ON CONFLICT(bucket_key) DO UPDATE SET count = count + 1`,
        bucketKey,
        expiresAt,
      );
      return { allowed: true, retryAfter: 0 };
    }

    return this.state.blockConcurrencyWhile(async () => {
      const record = (await this.state.storage.get(bucketKey)) || {
        count: 0,
        expiresAt: nowMs + windowMs,
      };
      if (record.expiresAt <= nowMs) {
        record.count = 0;
        record.expiresAt = nowMs + windowMs;
      }
      if (record.count >= limit) {
        return {
          allowed: false,
          retryAfter: Math.max(1, Math.ceil((record.expiresAt - nowMs) / 1000)),
        };
      }
      record.count += 1;
      await this.state.storage.put(bucketKey, record);
      return { allowed: true, retryAfter: 0 };
    });
  }

  async fetch(request) {
    const body = await request.json();
    const minuteCap = parsePositiveIntLimit(body?.minuteCap, null);
    const hourlyCap = parsePositiveIntLimit(body?.hourlyCap, null);
    if (minuteCap === null || hourlyCap === null) {
      return Response.json(
        { allowed: false, retryAfter: 60, error: 'invalid_rate_limit' },
        { status: 503 },
      );
    }
    const nowMs = Date.now();
    const minuteRes = await this.consumeWindow(
      `m:${Math.floor(nowMs / 60_000)}`,
      minuteCap,
      60_000,
      nowMs,
    );
    if (!minuteRes.allowed) {
      return Response.json(minuteRes);
    }
    const hourRes = await this.consumeWindow(
      `h:${Math.floor(nowMs / 3_600_000)}`,
      hourlyCap,
      3_600_000,
      nowMs,
    );
    return Response.json(hourRes);
  }
}

async function consumeRateLimitAttempt(env, ip, hourlyCap, minuteCap) {
  // No Durable Object binding means no atomic limiter: fail closed instead
  // of falling back to a best-effort cache that bots can outrun.
  if (!env.RATE_LIMITER || typeof env.RATE_LIMITER.idFromName !== 'function') {
    throw new Error('rate_limiter_not_configured');
  }
  const id = env.RATE_LIMITER.idFromName(ip);
  const stub = env.RATE_LIMITER.get(id);
  const res = await stub.fetch('https://rate-limiter/consume', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ hourlyCap, minuteCap }),
  });
  if (!res.ok) throw new Error('rate_limiter_unavailable');
  const status = await res.json();
  if (!status || typeof status.allowed !== 'boolean') {
    throw new Error('rate_limiter_unavailable');
  }
  return status;
}

async function verifyTurnstile(secret, token, remoteIp) {
  if (!token || typeof token !== 'string') return false;
  const form = new FormData();
  form.append('secret', secret);
  form.append('response', token.trim());
  if (remoteIp) form.append('remoteip', remoteIp);
  try {
    const res = await fetch(
      'https://challenges.cloudflare.com/turnstile/v0/siteverify',
      { method: 'POST', body: form },
    );
    if (!res.ok) return false;
    const payload = await res.json();
    return Boolean(payload?.success);
  } catch {
    return false;
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = parseAllowedOrigins(env?.ALLOWED_ORIGINS);
    const allowLocalDev = env?.ALLOW_LOCAL_DEV === 'true';
    const originAllowed = isAllowedOrigin(origin, allowedOrigins, allowLocalDev);
    const headers = corsHeaders(origin, allowedOrigins, allowLocalDev);

    if (!originAllowed) {
      return Response.json(
        { error: 'Origem não autorizada para usar este serviço.' },
        { status: 403, headers },
      );
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'POST') {
      return Response.json(
        { error: 'Método não permitido. Use POST.' },
        { status: 405, headers },
      );
    }

    try {
      const declaredLength = Number(request.headers.get('Content-Length') || '0');
      if (Number.isFinite(declaredLength) && declaredLength > MAX_REQUEST_BYTES) {
        return Response.json(
          { error: 'Requisição maior que o limite permitido.' },
          { status: 413, headers },
        );
      }

      if (env?.REQUIRE_TURNSTILE === 'true' && !env?.TURNSTILE_SECRET) {
        return Response.json(
          { error: 'Validação Turnstile obrigatória não configurada no Worker.' },
          { status: 503, headers },
        );
      }

      if (env?.APP_TOKEN) {
        const bearer = (request.headers.get('Authorization') || '').replace(
          /^Bearer\s+/i,
          '',
        );
        const appToken =
          request.headers.get('X-App-Token') || bearer;
        if (!timingSafeEqual(appToken, env.APP_TOKEN)) {
          return Response.json(
            { error: 'Token de acesso inválido ou ausente.' },
            { status: 403, headers },
          );
        }
      }

      if (!env?.AI || typeof env.AI.run !== 'function') {
        return Response.json(
          { error: 'Binding Workers AI (env.AI) não configurado no Worker.' },
          { status: 500, headers },
        );
      }

      const rawText = await request.text();
      if (rawText.length > MAX_REQUEST_BYTES) {
        return Response.json(
          { error: 'Requisição maior que o limite permitido.' },
          { status: 413, headers },
        );
      }

      let body;
      try {
        body = JSON.parse(rawText);
      } catch {
        return Response.json(
          { error: 'Não foi possível ler os dados enviados para a IA.' },
          { status: 400, headers },
        );
      }

      const ip = request.headers.get('CF-Connecting-IP') || 'anon';
      if (env?.TURNSTILE_SECRET) {
        const tsToken =
          request.headers.get('X-Turnstile-Token') || body?.turnstileToken;
        const verified = await verifyTurnstile(env.TURNSTILE_SECRET, tsToken, ip);
        if (!verified) {
          return Response.json(
            {
              error:
                'Confirmação anti-bot (Turnstile) inválida ou expirada. Recarregue a validação e tente novamente.',
              code: 'turnstile_failed',
            },
            { status: 403, headers },
          );
        }
      }

      const preset = PRESETS[body?.styleId];
      const imageBase64 =
        typeof body?.imageBase64 === 'string' ? body.imageBase64 : '';
      if (!preset || !imageBase64 || imageBase64.length > MAX_IMAGE_BASE64_CHARS) {
        return Response.json(
          {
            error:
              'Estilo inválido ou imagem maior que o limite permitido para envio à IA.',
          },
          { status: 400, headers },
        );
      }

      let blob;
      try {
        blob = base64ToBlob(imageBase64);
      } catch {
        return Response.json(
          { error: 'Imagem em formato inválido.' },
          { status: 400, headers },
        );
      }
      if (blob.size < 32 || blob.size > MAX_DECODED_IMAGE_BYTES) {
        return Response.json(
          { error: 'Imagem vazia ou maior que 1,5 MB decodificados.' },
          { status: 400, headers },
        );
      }

      // Count every valid attempt BEFORE calling env.AI.run to prevent abuse
      // loops. Fail closed: invalid limits or a limiter error deny the
      // generation instead of running the AI without a cap.
      const limits = resolveRateLimits(env);
      if (!limits) {
        return Response.json(
          {
            error:
              'Limite de requisições mal configurado no servidor. Use a prévia local gratuita ou tente mais tarde.',
            code: 'rate_limiter_unavailable',
          },
          { status: 503, headers },
        );
      }
      let rateStatus;
      try {
        rateStatus = await consumeRateLimitAttempt(
          env,
          ip,
          limits.hourlyCap,
          limits.minuteCap,
        );
      } catch {
        return Response.json(
          {
            error:
              'O controle de limite de requisições está indisponível no momento. Use a prévia local gratuita ou tente novamente em instantes.',
            code: 'rate_limiter_unavailable',
          },
          { status: 503, headers },
        );
      }
      if (!rateStatus.allowed) {
        return Response.json(
          {
            error:
              'Limite temporário de requisições atingido. Aguarde alguns instantes ou use a prévia local gratuita.',
          },
          {
            status: 429,
            headers: {
              ...headers,
              'Retry-After': String(rateStatus.retryAfter || 60),
            },
          },
        );
      }

      const cleanNote =
        typeof body?.note === 'string'
          ? body.note.replace(/[^a-zA-Z0-9À-ÿ ,.-]/g, '').trim().slice(0, 80)
          : '';
      const prompt = cleanNote
        ? `${preset.prompt}; optional subtle detail adjustment requested by user: ${cleanNote}`
        : preset.prompt;

      const { width, height } = fitFluxDimensions(body?.width, body?.height);

      const errors = [];
      let output;
      // The 4B fallback only runs behind required Turnstile (and never on
      // quota/content errors, handled below): without anti-bot validation a
      // forged-Origin bot must not double the Neuron spend per request.
      const fallbackAllowed =
        limits.turnstileRequired && env?.ENABLE_4B_FALLBACK !== 'false';
      for (let i = 0; i < MODELS.length; i += 1) {
        const modelId = MODELS[i];
        if (i > 0 && !fallbackAllowed) break;
        try {
          const form = new FormData();
          form.append('prompt', prompt);
          form.append('input_image_0', blob, 'miniature.jpg');
          form.append('width', String(width));
          form.append('height', String(height));
          const formResponse = new Response(form);
          output = await env.AI.run(modelId, {
            multipart: {
              body: formResponse.body,
              contentType: formResponse.headers.get('content-type'),
            },
          });
          break;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          errors.push(`${modelId}: ${msg}`);
          if (isNonRetryableAiError(msg)) {
            break;
          }
        }
      }

      if (!output) {
        const mapped = mapFriendlyError(errors);
        return Response.json(
          { error: mapped.error },
          { status: mapped.status, headers },
        );
      }

      if (
        output &&
        typeof output === 'object' &&
        'image' in output &&
        typeof output.image === 'string'
      ) {
        return Response.json(
          { image: output.image },
          {
            headers: {
              ...headers,
              'Cache-Control': 'no-store',
            },
          },
        );
      }

      return new Response(output, {
        headers: {
          ...headers,
          'Content-Type': 'image/png',
          'Cache-Control': 'no-store',
        },
      });
    } catch {
      return Response.json(
        {
          error:
            'Erro interno ao processar a solicitação na Cloudflare. Use a prévia local gratuita ou tente novamente.',
        },
        { status: 500, headers },
      );
    }
  },
};
