import { useState } from 'react'
import { setNewPassword } from '../utils/auth'

// Shown when the user arrives from a password-reset email.
export default function ResetPasswordScreen({ onDone }) {
  const [password, setPassword] = useState('')
  const [confirm,  setConfirm]  = useState('')
  const [error,    setError]    = useState('')
  const [saving,   setSaving]   = useState(false)

  async function handleSubmit(e) {
    e?.preventDefault?.()
    if (saving) return
    if (password !== confirm) { setError('The two passwords don’t match.'); return }
    setError('')
    setSaving(true)
    const res = await setNewPassword(password)
    setSaving(false)
    if (!res.ok) { setError(res.error); return }
    onDone?.()
  }

  return (
    <div className="screen auth-screen">
      <h1 className="auth-heading">Choose a new password</h1>
      <p className="auth-sub">Enter a new password for your account.</p>

      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="auth-field">
          <span className="auth-label">New password</span>
          <input
            className="auth-input" type="password" autoComplete="new-password"
            value={password} onChange={(e) => setPassword(e.target.value)}
            disabled={saving} aria-label="New password" autoFocus
          />
          <span className="auth-hint">At least 6 characters.</span>
        </label>
        <label className="auth-field">
          <span className="auth-label">Confirm new password</span>
          <input
            className="auth-input" type="password" autoComplete="new-password"
            value={confirm} onChange={(e) => setConfirm(e.target.value)}
            disabled={saving} aria-label="Confirm new password"
          />
        </label>

        {error && <p className="auth-error">{error}</p>}

        <button type="submit" className="start-btn" disabled={saving || !password || !confirm}>
          {saving ? 'Saving…' : 'Save new password'}
        </button>
      </form>

      <div className="home-indicator" />
    </div>
  )
}
