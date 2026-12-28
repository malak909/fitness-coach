// SQLite storage. Uses node:sqlite, built into Node 22 — no npm packages.

import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const DB_PATH = process.env.COACH_DB || join(here, 'data', 'coach.db');

mkdirSync(dirname(DB_PATH), { recursive: true });

export const db = new DatabaseSync(DB_PATH);

db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS block (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  label         TEXT    NOT NULL,
  start_date    TEXT    NOT NULL,
  weeks         INTEGER NOT NULL DEFAULT 8,
  start_weight  REAL,
  start_waist   REAL,
  active        INTEGER NOT NULL DEFAULT 1,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS session_log (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  block_id     INTEGER NOT NULL REFERENCES block(id) ON DELETE CASCADE,
  date         TEXT    NOT NULL,
  week         INTEGER NOT NULL,
  session_key  TEXT    NOT NULL,
  status       TEXT    NOT NULL DEFAULT 'in_progress',
  notes        TEXT,
  created_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  ended_at     TEXT,
  UNIQUE (block_id, date, session_key)
);

CREATE TABLE IF NOT EXISTS set_log (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  session_log_id  INTEGER NOT NULL REFERENCES session_log(id) ON DELETE CASCADE,
  exercise_key    TEXT    NOT NULL,
  set_index       INTEGER NOT NULL,
  weight          REAL,
  reps            INTEGER,
  rpe             REAL,
  pain_back       INTEGER DEFAULT 0,
  pain_hip        INTEGER DEFAULT 0,
  pain_shoulder   INTEGER DEFAULT 0,
  form_clean      INTEGER DEFAULT 1,
  -- working | warmup. Warm-ups are recorded but must never reach the
  -- progression rules: a light set of 5 reads as "missed the bottom of the
  -- range" and would drop next week's weight for no reason.
  kind            TEXT    NOT NULL DEFAULT 'working',
  notes           TEXT,
  created_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_set_session ON set_log(session_log_id);
CREATE INDEX IF NOT EXISTS idx_set_exercise ON set_log(exercise_key);

CREATE TABLE IF NOT EXISTS cardio_log (
  id                  INTEGER PRIMARY KEY AUTOINCREMENT,
  block_id            INTEGER NOT NULL REFERENCES block(id) ON DELETE CASCADE,
  date                TEXT    NOT NULL,
  week                INTEGER NOT NULL,
  type                TEXT    NOT NULL,
  detail              TEXT,
  distance_m          REAL,
  duration_sec        INTEGER,
  avg_hr              INTEGER,
  next_morning_pain   INTEGER,
  completed           INTEGER NOT NULL DEFAULT 1,
  notes               TEXT,
  created_at          TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_cardio_block_date ON cardio_log(block_id, date);

CREATE TABLE IF NOT EXISTS checkin (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  block_id      INTEGER NOT NULL REFERENCES block(id) ON DELETE CASCADE,
  date          TEXT    NOT NULL,
  week          INTEGER NOT NULL,
  bodyweight    REAL,
  waist         REAL,
  sleep_hours   REAL,
  energy        INTEGER,
  mobility_done INTEGER DEFAULT 0,
  pain_back     INTEGER,
  pain_hip      INTEGER,
  pain_shoulder INTEGER,
  notes         TEXT,
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (block_id, date)
);

CREATE TABLE IF NOT EXISTS test_result (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  block_id   INTEGER NOT NULL REFERENCES block(id) ON DELETE CASCADE,
  week       INTEGER NOT NULL,
  test_key   TEXT    NOT NULL,
  value      REAL,
  raw        TEXT,
  notes      TEXT,
  created_at TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (block_id, week, test_key)
);

CREATE TABLE IF NOT EXISTS exercise_state (
  block_id       INTEGER NOT NULL REFERENCES block(id) ON DELETE CASCADE,
  exercise_key   TEXT    NOT NULL,
  working_weight REAL,
  week1_weight   REAL,
  last_decision  TEXT,
  last_reason    TEXT,
  swapped_to     TEXT,
  updated_at     TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (block_id, exercise_key)
);

-- Changes you made to a session: a lift swapped out, one added, one dropped.
-- Kept as a list of changes rather than a rewritten plan, so the block in
-- core/plan.mjs stays the program and every change can be undone.
CREATE TABLE IF NOT EXISTS session_custom (
  id           INTEGER PRIMARY KEY AUTOINCREMENT,
  block_id     INTEGER NOT NULL REFERENCES block(id) ON DELETE CASCADE,
  session_key  TEXT    NOT NULL,
  -- The day it applies to. A swap is "the rack was busy today", not a change
  -- to the program: tomorrow the plan's lift is back.
  date         TEXT    NOT NULL DEFAULT '',
  kind         TEXT    NOT NULL,              -- add | swap | remove | later | other
  exercise_key TEXT    NOT NULL,
  replaces     TEXT,                          -- the plan lift a swap stands in for
  created_at   TEXT    NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS run_state (
  block_id     INTEGER NOT NULL REFERENCES block(id) ON DELETE CASCADE,
  run_week     INTEGER NOT NULL DEFAULT 1,
  repeats      INTEGER NOT NULL DEFAULT 0,
  updated_at   TEXT    NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (block_id)
);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
`);

// CREATE TABLE IF NOT EXISTS leaves an existing table alone, so a database made
// before a column existed needs it added. Harmless to run every start: SQLite
// refuses a duplicate column and there is nothing to do about that but carry on.
for (const [table, column, decl] of [
  ['session_custom', 'date', `TEXT NOT NULL DEFAULT ''`],
  // "Something else" on a card: the name that was typed in.
  ['session_custom', 'name', `TEXT`],
  ['set_log', 'kind', `TEXT NOT NULL DEFAULT 'working'`],
  // Full, Fast, Extended logs two rep counts per set: the first exercise and
  // the same-weight drop move. Block-mode rows simply leave it NULL.
  ['set_log', 'reps_b', `INTEGER`],
  // Cardio logged by hand (1.18): which rows those are, how it felt, and
  // the workout it followed.
  ['cardio_log', 'free', `INTEGER NOT NULL DEFAULT 0`],
  ['cardio_log', 'feel', `TEXT`],
  ['cardio_log', 'after_key', `TEXT`],
]) {
  const has = db.prepare(`PRAGMA table_info(${table})`).all().some((c) => c.name === column);
  if (!has) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${decl}`);
}

// ---------- helpers ----------

export const q = {
  activeBlock: db.prepare(`SELECT * FROM block WHERE active = 1 ORDER BY id DESC LIMIT 1`),
  blockById: db.prepare(`SELECT * FROM block WHERE id = ?`),
  allBlocks: db.prepare(`SELECT * FROM block ORDER BY id DESC`),
  deactivateBlocks: db.prepare(`UPDATE block SET active = 0`),
  insertBlock: db.prepare(
    `INSERT INTO block (label, start_date, weeks, start_weight, start_waist) VALUES (?, ?, ?, ?, ?)`,
  ),
  // A block that started itself has no starting numbers; the first weigh-in
  // inside it supplies them. COALESCE keeps any that were already set.
  fillStartNumbers: db.prepare(
    `UPDATE block SET start_weight = COALESCE(start_weight, ?), start_waist = COALESCE(start_waist, ?) WHERE id = ?`,
  ),

  sessionOn: db.prepare(
    `SELECT * FROM session_log WHERE block_id = ? AND date = ? AND session_key = ?`,
  ),
  sessionsInBlock: db.prepare(`SELECT * FROM session_log WHERE block_id = ? ORDER BY date, id`),
  sessionsInWeek: db.prepare(
    `SELECT * FROM session_log WHERE block_id = ? AND week = ? ORDER BY date, id`,
  ),
  insertSession: db.prepare(
    `INSERT INTO session_log (block_id, date, week, session_key, status) VALUES (?, ?, ?, ?, ?)`,
  ),
  endSession: db.prepare(
    `UPDATE session_log SET status = ?, notes = ?, ended_at = datetime('now') WHERE id = ?`,
  ),

  setsFor: db.prepare(`SELECT * FROM set_log WHERE session_log_id = ? ORDER BY id`),
  setsForExercise: db.prepare(
    `SELECT sl.*, s.date, s.week FROM set_log sl
     JOIN session_log s ON s.id = sl.session_log_id
     WHERE s.block_id = ? AND sl.exercise_key = ?
     ORDER BY s.date, sl.id`,
  ),
  insertSet: db.prepare(
    `INSERT INTO set_log
       (session_log_id, exercise_key, set_index, weight, reps, rpe,
        pain_back, pain_hip, pain_shoulder, form_clean, kind, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ),
  // Same as insertSet plus the drop-move rep count (Full, Fast, Extended).
  insertSetB: db.prepare(
    `INSERT INTO set_log
       (session_log_id, exercise_key, set_index, weight, reps, reps_b, rpe,
        pain_back, pain_hip, pain_shoulder, form_clean, kind, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ),
  // A new block takes the other programs' rows with it; see POST /api/block.
  // The prefixes are the ones in core/programs.mjs. GLOB, not LIKE: an
  // underscore is a wildcard in LIKE.
  moveOtherSessions: db.prepare(
    `UPDATE session_log SET block_id = ? WHERE block_id = ?
       AND (session_key GLOB 'ffe_w*' OR session_key GLOB 'grind_*' OR session_key GLOB 'shred_*')`,
  ),
  moveOtherStates: db.prepare(
    `UPDATE exercise_state SET block_id = ? WHERE block_id = ?
       AND (exercise_key GLOB 'ffe_w*' OR exercise_key GLOB 'lift_*' OR exercise_key GLOB 'lifto_*')`,
  ),
  // Today's "change exercise" changes in those programs go with them.
  moveOtherCustom: db.prepare(
    `UPDATE session_custom SET block_id = ? WHERE block_id = ?
       AND (session_key GLOB 'ffe_w*' OR session_key GLOB 'grind_*' OR session_key GLOB 'shred_*')`,
  ),
  copyCheckin: db.prepare(
    `INSERT INTO checkin
       (block_id, date, week, bodyweight, waist, sleep_hours, energy, mobility_done,
        pain_back, pain_hip, pain_shoulder, notes, created_at)
     SELECT ?, date, ?, bodyweight, waist, sleep_hours, energy, mobility_done,
            pain_back, pain_hip, pain_shoulder, notes, created_at
     FROM checkin WHERE id = ?`,
  ),
  updateSetB: db.prepare(`UPDATE set_log SET weight = ?, reps = ?, reps_b = ? WHERE id = ?`),
  deleteSet: db.prepare(`DELETE FROM set_log WHERE id = ?`),
  setById: db.prepare(`SELECT * FROM set_log WHERE id = ?`),
  renumberSet: db.prepare(`UPDATE set_log SET set_index = ? WHERE id = ?`),

  insertCardio: db.prepare(
    `INSERT INTO cardio_log
       (block_id, date, week, type, detail, distance_m, duration_sec, avg_hr,
        next_morning_pain, completed, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ),
  // Cardio logged by hand, in any program (core/cardio.mjs). It is history,
  // so it is read across every block, not only the active one.
  insertFreeCardio: db.prepare(
    `INSERT INTO cardio_log
       (block_id, date, week, type, detail, distance_m, duration_sec, completed, notes, free, feel, after_key)
     VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, 1, ?, ?)`,
  ),
  cardioById: db.prepare(`SELECT * FROM cardio_log WHERE id = ?`),
  updateCardioMinutes: db.prepare(`UPDATE cardio_log SET duration_sec = ? WHERE id = ?`),
  deleteCardio: db.prepare(`DELETE FROM cardio_log WHERE id = ?`),
  cardioInBlock: db.prepare(
    `SELECT *, after_key AS "after" FROM cardio_log WHERE block_id = ? OR free = 1 ORDER BY date, id`,
  ),
  cardioInWeek: db.prepare(
    `SELECT * FROM cardio_log WHERE block_id = ? AND week = ? ORDER BY date, id`,
  ),
  setNextMorningPain: db.prepare(`UPDATE cardio_log SET next_morning_pain = ? WHERE id = ?`),

  upsertCheckin: db.prepare(
    `INSERT INTO checkin
       (block_id, date, week, bodyweight, waist, sleep_hours, energy, mobility_done,
        pain_back, pain_hip, pain_shoulder, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(block_id, date) DO UPDATE SET
       bodyweight = excluded.bodyweight, waist = excluded.waist,
       sleep_hours = excluded.sleep_hours, energy = excluded.energy,
       mobility_done = excluded.mobility_done, pain_back = excluded.pain_back,
       pain_hip = excluded.pain_hip, pain_shoulder = excluded.pain_shoulder,
       notes = excluded.notes`,
  ),
  checkinsInBlock: db.prepare(`SELECT * FROM checkin WHERE block_id = ? ORDER BY date`),
  checkinsInWeek: db.prepare(`SELECT * FROM checkin WHERE block_id = ? AND week = ? ORDER BY date`),
  checkinOn: db.prepare(`SELECT * FROM checkin WHERE block_id = ? AND date = ?`),

  upsertTest: db.prepare(
    `INSERT INTO test_result (block_id, week, test_key, value, raw, notes)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(block_id, week, test_key) DO UPDATE SET
       value = excluded.value, raw = excluded.raw, notes = excluded.notes`,
  ),
  testsInBlock: db.prepare(`SELECT * FROM test_result WHERE block_id = ? ORDER BY week, test_key`),

  customInBlock: db.prepare(`SELECT * FROM session_custom WHERE block_id = ? ORDER BY id`),
  addCustom: db.prepare(
    `INSERT INTO session_custom (block_id, session_key, date, kind, exercise_key, replaces)
     VALUES (?, ?, ?, ?, ?, ?)`,
  ),
  addCustomNamed: db.prepare(
    `INSERT INTO session_custom (block_id, session_key, date, kind, exercise_key, replaces, name)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ),
  dropCustom: db.prepare(`DELETE FROM session_custom WHERE block_id = ? AND id = ?`),
  // "Do it later" is addressed by the plan lift the card started as.
  dropCustomKind: db.prepare(
    `DELETE FROM session_custom WHERE block_id = ? AND date = ? AND session_key = ? AND kind = ? AND exercise_key = ?`,
  ),
  // Undoing a swap means removing the row that made it, not adding another.
  dropCustomFor: db.prepare(
    `DELETE FROM session_custom WHERE block_id = ? AND date = ? AND exercise_key = ? AND kind != 'later'`,
  ),

  stateFor: db.prepare(`SELECT * FROM exercise_state WHERE block_id = ? AND exercise_key = ?`),
  statesInBlock: db.prepare(`SELECT * FROM exercise_state WHERE block_id = ?`),
  upsertState: db.prepare(
    `INSERT INTO exercise_state
       (block_id, exercise_key, working_weight, week1_weight, last_decision, last_reason, swapped_to, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now'))
     ON CONFLICT(block_id, exercise_key) DO UPDATE SET
       working_weight = excluded.working_weight,
       -- Week 1 is calibration: keep overwriting until the week ends, so the
       -- baseline is the weight actually settled on, not the first one tried.
       -- Weeks 2+ pass NULL here, which preserves it.
       week1_weight   = COALESCE(excluded.week1_weight, exercise_state.week1_weight),
       last_decision  = excluded.last_decision,
       last_reason    = excluded.last_reason,
       swapped_to     = COALESCE(excluded.swapped_to, exercise_state.swapped_to),
       updated_at     = datetime('now')`,
  ),

  runState: db.prepare(`SELECT * FROM run_state WHERE block_id = ?`),
  upsertRunState: db.prepare(
    `INSERT INTO run_state (block_id, run_week, repeats, updated_at)
     VALUES (?, ?, ?, datetime('now'))
     ON CONFLICT(block_id) DO UPDATE SET
       run_week = excluded.run_week, repeats = excluded.repeats, updated_at = datetime('now')`,
  ),

  getSetting: db.prepare(`SELECT value FROM settings WHERE key = ?`),
  setSetting: db.prepare(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  ),
};

export function setting(key, fallback = null) {
  const row = q.getSetting.get(key);
  return row ? row.value : fallback;
}

export function putSetting(key, value) {
  q.setSetting.run(key, String(value));
}

/** Ensure a session row exists for the date, return it. */
export function openSession(blockId, date, week, sessionKey) {
  const existing = q.sessionOn.get(blockId, date, sessionKey);
  if (existing) return existing;
  q.insertSession.run(blockId, date, week, sessionKey, 'in_progress');
  return q.sessionOn.get(blockId, date, sessionKey);
}
