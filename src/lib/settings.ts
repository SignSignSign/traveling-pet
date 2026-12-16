import { AVATARS, MAPS } from '@/game/config'
import { DEFAULT_SETTINGS } from '@/game/types'
import type { MapId, WorldSettings } from '@/game/types'

export const SETTINGS_STORAGE_KEY = 'paws-places-settings-v1'

export function normalizeWorldSettings(value: Partial<WorldSettings> = {}): WorldSettings {
  const storedMap = value.map as string | undefined
  const migratedMap = storedMap === 'sunhaven' ? 'beijing' : storedMap === 'pinelake' ? 'hangzhou' : storedMap === 'snowfield' ? 'beijing' : storedMap
  return {
    ...DEFAULT_SETTINGS,
    ...value,
    avatar: value.avatar && value.avatar in AVATARS ? value.avatar : 'corgi',
    map: migratedMap && migratedMap in MAPS ? migratedMap as MapId : DEFAULT_SETTINGS.map,
    volume: typeof value.volume === 'number' ? Math.min(1, Math.max(0, value.volume)) : 0.42,
    sensitivity: typeof value.sensitivity === 'number' ? Math.min(1.5, Math.max(0.2, value.sensitivity)) : 0.7,
    speedMultiplier: typeof value.speedMultiplier === 'number' ? Math.min(2, Math.max(0.4, value.speedMultiplier)) : 1,
    quality: ['high', 'balanced', 'low'].includes(value.quality || '') ? value.quality! : 'high',
    view: ['first', 'third', 'overview'].includes(value.view || '') ? value.view! : 'third',
    reducedMotion: Boolean(value.reducedMotion),
  }
}

export function loadStoredSettings(): WorldSettings {
  try {
    return normalizeWorldSettings(JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY) || '{}') as Partial<WorldSettings>)
  } catch {
    return { ...DEFAULT_SETTINGS }
  }
}
