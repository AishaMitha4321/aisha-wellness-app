import { useState } from 'react'
import { deleteAccount } from '../utils/auth'

// Footer for the profile / caregiver home: the privacy link, and a two-step
// "delete my account" control.
export default function DeleteAccount({ onDeleted, onShowPrivacy }) {
  const [confirming, setConfirming] = useState(false)
  const [deleting,   setDeleting]   = useState(false)
  const [error,      setError]      = useState('')

  async function handleDelete() {
    if (deleting) return
    setError('')
    setDeleting(true)
    const res = await deleteAccount()
    setDeleting(false)
    if (!res.ok) { setError(res.error); return }
    onDeleted?.()
  }

  return (
    <div className="account-footer">
      {confirming ? (
        <div className="account-delete-confirm">
          <p className="account-delete-text">
            This permanently deletes your account and everything saved in it. It
            can’t be undone.
          </p>
          {error && <p className="auth-error">{error}</p>}
          <div className="profile-editor-actions">
            <button type="button" className="btn-secondary" onClick={() => setConfirming(false)} disabled={deleting}>
              Cancel
            </button>
            <button type="button" className="btn-primary account-delete-btn" onClick={handleDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete forever'}
            </button>
          </div>
        </div>
      ) : (
        <p className="auth-alt">
          <button type="button" className="auth-link" onClick={onShowPrivacy}>
            Privacy &amp; disclaimer
          </button>
          {' · '}
          <button type="button" className="auth-link account-delete-link" onClick={() => setConfirming(true)}>
            Delete my account
          </button>
        </p>
      )}
    </div>
  )
}
