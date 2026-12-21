import { useState, useEffect, useCallback } from 'react'
import { fetchLinkedPatients, linkPatient, unlinkPatient } from '../utils/caregiver'
import { signOut } from '../utils/auth'
import MicButton from './MicButton'
import DeleteAccount from './DeleteAccount'

/**
 * The caregiver's own home: the people they look after, and a way to add more.
 * Adding a patient needs that patient's email and password — entered once,
 * never stored, used only to record the link (see utils/caregiver.js).
 */
export default function CaregiverHomeScreen({ onOpenPatient, onSignedOut, onShowPrivacy }) {
  const [patients,  setPatients]  = useState([])
  const [loading,   setLoading]   = useState(true)
  const [subScreen, setSubScreen] = useState('list')   // 'list' | 'add'

  const load = useCallback(async () => {
    setLoading(true)
    setPatients(await fetchLinkedPatients())
    setLoading(false)
  }, [])

  useEffect(() => { load() }, [load])

  async function handleRemove(patient) {
    const res = await unlinkPatient(patient.id)
    if (!res.ok) { console.warn('Unlink failed:', res.error); return }
    setPatients((prev) => prev.filter((p) => p.id !== patient.id))
  }

  if (subScreen === 'add') {
    return (
      <AddPatient
        onCancel={() => setSubScreen('list')}
        onAdded={(patient) => {
          setPatients((prev) =>
            prev.some((p) => p.id === patient.id) ? prev : [...prev, patient],
          )
          setSubScreen('list')
        }}
      />
    )
  }

  return (
    <div className="screen caregiver-screen">
      <h1 className="profile-heading">My patients</h1>

      {loading && <p className="diet-empty-state">Loading…</p>}

      {!loading && patients.length === 0 && (
        <p className="diet-empty-state">
          No patients yet. Tap “Add patient” to get started.
        </p>
      )}

      <div className="profile-card">
        {patients.map((p) => (
          <div key={p.id} className="profile-row">
            <button
              type="button"
              className="patient-open-btn"
              onClick={() => onOpenPatient(p)}
            >
              <span className="profile-row-label">Patient</span>
              <span className="profile-row-value">{p.username}</span>
            </button>
            <button
              type="button"
              className="profile-action-btn"
              onClick={() => handleRemove(p)}
              aria-label={`Remove ${p.username}`}
            >
              Remove
            </button>
          </div>
        ))}
      </div>

      <div style={{ flex: 1 }} />

      <button className="sleep-add-btn" onClick={() => setSubScreen('add')}>
        Add patient
      </button>

      <button
        type="button"
        className="signout-btn"
        style={{ marginTop: 12 }}
        onClick={async () => { await signOut(); onSignedOut?.() }}
      >
        Sign out
      </button>

      <DeleteAccount onDeleted={onSignedOut} onShowPrivacy={onShowPrivacy} />

      <div className="home-indicator" />
    </div>
  )
}

function AddPatient({ onCancel, onAdded }) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [error,    setError]    = useState('')
  const [saving,   setSaving]   = useState(false)

  async function save(e) {
    e?.preventDefault?.()
    if (saving) return
    setError('')
    setSaving(true)
    const res = await linkPatient(username, password)
    setSaving(false)
    if (!res.ok) { setError(res.error); return }
    onAdded(res.patient)
  }

  return (
    <div className="screen caregiver-screen">
      <button className="btn-back" onClick={onCancel} aria-label="Back">
        <BackIcon />
      </button>

      <h1 className="profile-heading">Add a patient</h1>
      <p className="auth-sub">
        Enter the email and password the patient uses for the app. You only need to do
        this once — their password isn’t saved.
      </p>

      <form className="auth-form" onSubmit={save}>
        <label className="auth-field">
          <span className="auth-label">Patient’s email</span>
          <div className="input-with-mic">
            <input
              className="auth-input"
              type="text"
              inputMode="email"
              autoCapitalize="off"
              autoCorrect="off"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              disabled={saving}
              aria-label="Patient’s email"
              autoFocus
            />
            <MicButton
              ariaLabel="Speak the patient’s email"
              onResult={(t) => setUsername(t.replace(/\s+/g, '').toLowerCase())}
            />
          </div>
          <span className="auth-hint">If their account was made before emails were needed, enter their username.</span>
        </label>

        <label className="auth-field">
          <span className="auth-label">Patient’s password</span>
          <input
            className="auth-input"
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={saving}
            aria-label="Patient’s password"
          />
        </label>

        {error && <p className="auth-error">{error}</p>}

        <button
          type="submit"
          className="start-btn"
          disabled={saving || !username || !password}
        >
          {saving ? 'Checking…' : 'Add patient'}
        </button>
      </form>

      <div className="home-indicator" />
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
