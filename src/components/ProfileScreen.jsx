import { useState } from 'react'
import { changeUsername, changePassword, signOut } from '../utils/auth'
import MicButton from './MicButton'
import DeleteAccount from './DeleteAccount'

export default function ProfileScreen({ username, onProfileChange, onSignedOut, onShowPrivacy, onHome }) {
  // 'view' — showing username + masked password
  // 'edit-username' — inline username editor
  // 'change-password' — current + new password form
  const [mode, setMode] = useState('view')

  return (
    <div className="screen profile-screen">
      <button className="btn-back" onClick={onHome} aria-label="Back to home">
        <BackIcon />
      </button>

      <h1 className="profile-heading">My profile</h1>

      <div className="profile-card">
        {mode === 'edit-username' ? (
          <UsernameEditor
            current={username}
            onCancel={() => setMode('view')}
            onSaved={(newUsername) => {
              onProfileChange?.(newUsername)
              setMode('view')
            }}
          />
        ) : (
          <ProfileRow
            label="Username"
            value={username || '(loading…)'}
            actionLabel="Edit"
            onAction={() => setMode('edit-username')}
          />
        )}

        {mode === 'change-password' ? (
          <PasswordChanger onCancel={() => setMode('view')} onSaved={() => setMode('view')} />
        ) : (
          <ProfileRow
            label="Password"
            value="••••••••"
            actionLabel="Change"
            onAction={() => setMode('change-password')}
          />
        )}
      </div>

      <div style={{ flex: 1 }} />

      <button
        type="button"
        className="signout-btn"
        onClick={async () => {
          await signOut()
          onSignedOut?.()
        }}
      >
        Sign out
      </button>

      <DeleteAccount onDeleted={onSignedOut} onShowPrivacy={onShowPrivacy} />

      <div className="home-indicator" />
    </div>
  )
}

function ProfileRow({ label, value, actionLabel, onAction }) {
  return (
    <div className="profile-row">
      <div className="profile-row-text">
        <span className="profile-row-label">{label}</span>
        <span className="profile-row-value">{value}</span>
      </div>
      <button type="button" className="profile-action-btn" onClick={onAction}>
        {actionLabel}
      </button>
    </div>
  )
}

function UsernameEditor({ current, onCancel, onSaved }) {
  const [value,   setValue]   = useState(current || '')
  const [error,   setError]   = useState('')
  const [saving,  setSaving]  = useState(false)

  async function save() {
    if (saving) return
    setError('')
    setSaving(true)
    const res = await changeUsername(value)
    setSaving(false)
    if (!res.ok) { setError(res.error); return }
    onSaved(res.username)
  }

  return (
    <div className="profile-editor">
      <span className="profile-row-label">Username</span>
      <div className="input-with-mic">
        <input
          className="auth-input"
          type="text"
          autoCapitalize="off"
          autoCorrect="off"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          disabled={saving}
          aria-label="New username"
          autoFocus
        />
        <MicButton
          ariaLabel="Speak new username"
          onResult={(t) => setValue(t.replace(/\s+/g, '').toLowerCase())}
        />
      </div>
      {error && <p className="auth-error">{error}</p>}
      <div className="profile-editor-actions">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button type="button" className="btn-primary" onClick={save} disabled={saving || !value || value === current}>
          {saving ? 'Saving…' : 'Save'}
        </button>
      </div>
    </div>
  )
}

function PasswordChanger({ onCancel, onSaved }) {
  const [current,  setCurrent]  = useState('')
  const [next,     setNext]     = useState('')
  const [confirm,  setConfirm]  = useState('')
  const [error,    setError]    = useState('')
  const [saving,   setSaving]   = useState(false)
  const [success,  setSuccess]  = useState(false)

  async function save() {
    if (saving) return
    if (next !== confirm) { setError('The two new passwords don’t match.'); return }
    setError('')
    setSaving(true)
    const res = await changePassword(current, next)
    setSaving(false)
    if (!res.ok) { setError(res.error); return }
    setSuccess(true)
    setTimeout(() => onSaved?.(), 800)
  }

  return (
    <div className="profile-editor">
      <span className="profile-row-label">Change password</span>

      <label className="auth-field">
        <span className="auth-label">Current password</span>
        <input
          className="auth-input" type="password" autoComplete="current-password"
          value={current} onChange={(e) => setCurrent(e.target.value)} disabled={saving || success}
          aria-label="Current password" autoFocus
        />
      </label>
      <label className="auth-field">
        <span className="auth-label">New password</span>
        <input
          className="auth-input" type="password" autoComplete="new-password"
          value={next} onChange={(e) => setNext(e.target.value)} disabled={saving || success}
          aria-label="New password"
        />
      </label>
      <label className="auth-field">
        <span className="auth-label">Confirm new password</span>
        <input
          className="auth-input" type="password" autoComplete="new-password"
          value={confirm} onChange={(e) => setConfirm(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && save()}
          disabled={saving || success} aria-label="Confirm new password"
        />
      </label>

      {error   && <p className="auth-error">{error}</p>}
      {success && <p className="auth-success">Password changed. ✅</p>}

      <div className="profile-editor-actions">
        <button type="button" className="btn-secondary" onClick={onCancel} disabled={saving}>
          Cancel
        </button>
        <button
          type="button" className="btn-primary" onClick={save}
          disabled={saving || success || !current || !next || !confirm}
        >
          {saving ? 'Saving…' : 'Save password'}
        </button>
      </div>
    </div>
  )
}

function BackIcon() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" fill="none">
      <path d="M19 7L11 15L19 23" stroke="currentColor" strokeWidth="2.5"
        strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}
