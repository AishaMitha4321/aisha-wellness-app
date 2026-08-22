import { useMemo, useState } from 'react'

export default function DietHistoryScreen({ logs, onEdit, onDelete, onBack }) {
  const [confirmingId, setConfirmingId] = useState(null)

  // Past 7 days (inclusive of today), grouped by date and sorted newest first.
  const grouped = useMemo(() => groupByDay(logs), [logs])

  const isEmpty = grouped.length === 0

  return (
    <div className="screen diet-history-screen">
      <button className="btn-back" onClick={onBack} aria-label="Back">
        <BackIcon />
      </button>

      <h1 className="diet-heading">Past meals</h1>
      <p className="diet-recs-sub">Last 7 days</p>

      {isEmpty && (
        <p className="diet-empty-state">No meals logged in the last 7 days.</p>
      )}

      {grouped.map(({ dayLabel, meals }) => (
        <div key={dayLabel} className="diet-history-group">
          <p className="diet-history-day">{dayLabel}</p>
          <div className="diet-meals-list">
            {meals.map((log) => (
              <div key={log.id} className="diet-meal-row">
                {confirmingId === log.id ? (
                  <ConfirmDelete
                    onCancel={() => setConfirmingId(null)}
                    onConfirm={() => {
                      setConfirmingId(null)
                      onDelete(log.id)
                    }}
                  />
                ) : (
                  <>
                    <span className="diet-meal-time">{formatTime(log.timestamp)}</span>
                    <span className="diet-meal-label">{log.mealLabel || log.description || 'Meal'}</span>
                    <span className={`diet-mind-badge diet-mind-badge--${log.mindAligned ? 'yes' : 'no'}`}>
                      MIND {log.mindAligned ? '✓' : '✗'}
                    </span>
                    <button
                      type="button"
                      className="diet-meal-icon-btn"
                      onClick={() => onEdit(log)}
                      aria-label="Edit this meal"
                      title="Edit"
                    >
                      ✏️
                    </button>
                    <button
                      type="button"
                      className="diet-meal-icon-btn"
                      onClick={() => setConfirmingId(log.id)}
                      aria-label="Delete this meal"
                      title="Delete"
                    >
                      🗑️
                    </button>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      ))}

      <div className="home-indicator" />
    </div>
  )
}

function ConfirmDelete({ onConfirm, onCancel }) {
  return (
    <div className="diet-meal-confirm">
      <span className="diet-meal-confirm-text">Delete this meal?</span>
      <button type="button" className="diet-meal-confirm-btn diet-meal-confirm-btn--danger" onClick={onConfirm}>
        Yes
      </button>
      <button type="button" className="diet-meal-confirm-btn" onClick={onCancel}>
        Cancel
      </button>
    </div>
  )
}

// ─── Helpers ─────────────────────────────────────────────────

function groupByDay(logs) {
  const now = new Date()
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0,0,0,0); return x }
  const cutoff = startOfDay(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000))
  const todayStr     = now.toISOString().slice(0, 10)
  const yesterdayStr = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  // Filter to past 7 days.
  const recent = logs.filter((l) => {
    const d = new Date(l.date + 'T12:00:00')
    return d >= cutoff
  })

  // Group by date string.
  const byDate = new Map()
  for (const log of recent) {
    if (!byDate.has(log.date)) byDate.set(log.date, [])
    byDate.get(log.date).push(log)
  }

  // Sort dates descending, sort meals within a day descending by timestamp.
  const dates = [...byDate.keys()].sort().reverse()
  return dates.map((date) => ({
    dayLabel: labelForDate(date, todayStr, yesterdayStr),
    meals:    byDate.get(date).slice().sort((a, b) => (b.timestamp || '').localeCompare(a.timestamp || '')),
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
