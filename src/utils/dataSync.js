/**
 * Supabase-backed data-sync layer for sleep, diet, and memory-game session
 * results. Replaces the old localStorage-only persistence — the same records
 * that used to live under `aisha_sleep_logs`, `aisha_diet_logs`, and
 * `aisha_sessions` now live in Supabase, protected by RLS.
 *
 * Each function takes the id of the user whose data is being read or written —
 * the signed-in patient, or the patient a caregiver has open — and returns
 * errors as {ok: false, error} so callers don't have to try/catch, matching the
 * pattern in auth.js.
 *
 * The user_id filters are load-bearing, not belt-and-braces: a caregiver's
 * session can see their own rows AND every linked patient's rows, so RLS alone
 * no longer narrows a query to one person.
 */
import { supabase, supabaseConfigured } from './supabase'

// ── Sleep ──────────────────────────────────────────────────────────────

/** Returns an array of { date, hours, quality } sorted by date ascending. */
export async function fetchSleepLogs(userId) {
  if (!supabaseConfigured || !userId) return []
  const { data, error } = await supabase
    .from('sleep_logs')
    .select('id, user_id, created_by, date, hours, quality')
    .eq('user_id', userId)
    .order('date', { ascending: true })
  if (error) { console.warn('fetchSleepLogs:', error.message); return [] }
  return (data ?? []).map(rowToSleepLog)
}

/**
 * Insert-or-update a sleep log for a given date. `hours` is a number,
 * `quality` is 'bad' | 'okay' | 'good'. `userId` is whose log it is;
 * created_by is whoever actually entered it.
 */
export async function upsertSleepLog({ date, hours, quality }, userId) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  const session = await getSessionOrNull()
  if (!session) return { ok: false, error: 'Not signed in' }
  const { error } = await supabase
    .from('sleep_logs')
    .upsert(
      { user_id: userId, created_by: session.user.id, date, hours, quality },
      { onConflict: 'user_id,date' },
    )
  return error ? { ok: false, error: error.message } : { ok: true }
}

/**
 * Delete the sleep log for a given date. Sleep rows are unique per
 * (user_id, date), so filtering on both deletes exactly one row — without the
 * user_id a caregiver would also delete their own row for that date.
 */
export async function deleteSleepLog(date, userId) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  if (!userId) return { ok: false, error: 'No user' }
  const { error } = await supabase
    .from('sleep_logs')
    .delete()
    .eq('user_id', userId)
    .eq('date', date)
  return error ? { ok: false, error: error.message } : { ok: true }
}

function rowToSleepLog(row) {
  return {
    date:    row.date,
    hours:   Number(row.hours),
    quality: row.quality,
    addedByCaregiver: isCaregiverEntry(row),
  }
}

// ── Diet ───────────────────────────────────────────────────────────────

const DIET_COLUMNS =
  'id, user_id, created_by, date, logged_at, description, meal_label, macros, mind_aligned, mind_note'

/** Returns an array of diet log objects in the shape App.jsx already uses. */
export async function fetchDietLogs(userId) {
  if (!supabaseConfigured || !userId) return []
  const { data, error } = await supabase
    .from('diet_logs')
    .select(DIET_COLUMNS)
    .eq('user_id', userId)
    .order('logged_at', { ascending: true })
  if (error) { console.warn('fetchDietLogs:', error.message); return [] }
  return (data ?? []).map(rowToDietLog)
}

export async function insertDietLog(log, userId) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  const session = await getSessionOrNull()
  if (!session) return { ok: false, error: 'Not signed in' }
  const row = {
    user_id:      userId,
    created_by:   session.user.id,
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
    .select(DIET_COLUMNS)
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
    .select(DIET_COLUMNS)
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
    addedByCaregiver: isCaregiverEntry(row),
  }
}

// ── Memory-game sessions ───────────────────────────────────────────────

/** Returns an array of { date, score, total, memoryScore, memoryTotal }. */
export async function fetchMemorySessions(userId) {
  if (!supabaseConfigured || !userId) return []
  const { data, error } = await supabase
    .from('memory_sessions')
    .select('id, played_at, score, total, memory_score, memory_total')
    .eq('user_id', userId)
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

// True when someone other than the owner entered the row — i.e. a caregiver.
// Rows predating the created_by column are treated as the patient's own.
function isCaregiverEntry(row) {
  return row.created_by != null && row.created_by !== row.user_id
}

async function getSessionOrNull() {
  const { data } = await supabase.auth.getSession()
  return data.session ?? null
}
