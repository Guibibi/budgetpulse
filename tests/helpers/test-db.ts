import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import * as schema from '../../server/database/schema'

const MIGRATIONS = [
  '0000_shallow_ares.sql',
  '0001_lame_norman_osborn.sql',
  '0002_safe_stature.sql',
  '0003_nostalgic_micromax.sql',
  '0004_savings_backfill.sql',
  '0005_magenta_psylocke.sql',
  '0006_grouped_categories.sql',
  '0007_dizzy_doomsday.sql',
  '0008_slimy_boom_boom.sql',
  '0009_lunchmoney_cutover.sql',
]

export function createTestDb() {
  const sqlite = new Database(':memory:')
  sqlite.pragma('foreign_keys = ON')

  for (const migration of MIGRATIONS) {
    const sql = readFileSync(
      join(process.cwd(), 'server/database/migrations', migration),
      'utf8',
    )

    const statements = sql
      .split('--> statement-breakpoint')
      .map(statement => statement.trim())
      .filter(Boolean)

    for (const statement of statements) {
      sqlite.exec(statement)
    }
  }

  const db = drizzle(sqlite, { schema })
  return { sqlite, db }
}
