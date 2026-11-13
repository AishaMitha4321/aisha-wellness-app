/**
 * Text-to-speech: Kokoro-82M running entirely in the browser via ONNX +
 * Transformers.js, with a graceful fallback to the browser's built-in
 * SpeechSynthesis.
 *
 * Design:
 *  - The kokoro-js module is HEAVY (Transformers.js + ONNX runtime + model
 *    weights — see pickBackend). We import it dynamically only when the user
 *    first taps the speaker, so it never enters the main app bundle.
 *  - The model instance is memoised — first call downloads, subsequent
 *    calls are near-instant.
 *  - If loading or generation fails (unsupported browser, offline first
 *    visit, WASM/WebGPU init error), we transparently fall back to
 *    `window.speechSynthesis` so the read-aloud feature always works.
 */

const MODEL_ID   = 'onnx-community/Kokoro-82M-v1.0-ONNX'
const VOICE      = 'af_heart'   // American English female — top-graded voice
const SAMPLE_RATE = 24000

const synthSupported =
  typeof window !== 'undefined' && 'speechSynthesis' in window

let ttsPromise         = null   // Promise<KokoroTTS>
let currentAudio       = null   // HTMLAudioElement — for stopping playback
let currentObjectURL   = null
let currentUtterance   = null   // SpeechSynthesisUtterance (fallback path)

// ── Public API ────────────────────────────────────────────────────────

/**
 * Speak `text`. Returns { onEnd, onError, kind } where the caller can
 * subscribe to know when playback finishes.
 *   kind = 'kokoro' | 'browser'
 * `onStateChange(state)` reports 'loading' | 'speaking' | 'idle'.
 */
export function speak(text, { onStateChange } = {}) {
  stop() // never overlap

  const cleanText = String(text || '').trim()
  if (!cleanText) return { kind: 'idle' }

  // Kick off Kokoro; fall back to browser if any step throws.
  const controller = { cancelled: false, kind: null }

  ;(async () => {
    onStateChange?.('loading')

    let tts
    try {
      tts = await getTTS()
    } catch (err) {
      console.warn('Kokoro failed to load — falling back to browser voice:', err)
      controller.kind = 'browser'
      if (!controller.cancelled) speakWithBrowser(cleanText, onStateChange, controller)
      return
    }
    if (controller.cancelled) return

    try {
      const audio = await tts.generate(cleanText, { voice: VOICE })
      if (controller.cancelled) return
      controller.kind = 'kokoro'

      // audio is a RawAudio { audio: Float32Array, sampling_rate }.
      // Convert to a WAV blob so we can play it via <audio>.
      const wavBlob = float32ToWavBlob(
        audio.audio,
        audio.sampling_rate || SAMPLE_RATE,
      )
      const url    = URL.createObjectURL(wavBlob)
      const el     = new Audio(url)
      currentAudio     = el
      currentObjectURL = url

      el.onended = () => {
        cleanupKokoro()
        onStateChange?.('idle')
      }
      el.onerror = () => {
        cleanupKokoro()
        onStateChange?.('idle')
      }
      onStateChange?.('speaking')
      await el.play()
    } catch (err) {
      console.warn('Kokoro generation failed — falling back:', err)
      cleanupKokoro()
      controller.kind = 'browser'
      if (!controller.cancelled) speakWithBrowser(cleanText, onStateChange, controller)
    }
  })()

  return controller
}

export function stop() {
  cleanupKokoro()
  if (synthSupported) window.speechSynthesis.cancel()
  currentUtterance = null
}

/** Preload the model in the background — useful when the app has spare time. */
export function preload() {
  getTTS().catch(() => { /* silent — will surface on real use */ })
}

/** Whether we have ANY way to speak (kokoro will attempt; else browser voice). */
export function isSupported() {
  return synthSupported || typeof window !== 'undefined'
}

// ── Kokoro plumbing ───────────────────────────────────────────────────

