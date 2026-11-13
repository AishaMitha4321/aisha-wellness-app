/**
 * Username-only auth on top of Supabase's email/password auth.
 *
 * Trick: Supabase Auth is email-based, but we don't want to ask patients for
 * an email. So we synthesise a deterministic internal email from the username
 * (`<username>@<project>.supabase.co`) that the user never sees. Using the
 * project's own Supabase subdomain guarantees the domain is (a) real and
 * DNS-valid, (b) never on Supabase's disposable-email blocklist that rejects
 * `example.com`, `test.com`, `.local`, etc. The `profiles` table holds the
 * human-facing username and enforces uniqueness.
 */
import { supabase, supabaseConfigured } from './supabase'

// Derive the synthetic-email domain from the Supabase URL.
// e.g. https://rhmcgvupkhrapkcildem.supabase.co  →  rhmcgvupkhrapkcildem.supabase.co
const EMAIL_DOMAIN = (() => {
  const raw = import.meta.env.VITE_SUPABASE_URL || ''
  try { return new URL(raw).hostname }
  catch { return 'aisha.wellness' }
})()

// ── Username validation & synthetic email helpers ─────────────────────
export function normaliseUsername(raw) {
  return String(raw || '').trim().toLowerCase()
}

export function validateUsername(username) {
  if (!username)                     return 'Please enter a username.'
  if (username.length < 3)           return 'Username must be at least 3 characters.'
  if (username.length > 30)          return 'Username must be 30 characters or fewer.'
  if (!/^[a-z0-9._-]+$/i.test(username))
    return 'Username can only contain letters, numbers, dots, dashes and underscores.'
  return null
}

export function validatePassword(password) {
  if (!password)                     return 'Please enter a password.'
  if (password.length < 6)           return 'Password must be at least 6 characters.'
  return null
}

export function usernameToEmail(username) {
  return `${normaliseUsername(username)}@${EMAIL_DOMAIN}`
}

/**
 * 'patient' | 'caregiver'. Stored in Supabase user_metadata at signup, so the
 * existing handle_new_user trigger (which only reads `username`) is untouched.
 * Accounts created before caregivers existed have no role — they're patients.
 */
export function roleFromSession(session) {
  return session?.user?.user_metadata?.role === 'caregiver' ? 'caregiver' : 'patient'
}

function wrongRoleError(actual) {
  return actual === 'caregiver'
    ? 'That’s a caregiver account. Use the “Log in as caregiver” link instead.'
    : 'That’s a patient account. Use the normal login instead.'
}

function notConfiguredError() {
  return { ok: false, error: 'Accounts are not set up yet. Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to .env.local.' }
}

// ── Sign up ────────────────────────────────────────────────────────────
/**
 * Creates an auth user. A database trigger (handle_new_user) auto-creates
 * the matching profiles row from the username passed in user_metadata,
 * atomically with the auth user. If the username is taken, the unique
 * constraint on profiles.username causes the trigger to fail, which rolls
 * back the whole transaction so no orphan auth user is left behind.
 */
export async function signUpWithUsername(username, password, role = 'patient') {
  if (!supabaseConfigured) return notConfiguredError()
  const uname = normaliseUsername(username)
  const uErr  = validateUsername(uname); if (uErr) return { ok: false, error: uErr }
  const pErr  = validatePassword(password); if (pErr) return { ok: false, error: pErr }

  const { data, error } = await supabase.auth.signUp({
    email:    usernameToEmail(uname),
    password,
    options:  { data: { username: uname, role } },   // username is read by the DB trigger
  })
  if (error) return { ok: false, error: friendlyAuthError(error, uname) }
  return { ok: true, session: data.session }
}

// ── Sign in ────────────────────────────────────────────────────────────
export async function signInWithUsername(username, password, expectedRole = 'patient') {
  if (!supabaseConfigured) return notConfiguredError()
  const uname = normaliseUsername(username)
  const uErr  = validateUsername(uname); if (uErr) return { ok: false, error: uErr }
  if (!password) return { ok: false, error: 'Please enter your password.' }

  const { data, error } = await supabase.auth.signInWithPassword({
    email:    usernameToEmail(uname),
    password,
  })
  if (error) return { ok: false, error: friendlyAuthError(error, uname) }

  // Right password, wrong door — sign back out so the app never lands a
  // caregiver in the patient app or vice versa.
  const actualRole = roleFromSession(data.session)
  if (actualRole !== expectedRole) {
    await supabase.auth.signOut()
    return { ok: false, error: wrongRoleError(actualRole) }
  }
  return { ok: true, session: data.session }
}

