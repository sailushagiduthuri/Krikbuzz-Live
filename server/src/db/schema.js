export async function initSchema(db) {
  const isPg = db.dialect === 'postgres';
  const boolTrue = isPg ? 'TRUE' : '1';
  const boolFalse = isPg ? 'FALSE' : '0';

  await db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'fan' CHECK (role IN ('fan', 'admin')),
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS matches (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      short_title TEXT NOT NULL,
      venue TEXT NOT NULL,
      format TEXT NOT NULL DEFAULT 'T6',
      overs_limit INTEGER NOT NULL DEFAULT 6,
      team_a_json TEXT NOT NULL,
      team_b_json TEXT NOT NULL,
      batting_first TEXT NOT NULL DEFAULT 'A',
      status TEXT NOT NULL DEFAULT 'live',
      cycle INTEGER NOT NULL DEFAULT 1,
      innings INTEGER NOT NULL DEFAULT 1,
      last_seq INTEGER NOT NULL DEFAULT 0,
      target INTEGER,
      winner TEXT,
      result_text TEXT,
      is_demo ${isPg ? 'BOOLEAN' : 'INTEGER'} NOT NULL DEFAULT ${boolFalse},
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS balls (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      seq INTEGER NOT NULL,
      cycle INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      over_number INTEGER NOT NULL,
      ball_in_over INTEGER NOT NULL,
      batter TEXT NOT NULL,
      non_striker TEXT NOT NULL,
      bowler TEXT NOT NULL,
      runs_off_bat INTEGER NOT NULL DEFAULT 0,
      extra_runs INTEGER NOT NULL DEFAULT 0,
      total_runs INTEGER NOT NULL DEFAULT 0,
      extra_type TEXT,
      is_legal ${isPg ? 'BOOLEAN' : 'INTEGER'} NOT NULL DEFAULT ${boolTrue},
      is_wicket ${isPg ? 'BOOLEAN' : 'INTEGER'} NOT NULL DEFAULT ${boolFalse},
      wicket_kind TEXT,
      dismissed_batter TEXT,
      fielder TEXT,
      label TEXT NOT NULL,
      scoreboard_json TEXT NOT NULL,
      commentary TEXT,
      commentary_provider TEXT,
      created_at TEXT NOT NULL,
      UNIQUE (match_id, seq)
    );

    CREATE INDEX IF NOT EXISTS idx_balls_match_seq ON balls(match_id, seq);
    CREATE INDEX IF NOT EXISTS idx_balls_match_cycle_innings ON balls(match_id, cycle, innings, seq);

    CREATE TABLE IF NOT EXISTS predictions (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL,
      cycle INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      over_number INTEGER NOT NULL,
      bucket TEXT NOT NULL CHECK (bucket IN ('0-5', '6-10', '11+')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'scored')),
      actual_runs INTEGER,
      actual_bucket TEXT,
      points INTEGER,
      created_at TEXT NOT NULL,
      scored_at TEXT,
      UNIQUE (match_id, user_id, cycle, innings, over_number)
    );

    CREATE INDEX IF NOT EXISTS idx_predictions_match_lookup ON predictions(match_id, cycle, innings, over_number);
    CREATE INDEX IF NOT EXISTS idx_predictions_leaderboard ON predictions(match_id, user_id, status);

    CREATE TABLE IF NOT EXISTS chat_messages (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      user_name TEXT NOT NULL,
      user_role TEXT NOT NULL DEFAULT 'fan',
      text TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_chat_match_created ON chat_messages(match_id, created_at);

    CREATE TABLE IF NOT EXISTS innings_summaries (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
      cycle INTEGER NOT NULL,
      innings INTEGER NOT NULL,
      batting_team TEXT NOT NULL,
      runs INTEGER NOT NULL,
      wickets INTEGER NOT NULL,
      overs TEXT NOT NULL,
      headline TEXT NOT NULL,
      highlights_json TEXT NOT NULL,
      provider TEXT NOT NULL,
      created_at TEXT NOT NULL,
      UNIQUE (match_id, cycle, innings)
    );
  `);
}
