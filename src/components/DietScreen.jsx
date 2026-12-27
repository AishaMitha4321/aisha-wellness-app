import { useState } from 'react'
import CaregiverBadge from './CaregiverBadge'
import { localDateKey } from '../utils/date'

const COLORS = {
  fruitsVeg:  '#EC6A8F', // pink
  protein:    '#4A9BD9', // blue
  fibreCarbs: '#E8A317', // yellow
  fats:       '#9B87E0', // lavender
}

const LABELS = {
  fruitsVeg:  'Fruits & Veg',
  protein:    'Protein',
  fibreCarbs: 'Fibre Carbs',
  fats:       'Fats',
}

export default function DietScreen({ logs, mealLimitReached, maxMeals, onLogMeal, onSeeRecs, onViewHistory, onHome }) {
  const [view,     setView]     = useState('day')
  const [selected, setSelected] = useState(() => atNoon(new Date()))   // the day being viewed

  // ── Selected day / week ────────────────────────────────────────────
  const today        = localDateKey()
  const dayKey       = localDateKey(selected)
  const weekStart    = startOfWeek(selected)
  const weekEnd      = addDays(weekStart, 6)
  const weekStartKey = localDateKey(weekStart)
  const weekEndKey   = localDateKey(weekEnd)
  const dayLogs      = logs.filter((l) => l.date === dayKey)
  const weekLogs     = logs.filter((l) => l.date >= weekStartKey && l.date <= weekEndKey)
  const atLatest     = view === 'day' ? dayKey >= today : weekEndKey >= today

  function step(dir) {
    const next = addDays(selected, dir * (view === 'day' ? 1 : 7))
    setSelected(localDateKey(next) > today ? atNoon(new Date()) : next)
  }

  function pickDate(value) {
    if (!value) return
    const [y, m, d] = value.split('-').map(Number)
    const picked = new Date(y, m - 1, d, 12)
    setSelected(localDateKey(picked) > today ? atNoon(new Date()) : picked)
  }

  const yesterday   = localDateKey(addDays(atNoon(new Date()), -1))
  const navLabel    = view === 'day'
    ? (dayKey === today ? 'Today' : dayKey === yesterday ? 'Yesterday' : formatDay(selected))
    : (weekEndKey >= today ? 'This week' : formatRange(weekStart, weekEnd))

  const currentLogs = view === 'day' ? dayLogs : weekLogs
  const hasLogs     = currentLogs.length > 0
  const macros      = hasLogs ? getMacroAverage(currentLogs) : null
  const period      = view === 'day'
    ? (dayKey === today ? 'today' : formatDayLong(selected))
    : (weekEndKey >= today ? 'this week' : `the week of ${formatDayLong(weekStart)}`)
  const narration   = !hasLogs
    ? `You haven't logged any meals ${view === 'day' && dayKey !== today ? 'on ' : ''}${period}. Log meals to view your diet.`
    : `Your diet for ${period} is ${macros.fibreCarbs} percent fibre and carbs, ${macros.fats} percent fats, `
      + `${macros.fruitsVeg} percent fruits and vegetables, and ${macros.protein} percent protein.`
    + (mealLimitReached ? ` You've logged ${maxMeals} meals today, the most for one day.` : '')

  return (
    <div className="screen diet-screen" data-narration={narration}>
      <button className="btn-back" onClick={onHome} aria-label="Back">
        <BackIcon />
      </button>

      <h1 className="diet-heading">Your Diet</h1>

      {/* Day / Week toggle */}
      <div className="diet-toggle-row">
        <button
          className={`diet-toggle-btn${view === 'day' ? ' diet-toggle-btn--active' : ''}`}
          onClick={() => setView('day')}
        >
          Day
        </button>
        <button
          className={`diet-toggle-btn${view === 'week' ? ' diet-toggle-btn--active' : ''}`}
          onClick={() => setView('week')}
        >
          Week
        </button>
      </div>

      {/* Day / week picker: arrows step, tapping the date opens the calendar */}
      <div className="diet-date-nav">
        <button
          type="button"
          className="diet-date-arrow"
          onClick={() => step(-1)}
          aria-label={view === 'day' ? 'Previous day' : 'Previous week'}
        >
          ‹
        </button>
        <label className="diet-date-label">
          <span>{navLabel}</span>
          <input
            type="date"
            className="diet-date-input"
            value={dayKey}
            max={today}
            onChange={(e) => pickDate(e.target.value)}
            onClick={(e) => { try { e.currentTarget.showPicker() } catch {} }}  // desktop browsers only open it from the icon otherwise
            aria-label={view === 'day' ? 'Choose a day' : 'Choose a day in the week to view'}
          />
        </label>
        <button
          type="button"
          className="diet-date-arrow"
          onClick={() => step(1)}
          disabled={atLatest}
          aria-label={view === 'day' ? 'Next day' : 'Next week'}
        >
          ›
        </button>
      </div>

      {hasLogs ? (
        <>
          <p className="diet-chart-label">Balanced diet</p>

          {/* Pie chart */}
          <div className="diet-pie-wrap">
            <DietPieChart macros={macros} />
          </div>

          {/* Legend */}
          <div className="diet-pie-legend">
            {Object.entries(LABELS).map(([key, label]) => (
              <div key={key} className="diet-legend-item">
                <div className="diet-legend-dot" style={{ background: COLORS[key] }} />
                <span>{label}</span>
              </div>
            ))}
          </div>
        </>
      ) : (
        <p className="diet-empty-state">Log meals to view your diet</p>
      )}

      {/* Selected day's meal list */}
      {view === 'day' && dayLogs.length > 0 && (
        <div className="diet-meals-list">
          {dayLogs.map((log) => (
            <div key={log.id} className="diet-meal-row">
              {log.addedByCaregiver && <CaregiverBadge />}
              <span className="diet-meal-time">{formatTime(log.timestamp)}</span>
              <span className="diet-meal-label">{log.mealLabel}</span>
              <span className={`diet-mind-badge diet-mind-badge--${log.mindAligned ? 'yes' : 'no'}`}>
                MIND {log.mindAligned ? '✓' : '✗'}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Action buttons */}
      <div className="diet-action-row">
        {mealLimitReached && (
          <p className="diet-empty-state">
            You’ve logged {maxMeals} meals today — that’s the most for one day. You can log more tomorrow.
          </p>
        )}
        <button className="start-btn" onClick={onLogMeal} disabled={mealLimitReached}>
          Log a meal
        </button>
        {logs.length > 0 && (
          <button className="diet-recs-btn" onClick={onViewHistory}>
            View past meals
          </button>
        )}
        {logs.length > 0 && (
          <button className="diet-recs-btn" onClick={onSeeRecs}>
            See recommendations
          </button>
        )}
      </div>
    </div>
  )
}

/* ─── Helpers ────────────────────────────────────────────── */

function getMacroAverage(logs) {
  const sum = logs.reduce(
    (acc, l) => ({
      fruitsVeg:  acc.fruitsVeg  + (l.macros?.fruitsVeg  ?? 0),
      protein:    acc.protein    + (l.macros?.protein    ?? 0),
      fibreCarbs: acc.fibreCarbs + (l.macros?.fibreCarbs ?? 0),
      fats:       acc.fats       + (l.macros?.fats       ?? 0),
    }),
    { fruitsVeg: 0, protein: 0, fibreCarbs: 0, fats: 0 }
  )
  const n = logs.length
  return {
    fruitsVeg:  Math.round(sum.fruitsVeg  / n),
    protein:    Math.round(sum.protein    / n),
    fibreCarbs: Math.round(sum.fibreCarbs / n),
    fats:       Math.round(sum.fats       / n),
  }
}

// Dates are held at local noon so stepping by days never trips over daylight saving.
function atNoon(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12)
}

function addDays(d, n) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n, 12)
}

// Monday of the week containing `d`.
function startOfWeek(d) {
  return addDays(d, -((d.getDay() + 6) % 7))
}

function formatDay(d) {      // "Mon 21 Dec"
  return d.toLocaleDateString('en-NZ', { weekday: 'short', day: 'numeric', month: 'short' })
}

function formatDayLong(d) {  // "Monday 21 December"
  return d.toLocaleDateString('en-NZ', { weekday: 'long', day: 'numeric', month: 'long' })
}

function formatRange(a, b) { // "21 – 27 Dec", or "28 Dec – 3 Jan"
  const end = b.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' })
  const start = a.getMonth() === b.getMonth()
    ? String(a.getDate())
    : a.toLocaleDateString('en-NZ', { day: 'numeric', month: 'short' })
  return `${start} – ${end}`
}

function formatTime(iso) {
  if (!iso) return ''
  return new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

/* ─── Donut Pie Chart ─────────────────────────────────────── */

function DietPieChart({ macros }) {
  const cx = 100, cy = 100, R = 82, r = 50

  const segments = [
    { key: 'fruitsVeg',  value: macros.fruitsVeg,  color: COLORS.fruitsVeg  },
    { key: 'protein',    value: macros.protein,     color: COLORS.protein    },
    { key: 'fibreCarbs', value: macros.fibreCarbs,  color: COLORS.fibreCarbs },
    { key: 'fats',       value: macros.fats,        color: COLORS.fats       },
  ]

  const total = segments.reduce((s, seg) => s + seg.value, 0)
  if (total === 0) return null

  let startAngle = -Math.PI / 2
  const slices = segments.map((seg) => {
    const angle    = (seg.value / total) * 2 * Math.PI
    const endAngle = startAngle + angle
    const pct      = Math.round((seg.value / total) * 100)
    const slice    = { ...seg, startAngle, endAngle, angle, pct }
    startAngle     = endAngle
    return slice
  })

  return (
    <svg width="260" height="260" viewBox="0 0 200 200" style={{ display: 'block', margin: '0 auto', maxWidth: '100%' }} aria-label="Diet macro pie chart">
      {/* White backing circle */}
      <circle cx={cx} cy={cy} r={R + 10} fill="white" />

      {slices.map((slice) => (
        <path
          key={slice.key}
          d={donutSlice(cx, cy, R, r, slice.startAngle, slice.endAngle)}
          fill={slice.color}
          stroke="white"
          strokeWidth="2"
        />
      ))}

      {/* Donut hole */}
      <circle cx={cx} cy={cy} r={r} fill="white" />

      {/* Percentage labels */}
      {slices.map((slice) => {
        if (slice.pct < 8) return null
        const mid  = slice.startAngle + slice.angle / 2
        const labR = (R + r) / 2
        return (
          <text
            key={slice.key + '-pct'}
            x={cx + labR * Math.cos(mid)}
            y={cy + labR * Math.sin(mid)}
            textAnchor="middle"
            dominantBaseline="middle"
            fontSize="13"
            fontWeight="800"
            fill="white"
          >
            {slice.pct}%
          </text>
        )
      })}
    </svg>
  )
}

function donutSlice(cx, cy, R, r, start, end) {
  const large = end - start > Math.PI ? 1 : 0
  const ox1 = cx + R * Math.cos(start), oy1 = cy + R * Math.sin(start)
  const ox2 = cx + R * Math.cos(end),   oy2 = cy + R * Math.sin(end)
  const ix1 = cx + r * Math.cos(end),   iy1 = cy + r * Math.sin(end)
  const ix2 = cx + r * Math.cos(start), iy2 = cy + r * Math.sin(start)
  return `M ${f(ox1)} ${f(oy1)} A ${R} ${R} 0 ${large} 1 ${f(ox2)} ${f(oy2)} L ${f(ix1)} ${f(iy1)} A ${r} ${r} 0 ${large} 0 ${f(ix2)} ${f(iy2)} Z`
}

const f = (n) => n.toFixed(2)

/* ─── Icons ───────────────────────────────────────────────── */

function BackIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
      <path d="M19 7L11 15L19 23" stroke="currentColor" strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
