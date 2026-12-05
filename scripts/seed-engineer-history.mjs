import { mkdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { loadEnv } from 'vite'
import { seedDemoEngineerHistory } from '../server/demoEngineerHistory.ts'

const env = loadEnv(process.argv[2] ?? 'development', process.cwd(), 'FACTORYMIND_')
const databasePath = env.FACTORYMIND_DB_PATH || resolve('.factorymind', 'incidents.sqlite')
mkdirSync(dirname(databasePath), { recursive: true })
const database = new DatabaseSync(databasePath, { timeout: 5_000 })
try {
  const added = seedDemoEngineerHistory(database)
  const { total } = database.prepare('SELECT COUNT(*) AS total FROM demo_engineer_confirmations').get()
  console.log(`Mock engineer confirmations for M-01 overload: ${total} (${added} added).`)
} finally {
  database.close()
}
