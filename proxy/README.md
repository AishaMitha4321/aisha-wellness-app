# Aisha API proxy (Cloudflare Worker)

A tiny Cloudflare Worker that the deployed Aisha frontend talks to. It
holds the OpenAI API key as a server-side secret so it never enters the
browser bundle.

Routes:
- `POST /v1/chat/completions` → forwards to OpenAI (chat, vision, question
  generation).

> Text-to-speech now runs 100% in the browser via
> [`kokoro-js`](https://npmjs.com/package/kokoro-js) (Kokoro-82M on
> WebGPU/WASM), so the previous `/tts` → Baseten route was removed. If you
> still have an Orpheus deployment on Baseten, take it down to stop
> billing.

## One-time deploy steps

You'll do these on your own machine (Cloudflare ties resources to *your*
account, so this part can't be scripted away).

### 1. Sign up at Cloudflare

Free plan is fine: https://dash.cloudflare.com/sign-up

### 2. Install dependencies inside this folder

```bash
cd proxy
npm install
```

That pulls in `wrangler` (no global install needed).

### 3. Log in to your Cloudflare account

```bash
npx wrangler login
```

This opens a browser; allow access when prompted.

### 4. Store the OpenAI API key as a secret

```bash
npx wrangler secret put OPENAI_API_KEY
```

When it prompts, paste the key from your `.env.local` (the
`sk-proj-…` value). The secret is encrypted at rest and never appears in
logs or the dashboard.

### 5. Deploy

```bash
npx wrangler deploy
```

Wrangler prints a URL like:

```
https://aisha-wellness-proxy.<your-subdomain>.workers.dev
```

That URL is already set in `.env.production` at the repo root, so the
GitHub Pages build wires it up automatically on the next push.

### 6. Set a hard OpenAI spend cap

Last line of defence: https://platform.openai.com/account/limits → set
"hard limit" to something like `$5`. Even if someone bypasses the origin
check, the bill can't exceed this.

## Day-to-day commands (run from `proxy/`)

| Command | What it does |
|---|---|
| `npx wrangler dev` | Runs the worker locally on `http://localhost:8787` |
| `npx wrangler deploy` | Redeploys after editing `src/index.js` |
| `npx wrangler tail` | Streams live request logs |
| `npx wrangler secret put OPENAI_API_KEY` | Rotates the stored OpenAI key |
| `npx wrangler secret list` | Lists which secrets are set (without revealing them) |

### If you still have leftover Baseten / Orpheus secrets

Clean them up so the worker's env is tidy:

```bash
npx wrangler secret delete BASETEN_API_KEY
npx wrangler secret delete BASETEN_MODEL_URL
```

Then shut down the Orpheus deployment on the Baseten dashboard to stop
GPU-second billing.

## How the protection works

- **Signed-in users only**: every request must carry a Supabase access token,
  which the Worker checks with Supabase before calling OpenAI.
- **Request lock**: only `gpt-4o-mini`, at most 2000 reply tokens, and a body
  size cap; any other options are dropped.
- **Origin allow-list** ([src/index.js](src/index.js)): rejects any request
  whose `Origin` header isn't `https://lotusnz.netlify.app` or a localhost
  Vite dev server. A `curl` from a random script has no `Origin` and is
  blocked.
- **Path allow-list**: only `/v1/chat/completions` is forwarded; other
  OpenAI endpoints (fine-tuning, embeddings, etc.) return 404.
- **Method allow-list**: GETs return 405.

What this does *not* protect against: someone determined enough to spoof an
`Origin` header from a browser. The hard spend cap in step 6 is the
backstop.

## Updating the allow-list

If your Pages URL ever changes (custom domain, etc.), edit
`ALLOWED_ORIGINS` in [src/index.js](src/index.js) and run
`npx wrangler deploy` again.
