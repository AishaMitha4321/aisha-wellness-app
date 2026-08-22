/**
 * Supabase-backed data-sync layer for sleep, diet, and memory-game session
 * results. Replaces the old localStorage-only persistence — the same records
 * that used to live under `aisha_sleep_logs`, `aisha_diet_logs`, and
 * `aisha_sessions` now live in Supabase, protected by RLS.
 *
 * Each function reads the current user id from Supabase and returns errors
 * as {ok: false, error} so callers don't have to try/catch — matching the
 * pattern in auth.js.
 */
import { supabase, supabaseConfigured } from './supabase'

// ── Sleep ──────────────────────────────────────────────────────────────

/** Returns an array of { date, hours, quality } sorted by date ascending. */
export async function fetchSleepLogs() {
  if (!supabaseConfigured) return []
  const { data, error } = await supabase
    .from('sleep_logs')
    .select('id, date, hours, quality')
    .order('date', { ascending: true })
  if (error) { console.warn('fetchSleepLogs:', error.message); return [] }
  return (data ?? []).map(rowToSleepLog)
}

/**
 * Insert-or-update a sleep log for a given date. `hours` is a number,
 * `quality` is 'bad' | 'okay' | 'good'.
 */
export async function upsertSleepLog({ date, hours, quality }) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  const session = await getSessionOrNull()
  if (!session) return { ok: false, error: 'Not signed in' }
  const { error } = await supabase
    .from('sleep_logs')
    .upsert(
      { user_id: session.user.id, date, hours, quality },
      { onConflict: 'user_id,date' },
    )
  return error ? { ok: false, error: error.message } : { ok: true }
}

/**
 * Delete the sleep log for a given date. Sleep rows are unique per
 * (user_id, date) and RLS filters to the current user, so this deletes
 * exactly one row.
 */
export async function deleteSleepLog(date) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  const { error } = await supabase.from('sleep_logs').delete().eq('date', date)
  return error ? { ok: false, error: error.message } : { ok: true }
}

function rowToSleepLog(row) {
  return {
    date:    row.date,
    hours:   Number(row.hours),
    quality: row.quality,
  }
}

// ── Diet ───────────────────────────────────────────────────────────────

/** Returns an array of diet log objects in the shape App.jsx already uses. */
export async function fetchDietLogs() {
  if (!supabaseConfigured) return []
  const { data, error } = await supabase
    .from('diet_logs')
    .select('id, date, logged_at, description, meal_label, macros, mind_aligned, mind_note')
    .order('logged_at', { ascending: true })
  if (error) { console.warn('fetchDietLogs:', error.message); return [] }
  return (data ?? []).map(rowToDietLog)
}

export async function insertDietLog(log) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  const session = await getSessionOrNull()
  if (!session) return { ok: false, error: 'Not signed in' }
  const row = {
    user_id:      session.user.id,
    date:         log.date,
    logged_at:    log.timestamp,
    description:  log.description ?? null,
    meal_label:   log.mealLabel   ?? null,
    macros:       log.macros      ?? {},
    mind_aligned: log.mindAligned ?? null,
    mind_note:    log.mindNote    ?? null,
  }
  const { data, error } = await supabase
    .from('diet_logs')
    .insert(row)
    .select('id, date, logged_at, description, meal_label, macros, mind_aligned, mind_note')
    .single()
  if (error) return { ok: false, error: error.message }
  return { ok: true, log: rowToDietLog(data) }
}

/**
 * Update an existing diet log in place. Same column mapping as insertDietLog,
 * but user_id and logged_at are left alone (the meal wasn't re-logged, just
 * edited). Returns { ok, log?, error? } with the updated row on success.
 */
export async function updateDietLog(id, log) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  const session = await getSessionOrNull()
  if (!session) return { ok: false, error: 'Not signed in' }
  const patch = {
    description:  log.description ?? null,
    meal_label:   log.mealLabel   ?? null,
    macros:       log.macros      ?? {},
    mind_aligned: log.mindAligned ?? null,
    mind_note:    log.mindNote    ?? null,
  }
  const { data, error } = await supabase
    .from('diet_logs')
    .update(patch)
    .eq('id', id)
    .select('id, date, logged_at, description, meal_label, macros, mind_aligned, mind_note')
    .single()
  if (error) return { ok: false, error: error.message }
  return { ok: true, log: rowToDietLog(data) }
}

/** Delete a diet log by id. RLS restricts this to the current user's rows. */
export async function deleteDietLog(id) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  const { error } = await supabase.from('diet_logs').delete().eq('id', id)
  return error ? { ok: false, error: error.message } : { ok: true }
}

function rowToDietLog(row) {
  return {
    id:          row.id,
    date:        row.date,
    timestamp:   row.logged_at,
    description: row.description  ?? '',
    mealLabel:   row.meal_label   ?? '',
    macros:      row.macros       ?? {},
    mindAligned: row.mind_aligned ?? null,
    mindNote:    row.mind_note    ?? '',
  }
}

// ── Memory-game sessions ───────────────────────────────────────────────

/** Returns an array of { date, score, total, memoryScore, memoryTotal }. */
export async function fetchMemorySessions() {
  if (!supabaseConfigured) return []
  const { data, error } = await supabase
    .from('memory_sessions')
    .select('id, played_at, score, total, memory_score, memory_total')
    .order('played_at', { ascending: true })
  if (error) { console.warn('fetchMemorySessions:', error.message); return [] }
  return (data ?? []).map(rowToSession)
}

export async function insertMemorySession(session) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  const auth = await getSessionOrNull()
  if (!auth) return { ok: false, error: 'Not signed in' }
  const row = {
    user_id:      auth.user.id,
    played_at:    session.date,
    score:        session.score,
    total:        session.total,
    memory_score: session.memoryScore ?? 0,
    memory_total: session.memoryTotal ?? 0,
  }
  const { data, error } = await supabase
    .from('memory_sessions')
    .insert(row)
    .select('id, played_at, score, total, memory_score, memory_total')
    .single()
  if (error) return { ok: false, error: error.message }
  return { ok: true, session: rowToSession(data) }
}

function rowToSession(row) {
  return {
    date:         row.played_at,
    score:        row.score,
    total:        row.total,
    memoryScore:  row.memory_score,
    memoryTotal:  row.memory_total,
  }
}

// ── Internal ───────────────────────────────────────────────────────────
async function getSessionOrNull() {
  const { data } = await supabase.auth.getSession()
  return data.session ?? null
}
