/**
 * Cloudflare Workers AI proxy for Pincel Guia (img2img free tier).
 * Uses only trusted server-side style presets so anonymous clients cannot
 * supply arbitrary prompts, keeps daily Neuron usage low with 4-step FLUX.2
 * Klein models, and translates upstream failures into clear Portuguese messages.
 */

const MODELS = [
  '@cf/black-forest-labs/flux-2-klein-9b',
  '@cf/black-forest-labs/flux-2-klein-4b',
];

const PRESETS = {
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

function corsHeaders(origin, allowed) {
  const ok =
    !origin ||
    allowed.some((item) => origin === item || origin.endsWith('.vercel.app')) ||
    origin.startsWith('http://localhost:') ||
    origin.startsWith('http://127.0.0.1:');
  return {
    'Access-Control-Allow-Origin': ok ? origin || '*' : allowed[0],
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
  };
}

function base64ToBlob(b64) {
  const clean = b64.includes(',') ? b64.slice(b64.indexOf(',') + 1) : b64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  return new Blob([bytes], { type: isPng ? 'image/png' : 'image/jpeg' });
}

/**
 * Fits output dimensions to FLUX.2 limits (512..640px) preserving aspect ratio
 * so each generation uses minimal daily free Neurons.
 */
function fitFluxDimensions(rawWidth, rawHeight) {
  const w = Number(rawWidth);
  const h = Number(rawHeight);
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) {
    return { width: 512, height: 512 };
  }
  const minEdge = Math.min(w, h);
  const maxEdge = Math.max(w, h);
  let scale = 1;
  if (minEdge < 512) scale = 512 / minEdge;
  if (maxEdge * scale > 640) scale = 640 / maxEdge;
  const snap = (val) => Math.min(640, Math.max(512, Math.round(val / 16) * 16));
  return {
    width: snap(w * scale),
    height: snap(h * scale),
  };
}

function mapFriendlyError(rawErrors) {
  const joined = rawErrors.join(' | ').toLowerCase();
  if (
    joined.includes('4006') ||
    joined.includes('allocation') ||
    joined.includes('10,000 neurons') ||
    joined.includes('quota')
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

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    const allowedOrigins = (env.ALLOWED_ORIGINS || 'https://pincel-guia.vercel.app')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const headers = corsHeaders(origin, allowedOrigins);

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
      if (!env.AI || typeof env.AI.run !== 'function') {
        return Response.json(
          { error: 'Binding Workers AI (env.AI) não configurado no Worker.' },
          { status: 500, headers },
        );
      }

      const ip = encodeURIComponent(request.headers.get('CF-Connecting-IP') || 'anon');
      const hourBucket = Math.floor(Date.now() / 3_600_000);
      const hourlyCap = Number(env.HOURLY_LIMIT || 30);
      const reqUrl = new URL(request.url);
      const rateKey = new Request(`${reqUrl.origin}/__rate/${ip}/${hourBucket}`);
      let used = 0;
      try {
        const prev = await caches.default.match(rateKey);
        used = prev ? Number(await prev.text()) || 0 : 0;
        if (used >= hourlyCap) {
          return Response.json(
            {
              error:
                'Limite temporário de requisições atingido nesta hora. Aguarde alguns minutos ou use a prévia local gratuita.',
            },
            { status: 429, headers },
          );
        }
      } catch {
        // Cache API may be unavailable in some contexts; continue without blocking.
      }

      let body;
      try {
        body = await request.json();
      } catch {
        return Response.json(
          { error: 'Não foi possível ler os dados enviados para a IA.' },
          { status: 400, headers },
        );
      }

      const preset = PRESETS[body?.styleId];
      const imageBase64 = typeof body?.imageBase64 === 'string' ? body.imageBase64 : '';
      if (!preset || !imageBase64 || imageBase64.length > 2_000_000) {
        return Response.json(
          {
            error:
              'Estilo inválido ou imagem maior que o limite permitido para envio à IA.',
          },
          { status: 400, headers },
        );
      }

      const cleanNote =
        typeof body?.note === 'string'
          ? body.note.replace(/[^a-zA-Z0-9À-ÿ ,.-]/g, '').trim().slice(0, 80)
          : '';
      const prompt = cleanNote
        ? `${preset.prompt}; optional subtle detail adjustment requested by user: ${cleanNote}`
        : preset.prompt;

      const blob = base64ToBlob(imageBase64);
      const { width, height } = fitFluxDimensions(body?.width, body?.height);

      const errors = [];
      let output;
      for (const modelId of MODELS) {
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
        }
      }

      if (!output) {
        const mapped = mapFriendlyError(errors);
        return Response.json(
          { error: mapped.error },
          { status: mapped.status, headers },
        );
      }

      try {
        await caches.default.put(
          rateKey,
          new Response(String(used + 1), {
            headers: { 'Cache-Control': 'max-age=3600' },
          }),
        );
      } catch {
        // Ignore non-fatal cache write errors.
      }

      if (output && typeof output === 'object' && 'image' in output && typeof output.image === 'string') {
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
