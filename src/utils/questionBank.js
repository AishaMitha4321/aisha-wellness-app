/**
 * Infinite question bank, backed by SQLite (sql.js / WASM).
 *
 * Schema:
 *   questions(id, question UNIQUE, answer JSON, category, source, attempts, last_correct, last_seen, created_at)
 *
 * last_correct: NULL = unseen, 0 = answered wrong, 1 = answered correct
 *
 * The DB blob is persisted to IndexedDB after every mutation (debounced).
 */
import initSqlJs from 'sql.js'
import sqlWasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { idbGet, idbSet } from './idb'
import { questions as SEED } from '../data/questions'
import { generateQuestions } from './openai'

const DB_KEY = 'aisha_question_bank_v1'

const SCHEMA = `
  CREATE TABLE IF NOT EXISTS questions (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    question     TEXT    NOT NULL UNIQUE,
    answer       TEXT    NOT NULL,
    category     TEXT,
    source       TEXT    NOT NULL DEFAULT 'llm',
    attempts     INTEGER NOT NULL DEFAULT 0,
    last_correct INTEGER,
    last_seen    TEXT,
    created_at   TEXT    DEFAULT (datetime('now'))
  );
`

let db = null
let initPromise = null
let persistTimer = null

async function _init() {
  const SQL = await initSqlJs({ locateFile: () => sqlWasmUrl })
  const stored = await idbGet(DB_KEY)
  const instance = stored
    ? new SQL.Database(new Uint8Array(stored))
    : new SQL.Database()
  instance.run(SCHEMA)
  db = instance
  _seedIfEmpty()
  _schedulePersist()
}

export function initBank() {
  if (db) return Promise.resolve()
  if (!initPromise) initPromise = _init()
  return initPromise
}

function _schedulePersist() {
  if (persistTimer) return
  persistTimer = setTimeout(async () => {
    persistTimer = null
    if (!db) return
    try {
      const data = db.export()
      await idbSet(DB_KEY, data)
    } catch (e) {
      console.error('Failed to persist question bank:', e)
    }
  }, 250)
}

function _seedIfEmpty() {
  const r = db.exec('SELECT COUNT(*) FROM questions')
  const count = r[0]?.values?.[0]?.[0] ?? 0
  if (count > 0) return
  const stmt = db.prepare(
    'INSERT OR IGNORE INTO questions (question, answer, category, source) VALUES (?, ?, ?, ?)'
  )
  for (const q of SEED) {
    stmt.run([q.question, JSON.stringify(q.answer), q.category ?? 'Recall', 'seed'])
  }
  stmt.free()
}

// ── Internal query helpers ───────────────────────────────────
function _all(sql, params = []) {
  const stmt = db.prepare(sql)
  stmt.bind(params)
  const rows = []
  while (stmt.step()) rows.push(stmt.getAsObject())
  stmt.free()
  return rows
}

function _rowsToQuestions(rows) {
  return rows.map(r => ({
    id:       r.id,
    question: r.question,
    answer:   safeParseAnswers(r.answer),
    category: r.category,
  }))
}

function safeParseAnswers(raw) {
  try {
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed.map(a => String(a).toLowerCase())
  } catch {/* fall through */}
  return [String(raw).toLowerCase()]
}

