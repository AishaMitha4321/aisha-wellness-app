/**
 * Purple diamond marking an entry a caregiver logged on the patient's behalf.
 * Shown in the patient's own views too — they should be able to tell at a glance
 * which logs are theirs and which someone else entered for them.
 */
export default function CaregiverBadge() {
  return (
    <span
      className="log-caregiver-badge"
      title="Added by a caregiver"
      aria-label="Added by a caregiver"
      role="img"
    >
      <svg width="10" height="10" viewBox="0 0 10 10" aria-hidden="true">
        <path d="M5 0L10 5L5 10L0 5Z" fill="#7C5CD3" />
      </svg>
    </span>
  )
}
