export type WorldMode = 'intro' | 'roam'
export type AvatarId = 'corgi' | 'dino' | 'bunny'
export type MapId = 'beijing' | 'shanghai' | 'guangzhou' | 'shenzhen' | 'hangzhou' | 'chengdu' | 'xian' | 'wuhan' | 'nanjing' | 'changsha'
export type QualityId = 'high' | 'balanced' | 'low'
export type ViewMode = 'first' | 'third' | 'overview'

export interface WorldSettings {
  avatar: AvatarId
  map: MapId
  volume: number
  sensitivity: number
  quality: QualityId
  reducedMotion: boolean
  view: ViewMode
  speedMultiplier: number
}

export interface InteractionState {
  id: 'mirror' | 'globe' | 'door' | 'plaza' | 'stairs' | 'travel' | 'calendar' | 'weather' | 'favorites' | null
  label: string
  distance: number
}

export interface WorldSnapshot {
  ready: boolean
  position: { x: number; z: number }
  interaction: InteractionState[]
  fps: number
  drawCalls: number
  triangles: number
  view: ViewMode
  zoom: number
  overviewZoom: number
}

export interface WorldCallbacks {
  onReady: () => void
  onProgress?: (value: number, label: string) => void
  onSnapshot: (snapshot: WorldSnapshot) => void
  onInteract: (id: NonNullable<InteractionState['id']>) => void
  onViewChange: (view: ViewMode) => void
}

export const DEFAULT_SETTINGS: WorldSettings = {
  avatar: 'corgi',
  map: 'beijing',
  volume: 0.42,
  sensitivity: 0.7,
  quality: 'high',
  reducedMotion: false,
  view: 'third',
  speedMultiplier: 1,
}
