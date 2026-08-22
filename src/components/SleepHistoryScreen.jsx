import { useMemo, useState } from 'react'
import { barColor } from './SleepScreen'

export default function SleepHistoryScreen({ logs, onEdit, onDelete, onBack }) {
  const [confirmingDate, setConfirmingDate] = useState(null)

  // Past 7 days, sorted newest first.
  const grouped = useMemo(() => groupByDay(logs), [logs])
  const isEmpty = grouped.length === 0

  return (
    <div className="screen diet-history-screen">
      <button className="btn-back" onClick={onBack} aria-label="Back">
        <BackIcon />
      </button>

      <h1 className="diet-heading">Past sleep logs</h1>
      <p className="diet-recs-sub">Last 7 days</p>

      {isEmpty && (
        <p className="diet-empty-state">No sleep logged in the last 7 days.</p>
      )}

      {grouped.map(({ dayLabel, log }) => (
        <div key={log.date} className="diet-history-group">
          <p className="diet-history-day">{dayLabel}</p>
          <div className="diet-meals-list">
            <div className="diet-meal-row">
              {confirmingDate === log.date ? (
                <ConfirmDelete
                  onCancel={() => setConfirmingDate(null)}
                  onConfirm={() => {
                    setConfirmingDate(null)
                    onDelete(log.date)
                  }}
                />
              ) : (
                <>
                  <span
                    className="diet-meal-label"
                    style={{ color: barColor(log.hours, log.quality), fontWeight: 800 }}
                  >
                    {log.hours.toFixed(1)} h
                  </span>
                  <span
                    className="diet-mind-badge"
                    style={{
                      background: barColor(log.hours, log.quality),
                      color: 'white',
                      textTransform: 'capitalize',
                    }}
                  >
                    {log.quality}
                  </span>
                  <button
                    type="button"
                    className="diet-meal-icon-btn"
                    onClick={() => onEdit(log)}
                    aria-label="Edit this sleep log"
                    title="Edit"
                  >
                    ✏️
                  </button>
                  <button
                    type="button"
                    className="diet-meal-icon-btn"
                    onClick={() => setConfirmingDate(log.date)}
                    aria-label="Delete this sleep log"
                    title="Delete"
                  >
                    🗑️
                  </button>
                </>
              )}
            </div>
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
      <span className="diet-meal-confirm-text">Delete this log?</span>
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
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
  const cutoff = startOfDay(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000))
  const todayStr     = now.toISOString().slice(0, 10)
  const yesterdayStr = new Date(now.getTime() - 24 * 60 * 60 * 1000).toISOString().slice(0, 10)

  const recent = logs.filter((l) => {
    const d = new Date(l.date + 'T12:00:00')
    return d >= cutoff
  })

  // Sleep is one log per date; sort dates newest-first
  return recent
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((log) => ({
      dayLabel: labelForDate(log.date, todayStr, yesterdayStr),
      log,
    }))
}

function labelForDate(date, todayStr, yesterdayStr) {
  if (date === todayStr)     return 'Today'
  if (date === yesterdayStr) return 'Yesterday'
  const d = new Date(date + 'T12:00:00')
  return d.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'short' })
}

function BackIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
      <path d="M19 7L11 15L19 23" stroke="currentColor" strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
