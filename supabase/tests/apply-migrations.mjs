// Standalone migration applier. Boots embedded Postgres, applies shim + all migrations
// in order, and prints the FIRST real error instead of letting the test reporter swallow it.
// Used to diagnose the RLS suite when its before-hook fails with "undefined".
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import os from 'node:os'
import EmbeddedPostgres from 'embedded-postgres'
import pg from 'pg'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const migDir = path.join(root, 'supabase', 'migrations')
const shDir = path.join(root, 'supabase', 'tests')

const readSql = (f) => fs.readFileSync(f, 'utf8')

const ORDER = [
  path.join(shDir, 'shim.sql'),
  ...fs.readdirSync(migDir).filter(f => f.endsWith('.sql')).sort().map(f => path.join(migDir, f)),
  path.join(shDir, 'grants.sql'),
]

let pgServer
let pool

try {
  const dataDir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'testhub-apply-')), 'data')
  const port = 57200 + (process.pid % 500)
  pgServer = new EmbeddedPostgres({
    databaseDir: dataDir,
    port,
    user: 'postgres',
    password: 'postgres',
    authMethod: 'trust',
    persistent: false,
    onLog: () => {},
    onError: () => {},
  })
  await pgServer.initialise()
  await pgServer.start()

  const admin = new pg.Pool({ host: '127.0.0.1', port, database: 'postgres', user: 'postgres' })
  await admin.query('create database testhub_apply')
  await admin.end()

  pool = new pg.Pool({ host: '127.0.0.1', port, database: 'testhub_apply', user: 'postgres' })

  for (const file of ORDER) {
    process.stdout.write(`applying ${path.basename(file)} ... `)
    try {
      await pool.query({ text: readSql(file) })
      process.stdout.write('ok\n')
    } catch (err) {
      process.stdout.write('FAILED\n')
      console.error(`\n=== ${path.basename(file)} failed ===`)
      console.error('message:', err.message)
      console.error('code:', err.code)
      console.error('position:', err.position)
      if (err.statement) console.error('statement:', String(err.statement).slice(0, 400))
      process.exitCode = 1
      break
    }
  }

  if (!process.exitCode) {
    const t = await pool.query(
      "select table_name from information_schema.tables where table_schema='public' order by table_name")
    console.log('\npublic tables:', t.rows.map(r => r.table_name).join(', '))
  }
} finally {
  if (pool) await pool.end().catch(() => {})
  if (pgServer) await pgServer.stop().catch(() => {})
}
