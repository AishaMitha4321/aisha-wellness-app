import { useMemo, useState } from 'react'
import { barColor, QUALITY_BADGE } from './SleepScreen'
import CaregiverBadge from './CaregiverBadge'
import { localDateKey } from '../utils/date'

export default function SleepHistoryScreen({ logs, onEdit, onDelete, onBack, days = 7 }) {
  const [confirmingDate, setConfirmingDate] = useState(null)

  // Past `days` days, sorted newest first.
  const grouped = useMemo(() => groupByDay(logs, days), [logs, days])
  const isEmpty = grouped.length === 0
  const narration = getNarration(grouped)

  return (
    <div className="screen diet-history-screen" data-narration={narration}>
      <button className="btn-back" onClick={onBack} aria-label="Back">
        <BackIcon />
      </button>

      <h1 className="diet-heading">Past sleep logs</h1>
      <p className="diet-recs-sub">Last {days} days</p>

      {isEmpty && (
        <p className="diet-empty-state">No sleep logged in the last {days} days.</p>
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
                  {log.addedByCaregiver && <CaregiverBadge />}
                  <span
                    className="diet-meal-label"
                    style={{ color: barColor(log.hours, log.quality), fontWeight: 800 }}
                  >
                    {log.hours.toFixed(1)} h
                  </span>
                  {QUALITY_BADGE[log.quality] && (
                    <span
                      className="diet-mind-badge"
                      style={{
                        background: QUALITY_BADGE[log.quality].bg,
                        color:      QUALITY_BADGE[log.quality].fg,
                      }}
                    >
                      {QUALITY_BADGE[log.quality].label}
                    </span>
                  )}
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

// What the speaker button reads: today's and yesterday's logs only.
function getNarration(grouped) {
  const clause = (label) => {
    const log = grouped.find(g => g.dayLabel === label)?.log
    if (!log) return `${label} you haven't logged any sleep`
    const quality = QUALITY_BADGE[log.quality] ? ` and had a ${log.quality} sleep` : ''
    return `${label} you logged ${log.hours.toFixed(1)} hours${quality}`
  }
  return `Past sleep logs: ${clause('Today')}, ${clause('Yesterday').toLowerCase()}.`
}

function groupByDay(logs, days) {
  const now = new Date()
  const startOfDay = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); return x }
  const cutoff = startOfDay(new Date(now.getTime() - (days - 1) * 24 * 60 * 60 * 1000))
  const todayStr     = localDateKey(now)
  const yesterdayStr = localDateKey(new Date(now.getTime() - 24 * 60 * 60 * 1000))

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
