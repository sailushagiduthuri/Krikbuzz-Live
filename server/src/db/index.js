import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import pg from 'pg';
import { config } from '../config.js';
import { initSchema } from './schema.js';

const { Pool } = pg;

function convertPlaceholders(sql) {
  let idx = 0;
  return sql.replace(/\?/g, () => `$${++idx}`);
}

export async function createDatabase(options = {}) {
  const databaseUrl = options.databaseUrl ?? config.databaseUrl;
  const sqlitePath = options.sqlitePath ?? config.sqlitePath;
  const usePostgres =
    typeof databaseUrl === 'string' &&
    (databaseUrl.startsWith('postgres://') ||
      databaseUrl.startsWith('postgresql://'));

  let db;

  if (usePostgres) {
    const pool = new Pool({
      connectionString: databaseUrl,
      max: 15,
      idleTimeoutMillis: 30000,
      ssl:
        databaseUrl.includes('localhost') || databaseUrl.includes('127.0.0.1')
          ? false
          : { rejectUnauthorized: false },
    });
    // Test connection
    await pool.query('SELECT 1');

    db = {
      dialect: 'postgres',
      async query(sql, params = []) {
        const res = await pool.query(convertPlaceholders(sql), params);
        return res.rows;
      },
      async get(sql, params = []) {
        const res = await pool.query(convertPlaceholders(sql), params);
        return res.rows[0] || null;
      },
      async run(sql, params = []) {
        const res = await pool.query(convertPlaceholders(sql), params);
        return { changes: res.rowCount || 0 };
      },
      async exec(sql) {
        await pool.query(sql);
      },
      async transaction(fn) {
        const client = await pool.connect();
        const tx = {
          dialect: 'postgres',
          async query(sql, params = []) {
            const res = await client.query(convertPlaceholders(sql), params);
            return res.rows;
          },
          async get(sql, params = []) {
            const res = await client.query(convertPlaceholders(sql), params);
            return res.rows[0] || null;
          },
          async run(sql, params = []) {
            const res = await client.query(convertPlaceholders(sql), params);
            return { changes: res.rowCount || 0 };
          },
        };
        try {
          await client.query('BEGIN');
          const result = await fn(tx);
          await client.query('COMMIT');
          return result;
        } catch (err) {
          await client.query('ROLLBACK');
          throw err;
        } finally {
          client.release();
        }
      },
      async close() {
        await pool.end();
      },
    };
  } else {
    if (sqlitePath !== ':memory:') {
      fs.mkdirSync(path.dirname(sqlitePath), { recursive: true });
    }
    const sqlite = new DatabaseSync(sqlitePath);
    sqlite.exec('PRAGMA journal_mode = WAL;');
    sqlite.exec('PRAGMA foreign_keys = ON;');
    sqlite.exec('PRAGMA busy_timeout = 5000;');

    const normalizeRow = (row) => (row ? { ...row } : null);

    db = {
      dialect: 'sqlite',
      async query(sql, params = []) {
        const rows = sqlite.prepare(sql).all(...params);
        return rows.map((r) => ({ ...r }));
      },
      async get(sql, params = []) {
        const row = sqlite.prepare(sql).get(...params);
        return normalizeRow(row);
      },
      async run(sql, params = []) {
        const res = sqlite.prepare(sql).run(...params);
        return { changes: Number(res.changes || 0), lastInsertRowid: res.lastInsertRowid };
      },
      async exec(sql) {
        sqlite.exec(sql);
      },
      async transaction(fn) {
        sqlite.exec('BEGIN IMMEDIATE');
        try {
          const result = await fn(db);
          sqlite.exec('COMMIT');
          return result;
        } catch (err) {
          sqlite.exec('ROLLBACK');
          throw err;
        }
      },
      async close() {
        sqlite.close();
      },
    };
  }

  await initSchema(db);
  return db;
}

export function isUniqueConstraintError(err) {
  if (!err) return false;
  const msg = String(err.message || '');
  return (
    err.code === '23505' ||
    err.code === 'ERR_SQLITE_ERROR' && msg.includes('UNIQUE') ||
    msg.includes('UNIQUE constraint failed') ||
    msg.includes('duplicate key value')
  );
}
