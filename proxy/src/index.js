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
  'http://localhost:5173',  // vite dev
  'http://localhost:4173',  // vite preview
]

const ALLOWED_MODEL  = 'gpt-4o-mini'
const MAX_TOKENS     = 2000
const MAX_BODY_CHARS = 12 * 1024 * 1024   // room for one phone photo as base64

export default {
  async fetch(request, env) {
    const url    = new URL(request.url)
    const origin = request.headers.get('Origin') || ''
    const allowOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ''

    const corsHeaders = {
      'Access-Control-Allow-Origin':  allowOrigin,
      'Access-Control-Allow-Methods': 'POST, OPTIONS',
      'Access-Control-Allow-Headers': 'Content-Type, Authorization',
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
  if (!(await isSignedIn(request, env))) {
    return jsonError(401, 'Please sign in to use this feature.', corsHeaders)
  }

  // Only the request shape the app itself sends: one small-model completion.
  const text = await request.text()
  if (text.length > MAX_BODY_CHARS) {
    return jsonError(413, 'Request too large', corsHeaders)
  }
  let payload
  try { payload = JSON.parse(text) } catch { return jsonError(400, 'Invalid JSON', corsHeaders) }
  if (payload?.model !== ALLOWED_MODEL || !Array.isArray(payload.messages)) {
    return jsonError(400, 'Request not allowed', corsHeaders)
  }
  const body = {
    model:      ALLOWED_MODEL,
    messages:   payload.messages,
    max_tokens: Math.min(Number(payload.max_tokens) || MAX_TOKENS, MAX_TOKENS),
  }
  if (typeof payload.temperature === 'number') body.temperature = payload.temperature
  if (payload.response_format?.type === 'json_object') body.response_format = { type: 'json_object' }

  const upstream = await fetch('https://api.openai.com/v1/chat/completions', {
    method: 'POST',
    headers: {
      'Content-Type':  'application/json',
      Authorization:   `Bearer ${env.OPENAI_API_KEY}`,
    },
    body: JSON.stringify(body),
  })
  const upstreamBody = await upstream.text()
  return new Response(upstreamBody, {
    status: upstream.status,
    headers: {
      ...corsHeaders,
      'Content-Type': upstream.headers.get('Content-Type') || 'application/json',
    },
  })
}

// The browser sends the user's Supabase access token; Supabase tells us
// whether it belongs to a real signed-in account.
async function isSignedIn(request, env) {
  const auth = request.headers.get('Authorization') || ''
  if (!auth.startsWith('Bearer ') || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY) return false
  const res = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {
    headers: { Authorization: auth, apikey: env.SUPABASE_ANON_KEY },
  })
  return res.ok
}

function jsonError(status, message, extraHeaders = {}) {
  return new Response(JSON.stringify({ error: { message } }), {
    status,
    headers: { 'Content-Type': 'application/json', ...extraHeaders },
  })
}
