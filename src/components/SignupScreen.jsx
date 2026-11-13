import { useState } from 'react'
import { signUpWithUsername, validateUsername, validatePassword, normaliseUsername } from '../utils/auth'
import MicButton from './MicButton'

export default function SignupScreen({ onSignedIn, onGoToLogin, mode = 'patient' }) {
  const isCaregiver = mode === 'caregiver'
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm,  setConfirm]  = useState('')
  const [error,    setError]    = useState('')
  const [loading,  setLoading]  = useState(false)

  function localValidation() {
    const uname = normaliseUsername(username)
    const uErr = validateUsername(uname); if (uErr) return uErr
    const pErr = validatePassword(password); if (pErr) return pErr
    if (password !== confirm) return 'The two passwords don’t match.'
    return null
  }

  async function handleSubmit(e) {
    e?.preventDefault?.()
    if (loading) return
    const localErr = localValidation()
    if (localErr) { setError(localErr); return }
    setError('')
    setLoading(true)
    const res = await signUpWithUsername(username, password, mode)
    setLoading(false)
    if (!res.ok) { setError(res.error); return }
    onSignedIn?.(res.session)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') handleSubmit(e)
  }

  const canSubmit = username && password && confirm && !loading

  return (
    <div className="screen auth-screen">
      <h1 className="auth-heading">
        {isCaregiver ? 'Create a caregiver account' : 'Create your account'}
      </h1>
      <p className="auth-sub">
        {isCaregiver
          ? 'Pick a username and password for yourself — you’ll add the people you care for next.'
          : 'Pick a username and password just for you.'}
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
              aria-label="Choose a username"
            />
            <MicButton
              ariaLabel="Speak your username"
              onResult={(text) => setUsername(text.replace(/\s+/g, '').toLowerCase())}
            />
          </div>
          <span className="auth-hint">3–30 characters. Letters, numbers, dots, dashes and underscores.</span>
        </label>

        <label className="auth-field">
          <span className="auth-label">Password</span>
          <input
            className="auth-input"
            type="password"
            autoComplete="new-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={loading}
            aria-label="Password"
          />
          <span className="auth-hint">At least 6 characters.</span>
        </label>

        <label className="auth-field">
          <span className="auth-label">Confirm password</span>
          <input
            className="auth-input"
            type="password"
            autoComplete="new-password"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={loading}
            aria-label="Confirm password"
          />
        </label>

        {error && <p className="auth-error">{error}</p>}

        <button type="submit" className="start-btn" disabled={!canSubmit}>
          {loading ? 'Creating account…' : 'Create account'}
        </button>
      </form>

      <p className="auth-alt">
        Already have an account?{' '}
        <button type="button" className="auth-link" onClick={onGoToLogin}>
          Sign in
        </button>
      </p>

      <div className="home-indicator" />
    </div>
  )
}
