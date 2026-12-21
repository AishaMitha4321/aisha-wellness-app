import { useState } from 'react'
import { signUp, resendConfirmation, validateEmail, validateUsername, validatePassword, normaliseUsername } from '../utils/auth'
import MicButton from './MicButton'

export default function SignupScreen({ onSignedIn, onGoToLogin, onShowPrivacy, mode = 'patient' }) {
  const isCaregiver = mode === 'caregiver'
  const [email,    setEmail]    = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [confirm,  setConfirm]  = useState('')
  const [error,    setError]    = useState('')
  const [loading,  setLoading]  = useState(false)
  const [sentTo,   setSentTo]   = useState('')   // set once the confirmation email is sent
  const [resend,   setResend]   = useState('')   // '' | 'sending' | 'sent' | an error message

  async function handleResend() {
    setResend('sending')
    const res = await resendConfirmation(sentTo)
    setResend(res.ok ? 'sent' : res.error)
  }

  function localValidation() {
    const eErr = validateEmail(normaliseUsername(email)); if (eErr) return eErr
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
    const res = await signUp(email, username, password, mode)
    setLoading(false)
    if (!res.ok) { setError(res.error); return }
    if (res.needsConfirmation) { setSentTo(normaliseUsername(email)); return }
    onSignedIn?.(res.session)
  }

  function handleKeyDown(e) {
    if (e.key === 'Enter') handleSubmit(e)
  }

  const canSubmit = email && username && password && confirm && !loading

  // Account created — the app stays locked until the emailed link is tapped.
  if (sentTo) {
    return (
      <div className="screen auth-screen">
        <h1 className="auth-heading">Check your email</h1>
        <p className="auth-sub">
          We’ve sent a confirmation link to <strong>{sentTo}</strong>. Tap the link in
          that email to finish setting up your account, then sign in.
        </p>
        <p className="auth-sub">
          It can take a minute or two to arrive. If you can’t see it, look in your
          junk or spam folder.
        </p>
        <button type="button" className="start-btn" onClick={onGoToLogin}>
          Go to sign in
        </button>
        <p className="auth-alt">
          <button type="button" className="auth-link" onClick={handleResend} disabled={resend === 'sending'}>
            {resend === 'sending' ? 'Sending…' : 'Send the email again'}
          </button>
        </p>
        {resend === 'sent' && <p className="auth-success">Sent — check your inbox again.</p>}
        {resend && resend !== 'sending' && resend !== 'sent' && <p className="auth-error">{resend}</p>}
        <div className="home-indicator" />
      </div>
    )
  }

  return (
    <div className="screen auth-screen">
      <h1 className="auth-heading">
        {isCaregiver ? 'Create a caregiver account' : 'Create your account'}
      </h1>
      <p className="auth-sub">
        {isCaregiver
          ? 'Enter your email and pick a username and password — you’ll add the people you care for next.'
          : 'Enter your email and pick a username and password just for you.'}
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
            onKeyDown={handleKeyDown}
            disabled={loading}
            aria-label="Email address"
          />
          <span className="auth-hint">We’ll email you a link to confirm it’s you. It’s also how you reset your password.</span>
        </label>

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

        <p className="auth-hint">
          By creating an account you agree to our{' '}
          <button type="button" className="auth-link" onClick={onShowPrivacy}>
            privacy policy and disclaimer
          </button>
          . Aisha offers general wellness information, not medical advice.
        </p>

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