function getTTS() {
  if (!ttsPromise) {
    ttsPromise = (async () => {
      // Dynamic import keeps kokoro-js OUT of the main bundle. First call is
      // slow (fetches ~90 MB model); subsequent calls resolve instantly.
      const { KokoroTTS } = await import('kokoro-js')
      return KokoroTTS.from_pretrained(MODEL_ID, pickBackend())
    })().catch((err) => {
      // Reset so a later click can retry after a transient failure.
      ttsPromise = null
      throw err
    })
  }
  return ttsPromise
}

// Device and dtype must be chosen together: the q8 weights are reliable on the
// WASM backend, but the quantised ops produce distorted audio on WebGPU — there
// the kokoro-js README calls for fp32 (~330 MB vs ~90 MB, cached after the
// first tap). WebGPU is dramatically faster to generate.
function pickBackend() {
  if (typeof navigator !== 'undefined' && navigator.gpu) {
    return { device: 'webgpu', dtype: 'fp32' }
  }
  return { device: 'wasm', dtype: 'q8' }
}

function cleanupKokoro() {
  if (currentAudio) {
    try { currentAudio.pause() } catch { /* ignore */ }
    currentAudio = null
  }
  if (currentObjectURL) {
    URL.revokeObjectURL(currentObjectURL)
    currentObjectURL = null
  }
}

// ── Browser SpeechSynthesis fallback ──────────────────────────────────

function speakWithBrowser(text, onStateChange, controller) {
  if (!synthSupported) {
    onStateChange?.('idle')
    return
  }
  const synth = window.speechSynthesis
  synth.cancel()

  let spoken = false
  const go = () => {
    if (spoken) return
    spoken = true
    if (controller?.cancelled) {
      onStateChange?.('idle')
      return
    }
    const u = new SpeechSynthesisUtterance(text)
    // The page is always English, so never take the language from the device
    // locale — a non-English default voice would read the text phonetically.
    u.lang  = 'en-US'
    const voice = pickEnglishVoice(synth.getVoices())
    if (voice) u.voice = voice
    u.rate  = 1.0
    u.pitch = 1.0
    u.onend   = () => onStateChange?.('idle')
    u.onerror = () => onStateChange?.('idle')
    currentUtterance = u
    synth.speak(u)
    onStateChange?.('speaking')
  }

  // Chrome returns an empty voice list on first call and fills it in later;
  // the timeout covers browsers that never fire the event.
  if (synth.getVoices().length === 0) {
    synth.addEventListener?.('voiceschanged', go, { once: true })
    setTimeout(go, 500)
  } else {
    go()
  }
}

// Prefer en-US, then any English voice, preferring the system default within
// each group. Returns undefined if the browser exposes no English voice.
function pickEnglishVoice(voices) {
  const english = voices.filter(v => /^en(-|_|$)/i.test(v.lang || ''))
  if (english.length === 0) return undefined
  const us = english.filter(v => /^en[-_]us/i.test(v.lang))
  const pool = us.length ? us : english
  return pool.find(v => v.default) || pool[0]
}

// ── Float32 PCM → WAV blob ───────────────────────────────────────────

function float32ToWavBlob(float32, sampleRate) {
  const numSamples = float32.length
  const buffer     = new ArrayBuffer(44 + numSamples * 2)
  const view       = new DataView(buffer)

  // RIFF header
  writeAscii(view, 0, 'RIFF')
  view.setUint32(4, 36 + numSamples * 2, true)
  writeAscii(view, 8, 'WAVE')
  // fmt chunk
  writeAscii(view, 12, 'fmt ')
  view.setUint32(16, 16, true)               // subchunk size
  view.setUint16(20, 1, true)                // PCM
  view.setUint16(22, 1, true)                // mono
  view.setUint32(24, sampleRate, true)
  view.setUint32(28, sampleRate * 2, true)   // byte rate = sr * blockAlign
  view.setUint16(32, 2, true)                // block align = channels * bps/8
  view.setUint16(34, 16, true)               // bits per sample
  // data chunk
  writeAscii(view, 36, 'data')
  view.setUint32(40, numSamples * 2, true)

  // Convert Float32 [-1, 1] → PCM16
  let offset = 44
  for (let i = 0; i < numSamples; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, float32[i]))
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true)
  }

  return new Blob([buffer], { type: 'audio/wav' })
}

function writeAscii(view, offset, str) {
  for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i))
}
