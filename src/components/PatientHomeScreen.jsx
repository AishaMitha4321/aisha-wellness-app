import { FEATURES } from './HomeScreen'

/**
 * What a caregiver sees after opening one of their patients: the same three
 * cards as the patient's own home screen. Memory leads to the progress graph
 * rather than the game — caregivers look at results, they don't play.
 */
export default function PatientHomeScreen({ patientName, onSelect, onBackToPatients }) {
  return (
    <div className="screen home-screen">
      <button className="btn-back" onClick={onBackToPatients} aria-label="Back to my patients">
        <BackIcon />
      </button>

      <h1 className="home-heading home-heading--compact">{patientName}</h1>
      <p className="auth-sub">Viewing as caregiver</p>
      <div className="home-divider" />

      <div className="option-grid">
        {FEATURES.map((f) => (
          <button key={f.id} className="option-card" onClick={() => onSelect(f.id)}>
            {f.icon}
            <span style={{ whiteSpace: 'pre-line' }}>{f.label}</span>
          </button>
        ))}
      </div>

      <div style={{ flex: 1 }} />

      <button className="sleep-add-btn" onClick={onBackToPatients}>
        Back to my patients
      </button>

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
