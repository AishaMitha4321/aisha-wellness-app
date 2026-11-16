import { useMemo } from 'react'

// Caregiver-only, read-only list of every memory game the patient has played.
export default function MemoryHistoryScreen({ sessions, onViewInsights, onBack }) {
  // Grouped by day, newest first.
  const grouped = useMemo(() => groupByDay(sessions), [sessions])
  const isEmpty = grouped.length === 0

  return (
    <div className="screen diet-history-screen">
      <button className="btn-back" onClick={onBack} aria-label="Back">
        <BackIcon />
      </button>

      <h1 className="diet-heading">Past games</h1>
      <p className="diet-recs-sub">All games played</p>

      {isEmpty && (
        <p className="diet-empty-state">No games played yet.</p>
      )}

      {grouped.map(({ dayLabel, games }) => (
        <div key={dayLabel} className="diet-history-group">
          <p className="diet-history-day">{dayLabel}</p>
          <div className="diet-meals-list">
            {games.map((s, i) => (
              <div key={`${s.date}-${i}`} className="diet-meal-row memory-history-row">
                <span className="diet-meal-time">{formatTime(s.date)}</span>
                <span className="diet-meal-label">
                  Score {s.score}/{s.total} · {s.total} question{s.total === 1 ? '' : 's'}
                </span>
                <span className="diet-mind-badge diet-mind-badge--yes">
                  Memory {s.memoryTotal > 0 ? `${s.memoryScore}/${s.memoryTotal}` : '—'}
                </span>
                <button
                  type="button"
                  className="memory-insights-btn"
                  onClick={() => onViewInsights(s)}
                >
                  View insights
                </button>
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

// Local calendar date, so a game played late evening lands on the right day.
function localDateKey(d) {
  const pad = (n) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

function groupByDay(sessions) {
  const now          = new Date()
  const todayStr     = localDateKey(now)
  const yesterdayStr = localDateKey(new Date(now.getTime() - 24 * 60 * 60 * 1000))

  const byDate = new Map()
  for (const s of sessions) {
    const key = localDateKey(new Date(s.date))
    if (!byDate.has(key)) byDate.set(key, [])
    byDate.get(key).push(s)
  }

  // Sort dates descending, games within a day descending by time.
  const dates = [...byDate.keys()].sort().reverse()
  return dates.map((date) => ({
    dayLabel: labelForDate(date, todayStr, yesterdayStr),
    games:    byDate.get(date).slice().sort((a, b) => (b.date || '').localeCompare(a.date || '')),
  }))
}

function labelForDate(date, todayStr, yesterdayStr) {
  if (date === todayStr)     return 'Today'
  if (date === yesterdayStr) return 'Yesterday'
  const d = new Date(date + 'T12:00:00')
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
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
