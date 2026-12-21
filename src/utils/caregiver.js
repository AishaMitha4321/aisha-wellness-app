/**
 * Caregiver ↔ patient links.
 *
 * A caregiver_links row is what grants a caregiver access to a patient's data;
 * the RLS policies in supabase/caregiver.sql do the rest. Only a session
 * authenticated AS THE PATIENT may insert that row, so linking works like this:
 * the caregiver types the patient's email (or legacy username) and password, we sign a throwaway
 * client in with them just long enough to insert the link, then sign it out.
 * The password is never stored and the patient session never persists.
 */
import { createClient } from '@supabase/supabase-js'
import { supabase, supabaseConfigured } from './supabase'
import { loginEmail, normaliseUsername, roleFromSession, usernameFromSession } from './auth'

const SUPABASE_URL      = import.meta.env.VITE_SUPABASE_URL
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY

// PostgREST rejects any reference to a column it doesn't know about, so both
// queries below fall back to the pre-migration shape rather than failing
// outright. PGRST204 comes back from writes, 42703 from selects.
const MISSING_COLUMN = new Set(['PGRST204', '42703'])
const MIGRATION_HINT =
  'caregiver_links.patient_username is missing — run supabase/caregiver.sql, ' +
  'then: notify pgrst, \'reload schema\';'

// Names the caregiver typed, remembered on this device. The last line of
// defence for the patient list: if every database source for the name comes back
// empty, the list still shows what the caregiver entered.
const NAME_MEMO_KEY = 'aisha_patient_names'

function readNameMemo() {
  try { return JSON.parse(localStorage.getItem(NAME_MEMO_KEY)) || {} }
  catch { return {} }
}

function rememberName(patientId, username) {
  try {
    localStorage.setItem(
      NAME_MEMO_KEY,
      JSON.stringify({ ...readNameMemo(), [patientId]: username }),
    )
  } catch { /* private browsing, quota — the database copies still apply */ }
}

// A client that touches neither localStorage nor the caregiver's own session.
function makeTempClient() {
  return createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
    auth: {
      persistSession:     false,
      autoRefreshToken:   false,
      detectSessionInUrl: false,
    },
  })
}

/**
 * Verify the patient's credentials and record the link.
 * Returns { ok: true, patient: { id, username } } or { ok: false, error }.
 */
export async function linkPatient(identifier, password) {
  if (!supabaseConfigured) return { ok: false, error: 'Accounts are not set up yet.' }
  if (!normaliseUsername(identifier) || !password) return { ok: false, error: 'Enter the patient’s email and password.' }

  const { data: caregiverSession } = await supabase.auth.getSession()
  const caregiverId = caregiverSession?.session?.user?.id
  if (!caregiverId) return { ok: false, error: 'Not signed in.' }

  const temp = makeTempClient()
  try {
    const { data, error } = await temp.auth.signInWithPassword({
      email: loginEmail(identifier),
      password,
    })
    if (error) return { ok: false, error: 'Wrong email or password for that patient.' }
    const uname = usernameFromSession(data.session)

    const patientId = data.session.user.id
    if (patientId === caregiverId) {
      return { ok: false, error: 'That’s your own account.' }
    }
    if (roleFromSession(data.session) === 'caregiver') {
      return { ok: false, error: 'That’s a caregiver account, not a patient account.' }
    }

    // Written as the patient — the "patient grants" / "patient refreshes own
    // link" policies allow nothing else. patient_username is stored here so the
    // caregiver's list never depends on reading the patient's profiles row, and
    // an upsert means re-adding an already-linked patient fills in a username
    // that a link made before this column existed is missing.
    const link = { caregiver_id: caregiverId, patient_id: patientId }
    const writeLink = (row) => temp
      .from('caregiver_links')
      .upsert(row, { onConflict: 'caregiver_id,patient_id' })

    let { error: linkErr } = await writeLink({ ...link, patient_username: uname })
    if (linkErr && MISSING_COLUMN.has(linkErr.code)) {
      console.warn(MIGRATION_HINT)
      ;({ error: linkErr } = await writeLink(link))
    }
    if (linkErr) return { ok: false, error: linkErr.message }

    rememberName(patientId, uname)
    return { ok: true, patient: { id: patientId, username: uname } }
  } finally {
    await temp.auth.signOut().catch(() => { /* throwaway client — nothing to clean up */ })
  }
}

/**
 * Patients linked to the signed-in caregiver, as [{ id, username }].
 *
 * The name is resolved profiles → link.patient_username → this device's memo.
 * profiles comes first because it's the live one, so a patient who renames
 * themselves shows up renamed; the other two are copies taken at add time.
 *
 * Two queries rather than one embedded select: caregiver_links.patient_id has
 * its foreign key on auth.users, not profiles, so PostgREST has no relationship
 * to embed along.
 */
export async function fetchLinkedPatients() {
  if (!supabaseConfigured) return []
  const readLinks = (columns) => supabase
    .from('caregiver_links')
    .select(columns)
    .order('created_at', { ascending: true })

  let { data: links, error } = await readLinks('patient_id, patient_username, created_at')
  if (error && MISSING_COLUMN.has(error.code)) {
    console.warn(MIGRATION_HINT)
    ;({ data: links, error } = await readLinks('patient_id, created_at'))
  }
  if (error) { console.warn('fetchLinkedPatients:', error.message); return [] }
  if (!links?.length) return []

  const { data: profiles, error: profErr } = await supabase
    .from('profiles')
    .select('id, username')
    .in('id', links.map((l) => l.patient_id))
  if (profErr) console.warn('fetchLinkedPatients profiles:', profErr.message)

  const nameById = new Map((profiles ?? []).map((p) => [p.id, p.username]))
  const memo     = readNameMemo()
  return links.map((l) => ({
    id:       l.patient_id,
    username: nameById.get(l.patient_id)
           || l.patient_username
           || memo[l.patient_id]
           || '(unknown)',
  }))
}

/** Remove a patient from the caregiver's list. */
export async function unlinkPatient(patientId) {
  if (!supabaseConfigured) return { ok: false, error: 'Not configured' }
  const { data } = await supabase.auth.getSession()
  const caregiverId = data?.session?.user?.id
  if (!caregiverId) return { ok: false, error: 'Not signed in.' }
  const { error } = await supabase
    .from('caregiver_links')
    .delete()
    .eq('caregiver_id', caregiverId)
    .eq('patient_id', patientId)
  return error ? { ok: false, error: error.message } : { ok: true }
}