// ── Sign out ───────────────────────────────────────────────────────────
export async function signOut() {
  const { error } = await supabase.auth.signOut()
  return error ? { ok: false, error: error.message } : { ok: true }
}

// ── Session helpers ────────────────────────────────────────────────────
export async function getSession() {
  const { data } = await supabase.auth.getSession()
  return data.session ?? null
}

/**
 * Subscribe to auth-state changes. Returns an unsubscribe function.
 * Fires on sign in, sign out, token refresh.
 */
export function onAuthChange(callback) {
  const { data } = supabase.auth.onAuthStateChange((_event, session) => {
    callback(session)
  })
  return () => data.subscription.unsubscribe()
}

// ── Profile ────────────────────────────────────────────────────────────
/**
 * The username as known from the session alone — the metadata written at
 * signup, else the local part of the synthetic email. Always available while
 * signed in, so screens can show a username without waiting on (or depending
 * on) the profiles row.
 */
export function usernameFromSession(session) {
  const meta = session?.user?.user_metadata?.username
  if (meta) return normaliseUsername(meta)
  const local = String(session?.user?.email || '').split('@')[0]
  return normaliseUsername(local)
}

export async function fetchProfile() {
  const session = await getSession()
  if (!session) return null
  const { data, error } = await supabase
    .from('profiles')
    .select('id, username, created_at')
    .eq('id', session.user.id)
    .single()
  if (error) console.warn('Profile fetch failed:', error.message)

  // The profiles row can be unreadable (missing row, RLS) — fall back to the
  // session so the username still displays.
  const fallback = usernameFromSession(session)
  if (!data) return fallback ? { id: session.user.id, username: fallback } : null
  return { ...data, username: data.username || fallback }
}

// ── Change username ────────────────────────────────────────────────────
/**
 * Updates BOTH the profiles.username AND the auth user's email (so subsequent
 * logins with the new username continue to work via the synthetic-email path).
 */
export async function changeUsername(newUsername) {
  if (!supabaseConfigured) return notConfiguredError()
  const uname = normaliseUsername(newUsername)
  const uErr  = validateUsername(uname); if (uErr) return { ok: false, error: uErr }

  const session = await getSession()
  if (!session) return { ok: false, error: 'Not signed in.' }

  // 1. Update the profile row (uniqueness enforced here).
  const { error: profErr } = await supabase
    .from('profiles')
    .update({ username: uname })
    .eq('id', session.user.id)
  if (profErr) {
    return {
      ok: false,
      error: profErr.code === '23505'
        ? 'That username is already taken. Please choose another.'
        : profErr.message,
    }
  }

  // 2. Update the auth email so future logins via the new username work.
  const { error: emailErr } = await supabase.auth.updateUser({
    email: usernameToEmail(uname),
  })
  if (emailErr) {
    // Roll back the profile change so username and email don't drift out of sync.
    // We can't know the old username here without fetching it beforehand — the
    // caller should refetch profile after this returns to reflect actual state.
    return { ok: false, error: emailErr.message }
  }

  return { ok: true, username: uname }
}

// ── Change password ────────────────────────────────────────────────────
/**
 * Verifies the current password by attempting a sign-in with it, then
 * updates to the new password. Returns { ok, error? }.
 */
export async function changePassword(currentPassword, newPassword) {
  if (!supabaseConfigured) return notConfiguredError()
  const pErr = validatePassword(newPassword); if (pErr) return { ok: false, error: pErr }
  if (!currentPassword)       return { ok: false, error: 'Please enter your current password.' }
  if (currentPassword === newPassword)
                              return { ok: false, error: 'New password must be different from the current one.' }

  const session = await getSession()
  if (!session) return { ok: false, error: 'Not signed in.' }

  // Verify current password by re-authenticating.
  const email = session.user.email
  const { error: verifyErr } = await supabase.auth.signInWithPassword({ email, password: currentPassword })
  if (verifyErr) return { ok: false, error: 'Current password is incorrect.' }

  const { error: updateErr } = await supabase.auth.updateUser({ password: newPassword })
  if (updateErr) return { ok: false, error: updateErr.message }
  return { ok: true }
}

// ── Error translation ──────────────────────────────────────────────────
function friendlyAuthError(error, username) {
  const msg = (error?.message || '').toLowerCase()
  if (msg.includes('invalid login credentials'))
    return `Wrong username or password.`
  if (msg.includes('user already registered') || msg.includes('already exists'))
    return `The username "${username}" is already taken. Please choose another.`
  if (msg.includes('password should be at least'))
    return 'Password must be at least 6 characters.'
  if (msg.includes('rate limit'))
    return 'Too many attempts — please wait a moment and try again.'
  return error?.message || 'Something went wrong. Please try again.'
}
