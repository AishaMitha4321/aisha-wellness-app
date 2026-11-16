/**
 * Cloudflare Worker — API proxy for the Aisha wellness app.
 *
 * Routes:
 *   POST /v1/chat/completions  → OpenAI (chat, vision, question generation)
 *
 * Note: text-to-speech is now handled 100% in the browser via kokoro-js,
 * so the previous /tts → Baseten route was removed.
 *
 * The OpenAI key is stored as a Worker secret and never touches the browser.
 */

const ALLOWED_ORIGINS = [
  'https://lotusnz.netlify.app',
  'https://lotus.netlify.app',
  'http://localhost:5173',  // vite dev
  'http://localhost:4173',  // vite preview
]

export default {
  async fetch(request, env) {
    const url    = new URL(request.url)
    const origin = request.headers.get('Origin') || ''
    const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ''

    const corsHeaders = {
      'Access-Control-Allow-Origin':  allowOrigin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type',
      'Vary':                          'Origin',
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders })
    }
    if (!allowOrigin) {
      return jsonError(403, 'Origin not allowed', corsHeaders)
    }
    if (request.method !== 'POST') {
      return jsonError(405, 'Method not allowed', corsHeaders)
    }

    if (url.pathname === '/v1/chat/completions') {
      return handleOpenAI(request, env, corsHeaders)
    }
    return jsonError(404, 'Endpoint not allowed', corsHeaders)
  },
}

// ── OpenAI passthrough ──────────────────────────────────────────────────
async function handleOpenAI(request, env, corsHeaders) {
  if (!env.OPENAI_API_KEY) {
    return jsonError(500, 'Server misconfigured: OPENAI_API_KEY secret is missing', corsHeaders)
  }
  const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type':  'application/json',
      Authorization:   `Bearer ${env.OPENAI_API_KEY}`,
    },
    body: await request.text(),
  })
  const body = await upstream.text()
  return new Response(body, {
    status: upstream.status,
    headers: {
      ...corsHeaders,
      'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
    },
  })
}

function jsonError(status, message, extraHeaders = {}) {
  return new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  })
}
