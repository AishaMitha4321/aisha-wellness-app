// Privacy policy + health disclaimer. Reachable signed-out (from login and
// sign-up) and signed-in (from the profile and caregiver home).

// Who users contact about their data. Shown in the "Contact" section when set.
const CONTACT_EMAIL = 'aisha@lotus.net.nz'

const NARRATION =
  'Privacy and disclaimer. Aisha gives general wellness information only. It is not medical advice, '
  + 'and it does not diagnose, treat or prevent any condition. Always talk to your doctor about your health. '
  + 'We store your email, username, sleep logs, meal logs and memory game results so the app can work for you. '
  + 'Meal photos, meal descriptions and questions you ask Aisha are sent to OpenAI to be analysed. '
  + 'We never sell your information. You can delete your account and everything in it at any time from your profile.'

export default function PrivacyScreen({ onBack }) {
  return (
    <div className="screen privacy-screen" data-narration={NARRATION}>
      <button className="btn-back" onClick={onBack} aria-label="Back">
        <BackIcon />
      </button>

      <h1 className="diet-heading">Privacy &amp; disclaimer</h1>

      <section className="privacy-section privacy-section--notice">
        <h2>Not medical advice</h2>
        <p>
          Aisha gives general wellness information only. The memory games, sleep
          feedback, diet suggestions and anything the Aisha assistant says are
          <strong> not medical advice</strong>, and they do not diagnose, treat or
          prevent any condition. Meal analysis is an AI estimate and can be wrong.
        </p>
        <p>
          Always talk to your doctor or another qualified health professional
          about your health, and before changing your diet, sleep or medication.
          If you think you may have a medical emergency, call 111 (in New Zealand)
          or your local emergency number straight away.
        </p>
      </section>

      <section className="privacy-section">
        <h2>What we collect</h2>
        <ul>
          <li><strong>Account details:</strong> your email address, username and password (the password is stored encrypted — we can’t read it).</li>
          <li><strong>Sleep logs:</strong> the dates, hours and quality you enter.</li>
          <li><strong>Meal logs:</strong> your meal descriptions and the nutrition estimate for each meal. Meal photos are used once for analysis and are not saved.</li>
          <li><strong>Memory game results:</strong> your scores, and which questions you have answered.</li>
          <li><strong>Caregiver links:</strong> which caregiver accounts can see a patient’s information.</li>
        </ul>
      </section>

      <section className="privacy-section">
        <h2>Why we collect it</h2>
        <p>
          Only to run the app for you: to show your history and trends, tailor the
          memory game and diet suggestions, let you sign in and reset your
          password, and let a caregiver you have approved help you. We do not sell
          your information or use it for advertising.
        </p>
      </section>

      <section className="privacy-section">
        <h2>Caregivers</h2>
        <p>
          A caregiver can only see a patient’s information after the patient’s own
          email and password have been entered to link the two accounts. A linked
          caregiver can view, add, edit and delete that patient’s sleep and meal
          logs and view their memory game results.
        </p>
      </section>

      <section className="privacy-section">
        <h2>Who else handles your information</h2>
        <p>These companies process information for us so the app can work. Their servers may be outside New Zealand.</p>
        <ul>
          <li><strong>Supabase</strong> stores your account and your logs.</li>
          <li><strong>OpenAI</strong> receives meal photos, meal descriptions and the questions you ask Aisha, to produce a reply. Please don’t include names or other personal details in these.</li>
          <li><strong>Cloudflare</strong> and <strong>Netlify</strong> deliver the app and pass requests along.</li>
        </ul>
        <p>
          If you use the microphone, your phone or browser turns your speech into
          text and may use its own online service to do so. Read-aloud runs on
          your device.
        </p>
      </section>

      <section className="privacy-section">
        <h2>Your choices</h2>
        <ul>
          <li><strong>See and correct:</strong> you can view, edit and delete your sleep and meal logs in the app.</li>
          <li><strong>Delete everything:</strong> “Delete my account” on your profile permanently removes your account and all information saved in it.</li>
          <li><strong>Ask us:</strong> you can ask for a copy of your information or for it to be corrected. In New Zealand you can also complain to the Privacy Commissioner (privacy.org.nz).</li>
        </ul>
      </section>

      {CONTACT_EMAIL && (
        <section className="privacy-section">
          <h2>Contact</h2>
          <p>Questions about your information? Email <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>.</p>
        </section>
      )}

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
