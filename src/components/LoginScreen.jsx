import { useState } from 'react'
import { signInWithUsername } from '../utils/auth'
import MicButton from './MicButton'

export default function LoginScreen({ onSignedIn, onGoToSignup, mode = 'patient', onSwitchMode }) {
  const isCaregiver = mode === 'caregiver'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState('')
  const [loading,  setLoading]  = useState(false)

  async function handleSubmit(e) {
    e?.preventDefault?.()
    if (loading) return
    setError('')
    setLoading(true)
    const res = await signInWithUsername(username, password, mode)
    setLoading(false)
    if (!res.ok) {
      setError(res.error)
      return
    }
    onSignedIn?.(res.session)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') handleSubmit(e)
  }

  return (
    <div className="screen auth-screen">
      <h1 className="auth-heading">{isCaregiver ? 'Caregiver sign in' : 'Welcome back'}</h1>
      <p className="auth-sub">
        {isCaregiver
          ? 'Sign in with your own caregiver username and password.'
          : 'Sign in to continue.'}
      </p>

      <form className="auth-form" onSubmit={handleSubmit}>
        <label className="auth-field">
          <span className="auth-label">Username</span>
          <div className="input-with-mic">
            <input
              className="auth-input"
              type="text"
              autoComplete="username"
              autoCapitalize="off"
              autoCorrect="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              onKeyDown={handleKeyDown}
              disabled={loading}
              aria-label="Username"
            />
            <MicButton
              ariaLabel="Speak your username"
              onResult={(text) => setUsername(text.replace(/\s+/g, '').toLowerCase())}
            />
          </div>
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

        <button
          type="submit"
          className="start-btn"
          disabled={loading || !username || !password}
        >
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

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

      <div className="home-indicator" />
    </div>
  )
}
