import type { DatabaseSync } from 'node:sqlite'

const mockReplies = [
  'Carton jam at conveyor roller',
  'Carton jam at conveyor roller',
  'Conveyor belt misalignment',
  'Carton jam at conveyor roller',
  'Worn motor bearing',
  'Carton jam at conveyor roller',
  'Conveyor belt misalignment',
  'Carton jam at conveyor roller',
  'Conveyor belt misalignment',
  'Carton jam at conveyor roller',
]

export function createDemoEngineerHistory(db: DatabaseSync) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS demo_engineer_confirmations (
      id INTEGER PRIMARY KEY,
      confirmed_cause TEXT NOT NULL
    )
  `)
}

export function seedDemoEngineerHistory(db: DatabaseSync) {
  createDemoEngineerHistory(db)
  return db.prepare(`
    INSERT OR IGNORE INTO demo_engineer_confirmations (id, confirmed_cause)
    VALUES ${mockReplies.map(() => '(?, ?)').join(', ')}
  `).run(...mockReplies.flatMap((cause, index) => [index + 1, cause])).changes
}
