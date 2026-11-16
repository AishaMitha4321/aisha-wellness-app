import { useMemo } from 'react'
import { barColor, QUALITY_BADGE } from './SleepScreen'
import CaregiverBadge from './CaregiverBadge'

const DAY_MS = 24 * 60 * 60 * 1000

// Caregiver-only, read-only view of one memory game alongside the sleep and
// diet logs from that day and the two days before it.
export default function MemoryInsightsScreen({ session, sleepLogs, dietLogs, onBack }) {
  const days = useMemo(() => buildDays(session, sleepLogs, dietLogs), [session, sleepLogs, dietLogs])
  const memory = session.memoryTotal > 0 ? `${session.memoryScore}/${session.memoryTotal}` : '—'
  const raw    = `${session.score}/${session.total}`

  return (
    <div className="screen diet-history-screen" data-narration={getNarration(memory, raw, days)}>
      <button className="btn-back" onClick={onBack} aria-label="Back">
        <BackIcon />
      </button>

      <h1 className="diet-heading">Game insights</h1>
      <p className="diet-recs-sub">{formatPlayedAt(session.date)}</p>

      <div className="insights-scores">
        <p className="insights-score"><strong>Memory score: {memory}</strong></p>
        <p className="insights-score"><strong>Raw score: {raw}</strong></p>
      </div>

      {days.map(({ date, label, sleep, meals }) => (
        <div key={date} className="diet-history-group">
          <p className="diet-history-day">{label}</p>

          <p className="insights-section-label">Sleep</p>
          <div className="diet-meals-list">
            {sleep ? (
              <div className="diet-meal-row">
                {sleep.addedByCaregiver && <CaregiverBadge />}
                <span
                  className="diet-meal-label"
                  style={{ color: barColor(sleep.hours, sleep.quality), fontWeight: 800 }}
                >
                  {sleep.hours.toFixed(1)} h
                </span>
                {QUALITY_BADGE[sleep.quality] && (
                  <span
                    className="diet-mind-badge"
                    style={{
                      background: QUALITY_BADGE[sleep.quality].bg,
                      color:      QUALITY_BADGE[sleep.quality].fg,
                    }}
                  >
                    {QUALITY_BADGE[sleep.quality].label}
                  </span>
                )}
              </div>
            ) : (
              <p className="insights-empty">No sleep logged</p>
            )}
          </div>

          <p className="insights-section-label">Meals</p>
          <div className="diet-meals-list">
            {meals.length === 0 && <p className="insights-empty">No meals logged</p>}
            {meals.map((log) => (
              <div key={log.id} className="diet-meal-row">
                {log.addedByCaregiver && <CaregiverBadge />}
                <span className="diet-meal-time">{formatTime(log.timestamp)}</span>
                <span className="diet-meal-label">{log.mealLabel || log.description || 'Meal'}</span>
                <span className={`diet-mind-badge diet-mind-badge--${log.mindAligned ? 'yes' : 'no'}`}>
                  MIND {log.mindAligned ? '✓' : '✗'}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="home-indicator" />
    </div>
  )
}

// ─── Helpers ─────────────────────────────────────────────────

// Sleep and diet logs store their date as a UTC `YYYY-MM-DD` string
// (toISOString().slice(0, 10)), so the game's day is keyed the same way.
function buildDays(session, sleepLogs, dietLogs) {
  const gameDay = new Date(session.date).toISOString().slice(0, 10)
  const base    = new Date(gameDay + 'T12:00:00Z').getTime()
  const labels  = ['Day of game', 'Day before', '2 days before']

  return labels.map((prefix, i) => {
    const date = new Date(base - i * DAY_MS).toISOString().slice(0, 10)
    return {
      date,
      label: `${prefix} · ${formatDate(date)}`,
      sleep: sleepLogs.find((l) => l.date === date) ?? null,
      meals: dietLogs
        .filter((l) => l.date === date)
        .sort((a, b) => (a.timestamp || '').localeCompare(b.timestamp || '')),
    }
  })
}

// What the speaker button reads: both scores, then each day's sleep and meals.
function getNarration(memory, raw, days) {
  const parts = [`Memory score ${memory}. Raw score ${raw}.`]
  for (const { label, sleep, meals } of days) {
    const day   = label.split(' · ')[0]
    const slept = sleep ? `${sleep.hours.toFixed(1)} hours of sleep` : 'no sleep logged'
    const ate   = meals.length
      ? `meals: ${meals.map((l) => l.mealLabel || l.description || 'a meal').join(', ')}`
      : 'no meals logged'
    parts.push(`${day}: ${slept}, ${ate}.`)
  }
  return parts.join(' ')
}

function formatDate(date) {
  return new Date(date + 'T12:00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
}

function formatPlayedAt(iso) {
  return new Date(iso).toLocaleString(undefined, {
    weekday: 'long', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  })
}

function formatTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

function BackIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
      <path d="M19 7L11 15L19 23" stroke="currentColor" strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
