import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { Session, User } from '@supabase/supabase-js'
import { accountNameKey, accountNameToEmail, normalizeAccountName } from '@/lib/accountName'
import { isSupabaseConfigured, supabase } from '@/lib/supabase'
import { loadStoredSettings, normalizeWorldSettings } from '@/lib/settings'
import type { AvatarId, MapId, WorldSettings } from '@/game/types'
import { normalizeCalendarMarks } from '@/lib/calendar'
import type { CalendarMark, CalendarMarkMap } from '@/lib/calendar'

export interface AppUser {
  id: string
  name: string
}

export interface AppProfile {
  id: string
  nickname: string
  selected_avatar: AvatarId
  default_city: MapId
  created_at?: string
}

type AuthStatus = 'loading' | 'authenticated' | 'anonymous'
type CloudStatus = 'local' | 'syncing' | 'synced' | 'error'
type SettingsUpdater = WorldSettings | ((current: WorldSettings) => WorldSettings)

interface AppState {
  user: AppUser | null
  profile: AppProfile | null
  worldSettings: WorldSettings
  calendarMarks: CalendarMarkMap
  authStatus: AuthStatus
  cloudStatus: CloudStatus
  initialize: () => Promise<void>
  signIn: (name: string, password: string) => Promise<void>
  signUp: (name: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  updateProfile: (changes: { nickname: string; selected_avatar: AvatarId; default_city: MapId }) => Promise<void>
  setWorldSettings: (updater: SettingsUpdater) => void
  saveCalendarMark: (mark: CalendarMark) => void
  deleteCalendarMark: (date: string) => void
}

const toAppUser = (user: User): AppUser => {
  const metadata = user.user_metadata as { account_name?: unknown; nickname?: unknown }
  const metadataName = typeof metadata.account_name === 'string' ? metadata.account_name : metadata.nickname
  return { id: user.id, name: typeof metadataName === 'string' ? metadataName : '旅行家' }
}
const fallbackProfile = (user: AppUser): AppProfile => ({
  id: user.id,
  nickname: user.name || '旅行家',
  selected_avatar: 'corgi',
  default_city: 'beijing',
})

const LOCAL_ACCOUNT_NAMES_KEY = 'nemo-local-account-names-v1'
const duplicateAccountNameError = () => new Error('这个账号名已被使用，请直接登录或换一个账号名')

function readLocalAccountNames() {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(LOCAL_ACCOUNT_NAMES_KEY) ?? '[]')
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : []
  } catch {
    return []
  }
}

function rememberLocalAccountName(name: string) {
  const names = readLocalAccountNames()
  const key = accountNameKey(name)
  if (names.includes(key)) return true
  try {
    localStorage.setItem(LOCAL_ACCOUNT_NAMES_KEY, JSON.stringify([...names, key]))
    return true
  } catch {
    return false
  }
}

function registrationError(error: { code?: string; message: string }) {
  const message = error.message.toLowerCase()
  if (error.code === '23505' || message.includes('already registered') || message.includes('user_profiles_account_name_unique_idx')) return duplicateAccountNameError()
  if (message.includes('database error saving new user')) return new Error('注册未完成，账号名可能已被使用，请更换后重试')
  return new Error(error.message)
}

let settingsSyncTimer: ReturnType<typeof setTimeout> | null = null
let initializePromise: Promise<void> | null = null

async function readCloudData(user: AppUser, current: WorldSettings, currentMarks: CalendarMarkMap) {
  if (!supabase) return null
  const [profileResult, settingsResult] = await Promise.all([
    supabase.from('user_profiles').select('id,nickname,selected_avatar,default_city,created_at').eq('id', user.id).maybeSingle(),
    supabase.from('user_settings').select('travel_preference').eq('user_id', user.id).maybeSingle(),
  ])
  if (profileResult.error) throw profileResult.error
  if (settingsResult.error) throw settingsResult.error
  const preferences = settingsResult.data?.travel_preference as { world?: Partial<WorldSettings>; calendarMarks?: unknown } | null
  return {
    profile: (profileResult.data as AppProfile | null) ?? fallbackProfile(user),
    worldSettings: preferences?.world ? normalizeWorldSettings({ ...current, ...preferences.world }) : current,
    calendarMarks: preferences?.calendarMarks ? normalizeCalendarMarks(preferences.calendarMarks) : currentMarks,
  }
}

