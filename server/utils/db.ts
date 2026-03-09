import Database from 'better-sqlite3'
import { drizzle } from 'drizzle-orm/better-sqlite3'
import { migrate } from 'drizzle-orm/better-sqlite3/migrator'
import { mkdirSync } from 'fs'
import { dirname, join } from 'path'
import * as schema from '../database/schema'

let _db: ReturnType<typeof drizzle<typeof schema>> | null = null

export function useDB() {
  if (_db) return _db

  const config = useRuntimeConfig()
  const dbPath = config.databasePath || './data/budget.db'

  // Ensure the directory exists
  const dir = dirname(dbPath)
  if (dir && dir !== '.') {
    mkdirSync(dir, { recursive: true })
  }

  const sqlite = new Database(dbPath)
  sqlite.pragma('journal_mode = WAL')
  sqlite.pragma('foreign_keys = ON')

  _db = drizzle(sqlite, { schema })

  // Run migrations on startup
  const migrationsFolder = join(process.cwd(), 'server/database/migrations')
  migrate(_db, { migrationsFolder })

  return _db
}