function shuffle(arr) {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

// ── Public API ───────────────────────────────────────────────

export function countUnseen() {
  if (!db) return 0
  const r = db.exec('SELECT COUNT(*) FROM questions WHERE last_correct IS NULL')
  return r[0]?.values?.[0]?.[0] ?? 0
}

export function totalQuestions() {
  if (!db) return 0
  const r = db.exec('SELECT COUNT(*) FROM questions')
  return r[0]?.values?.[0]?.[0] ?? 0
}

// Maths = arithmetic plus numeric sequences. Day/month/letter patterns count as
// general knowledge.
const MATHS_WHERE = "(category = 'Arithmetic' OR (category = 'Pattern' AND question GLOB '*[0-9]*'))"
const POP_WHERE   = "category = 'Pop Culture'"
const GK_WHERE    = `NOT ${MATHS_WHERE} AND NOT ${POP_WHERE}`
const MATHS_SHARE = 0.25
// Pop culture is capped at this share of a session; it never fills gaps.
const POP_SHARE   = 0.1

function _countWhere(where) {
  const r = db.exec(`SELECT COUNT(*) FROM questions WHERE ${where}`)
  return r[0]?.values?.[0]?.[0] ?? 0
}

/**
 * Pick up to `count` rows matching `where`.
 *   15% from previously WRONG
 *    5% from previously CORRECT
 *   80% UNSEEN
 * Falls back gracefully when a pool is short.
 */
function _pick(where, count) {
  const wrongRows   = _all(`SELECT * FROM questions WHERE last_correct = 0 AND ${where}`)
  const correctRows = _all(`SELECT * FROM questions WHERE last_correct = 1 AND ${where}`)
  const unseenRows  = _all(`SELECT * FROM questions WHERE last_correct IS NULL AND ${where}`)

  let wrongSlots   = Math.min(wrongRows.length,   Math.round(count * 0.15))
  let correctSlots = Math.min(correctRows.length, Math.round(count * 0.05))
  let newSlots     = count - wrongSlots - correctSlots

  // If unseen pool is too small, overflow into correct/wrong pools.
  if (unseenRows.length < newSlots) {
    const deficit = newSlots - unseenRows.length
    newSlots = unseenRows.length
    const extraCorrect = Math.min(deficit, correctRows.length - correctSlots)
    correctSlots += extraCorrect
    const stillNeeded = deficit - extraCorrect
    if (stillNeeded > 0) {
      wrongSlots = Math.min(wrongRows.length, wrongSlots + stillNeeded)
    }
  }

  const wrongPick   = shuffle(wrongRows).slice(0, wrongSlots)
  const correctPick = shuffle(correctRows).slice(0, correctSlots)
  const unseenPick  = shuffle(unseenRows).slice(0, newSlots)

  return {
    rows:      [...wrongPick, ...correctPick, ...unseenPick],
    repeatIds: [...wrongPick, ...correctPick].map(r => r.id),
  }
}

/**
 * Pick `count` questions for a session: 25% maths, ~10% pop culture, the rest
 * general knowledge. Within each bucket, draws from wrong/correct/unseen pools
 * (see _pick). If maths or general knowledge is short, the other fills the gap.
 *
 * Returns { questions: Q[], repeatIds: Set<id> }.
 * repeatIds = ids drawn from the wrong/correct pools (used to compute the memory score).
 */
export function selectForSession(count) {
  const mathsCount = Math.round(count * MATHS_SHARE)
  let maths = _pick(MATHS_WHERE, mathsCount)
  const pop = _pick(POP_WHERE, Math.round(count * POP_SHARE))
  const gk  = _pick(GK_WHERE, count - maths.rows.length - pop.rows.length)
  if (maths.rows.length + pop.rows.length + gk.rows.length < count) {
    maths = _pick(MATHS_WHERE, count - pop.rows.length - gk.rows.length)
  }

  const repeatIds = new Set([...maths.repeatIds, ...pop.repeatIds, ...gk.repeatIds])
  const merged    = shuffle([...maths.rows, ...pop.rows, ...gk.rows])
  return { questions: _rowsToQuestions(merged), repeatIds }
}

/**
 * Record an answer. Returns the question's updated progress row
 * ({ question, answer, category, attempts, lastCorrect, lastSeen }) so the
 * caller can sync it to the user's account.
 */
export function recordAttempt(questionId, correct) {
  if (!db) return null
  db.run(
    `UPDATE questions
        SET attempts = attempts + 1,
            last_correct = ?,
            last_seen = datetime('now')
      WHERE id = ?`,
    [correct ? 1 : 0, questionId]
  )
  _schedulePersist()
  return _progressRows('id = ?', [questionId])[0] ?? null
}

function _progressRows(where, params = []) {
  return _all(`SELECT * FROM questions WHERE ${where}`, params).map(r => ({
    question:    r.question,
    answer:      safeParseAnswers(r.answer),
    category:    r.category,
    attempts:    r.attempts,
    lastCorrect: r.last_correct === 1,
    // SQLite's datetime('now') is UTC as 'YYYY-MM-DD HH:MM:SS'
    lastSeen:    r.last_seen ? r.last_seen.replace(' ', 'T') + 'Z' : null,
  }))
}

/** Every question answered on this device, as progress rows. */
export function localProgress() {
  if (!db) return []
  return _progressRows('last_correct IS NOT NULL')
}

/**
 * Make this device's bank match a user's saved progress: forget whatever was
 * answered here before, then mark the given rows as answered — adding any
 * questions (e.g. AI-generated on another device) the bank doesn't have yet.
 */
export function applyProgress(rows) {
  if (!db) return
  db.run('UPDATE questions SET attempts = 0, last_correct = NULL, last_seen = NULL')
  const insert = db.prepare(
    'INSERT OR IGNORE INTO questions (question, answer, category, source) VALUES (?, ?, ?, ?)'
  )
  const update = db.prepare(
    'UPDATE questions SET attempts = ?, last_correct = ?, last_seen = ? WHERE question = ?'
  )
  for (const r of rows) {
    insert.run([r.question, JSON.stringify(r.answer), r.category ?? 'Recall', 'llm'])
    update.run([r.attempts, r.lastCorrect ? 1 : 0, r.lastSeen, r.question])
  }
  insert.free()
  update.free()
  _schedulePersist()
}

/**
 * Make sure the bank has enough unseen general-knowledge questions to cover
 * their 75% share of `neededUnseen`. If not, call OpenAI to generate a fresh batch.
 *
 * Returns { ok: boolean, error?: string, generated?: number }.
 * `ok` is true even if no top-up was needed.
 */
export async function ensureUnseen(neededUnseen) {
  await initBank()
  // General knowledge drains 3x faster than maths, so top up on its share.
  const neededGk = Math.ceil(neededUnseen * (1 - MATHS_SHARE))
  const haveGk   = _countWhere(`last_correct IS NULL AND ${GK_WHERE}`)
  if (haveGk >= neededGk) return { ok: true, generated: 0 }

  // Batches come back ~75% general knowledge, so scale up to cover the gap.
  const want = Math.max(20, Math.ceil((neededGk - haveGk) / (1 - MATHS_SHARE)) + 10)
  const recent = _all('SELECT question FROM questions ORDER BY id DESC LIMIT 20')
    .map(r => r.question)

  const gen = await generateQuestions(want, recent)
  if (!gen.ok) return { ok: false, error: gen.error, generated: 0 }

  const stmt = db.prepare(
    'INSERT OR IGNORE INTO questions (question, answer, category, source) VALUES (?, ?, ?, ?)'
  )
  // Count by table size so UNIQUE conflicts (duplicates) aren't included.
  const before = totalQuestions()
  for (const q of gen.questions) {
    stmt.run([
      q.question,
      JSON.stringify(q.answer),
      q.category || 'Recall',
      'llm',
    ])
  }
  stmt.free()
  const actual = totalQuestions() - before
  _schedulePersist()
  return { ok: true, generated: actual }
}

/** Reset the entire bank — useful in tests / dev. Not wired to the UI. */
export async function resetBank() {
  await initBank()
  db.run('DROP TABLE IF EXISTS questions')
  db.run(SCHEMA)
  _seedIfEmpty()
  _schedulePersist()
}
