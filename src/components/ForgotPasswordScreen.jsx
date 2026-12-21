import { useState } from 'react'
import { requestPasswordReset } from '../utils/auth'

export default function ForgotPasswordScreen({ onBack }) {
  const [email,   setEmail]   = useState('')
  const [error,   setError]   = useState('')
  const [loading, setLoading] = useState(false)
  const [sent,    setSent]    = useState(false)

  async function handleSubmit(e) {
    e?.preventDefault?.()
    if (loading) return
    setError('')
    setLoading(true)
    const res = await requestPasswordReset(email)
    setLoading(false)
    if (!res.ok) { setError(res.error); return }
    setSent(true)
  }

  return (
    <div className="screen auth-screen">
      <h1 className="auth-heading">Reset your password</h1>

      {sent ? (
        <>
          <p className="auth-sub">
            If there’s an account for <strong>{email.trim()}</strong>, we’ve sent it a link.
            Tap the link in that email to choose a new password.
          </p>
          <p className="auth-sub">
            It can take a minute or two to arrive. If you can’t see it, look in your
            junk or spam folder.
          </p>
        </>
      ) : (
        <>
          <p className="auth-sub">
            Enter the email you signed up with and we’ll send you a link to choose a
            new password.
          </p>
          <form className="auth-form" onSubmit={handleSubmit}>
            <label className="auth-field">
              <span className="auth-label">Email</span>
              <input
                className="auth-input"
                type="email"
                autoComplete="email"
                autoCapitalize="off"
                autoCorrect="off"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={loading}
                aria-label="Email address"
                autoFocus
              />
            </label>

            {error && <p className="auth-error">{error}</p>}

            <button type="submit" className="start-btn" disabled={loading || !email}>
              {loading ? 'Sending…' : 'Send reset link'}
            </button>
          </form>
        </>
      )}

      <p className="auth-alt">
        <button type="button" className="auth-link" onClick={onBack}>
          Back to sign in
        </button>
      </p>

      <div className="home-indicator" />
    </div>
  )
}
