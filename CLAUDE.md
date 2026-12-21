# CLAUDE.md

Guidance for Claude Code when working in this repository. The first half is
project-specific; the second half ("Behavioral Guidelines") is a general set of
rules that applies to every task.

---

## Project: Aisha Wellness App

A mobile-first wellness web app aimed at older adults. Three features, all
accessed from a single home screen:

- **Memory Game** — cognitive brain-training quizzes with an infinite,
  self-replenishing question bank.
- **Sleep Track** — daily sleep-hours logging and trends.
- **Diet** — photo/description meal logging with AI nutrition analysis and
  MIND-diet-aligned recommendations.

Accessibility is a first-class concern (the target user is 50+): adjustable text
size, text-to-speech read-aloud on every screen, microphone/speech input, large
tap targets, and high-contrast pastel palettes.

### Tech stack

- **React 18 + Vite** (plain JS, no TypeScript). ESM only.
- **sql.js** (SQLite compiled to WASM) for the question bank.
- **IndexedDB** + **localStorage** for all persistence — there is no backend
  database. State lives on the device.
- **Cloudflare Worker** (`proxy/`) as the API proxy in production.
- Deployed to **Netlify** (https://lotusnz.netlify.app).

### Commands

```bash
npm run dev       # Vite dev server (localhost:5173)
npm run build     # Production build to dist/
npm run preview   # Preview the production build (localhost:4173)
```

There is no test suite and no linter configured. Verify changes by running the
app.

### Architecture

- [src/App.jsx](src/App.jsx) is the root. It's a **screen router** driven by a
  single `screen` state string (`home`, `setup`, `game`, `results`, `graph`,
  `sleep`, `diet`, `diet-log`, `diet-analysis`, `diet-recs`). All top-level
  state (session history, sleep logs, diet logs, in-game state) and its
  persistence live here and are passed down as props. There is no router library
  and no global store.
- [src/components/](src/components/) holds one component per screen plus small
  shared widgets (`MicButton`, `SpeakerButton`, `ProgressChart`).
- [src/utils/questionBank.js](src/utils/questionBank.js) — the SQLite-backed
  question bank. Seeded from [src/data/questions.js](src/data/questions.js),
  tops itself up on demand via OpenAI, and persists the DB blob to IndexedDB
  after every mutation. `last_correct` is `NULL` = unseen, `0` = wrong,
  `1` = correct.
- [src/utils/openai.js](src/utils/openai.js) — all OpenAI calls
  (`gpt-4o-mini`): the Aisha chat assistant + intent routing, meal-image
  nutrition analysis, and quiz-question generation. Prompts and JSON schemas
  live here.
- [src/utils/idb.js](src/utils/idb.js) and
  [src/utils/useSpeechRecognition.js](src/utils/useSpeechRecognition.js) — small
  IndexedDB and Web Speech API helpers.

### API access & the proxy

OpenAI is reached in two modes, resolved in
[src/utils/openai.js](src/utils/openai.js):

1. **Direct (local dev):** `VITE_OPENAI_API_KEY` in `.env.local` — the browser
   calls `api.openai.com` with the key in the Authorization header.
2. **Proxy (production):** `VITE_OPENAI_PROXY_URL` in `.env.production` points at
   the Cloudflare Worker; no key is sent from the browser.

[proxy/src/index.js](proxy/src/index.js) is the Worker. It proxies
`POST /v1/chat/completions` to OpenAI and `POST /tts` to Baseten Orpheus TTS
(returning WAV). All credentials are Worker **secrets** — never put them in the
client bundle or the repo. CORS is restricted to an `ALLOWED_ORIGINS` list.

The Worker only forwards requests that come from an allowed origin, carry a
signed-in user's Supabase access token, and ask for `gpt-4o-mini` (with capped
size and `max_tokens`). `SUPABASE_URL` / `SUPABASE_ANON_KEY` in
[proxy/wrangler.toml](proxy/wrangler.toml) are public values used for that check.

### Accounts & user data (Supabase)

