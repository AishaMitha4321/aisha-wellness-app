import { useEffect, useRef, useState } from 'react'
import { speak, stop } from '../utils/tts'

/**
 * Read the current screen aloud. Uses Kokoro-82M in-browser (via kokoro-js
 * and Transformers.js); falls back to the browser's SpeechSynthesis if the
 * model can't load. On first tap the model downloads (~90 MB, one time only,
 * then cached by the browser) — during that time the button pulses and its
 * label reads "Generating speech…".
 */
function getCurrentPageText() {
  const overlay = document.querySelector('.feedback-overlay')
  const target  = overlay || document.querySelector('.screen')
  if (!target) return ''
  // Screens can set data-narration on their root to supply a written script,
  // read instead of anything on the page.
  if (target.dataset.narration) return target.dataset.narration
  // Screens can mark specific elements with data-tts to opt into reading
  // only that content (e.g. the memory game reads only the question).
  const focused = target.querySelectorAll('[data-tts]')
  if (focused.length > 0) {
    return Array.from(focused)
      .map(el => el.innerText.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .join('. ')
  }
  return target.innerText.replace(/\s+/g, ' ').trim()
}

export default function SpeakerButton() {
  // 'idle' | 'loading' (fetching/generating) | 'speaking' (audio playing)
  const [state, setState] = useState('idle')
  const controllerRef = useRef(null)

  useEffect(() => {
    return () => {
      if (controllerRef.current) controllerRef.current.cancelled = true
      stop()
    }
  }, [])

  function handleClick() {
    if (state === 'idle') {
      const text = getCurrentPageText()
      if (!text) return
      controllerRef.current = speak(text, { onStateChange: setState })
    } else {
      if (controllerRef.current) controllerRef.current.cancelled = true
      stop()
      setState('idle')
    }
  }

  const active = state !== 'idle'
  const label  = state === 'loading'  ? 'Generating speech…'
              : state === 'speaking' ? 'Stop reading'
              :                        'Read page aloud'

  return (
    <button
      type="button"
      className={`speaker-btn${active ? ' speaker-btn--speaking' : ''}`}
      onClick={handleClick}
      aria-label={label}
      aria-pressed={active}
      title={label}
    >
      <SpeakerIcon />
    </button>
  )
}

function SpeakerIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 9v6h4l5 4V5L8 9H4z" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M16 8a5 5 0 0 1 0 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      <path d="M19 5a9 9 0 0 1 0 14" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
