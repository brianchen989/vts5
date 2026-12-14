const SITE_ORIGIN = 'https://brianchen989.github.io';
const MODEL = 'gemini-3.5-flash-lite';
const MAX_BODY_LENGTH = 24000;
const MAX_BODY_BYTES = MAX_BODY_LENGTH * 4;
const MAX_PROMPT_LENGTH = 18000;
const MAX_OUTPUT_TOKENS = 2048;
const REQUEST_TIMEOUT_MS = 30000;

const corsHeaders = {
  'Access-Control-Allow-Origin': SITE_ORIGIN,
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400',
  'Cache-Control': 'no-store',
  Vary: 'Origin',
};

function jsonError(status, message, extraHeaders = {}) {
  return new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json', ...extraHeaders },
  });
}

async function hash(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

async function readRequestText(request) {
  const reader = request.body?.getReader();
  if (!reader) return '';

  const chunks = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    totalBytes += value.byteLength;
    if (totalBytes > MAX_BODY_BYTES) {
      try { await reader.cancel(); } catch {}
      const error = new Error('Request body exceeds the byte limit.');
      error.code = 'BODY_TOO_LARGE';
      throw error;
    }
    chunks.push(value);
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

async function applyRateLimits(request, env) {
  if (!env.IP_RATE_LIMITER || !env.EDGE_RATE_LIMITER) {
    return jsonError(503, 'Worker 限流尚未設定，請稍後再試。');
  }

  const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
  const ipResult = await env.IP_RATE_LIMITER.limit({ key: await hash(ip) });
  if (!ipResult.success) {
    return jsonError(429, '此網路的生成次數已達上限，請一分鐘後再試。', { 'Retry-After': '60' });
  }

  // Cloudflare's rate limit counters are per edge location, so this is a regional backstop,
  // not a strict account-wide daily spending cap.
  const edgeResult = await env.EDGE_RATE_LIMITER.limit({ key: 'shared-gemini-service' });
  if (!edgeResult.success) {
    return jsonError(429, '目前網站生成量較高，請一分鐘後再試。', { 'Retry-After': '60' });
  }

  return null;
}

export default {
  async fetch(request, env) {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }

    if (request.headers.get('Origin') !== SITE_ORIGIN) {
      return jsonError(403, '不允許的網站來源。');
    }

    if (request.method !== 'POST') {
      return jsonError(405, '只接受 POST 請求。', { Allow: 'POST, OPTIONS' });
    }

    if (!env.GEMINI_API_KEY) {
      return jsonError(503, 'Worker 尚未設定 Gemini API Key。');
    }

    const limited = await applyRateLimits(request, env);
    if (limited) return limited;

    const contentLength = Number(request.headers.get('Content-Length'));
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      return jsonError(413, '請求內容太大。');
    }

    let raw;
    try {
      raw = await readRequestText(request);
    } catch (error) {
      if (error?.code === 'BODY_TOO_LARGE') return jsonError(413, '請求內容太大。');
      return jsonError(400, '無法讀取請求內容。');
    }
    if (raw.length > MAX_BODY_LENGTH) return jsonError(413, '請求內容太大。');

    let input;
    try {
      input = JSON.parse(raw);
    } catch {
      return jsonError(400, '請求格式必須是 JSON。');
    }

    if (
      typeof input.prompt !== 'string' ||
      input.prompt.length === 0 ||
      input.prompt.length > MAX_PROMPT_LENGTH ||
      !input.responseSchema ||
      typeof input.responseSchema !== 'object' ||
      Array.isArray(input.responseSchema) ||
      (input.model && input.model !== MODEL)
    ) {
      return jsonError(400, '請求內容格式不正確。');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const upstream = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            contents: [{ role: 'user', parts: [{ text: input.prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseSchema: input.responseSchema,
              maxOutputTokens: MAX_OUTPUT_TOKENS,
            },
          }),
          signal: controller.signal,
        }
      );

      return new Response(await upstream.text(), {
        status: upstream.status,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    } catch (error) {
      const message = error?.name === 'AbortError'
        ? 'Gemini 請求逾時，請稍後再試。'
        : '目前無法連線 Gemini，請稍後再試。';
      return jsonError(502, message);
    } finally {
      clearTimeout(timer);
    }
  },
};
