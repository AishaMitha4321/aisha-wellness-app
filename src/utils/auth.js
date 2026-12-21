/**
 * Accounts on Supabase email/password auth.
 *
 * New accounts sign up with a real email address (confirmed by an emailed
 * link before the app opens) plus a display username held in `profiles`.
 * The email is what makes password reset possible.
 *
 * Legacy accounts were created username-only, with a synthetic internal email
 * (`<username>@<project>.supabase.co`). They still sign in by username; they
 * have no inbox, so no password reset.
 */
import { supabase, supabaseConfigured } from './supabase'

// Legacy accounts: the synthetic-email domain, derived from the Supabase URL.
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

export function validateEmail(email) {
  if (!email)                                   return 'Please enter your email address.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return 'That email address doesn’t look right.'
  return null
}

export function usernameToEmail(username) {
  return `${normaliseUsername(username)}@${EMAIL_DOMAIN}`
}

/** What a user types to sign in: an email, or a legacy account's username. */
export function loginEmail(identifier) {
  const id = normaliseUsername(identifier)
  return id.includes('@') ? id : usernameToEmail(id)
}

function isLegacyAccount(session) {
  return String(session?.user?.email || '').endsWith(`@${EMAIL_DOMAIN}`)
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
export async function signUp(email, username, password, role = 'patient') {
  if (!supabaseConfigured) return notConfiguredError()
  const mail  = normaliseUsername(email)
  const uname = normaliseUsername(username)
  const eErr  = validateEmail(mail); if (eErr) return { ok: false, error: eErr }
  const uErr  = validateUsername(uname); if (uErr) return { ok: false, error: uErr }
  const pErr  = validatePassword(password); if (pErr) return { ok: false, error: pErr }

  const { data, error } = await supabase.auth.signUp({
    email:    mail,
    password,
    options:  {
      data:            { username: uname, role },   // username is read by the DB trigger
      emailRedirectTo: window.location.origin,
    },
  })
  if (error) return { ok: false, error: friendlyAuthError(error, uname) }
  // Supabase hides "email already registered" behind a user with no identities.
  if (data.user && data.user.identities?.length === 0) {
    return { ok: false, error: 'There’s already an account with that email. Try signing in instead.' }
  }
  // No session yet means a confirmation email is on its way.
  return { ok: true, session: data.session, needsConfirmation: !data.session }
}

// ── Sign in ────────────────────────────────────────────────────────────
export async function signIn(identifier, password, expectedRole = 'patient') {
  if (!supabaseConfigured) return notConfiguredError()
  if (!normaliseUsername(identifier)) return { ok: false, error: 'Please enter your email.' }
  if (!password) return { ok: false, error: 'Please enter your password.' }

  const { data, error } = await supabase.auth.signInWithPassword({
    email:    loginEmail(identifier),
    password,
  })
  if (error) {
    const unconfirmed = (error.message || '').toLowerCase().includes('email not confirmed')
    return { ok: false, error: friendlyAuthError(error), needsConfirmation: unconfirmed }
  }

  // Right password, wrong door — sign back out so the app never lands a
  // caregiver in the patient app or vice versa.
  const actualRole = roleFromSession(data.session)
  if (actualRole !== expectedRole) {
    await supabase.auth.signOut()
    return { ok: false, error: wrongRoleError(actualRole) }
  }
  return { ok: true, session: data.session }
}

// ── Email confirmation ─────────────────────────────────────────────────
/** Sends the sign-up confirmation link again, for when it was lost or went to spam. */
export async function resendConfirmation(email) {
  if (!supabaseConfigured) return notConfiguredError()
  const mail = normaliseUsername(email)
  const eErr = validateEmail(mail); if (eErr) return { ok: false, error: eErr }
  const { error } = await supabase.auth.resend({
    type:    'signup',
    email:   mail,
    options: { emailRedirectTo: window.location.origin },
  })
  return error ? { ok: false, error: friendlyAuthError(error) } : { ok: true }
}

// ── Password reset ─────────────────────────────────────────────────────
/** Emails a reset link. The link opens the app on its "new password" screen. */
export async function requestPasswordReset(email) {
  if (!supabaseConfigured) return notConfiguredError()
  const mail = normaliseUsername(email)
  const eErr = validateEmail(mail); if (eErr) return { ok: false, error: eErr }
  const { error } = await supabase.auth.resetPasswordForEmail(mail, {
    redirectTo: window.location.origin,
  })
  return error ? { ok: false, error: friendlyAuthError(error) } : { ok: true }
}

/** Sets the password for the session a reset link just opened. */
export async function setNewPassword(password) {
  const pErr = validatePassword(password); if (pErr) return { ok: false, error: pErr }
  const { error } = await supabase.auth.updateUser({ password })
  return error ? { ok: false, error: friendlyAuthError(error) } : { ok: true }
}

// ── Delete account ─────────────────────────────────────────────────────
/**
 * Permanently deletes the signed-in user's account and all their data, via
 * the delete_own_account() database function (supabase/account.sql).
 */
export async function deleteAccount() {
  if (!supabaseConfigured) return notConfiguredError()
  const { error } = await supabase.rpc('delete_own_account')
  if (error) return { ok: false, error: 'Could not delete your account. Please try again.' }
  await supabase.auth.signOut().catch(() => {})
  return { ok: true }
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
 * Fires on sign in, sign out, token refresh. `event` is 'PASSWORD_RECOVERY'
 * when the user arrived from a password-reset email.
 */
export function onAuthChange(callback) {
  const { data } = supabase.auth.onAuthStateChange((event, session) => {
    callback(session, event)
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
 * Updates profiles.username and the username in the auth metadata. Legacy
 * accounts also get their synthetic email updated, so logging in with the new
 * username keeps working.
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

  // 2. Keep the auth user in step.
  const patch = { data: { username: uname } }
  if (isLegacyAccount(session)) patch.email = usernameToEmail(uname)
  const { error: authErr } = await supabase.auth.updateUser(patch)
  if (authErr) return { ok: false, error: authErr.message }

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
    return `Wrong email or password.`
  if (msg.includes('email not confirmed'))
    return 'Please confirm your email first — tap the link in the email we sent you.'
  if (msg.includes('user already registered') || msg.includes('already exists'))
    return 'There’s already an account with that email. Try signing in instead.'
  // The profiles trigger fails on a duplicate username, rolling the signup back.
  if (msg.includes('database error saving new user'))
    return `The username "${username}" is already taken. Please choose another.`
  if (msg.includes('password should be at least'))
    return 'Password must be at least 6 characters.'
  if (msg.includes('rate limit'))
    return 'Too many attempts — please wait a moment and try again.'
  return error?.message || 'Something went wrong. Please try again.'
}