export const useAppStore = create<AppState>()(persist((set, get) => {
  const applySession = async (session: Session | null) => {
    if (!session?.user) {
      set({ user: null, profile: null, authStatus: 'anonymous', cloudStatus: isSupabaseConfigured ? 'synced' : 'local' })
      return
    }
    const user = toAppUser(session.user)
    set({ user, authStatus: 'authenticated', cloudStatus: 'syncing' })
    try {
      const cloud = await readCloudData(user, get().worldSettings, get().calendarMarks)
      set({ profile: cloud?.profile ?? fallbackProfile(user), worldSettings: cloud?.worldSettings ?? get().worldSettings, calendarMarks: cloud?.calendarMarks ?? get().calendarMarks, cloudStatus: 'synced' })
    } catch (error) {
      console.error('Cloud profile loading failed', error)
      set({ profile: fallbackProfile(user), cloudStatus: 'error' })
    }
  }

  const scheduleCloudSync = () => {
    if (!supabase || !get().user) return
    if (settingsSyncTimer) clearTimeout(settingsSyncTimer)
    set({ cloudStatus: 'syncing' })
    settingsSyncTimer = setTimeout(async () => {
      const { user, worldSettings, calendarMarks } = get()
      if (!supabase || !user) return
      const { error } = await supabase.from('user_settings').upsert({
        user_id: user.id,
        travel_preference: { world: worldSettings, calendarMarks },
      })
      set({ cloudStatus: error ? 'error' : 'synced' })
      if (error) console.error('Cloud settings sync failed', error)
    }, 650)
  }

  const initialize = async () => {
    if (!supabase) {
      const { user, profile } = get()
      set({ authStatus: user ? 'authenticated' : 'anonymous', profile: user ? profile ?? fallbackProfile(user) : null, cloudStatus: 'local' })
      return
    }
    set({ authStatus: 'loading' })
    const { data, error } = await supabase.auth.getSession()
    if (error) console.error('Session loading failed', error)
    await applySession(data.session)
    supabase.auth.onAuthStateChange((_event, session) => { void applySession(session) })
  }

  return {
    user: null,
    profile: null,
    worldSettings: loadStoredSettings(),
    calendarMarks: {},
    authStatus: 'loading',
    cloudStatus: isSupabaseConfigured ? 'syncing' : 'local',
    initialize: () => {
      if (!initializePromise) initializePromise = initialize()
      return initializePromise
    },
    signIn: async (name, password) => {
      const accountName = normalizeAccountName(name)
      if (supabase) {
        const email = await accountNameToEmail(accountName)
        const { data, error } = await supabase.auth.signInWithPassword({ email, password })
        if (error) throw new Error(error.message === 'Invalid login credentials' ? '账号名或密码不正确' : error.message)
        await applySession(data.session)
        return
      }
      const user: AppUser = { id: `local-${accountNameKey(accountName)}`, name: accountName }
      rememberLocalAccountName(accountName)
      set((state) => ({ user, profile: state.profile?.id === user.id ? state.profile : fallbackProfile(user), authStatus: 'authenticated', cloudStatus: 'local' }))
    },
    signUp: async (name, password) => {
      const accountName = normalizeAccountName(name)
      if (supabase) {
        const current = get().worldSettings
        const { data: available, error: availabilityError } = await supabase.rpc('is_account_name_available', { candidate: accountName })
        if (!availabilityError && available === false) throw duplicateAccountNameError()
        const email = await accountNameToEmail(accountName)
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { account_name: accountName, nickname: accountName, selected_avatar: current.avatar, default_city: current.map } },
        })
        if (error) throw registrationError(error)
        if (!data.session) throw duplicateAccountNameError()
        await applySession(data.session)
        return
      }
      const accountKey = accountNameKey(accountName)
      if (readLocalAccountNames().includes(accountKey) || get().user?.id === `local-${accountKey}`) throw duplicateAccountNameError()
      if (!rememberLocalAccountName(accountName)) throw new Error('当前浏览器无法保存账号，请检查存储权限后重试')
      const user: AppUser = { id: `local-${accountKey}`, name: accountName }
      const profile: AppProfile = { ...fallbackProfile(user), nickname: accountName }
      set({ user, profile, authStatus: 'authenticated', cloudStatus: 'local' })
    },
    signOut: async () => {
      if (supabase) {
        const { error } = await supabase.auth.signOut()
        if (error) throw error
      }
      set({ user: null, profile: null, authStatus: 'anonymous', cloudStatus: isSupabaseConfigured ? 'synced' : 'local' })
    },
    updateProfile: async (changes) => {
      const { user, worldSettings } = get()
      if (!user) throw new Error('请先登录')
      const profile: AppProfile = { id: user.id, ...changes }
      const nextSettings = normalizeWorldSettings({ ...worldSettings, avatar: changes.selected_avatar, map: changes.default_city })
      set({ profile, worldSettings: nextSettings, cloudStatus: isSupabaseConfigured ? 'syncing' : 'local' })
      if (supabase) {
        const { error } = await supabase.from('user_profiles').update({ nickname: changes.nickname, selected_avatar: changes.selected_avatar, default_city: changes.default_city }).eq('id', user.id)
        if (error) {
          set({ cloudStatus: 'error' })
          throw error
        }
        set({ cloudStatus: 'synced' })
        scheduleCloudSync()
      }
    },
    setWorldSettings: (updater) => {
      const next = normalizeWorldSettings(typeof updater === 'function' ? updater(get().worldSettings) : updater)
      set({ worldSettings: next })
      scheduleCloudSync()
    },
    saveCalendarMark: (mark) => {
      set((state) => ({ calendarMarks: { ...state.calendarMarks, [mark.date]: mark } }))
      scheduleCloudSync()
    },
    deleteCalendarMark: (date) => {
      set((state) => {
        const calendarMarks = { ...state.calendarMarks }
        delete calendarMarks[date]
        return { calendarMarks }
      })
      scheduleCloudSync()
    },
  }
}, {
  name: 'nemo-travel-app-v1',
  partialize: (state) => ({ user: state.user, profile: state.profile, worldSettings: state.worldSettings, calendarMarks: state.calendarMarks }),
}))
