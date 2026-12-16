import initSqlJs from 'sql.js'
import type { Database, SqlValue } from 'sql.js'
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url'
import { openDB } from 'idb'

export type LocalRecordKind = 'plan' | 'memo' | 'favorite'
export type LocalSyncOperation = 'upsert' | 'delete'

export interface LocalRecord<T = unknown> {
  id: string
  payload: T
  updatedAt: string
  revision: number
  deleted: boolean
}

export interface OutboxRecord extends LocalRecord {
  kind: LocalRecordKind
  operation: LocalSyncOperation
  lastError: string | null
}

const DATABASE_KEY = 'main'
const persistence = openDB('nemo-travel-sqlite-v1', 1, {
  upgrade(database) {
    if (!database.objectStoreNames.contains('files')) database.createObjectStore('files')
  },
})

let databasePromise: Promise<Database> | null = null
let operationQueue: Promise<unknown> = Promise.resolve()

async function openSqlite() {
  if (databasePromise) return databasePromise
  databasePromise = (async () => {
    const [SQL, saved] = await Promise.all([
      initSqlJs({ locateFile: (file) => file.endsWith('.wasm') ? wasmUrl : file }),
      persistence.then((database) => database.get('files', DATABASE_KEY)),
    ])
    const database = new SQL.Database(saved instanceof Uint8Array ? saved : undefined)
    database.run(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS local_records (
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        record_id TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        revision INTEGER NOT NULL DEFAULT 1,
        deleted INTEGER NOT NULL DEFAULT 0,
        PRIMARY KEY (user_id, kind, record_id)
      );
      CREATE INDEX IF NOT EXISTS local_records_user_kind
        ON local_records (user_id, kind, deleted, updated_at);
      CREATE TABLE IF NOT EXISTS sync_outbox (
        user_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        record_id TEXT NOT NULL,
        operation TEXT NOT NULL,
        payload TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        revision INTEGER NOT NULL,
        last_error TEXT,
        PRIMARY KEY (user_id, kind, record_id)
      );
      CREATE INDEX IF NOT EXISTS sync_outbox_user
        ON sync_outbox (user_id, updated_at);
      CREATE TABLE IF NOT EXISTS local_metadata (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );
    `)
    return database
  })().catch((error) => {
    databasePromise = null
    throw error
  })
  return databasePromise
}

function enqueue<T>(operation: (database: Database) => T | Promise<T>): Promise<T> {
  const result = operationQueue.then(async () => operation(await openSqlite()))
  operationQueue = result.catch(() => undefined)
  return result
}

async function persist(database: Database) {
  const bytes = database.export()
  const store = await persistence
  await store.put('files', bytes, DATABASE_KEY)
}

function rows<T>(database: Database, sql: string, params: SqlValue[] = []): T[] {
  const statement = database.prepare(sql)
  try {
    statement.bind(params)
    const result: T[] = []
    while (statement.step()) result.push(statement.getAsObject() as T)
    return result
  } finally {
    statement.free()
  }
}

interface RecordRow {
  record_id: string
  payload: string
  updated_at: string
  revision: number
  deleted: number
}

function fromRow(row: RecordRow): LocalRecord {
  return {
    id: row.record_id,
    payload: JSON.parse(row.payload) as unknown,
    updatedAt: row.updated_at,
    revision: Number(row.revision),
    deleted: Boolean(row.deleted),
  }
}

export function readLocalRecords<T>(userId: string, kind: LocalRecordKind): Promise<T[]> {
  return enqueue((database) => rows<RecordRow>(database,
    'SELECT * FROM local_records WHERE user_id = ? AND kind = ? AND deleted = 0 ORDER BY updated_at DESC',
    [userId, kind],
  ).map((row) => fromRow(row).payload as T))
}

function writeRecord(database: Database, userId: string, kind: LocalRecordKind, id: string, payload: unknown, operation: LocalSyncOperation) {
  const previous = rows<{ revision: number }>(database,
    'SELECT revision FROM local_records WHERE user_id = ? AND kind = ? AND record_id = ?',
    [userId, kind, id],
  )[0]
  const revision = previous ? Number(previous.revision) + 1 : 1
  const updatedAt = new Date().toISOString()
  const serialized = JSON.stringify(payload)
  database.run(
    `INSERT INTO local_records (user_id, kind, record_id, payload, updated_at, revision, deleted)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, kind, record_id) DO UPDATE SET
       payload = excluded.payload, updated_at = excluded.updated_at,
       revision = excluded.revision, deleted = excluded.deleted`,
    [userId, kind, id, serialized, updatedAt, revision, operation === 'delete' ? 1 : 0],
  )
  database.run(
    `INSERT INTO sync_outbox (user_id, kind, record_id, operation, payload, updated_at, revision, last_error)
     VALUES (?, ?, ?, ?, ?, ?, ?, NULL)
     ON CONFLICT(user_id, kind, record_id) DO UPDATE SET
       operation = excluded.operation, payload = excluded.payload,
       updated_at = excluded.updated_at, revision = excluded.revision, last_error = NULL`,
    [userId, kind, id, operation, serialized, updatedAt, revision],
  )
}

export function putLocalRecord(userId: string, kind: LocalRecordKind, id: string, payload: unknown): Promise<void> {
  return enqueue(async (database) => {
    database.run('BEGIN IMMEDIATE')
    try {
      writeRecord(database, userId, kind, id, payload, 'upsert')
      database.run('COMMIT')
    } catch (error) {
      database.run('ROLLBACK')
      throw error
    }
    await persist(database)
  })
}

export function deleteLocalRecord(userId: string, kind: LocalRecordKind, id: string): Promise<boolean> {
  return enqueue(async (database) => {
    const existing = rows<RecordRow>(database,
      'SELECT * FROM local_records WHERE user_id = ? AND kind = ? AND record_id = ? AND deleted = 0',
      [userId, kind, id],
    )[0]
    if (!existing) return false
    database.run('BEGIN IMMEDIATE')
    try {
      writeRecord(database, userId, kind, id, JSON.parse(existing.payload), 'delete')
      database.run('COMMIT')
    } catch (error) {
      database.run('ROLLBACK')
      throw error
    }
    await persist(database)
    return true
  })
}

export function importLegacyRecords(userId: string, kind: LocalRecordKind, records: Array<{ id: string }>): Promise<void> {
  return enqueue(async (database) => {
    const key = `legacy-import:${userId}:${kind}`
    if (rows(database, 'SELECT key FROM local_metadata WHERE key = ?', [key]).length) return
    database.run('BEGIN IMMEDIATE')
    try {
      for (const record of records) writeRecord(database, userId, kind, record.id, record, 'upsert')
      database.run('INSERT OR REPLACE INTO local_metadata (key, value) VALUES (?, ?)', [key, new Date().toISOString()])
      database.run('COMMIT')
    } catch (error) {
      database.run('ROLLBACK')
      throw error
    }
    await persist(database)
  })
}

export function getOutbox(userId: string): Promise<OutboxRecord[]> {
  return enqueue((database) => rows<RecordRow & { kind: LocalRecordKind; operation: LocalSyncOperation; last_error: string | null }>(database,
    'SELECT * FROM sync_outbox WHERE user_id = ? ORDER BY updated_at ASC', [userId],
  ).map((row) => ({ ...fromRow(row), kind: row.kind, operation: row.operation, lastError: row.last_error })))
}

export function acknowledgeOutbox(userId: string, item: OutboxRecord): Promise<void> {
  return enqueue(async (database) => {
    database.run('BEGIN IMMEDIATE')
    try {
      database.run(
        'DELETE FROM sync_outbox WHERE user_id = ? AND kind = ? AND record_id = ? AND revision = ?',
        [userId, item.kind, item.id, item.revision],
      )
      if (item.operation === 'delete') {
        database.run(
          'DELETE FROM local_records WHERE user_id = ? AND kind = ? AND record_id = ? AND revision = ?',
          [userId, item.kind, item.id, item.revision],
        )
      }
      database.run('COMMIT')
    } catch (error) {
      database.run('ROLLBACK')
      throw error
    }
    await persist(database)
  })
}

export function markOutboxError(userId: string, item: OutboxRecord, message: string): Promise<void> {
  return enqueue(async (database) => {
    database.run(
      `UPDATE sync_outbox SET last_error = ?
       WHERE user_id = ? AND kind = ? AND record_id = ? AND revision = ?`,
      [message.slice(0, 500), userId, item.kind, item.id, item.revision],
    )
    await persist(database)
  })
}

export function mergeCloudRecords<T extends { id: string }>(userId: string, kind: LocalRecordKind, cloudRecords: T[]): Promise<void> {
  return enqueue(async (database) => {
    const pending = new Set(rows<{ record_id: string }>(database,
      'SELECT record_id FROM sync_outbox WHERE user_id = ? AND kind = ?', [userId, kind],
    ).map((row) => row.record_id))
    const cloudIds = new Set(cloudRecords.map((record) => record.id))
    database.run('BEGIN IMMEDIATE')
    try {
      for (const record of cloudRecords) {
        if (pending.has(record.id)) continue
        const updatedAt = 'updated_at' in record && typeof record.updated_at === 'string'
          ? record.updated_at
          : 'updatedAt' in record && typeof record.updatedAt === 'string'
            ? record.updatedAt
            : new Date().toISOString()
        database.run(
          `INSERT INTO local_records (user_id, kind, record_id, payload, updated_at, revision, deleted)
           VALUES (?, ?, ?, ?, ?, 1, 0)
           ON CONFLICT(user_id, kind, record_id) DO UPDATE SET
             payload = excluded.payload, updated_at = excluded.updated_at, deleted = 0`,
          [userId, kind, record.id, JSON.stringify(record), updatedAt],
        )
      }
      const local = rows<{ record_id: string }>(database,
        'SELECT record_id FROM local_records WHERE user_id = ? AND kind = ? AND deleted = 0', [userId, kind],
      )
      for (const row of local) {
        if (!pending.has(row.record_id) && !cloudIds.has(row.record_id)) {
          database.run('DELETE FROM local_records WHERE user_id = ? AND kind = ? AND record_id = ?', [userId, kind, row.record_id])
        }
      }
      database.run('COMMIT')
    } catch (error) {
      database.run('ROLLBACK')
      throw error
    }
    await persist(database)
  })
}

export function countPendingRecords(userId: string): Promise<number> {
  return enqueue((database) => rows<{ count: number }>(database,
    'SELECT COUNT(*) AS count FROM sync_outbox WHERE user_id = ?', [userId],
  )[0]?.count ?? 0)
}

export async function getLocalDataSnapshot(userId: string) {
  const [plans, memos, favorites, outbox] = await Promise.all([
    readLocalRecords<unknown>(userId, 'plan'),
    readLocalRecords<unknown>(userId, 'memo'),
    readLocalRecords<unknown>(userId, 'favorite'),
    getOutbox(userId),
  ])
  const sqliteVersion = await enqueue((database) => rows<{ version: string }>(database, 'SELECT sqlite_version() AS version')[0]?.version ?? '')
  return {
    sqliteVersion,
    counts: { plans: plans.length, memos: memos.length, favorites: favorites.length, pending: outbox.length },
    outbox: outbox.map((item) => ({ kind: item.kind, id: item.id, operation: item.operation, revision: item.revision, lastError: item.lastError })),
  }
}