- [src/utils/auth.js](src/utils/auth.js) — email + password accounts with a
  display username. Sign-up requires confirming an emailed link; password reset
  is by emailed link. Legacy username-only accounts (synthetic email) still sign
  in by username. Both links rely on `detectSessionInUrl` and on the Supabase
  dashboard's Site URL / redirect URLs pointing at the Netlify URL.
- [src/utils/dataSync.js](src/utils/dataSync.js) — sleep, diet, memory sessions
  and per-question memory-game progress. On sign-in the local question bank is
  rebuilt from the account's `question_progress` rows.
- [supabase/](supabase/) — SQL to run by hand in the Supabase SQL editor.
  [account.sql](supabase/account.sql) adds `question_progress` and the
  `delete_own_account()` function behind "Delete my account".
- [src/components/PrivacyScreen.jsx](src/components/PrivacyScreen.jsx) — privacy
  policy and not-medical-advice disclaimer; keep it in step with what is
  actually collected and which services receive it.

### Deployment

- Hosted on **Netlify** at https://lotusnz.netlify.app. Netlify is connected to
  the GitHub repo and deploys every push to `main`, using the build settings in
  [netlify.toml](netlify.toml).
- The site is served from the domain root, so [vite.config.js](vite.config.js)
  uses the default `base` (`/`).
- Build-time config comes from the committed `.env.production` (public values
  only). The proxy's `ALLOWED_ORIGINS` must include the Netlify URL.

### Conventions

- Match the existing style: 2-space indent, no semicolons, single quotes,
  aligned object literals, and the box-drawing (`──`) section-comment style
  already used across `src/`.
- Keep secrets out of the client. Anything sensitive goes through the Worker.
- New OpenAI-shaped work belongs in [src/utils/openai.js](src/utils/openai.js);
  route it through the proxy for production.
- Preserve accessibility affordances (TTS, mic, font scaling, large targets)
  when touching UI.

---

## Behavioral Guidelines

Behavioral guidelines to reduce common LLM coding mistakes. Merge with
project-specific instructions as needed.

**Tradeoff:** These guidelines bias toward caution over speed. For trivial
tasks, use judgment.

### 1. Think Before Coding

**Don't assume. Don't hide confusion. Surface tradeoffs.**

Before implementing:
- State your assumptions explicitly. If uncertain, ask.
- If multiple interpretations exist, present them - don't pick silently.
- If a simpler approach exists, say so. Push back when warranted.
- If something is unclear, stop. Name what's confusing. Ask.

### 2. Simplicity First

**Minimum code that solves the problem. Nothing speculative.**

- No features beyond what was asked.
- No abstractions for single-use code.
- No "flexibility" or "configurability" that wasn't requested.
- No error handling for impossible scenarios.
- If you write 200 lines and it could be 50, rewrite it.

Ask yourself: "Would a senior engineer say this is overcomplicated?" If yes,
simplify.

### 3. Surgical Changes

**Touch only what you must. Clean up only your own mess.**

When editing existing code:
- Don't "improve" adjacent code, comments, or formatting.
- Don't refactor things that aren't broken.
- Match existing style, even if you'd do it differently.
- If you notice unrelated dead code, mention it - don't delete it.

When your changes create orphans:
- Remove imports/variables/functions that YOUR changes made unused.
- Don't remove pre-existing dead code unless asked.

The test: Every changed line should trace directly to the user's request.

### 4. Goal-Driven Execution

**Define success criteria. Loop until verified.**

Transform tasks into verifiable goals:
- "Add validation" → "Write tests for invalid inputs, then make them pass"
- "Fix the bug" → "Write a test that reproduces it, then make it pass"
- "Refactor X" → "Ensure tests pass before and after"

For multi-step tasks, state a brief plan:
```
1. [Step] → verify: [check]
2. [Step] → verify: [check]
3. [Step] → verify: [check]
```

Strong success criteria let you loop independently. Weak criteria ("make it
work") require constant clarification.

---

**These guidelines are working if:** fewer unnecessary changes in diffs, fewer
rewrites due to overcomplication, and clarifying questions come before
implementation rather than after mistakes.
