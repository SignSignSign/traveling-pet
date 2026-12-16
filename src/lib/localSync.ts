import { supabase } from '@/lib/supabase'
import {
  acknowledgeOutbox, countPendingRecords, getOutbox, markOutboxError, mergeCloudRecords,
} from '@/lib/localDatabase'
import type { LocalRecordKind, OutboxRecord } from '@/lib/localDatabase'
import type { TravelPlan } from '@/lib/travelPlans'
import type { CalendarMemo } from '@/lib/calendarAgenda'
import type { FavoriteLandmark } from '@/lib/favorites'

export const LOCAL_SYNC_EVENT = 'nemo-local-sync-change'

export interface LocalDataSyncState {
  status: 'idle' | 'syncing' | 'synced' | 'offline' | 'error' | 'local'
  pending: number
  message: string
  lastSyncedAt: string | null
}

interface CloudHandlers {
  push: (userId: string, item: OutboxRecord) => Promise<void>
  pull: (userId: string) => Promise<[TravelPlan[], CalendarMemo[], FavoriteLandmark[]]>
}

const states = new Map<string, LocalDataSyncState>()
const running = new Map<string, Promise<void>>()
const rerunRequested = new Set<string>()
const knownUsers = new Set<string>()
let cloudHandlers: Promise<CloudHandlers> | null = null

const initialState = (): LocalDataSyncState => ({
  status: supabase ? (navigator.onLine ? 'idle' : 'offline') : 'local',
  pending: 0,
  message: '',
  lastSyncedAt: null,
})

function dispatch(userId: string) {
  const state = states.get(userId) ?? initialState()
  window.dispatchEvent(new CustomEvent(LOCAL_SYNC_EVENT, { detail: { userId, state } }))
}

async function publish(userId: string, status: LocalDataSyncState['status'], message = '') {
  const previous = states.get(userId) ?? initialState()
  states.set(userId, { ...previous, status, message })
  dispatch(userId)
  const pending = await countPendingRecords(userId)
  const current = states.get(userId) ?? previous
  states.set(userId, { ...current, pending })
  dispatch(userId)
}

export function getLocalDataSyncState(userId: string) {
  return states.get(userId) ?? initialState()
}

export async function refreshLocalDataSyncState(userId: string) {
  knownUsers.add(userId)
  const current = getLocalDataSyncState(userId)
  await publish(userId, current.status, current.message)
}

function errorMessage(reason: unknown) {
  if (reason instanceof Error) return reason.message
  if (reason && typeof reason === 'object' && 'message' in reason && typeof reason.message === 'string') return reason.message
  return '云端同步暂时失败'
}

function loadCloudHandlers() {
  if (!cloudHandlers) {
    cloudHandlers = Promise.all([
      import('@/lib/travelPlans'),
      import('@/lib/calendarAgenda'),
      import('@/lib/favorites'),
    ]).then(([plans, calendar, favorites]) => ({
      push: async (userId: string, item: OutboxRecord) => {
        if (item.kind === 'plan') {
          if (item.operation === 'delete') await plans.deleteCloudTravelPlan(userId, item.id)
          else await plans.pushCloudTravelPlan(userId, item.payload as TravelPlan)
        } else if (item.kind === 'memo') {
          if (item.operation === 'delete') await calendar.deleteCloudCalendarMemo(userId, item.id)
          else await calendar.pushCloudCalendarMemo(userId, item.payload as CalendarMemo)
        } else if (item.operation === 'delete') await favorites.deleteCloudFavorite(userId, item.id)
        else await favorites.pushCloudFavorite(userId, item.payload as FavoriteLandmark)
      },
      pull: async (userId: string) => Promise.all([
        plans.fetchCloudTravelPlans(userId),
        calendar.fetchCloudCalendarMemos(userId),
        favorites.fetchCloudFavorites(userId),
      ]) as Promise<[TravelPlan[], CalendarMemo[], FavoriteLandmark[]]>,
    }))
  }
  return cloudHandlers
}

async function performSync(userId: string) {
  if (!supabase) {
    await publish(userId, 'local')
    return
  }
  if (!navigator.onLine) {
    await publish(userId, 'offline')
    return
  }
  await publish(userId, 'syncing')
  const handlers = await loadCloudHandlers()
  const outbox = await getOutbox(userId)
  for (const item of outbox) {
    try {
      await handlers.push(userId, item)
      await acknowledgeOutbox(userId, item)
    } catch (reason) {
      const message = errorMessage(reason)
      await markOutboxError(userId, item, message).catch(() => undefined)
      throw reason
    }
  }
  const [plans, memos, favorites] = await handlers.pull(userId)
  const kinds: Array<[LocalRecordKind, Array<{ id: string }>]> = [
    ['plan', plans],
    ['memo', memos],
    ['favorite', favorites],
  ]
  for (const [kind, records] of kinds) await mergeCloudRecords(userId, kind, records)
  const previous = getLocalDataSyncState(userId)
  states.set(userId, { ...previous, lastSyncedAt: new Date().toISOString() })
  await publish(userId, 'synced')
}

export function syncLocalData(userId: string): Promise<void> {
  knownUsers.add(userId)
  const current = running.get(userId)
  if (current) {
    rerunRequested.add(userId)
    return current
  }
  const request = (async () => {
    do {
      rerunRequested.delete(userId)
      try {
        await performSync(userId)
      } catch (reason) {
        const status = navigator.onLine ? 'error' : 'offline'
        await publish(userId, status, errorMessage(reason))
        rerunRequested.delete(userId)
        break
      }
    } while (rerunRequested.has(userId))
  })().finally(() => { running.delete(userId) })
  running.set(userId, request)
  return request
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    for (const userId of knownUsers) void syncLocalData(userId)
  })
  window.addEventListener('offline', () => {
    for (const userId of knownUsers) void publish(userId, 'offline')
  })
}
