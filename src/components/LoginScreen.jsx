import { useState } from 'react'
import { signIn, resendConfirmation } from '../utils/auth'
import MicButton from './MicButton'

export default function LoginScreen({ onSignedIn, onGoToSignup, onForgotPassword, onShowPrivacy, mode = 'patient', onSwitchMode }) {
  const isCaregiver = mode === 'caregiver'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState('')
  const [loading,  setLoading]  = useState(false)
  const [unconfirmed, setUnconfirmed] = useState(false)   // signed in before tapping the emailed link
  const [resend,      setResend]      = useState('')      // '' | 'sending' | 'sent' | an error message

  async function handleSubmit(e) {
    e?.preventDefault?.()
    if (loading) return
    setError('')
    setUnconfirmed(false)
    setResend('')
    setLoading(true)
    const res = await signIn(username, password, mode)
    setLoading(false)
    if (!res.ok) {
      setError(res.error)
      setUnconfirmed(!!res.needsConfirmation)
      return
    }
    onSignedIn?.(res.session)
  }

  async function handleResend() {
    setResend('sending')
    const res = await resendConfirmation(username)
    setResend(res.ok ? 'sent' : res.error)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') handleSubmit(e)
  }

  return (
    <div className="screen auth-screen">
      <h1 className="auth-heading">{isCaregiver ? 'Caregiver sign in' : 'Welcome back'}</h1>
      <p className="auth-sub">
        {isCaregiver
          ? 'Sign in with your own caregiver email and password.'
          : 'Sign in to continue.'}
      </p>

      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="auth-field">
          <span className="auth-label">Email</span>
          <div className="input-with-mic">
            <input
              className="auth-input"
              type="text"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="off"
              autoCorrect="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={loading}
              aria-label="Email"
            />
            <MicButton
              ariaLabel="Speak your email"
              onResult={(text) => setUsername(text.replace(/\s+/g, '').toLowerCase())}
            />
          </div>
          <span className="auth-hint">If your account was made before emails were needed, enter your username.</span>
        </label>

        <label className="auth-field">
          <span className="auth-label">Password</span>
          <input
            className="auth-input"
            type="password"
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={loading}
            aria-label="Password"
          />
        </label>

        {error && <p className="auth-error">{error}</p>}
        {unconfirmed && (
          <p className="auth-alt">
            <button type="button" className="auth-link" onClick={handleResend} disabled={resend === 'sending'}>
              {resend === 'sending' ? 'Sending…' : 'Send the confirmation email again'}
            </button>
          </p>
        )}
        {resend === 'sent' && <p className="auth-success">Sent — check your inbox, then sign in.</p>}
        {resend && resend !== 'sending' && resend !== 'sent' && <p className="auth-error">{resend}</p>}

        <button
          type="submit"
          className="start-btn"
          disabled={loading || !username || !password}
        >
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      <p className="auth-alt">
        <button type="button" className="auth-link" onClick={onForgotPassword}>
          Forgot your password?
        </button>
      </p>

      <p className="auth-alt">
        New here?{' '}
        <button type="button" className="auth-link" onClick={onGoToSignup}>
          {isCaregiver ? 'Create a caregiver account' : 'Create an account'}
        </button>
      </p>

      <p className="auth-alt">
        <button type="button" className="auth-link" onClick={onSwitchMode}>
          {isCaregiver ? 'Back to patient login' : 'Log in as caregiver'}
        </button>
      </p>

      <p className="auth-alt auth-disclaimer">
        Aisha offers general wellness information, not medical advice.{' '}
        <button type="button" className="auth-link" onClick={onShowPrivacy}>
          Privacy &amp; disclaimer
        </button>
      </p>

      <div className="home-indicator" />
    </div>
  )
}
