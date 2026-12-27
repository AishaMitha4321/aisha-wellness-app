import { useState, useEffect, useCallback } from 'react'
import { initBank, selectForSession, recordAttempt, ensureUnseen, applyProgress, localProgress } from './utils/questionBank'
import { supabaseConfigured } from './utils/supabase'
import { getSession, onAuthChange, fetchProfile, usernameFromSession, roleFromSession } from './utils/auth'
import {
  fetchSleepLogs, upsertSleepLog, deleteSleepLog,
  fetchDietLogs,  insertDietLog, updateDietLog, deleteDietLog,
  fetchMemorySessions, insertMemorySession,
  fetchQuestionProgress, upsertQuestionProgress,
} from './utils/dataSync'
import HomeScreen from './components/HomeScreen'
import SetupScreen from './components/SetupScreen'
import QuestionScreen from './components/QuestionScreen'
import ResultsScreen from './components/ResultsScreen'
import GraphScreen from './components/GraphScreen'
import SleepScreen from './components/SleepScreen'
import DietScreen from './components/DietScreen'
import DietLogScreen from './components/DietLogScreen'
import DietAnalysisScreen from './components/DietAnalysisScreen'
import DietRecsScreen from './components/DietRecsScreen'
import DietHistoryScreen from './components/DietHistoryScreen'
import SleepHistoryScreen from './components/SleepHistoryScreen'
import MemoryHistoryScreen from './components/MemoryHistoryScreen'
import MemoryInsightsScreen from './components/MemoryInsightsScreen'
import SpeakerButton from './components/SpeakerButton'
import LoginScreen from './components/LoginScreen'
import SignupScreen from './components/SignupScreen'
import ForgotPasswordScreen from './components/ForgotPasswordScreen'
import ResetPasswordScreen from './components/ResetPasswordScreen'
import PrivacyScreen from './components/PrivacyScreen'
import ProfileScreen from './components/ProfileScreen'
import CaregiverHomeScreen from './components/CaregiverHomeScreen'
import PatientHomeScreen from './components/PatientHomeScreen'
import { localDateKey } from './utils/date'

// The bank tops itself up on demand, so this is just a UI sanity cap.
const MAX_QUESTIONS = 30

// Most meals that can be logged on one day.
const MAX_MEALS_PER_DAY = 8

const FONT_SCALES = [0.85, 1, 1.15, 1.3, 1.5]

