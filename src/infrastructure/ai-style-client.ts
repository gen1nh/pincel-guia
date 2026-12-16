import { DEFAULT_AI_WORKER_URL } from '../domain/site-config';
import { blobToDataUrl } from './file-io';

export type AiStyleError = Error & { code?: string };

export type AiStyleResponse = {
  imageDataUrl: string;
  provider: string;
};

const workerStorageKey = 'minipaint:ai-worker-url:v1';

export const defaultAiWorkerUrl =
  (import.meta.env.VITE_AI_WORKER_URL as string | undefined)?.trim() ||
  DEFAULT_AI_WORKER_URL;

export function readAiWorkerUrl(): string {
  try {
    const saved = localStorage.getItem(workerStorageKey)?.trim() ?? '';
    return saved || defaultAiWorkerUrl;
  } catch {
    return defaultAiWorkerUrl;
  }
}

export function saveAiWorkerUrl(url: string) {
  try {
    const clean = url.trim();
    if (clean && clean !== defaultAiWorkerUrl) {
      localStorage.setItem(workerStorageKey, clean);
    } else {
      localStorage.removeItem(workerStorageKey);
    }
  } catch {
    // Storage may be blocked in restricted contexts.
  }
}

const AI_REQUEST_TIMEOUT_MS = 45_000;

export function validateAiWorkerUrl(rawUrl: string): URL {
  let endpoint: URL;
  try {
    endpoint = new URL(rawUrl.trim());
  } catch {
    throw new RangeError('Informe uma URL válida para o Worker de IA.');
  }
  const isLocalHost =
    endpoint.hostname === 'localhost' || endpoint.hostname === '127.0.0.1';
  if (
    endpoint.protocol !== 'https:' &&
    !(endpoint.protocol === 'http:' && isLocalHost)
  ) {
    throw new RangeError(
      'Por segurança, a URL do Worker precisa usar HTTPS (exceto localhost).',
    );
  }
  return endpoint;
}

export async function generateAiStyleImage({
  workerUrl,
  imageBase64,
  styleId,
  note,
  width,
  height,
  turnstileToken,
  signal,
  timeoutMs = AI_REQUEST_TIMEOUT_MS,
}: {
  workerUrl: string;
  imageBase64: string;
  styleId: string;
  note?: string;
  width?: number;
  height?: number;
  turnstileToken?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
}): Promise<AiStyleResponse> {
  const endpoint = validateAiWorkerUrl(workerUrl);

  const timeoutController = new AbortController();
  let timedOut = false;
  const onExternalAbort = () => timeoutController.abort();
  if (signal?.aborted) {
    throw new DOMException('Operação cancelada.', 'AbortError');
  }
  signal?.addEventListener('abort', onExternalAbort, { once: true });
  const timeoutId = globalThis.setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, timeoutMs);

  let response: Response;
  try {
    response = await fetch(endpoint.toString(), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(turnstileToken ? { 'X-Turnstile-Token': turnstileToken } : {}),
      },
      signal: timeoutController.signal,
      body: JSON.stringify({
        imageBase64,
        styleId,
        note: note?.trim() ?? '',
        width,
        height,
        ...(turnstileToken ? { turnstileToken } : {}),
      }),
    });
  } catch (error) {
    if (timedOut) {
      throw new Error(
        'A geração de IA demorou além do tempo limite. Tente novamente ou use a prévia local.',
      );
    }
    if (signal?.aborted) throw error;
    throw new Error(
      'Não foi possível conectar ao Worker de IA (verifique a URL, conexão ou CORS do Worker).',
    );
  } finally {
    globalThis.clearTimeout(timeoutId);
    signal?.removeEventListener('abort', onExternalAbort);
  }

  if (response.status === 429) {
    let message = '';
    try {
      const payload = (await response.json()) as { error?: string };
      message = payload?.error ?? '';
    } catch {
      // Ignore parse failure.
    }
    throw new Error(
      message ||
        'Limite temporário ou cota diária gratuita da IA atingida. Use a prévia local gratuita ou tente mais tarde.',
    );
  }
  if (!response.ok) {
    let remoteError = '';
    let remoteCode = '';
    try {
      const payload = (await response.json()) as {
        error?: string;
        code?: string;
      };
      remoteError = payload?.error ?? '';
      remoteCode = payload?.code ?? '';
    } catch {
      // Fall back to HTTP status message.
    }
    if (remoteCode === 'turnstile_failed') {
      const error: AiStyleError = new Error(
        remoteError || 'Confirmação anti-bot (Turnstile) inválida ou expirada.',
      );
      error.code = remoteCode;
      throw error;
    }
    const lower = remoteError.toLowerCase();
    if (lower.includes('4006') || lower.includes('allocation') || lower.includes('neurons')) {
      throw new Error(
        'A cota diária gratuita da IA na Cloudflare (10.000 Neurons) acabou por hoje — ela renova às 21h (horário de Brasília). Use a prévia local gratuita enquanto isso.',
      );
    }
    if (lower.includes('3030') || lower.includes('flagged')) {
      throw new Error(
        'O filtro automático da Cloudflare bloqueou essa foto ou estilo. Tente outro estilo, outro recorte ou use a prévia local gratuita.',
      );
    }
    if (lower.includes('3043') || lower.includes('internal server error') || response.status >= 500) {
      throw new Error(
        'O serviço gratuito de IA da Cloudflare está instável no momento. Tente novamente em instantes ou use a prévia local gratuita.',
      );
    }
    throw new Error(
      remoteError ||
        `Não foi possível concluir a geração (código ${response.status}). Confira a configuração do Worker ou use a prévia local.`,
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  if (contentType.startsWith('image/')) {
    const blob = await response.blob();
    const dataUrl = await blobToDataUrl(blob);
    return { imageDataUrl: dataUrl, provider: 'Cloudflare Workers AI' };
  }

  const payload = (await response.json()) as {
    image?: string;
    error?: string;
  };
  if (payload.error) throw new Error(payload.error);
  if (!payload.image) {
    throw new Error('O Worker não retornou uma imagem gerada.');
  }
  const imageDataUrl = payload.image.startsWith('data:')
    ? payload.image
    : `${payload.image.startsWith('/9j/') ? 'data:image/jpeg;base64,' : 'data:image/png;base64,'}${payload.image}`;
  return { imageDataUrl, provider: 'Cloudflare Workers AI' };
}
