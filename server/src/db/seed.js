import crypto from 'node:crypto';
import { config } from '../config.js';
import { hashPassword } from '../auth.js';
import { DEMO_TEAMS, SECONDARY_TEAMS } from '../cricket/teams.js';

export async function seedDatabase(db) {
  const now = new Date().toISOString();

  // Seed admin account (idempotent)
  const existingAdmin = await db.get('SELECT id FROM users WHERE email = ?', [
    config.adminEmail,
  ]);
  if (!existingAdmin) {
    await db.run(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        `usr-admin-${crypto.randomBytes(4).toString('hex')}`,
        config.adminEmail,
        hashPassword(config.adminPassword),
        config.adminName,
        'admin',
        now,
      ]
    );
  }

  // Seed demo fan account (idempotent)
  const existingFan = await db.get('SELECT id FROM users WHERE email = ?', [
    config.demoFanEmail,
  ]);
  if (!existingFan) {
    await db.run(
      'INSERT INTO users (id, email, password_hash, name, role, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [
        `usr-fan-${crypto.randomBytes(4).toString('hex')}`,
        config.demoFanEmail,
        hashPassword(config.demoFanPassword),
        config.demoFanName,
        'fan',
        now,
      ]
    );
  }

  // Seed always-live `demo` match (idempotent)
  const existingDemo = await db.get('SELECT id FROM matches WHERE id = ?', ['demo']);
  if (!existingDemo) {
    await db.run(
      `INSERT INTO matches (
        id, title, short_title, venue, format, overs_limit,
        team_a_json, team_b_json, batting_first, status, cycle, innings,
        last_seq, target, winner, result_text, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'demo',
        'Mumbai Mavericks vs Bengaluru Blazers',
        'MUM vs BLR',
        'Wankhede Stadium, Mumbai',
        `T${config.demoMatchOvers}`,
        config.demoMatchOvers,
        JSON.stringify(DEMO_TEAMS.A),
        JSON.stringify(DEMO_TEAMS.B),
        'A',
        'live',
        1,
        1,
        0,
        null,
        null,
        null,
        db.dialect === 'postgres' ? true : 1,
        now,
        now,
      ]
    );
  }

  // Seed secondary match (admin-driven / manual simulate showcase)
  const existingSecondary = await db.get('SELECT id FROM matches WHERE id = ?', [
    'che-kol',
  ]);
  if (!existingSecondary) {
    await db.run(
      `INSERT INTO matches (
        id, title, short_title, venue, format, overs_limit,
        team_a_json, team_b_json, batting_first, status, cycle, innings,
        last_seq, target, winner, result_text, is_demo, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        'che-kol',
        'Chennai Kings vs Kolkata Knights',
        'CHE vs KOL',
        'M. A. Chidambaram Stadium, Chennai',
        'T6',
        6,
        JSON.stringify(SECONDARY_TEAMS.A),
        JSON.stringify(SECONDARY_TEAMS.B),
        'A',
        'live',
        1,
        1,
        0,
        null,
        null,
        null,
        db.dialect === 'postgres' ? false : 0,
        now,
        now,
      ]
    );
  }
}