export default function App() {
  const [screen, setScreen] = useState('home')

  // ─── Text size (still device-local — a device preference, not user data) ─
  const [fontScale, setFontScale] = useState(() => {
    const stored = parseFloat(localStorage.getItem('aisha_font_scale'))
    return FONT_SCALES.includes(stored) ? stored : 1
  })
  useEffect(() => {
    localStorage.setItem('aisha_font_scale', String(fontScale))
  }, [fontScale])
  function handleFontScaleStep(delta) {
    const i = FONT_SCALES.indexOf(fontScale)
    const next = Math.min(FONT_SCALES.length - 1, Math.max(0, i + delta))
    setFontScale(FONT_SCALES[next])
  }
  const canShrinkText = FONT_SCALES.indexOf(fontScale) > 0
  const canGrowText   = FONT_SCALES.indexOf(fontScale) < FONT_SCALES.length - 1

  // ─── Question bank (still device-local — game state, not user data) ─────
  const [bankReady,   setBankReady]   = useState(false)
  const [bankError,   setBankError]   = useState('')
  const [bankLoading, setBankLoading] = useState(false)
  useEffect(() => {
    initBank()
      .then(() => setBankReady(true))
      .catch(e => { console.error(e); setBankError('Could not load the question bank.') })
  }, [])

  // ─── Auth session ───────────────────────────────────────────────────────
  const [session,     setSession]     = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [profile,     setProfile]     = useState(null)
  // True after arriving from a password-reset email, until a new one is saved.
  // Read from the link itself too: Supabase can announce the recovery before
  // this component has subscribed to auth changes.
  const [recovering,  setRecovering]  = useState(() => window.location.hash.includes('type=recovery'))
  // An emailed link that was already used or has expired.
  const [linkExpired] = useState(() => window.location.hash.includes('error_code=otp_expired'))
  // Privacy & disclaimer page — shown over whatever screen asked for it.
  const [showPrivacy, setShowPrivacy] = useState(false)

  // Caregiver mode: the patient currently open, as { id, username }. Null means
  // the caregiver is on their patient list (or the user is a patient themselves).
  const [activePatient, setActivePatient] = useState(null)
  const isCaregiver = session ? roleFromSession(session) === 'caregiver' : false
  // Whose data every fetch and write applies to.
  const targetUserId = activePatient?.id ?? session?.user?.id ?? null

  // Bootstrap: check current session on mount, then subscribe to changes.
  useEffect(() => {
    let unsubscribe = () => {}
    ;(async () => {
      const s = await getSession()
      setSession(s)
      setAuthLoading(false)
      unsubscribe = onAuthChange((newSession, event) => {
        setSession(newSession)
        if (event === 'PASSWORD_RECOVERY') setRecovering(true)
        if (!newSession) {
          setProfile(null)
          setActivePatient(null)
          setSleepLogs([]); setDietLogs([]); setSessionHistory([])
          setScreen('login')
        }
      })
    })()
    return () => unsubscribe()
  }, [])

  // ─── User data (Supabase-backed) ────────────────────────────────────────
  const [sessionHistory, setSessionHistory] = useState([])
  const [sleepLogs,      setSleepLogs]      = useState([])
  const [dietLogs,       setDietLogs]       = useState([])
  const [dataLoading,    setDataLoading]    = useState(false)

  // Pull the data for whoever is being viewed: the signed-in patient, or the
  // patient a caregiver has open.
  const loadUserData = useCallback(async (userId) => {
    if (!userId) return
    setDataLoading(true)
    const [p, sleep, diet, sessions] = await Promise.all([
      fetchProfile(),
      fetchSleepLogs(userId),
      fetchDietLogs(userId),
      fetchMemorySessions(userId),
    ])
    setProfile(p)
    setSleepLogs(sleep)
    setDietLogs(diet)
    setSessionHistory(sessions)
    setDataLoading(false)
  }, [])

  useEffect(() => {
    // A caregiver with no patient open has nothing to load.
    if (session && !(isCaregiver && !activePatient)) loadUserData(targetUserId)
  }, [session, isCaregiver, activePatient, targetUserId, loadUserData])

  // ─── Memory-game progress follows the account ───────────────────────────
  // On sign-in, make this device's question bank match the patient's saved
  // progress, so repeats work on any device (and a shared device doesn't mix
  // two people's progress).
  const ownUserId = session?.user?.id ?? null
  useEffect(() => {
    if (!ownUserId || isCaregiver || !bankReady) return
    ;(async () => {
      const rows = await fetchQuestionProgress(ownUserId)
      if (rows === null) return   // couldn't reach the server — leave the bank alone
      const owner = localStorage.getItem('aisha_bank_owner')
      const local = localProgress()
      if (rows.length === 0 && !owner && local.length > 0) {
        // First sync on a device that predates account-synced progress: upload it.
        await upsertQuestionProgress(local, ownUserId)
      } else {
        applyProgress(rows)
      }
      localStorage.setItem('aisha_bank_owner', ownUserId)
    })()
  }, [ownUserId, isCaregiver, bankReady])

  // ─── Sleep logs — optimistic + Supabase upsert ──────────────────────────
  async function handleSleepLogsChange(newLogs) {
    // The SleepScreen replaces the whole array; find the newly-touched entry
    // by diff and upsert just that one row. In practice there's exactly one
    // insert/update per Save.
    const prevByDate = new Map(sleepLogs.map((l) => [l.date, l]))
    const changed = newLogs.find((l) => {
      const prev = prevByDate.get(l.date)
      return !prev || prev.hours !== l.hours || prev.quality !== l.quality
    })
    setSleepLogs(newLogs)
    if (changed) {
      const res = await upsertSleepLog(changed, targetUserId)
      if (!res.ok) console.warn('Sleep save failed:', res.error)
    }
  }

  // When set, SleepScreen jumps straight into enter-hours mode for this date.
  const [editingSleepLog, setEditingSleepLog] = useState(null)

  // Caregiver: the past memory game whose insights page is open.
  const [insightsSession, setInsightsSession] = useState(null)

  function handleEditSleep(log) {
    setEditingSleepLog({ date: log.date, quality: log.quality })
    setScreen('sleep')
  }

  async function handleDeleteSleep(date) {
    const prev = sleepLogs
    setSleepLogs(prev.filter((l) => l.date !== date))
    const res = await deleteSleepLog(date, targetUserId)
    if (!res.ok) {
      console.warn('Sleep delete failed:', res.error)
      const fresh = await fetchSleepLogs(targetUserId)
      setSleepLogs(fresh)
    }
  }

  // ─── Diet logs — ephemeral analysis + Supabase insert/update/delete ─────
  const [pendingMealImage, setPendingMealImage] = useState(null)
  const [pendingMealDesc,  setPendingMealDesc]  = useState('')
  // When set, the next Save updates this existing log row instead of inserting.
  const [editingMealId,    setEditingMealId]    = useState(null)
  const mealsToday = dietLogs.filter((l) => l.date === localDateKey()).length

  function handleAnalyseMeal(imageDataUrl, description) {
    setPendingMealImage(imageDataUrl)
    setPendingMealDesc(description)
    setScreen('diet-analysis')
  }

  function handleEditMeal(log) {
    setEditingMealId(log.id)
    setPendingMealDesc(log.description || '')
    setPendingMealImage(null) // photo is not stored on the log
    setScreen('diet-log')
  }

  async function handleDeleteMeal(id) {
    // Optimistically remove; on failure refetch to keep UI honest.
    const prev = dietLogs
    setDietLogs(prev.filter((l) => l.id !== id))
    const res = await deleteDietLog(id)
    if (!res.ok) {
      console.warn('Diet delete failed:', res.error)
      const fresh = await fetchDietLogs(targetUserId)
      setDietLogs(fresh)
    }
  }

  async function handleSaveMeal(analysisResult) {
    const now = new Date()

    // Daily cap — re-checked here in case the limit was reached mid-flow.
    if (!editingMealId && mealsToday >= MAX_MEALS_PER_DAY) {
      setPendingMealImage(null)
      setPendingMealDesc('')
      setScreen('diet')
      return
    }

    if (editingMealId) {
      // ── Edit path: patch the existing row, keep its id / date / timestamp
      const patch = {
        description: pendingMealDesc,
        mealLabel:   analysisResult.mealLabel,
        macros:      analysisResult.macros,
        mindAligned: analysisResult.mindAligned,
        mindNote:    analysisResult.mindNote,
      }
      const res = await updateDietLog(editingMealId, patch)
      if (res.ok) {
        setDietLogs((prev) => prev.map((l) => l.id === editingMealId ? res.log : l))
      } else {
        console.warn('Diet update failed:', res.error)
        // Fall back: patch locally so the user still sees their edit in-session.
        setDietLogs((prev) => prev.map((l) => l.id === editingMealId ? { ...l, ...patch } : l))
      }
      setEditingMealId(null)
      setPendingMealImage(null)
      setPendingMealDesc('')
      setScreen('diet-history')
      return
    }

    // ── Create path: insert a new log
    const log = {
      date:        localDateKey(now),
      timestamp:   now.toISOString(),
      description: pendingMealDesc,
      mealLabel:   analysisResult.mealLabel,
      macros:      analysisResult.macros,
      mindAligned: analysisResult.mindAligned,
      mindNote:    analysisResult.mindNote,
    }
    const res = await insertDietLog(log, targetUserId)
    if (res.ok) {
      setDietLogs((prev) => [...prev, res.log])
    } else if (/daily meal limit/i.test(res.error || '')) {
      // The database refused it (supabase/meal-limit.sql) — reload the real
      // list so the Diet screen shows the limit message.
      setDietLogs(await fetchDietLogs(targetUserId))
    } else {
      console.warn('Diet save failed:', res.error)
      // Fall back to local-only so the user still sees their entry in-session.
      setDietLogs((prev) => [...prev, { ...log, id: Date.now().toString() }])
    }
    setPendingMealImage(null)
    setPendingMealDesc('')
    setScreen('diet')
  }

  function handleDiscardMeal() {
    // Return to whichever entry point makes sense: back to history if editing,
    // otherwise back to the log-a-meal screen.
    if (editingMealId) {
      setEditingMealId(null)
      setPendingMealImage(null)
      setPendingMealDesc('')
      setScreen('diet-history')
      return
    }
    setPendingMealImage(null)
    setPendingMealDesc('')
    setScreen('diet-log')
  }

  // ─── Memory game ────────────────────────────────────────────────────────
  const [gameQuestions, setGameQuestions] = useState([])
  const [repeatIds,     setRepeatIds]     = useState(new Set())
  const [currentIndex,  setCurrentIndex]  = useState(0)
  const [answers,       setAnswers]       = useState([])

  function handleSelectFeature(feat) {
    if (feat === 'memory') setScreen(isCaregiver ? 'graph' : 'setup')
    else if (feat === 'sleep') setScreen('sleep')
    else if (feat === 'diet') setScreen('diet')
    else setScreen('coming-soon-' + feat)
  }

  async function handleStartGame(count) {
    const clamped = Math.min(count, MAX_QUESTIONS)
    setBankLoading(true)
    setBankError('')
    try {
      const neededUnseen = Math.max(Math.ceil(clamped * 0.8), 25)
      const topUp = await ensureUnseen(neededUnseen)
      if (!topUp.ok)                       console.warn('Question top-up failed:', topUp.error)
      else if (topUp.generated > 0)        console.log(`Question bank topped up with ${topUp.generated} new questions.`)
      const { questions: selected, repeatIds: rids } = selectForSession(clamped)
      if (selected.length === 0) {
        setBankError("Couldn't load any questions. Check your connection and try again.")
        return
      }
      setGameQuestions(selected)
      setRepeatIds(rids)
      setCurrentIndex(0)
      setAnswers([])
      setScreen('game')
    } finally {
      setBankLoading(false)
    }
  }

  async function handleAnswer(isCorrect) {
    const currentQ = gameQuestions[currentIndex]
    if (currentQ) {
      const progress = recordAttempt(currentQ.id, isCorrect)
      if (progress) {
        upsertQuestionProgress([progress], session.user.id)
          .then((res) => { if (!res.ok) console.warn('Progress save failed:', res.error) })
      }
    }

    const newAnswers = [...answers, isCorrect]
    setAnswers(newAnswers)

    if (currentIndex + 1 >= gameQuestions.length) {
      const rawScore  = newAnswers.filter(Boolean).length
      const rawTotal  = gameQuestions.length
      const repeatResults = gameQuestions
        .map((q, i) => ({ isRepeat: repeatIds.has(q.id), correct: newAnswers[i] }))
        .filter((r) => r.isRepeat)
      const memoryScore = repeatResults.filter((r) => r.correct).length
      const memoryTotal = repeatResults.length

      const sessionRow = {
        date:  new Date().toISOString(),
        score: rawScore, total: rawTotal,
        memoryScore, memoryTotal,
      }
      const res = await insertMemorySession(sessionRow)
      if (res.ok) {
        setSessionHistory((prev) => [...prev, res.session])
      } else {
        console.warn('Session save failed:', res.error)
        setSessionHistory((prev) => [...prev, sessionRow])
      }
      setScreen('results')
    } else {
      setCurrentIndex((i) => i + 1)
    }
  }

  const lastSession = sessionHistory[sessionHistory.length - 1]

  // ─── Gate on auth ──────────────────────────────────────────────────────
  // 1) Bootstrap loading — show nothing brief flash.
  if (authLoading) {
    return <div className="app-shell" style={{ '--font-scale': fontScale }} />
  }

  // Privacy & disclaimer — available signed in or out.
  if (showPrivacy) {
    return (
      <div className="app-shell" style={{ '--font-scale': fontScale }}>
        <div className="app-toolbar">
          <SpeakerButton />
        </div>
        <PrivacyScreen onBack={() => setShowPrivacy(false)} />
      </div>
    )
  }

  // Arrived from a password-reset email — choose a new password first.
  if (session && recovering) {
    return (
      <div className="app-shell" style={{ '--font-scale': fontScale }}>
        <ResetPasswordScreen onDone={() => { setRecovering(false); setScreen('home') }} />
      </div>
    )
  }

  // 2) Not signed in — show login or signup only. No toolbar. No app router.
  if (!session) {
    if (!supabaseConfigured) {
      return (
        <div className="app-shell" style={{ '--font-scale': fontScale }}>
          <div className="screen auth-screen">
            <h1 className="auth-heading">Not configured</h1>
            <p className="auth-sub">
              Add <code>VITE_SUPABASE_URL</code> and <code>VITE_SUPABASE_ANON_KEY</code> to
              <code>.env.local</code> then restart the dev server.
            </p>
          </div>
        </div>
      )
    }
    const authScreen = () => {
      switch (screen) {
        case 'signup':
          return (
            <SignupScreen
              onSignedIn={() => setScreen('home')}
              onGoToLogin={() => setScreen('login')}
              onShowPrivacy={() => setShowPrivacy(true)}
            />
          )
        case 'caregiver-signup':
          return (
            <SignupScreen
              mode="caregiver"
              onSignedIn={() => setScreen('home')}
              onGoToLogin={() => setScreen('caregiver-login')}
              onShowPrivacy={() => setShowPrivacy(true)}
            />
          )
        case 'forgot-password':
          return <ForgotPasswordScreen onBack={() => setScreen('login')} />
        case 'caregiver-login':
          return (
            <LoginScreen
              mode="caregiver"
              onSignedIn={() => setScreen('home')}
              onGoToSignup={() => setScreen('caregiver-signup')}
              onSwitchMode={() => setScreen('login')}
              onForgotPassword={() => setScreen('forgot-password')}
              onShowPrivacy={() => setShowPrivacy(true)}
            />
          )
        default:
          return (
            <LoginScreen
              onSignedIn={() => setScreen('home')}
              onGoToSignup={() => setScreen('signup')}
              onSwitchMode={() => setScreen('caregiver-login')}
              onForgotPassword={() => setScreen('forgot-password')}
              onShowPrivacy={() => setShowPrivacy(true)}
            />
          )
      }
    }
    return (
      <div className="app-shell" style={{ '--font-scale': fontScale }}>
        {linkExpired && (screen === 'home' || screen === 'login') && (
          <p className="auth-error auth-link-expired">
            That email link has expired or was already used. Sign in, or tap
            “Forgot your password?” to get a new one.
          </p>
        )}
        {authScreen()}
      </div>
    )
  }

  // 3) Caregiver with no patient open — their patient list only.
  if (isCaregiver && !activePatient) {
    return (
      <div className="app-shell" style={{ '--font-scale': fontScale }}>
        <div className="app-toolbar">
          <SpeakerButton />
        </div>
        <CaregiverHomeScreen
          onOpenPatient={(p) => { setActivePatient(p); setScreen('home') }}
          onSignedOut={() => setScreen('login')}
          onShowPrivacy={() => setShowPrivacy(true)}
        />
      </div>
    )
  }

  // 4) Signed in — the full app (a patient's own, or a caregiver viewing one).
  return (
    <div className="app-shell" style={{ '--font-scale': fontScale }}>
      {/* Left toolbar: profile (home only) */}
      {screen === 'home' && !isCaregiver && (
        <div className="app-toolbar app-toolbar--left">
          <button
            type="button"
            className="profile-btn"
            onClick={() => setScreen('profile')}
            aria-label="Open profile"
            title={profile?.username ? `Profile — ${profile.username}` : 'Profile'}
          >
            <ProfileIcon />
          </button>
        </div>
      )}

      {/* Right toolbar: speaker on every screen + text-size on home */}
      <div className="app-toolbar">
        {screen === 'home' && (
          <div className="text-size-controls" role="group" aria-label="Adjust text size">
            <button
              type="button"
              className="text-size-btn text-size-btn--small"
              onClick={() => handleFontScaleStep(-1)}
              disabled={!canShrinkText}
              aria-label="Decrease text size"
            >A</button>
            <button
              type="button"
              className="text-size-btn text-size-btn--large"
              onClick={() => handleFontScaleStep(1)}
              disabled={!canGrowText}
              aria-label="Increase text size"
            >A</button>
          </div>
        )}
        <SpeakerButton />
      </div>

      {screen === 'home' && (isCaregiver ? (
        <PatientHomeScreen
          patientName={activePatient.username}
          onSelect={handleSelectFeature}
          onBackToPatients={() => { setActivePatient(null); setScreen('home') }}
        />
      ) : (
        <HomeScreen
          username={profile?.username || usernameFromSession(session)}
          onSelect={handleSelectFeature}
          sessions={sessionHistory}
          sleepLogs={sleepLogs}
          dietLogs={dietLogs}
        />
      ))}

      {screen === 'profile' && (
        <ProfileScreen
          username={profile?.username || usernameFromSession(session)}
          onProfileChange={(newUsername) => setProfile((p) => ({ ...p, username: newUsername }))}
          onSignedOut={() => setScreen('login')}
          onShowPrivacy={() => setShowPrivacy(true)}
          onHome={() => setScreen('home')}
        />
      )}

      {screen === 'setup' && (
        <SetupScreen
          maxQuestions={MAX_QUESTIONS}
          bankReady={bankReady}
          bankLoading={bankLoading}
          bankError={bankError}
          onBack={() => setScreen('home')}
          onStart={handleStartGame}
        />
      )}

      {screen === 'game' && gameQuestions.length > 0 && (
        <QuestionScreen
          question={gameQuestions[currentIndex]}
          questionIndex={currentIndex}
          total={gameQuestions.length}
          isRepeat={repeatIds.has(gameQuestions[currentIndex]?.id)}
          onAnswer={handleAnswer}
          onBack={() => setScreen('setup')}
        />
      )}

      {screen === 'results' && lastSession && (
        <ResultsScreen
          score={lastSession.score}
          total={lastSession.total}
          memoryScore={lastSession.memoryScore}
          memoryTotal={lastSession.memoryTotal}
          onViewGraph={() => setScreen('graph')}
          onHome={() => {
            setScreen('home')
            setGameQuestions([])
            setAnswers([])
          }}
        />
      )}

      {screen === 'graph' && (
        <GraphScreen
          sessions={sessionHistory}
          onHome={() => setScreen('home')}
          onViewHistory={isCaregiver ? () => setScreen('memory-history') : undefined}
          showEncouragement={!isCaregiver}
        />
      )}

      {screen === 'memory-history' && (
        <MemoryHistoryScreen
          sessions={sessionHistory}
          onViewInsights={(s) => { setInsightsSession(s); setScreen('memory-insights') }}
          onBack={() => setScreen('graph')}
        />
      )}

      {screen === 'memory-insights' && insightsSession && (
        <MemoryInsightsScreen
          session={insightsSession}
          sleepLogs={sleepLogs}
          dietLogs={dietLogs}
          onBack={() => { setInsightsSession(null); setScreen('memory-history') }}
        />
      )}

      {screen === 'sleep' && (
        <SleepScreen
          key={editingSleepLog ? `edit-${editingSleepLog.date}` : 'main'}
          logs={sleepLogs}
          onLogsChange={handleSleepLogsChange}
          onHome={() => { setEditingSleepLog(null); setScreen('home') }}
          onViewHistory={() => { setEditingSleepLog(null); setScreen('sleep-history') }}
          initialEditLog={editingSleepLog}
          onEditFinished={() => { setEditingSleepLog(null); setScreen('sleep-history') }}
        />
      )}

      {screen === 'sleep-history' && (
        <SleepHistoryScreen
          logs={sleepLogs}
          days={isCaregiver ? 30 : 7}
          onEdit={handleEditSleep}
          onDelete={handleDeleteSleep}
          onBack={() => setScreen('sleep')}
        />
      )}

      {screen === 'diet' && (
        <DietScreen
          logs={dietLogs}
          mealLimitReached={mealsToday >= MAX_MEALS_PER_DAY}
          maxMeals={MAX_MEALS_PER_DAY}
          onLogMeal={() => { setEditingMealId(null); setPendingMealDesc(''); setPendingMealImage(null); setScreen('diet-log') }}
          onSeeRecs={() => setScreen('diet-recs')}
          onViewHistory={() => setScreen('diet-history')}
          onHome={() => setScreen('home')}
        />
      )}

      {screen === 'diet-history' && (
        <DietHistoryScreen
          logs={dietLogs}
          days={isCaregiver ? 30 : 7}
          onEdit={handleEditMeal}
          onDelete={handleDeleteMeal}
          onBack={() => setScreen('diet')}
        />
      )}

      {screen === 'diet-log' && (
        <DietLogScreen
          isEditing={!!editingMealId}
          initialDescription={pendingMealDesc}
          onAnalyse={handleAnalyseMeal}
          onBack={() => {
            if (editingMealId) {
              setEditingMealId(null)
              setPendingMealImage(null)
              setPendingMealDesc('')
              setScreen('diet-history')
            } else {
              setScreen('diet')
            }
          }}
        />
      )}

      {screen === 'diet-analysis' && (
        <DietAnalysisScreen
          imageDataUrl={pendingMealImage}
          description={pendingMealDesc}
          logs={dietLogs.filter((l) => l.id !== editingMealId)}
          onSave={handleSaveMeal}
          onDiscard={handleDiscardMeal}
        />
      )}

      {screen === 'diet-recs' && (
        <DietRecsScreen
          logs={dietLogs}
          onBack={() => setScreen('diet')}
          onHome={() => setScreen('home')}
        />
      )}
    </div>
  )
}

function ProfileIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" strokeWidth="2" />
      <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  )
}
