import { useEffect, useState } from 'react'
import {
  getLocalDataSyncState, LOCAL_SYNC_EVENT, refreshLocalDataSyncState,
} from '@/lib/localSync'
import type { LocalDataSyncState } from '@/lib/localSync'

export function useLocalDataSync(userId?: string) {
  const [state, setState] = useState<LocalDataSyncState>(() => userId
    ? getLocalDataSyncState(userId)
    : { status: 'idle', pending: 0, message: '', lastSyncedAt: null })

  useEffect(() => {
    if (!userId) return
    const onChange = (event: Event) => {
      const detail = (event as CustomEvent<{ userId: string; state: LocalDataSyncState }>).detail
      if (detail.userId === userId) setState(detail.state)
    }
    window.addEventListener(LOCAL_SYNC_EVENT, onChange)
    void refreshLocalDataSyncState(userId)
    return () => window.removeEventListener(LOCAL_SYNC_EVENT, onChange)
  }, [userId])

  return state
}

export function localDataSyncLabel(state: LocalDataSyncState) {
  if (state.status === 'syncing') return `正在同步云端${state.pending ? ` · ${state.pending} 项待同步` : ''}`
  if (state.status === 'offline') return `已存本机 SQLite${state.pending ? ` · ${state.pending} 项待联网同步` : ''}`
  if (state.status === 'error') return `已存本机 SQLite · 云端将在重试后同步`
  if (state.status === 'local') return 'SQLite 本机存档'
  if (state.pending) return `已存本机 SQLite · ${state.pending} 项待同步`
  if (state.status === 'synced') return 'SQLite 本机存档 · 云端已同步'
  return 'SQLite 本机存档 · 自动同步云端'
}
