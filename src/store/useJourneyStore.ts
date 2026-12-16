import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { CITY_LANDMARKS, MAPS, WORLD } from '@/game/config'
import type { CityLandmarkConfig } from '@/game/config'
import type { MapId } from '@/game/types'
import { deleteFavorite, fetchFavorites, saveFavorite } from '@/lib/favorites'
import type { FavoriteLandmark } from '@/lib/favorites'
import {
  createEmptyPlan, createPlanItem, deleteTravelPlan, fetchTravelPlans, saveTravelPlan, sortTravelPlans,
} from '@/lib/travelPlans'
import type { TravelPlan, TravelPlanItem } from '@/lib/travelPlans'
import { supabase } from '@/lib/supabase'

interface CheckInResult {
  plan: TravelPlan
  item: TravelPlanItem
  alreadyChecked: boolean
}

interface AddToPlanResult {
  plan: TravelPlan
  item: TravelPlanItem
  createdPlan: boolean
  alreadyAdded: boolean
}

interface JourneyState {
  plans: TravelPlan[]
  favorites: FavoriteLandmark[]
  activePlanId: string | null
  ownerId: string | null
  loadedFor: string | null
  loading: boolean
  error: string
  load: (userId: string) => Promise<void>
  savePlan: (userId: string, plan: TravelPlan) => Promise<TravelPlan>
  removePlan: (userId: string, planId: string) => Promise<void>
  setActivePlan: (planId: string | null) => void
  checkIn: (userId: string, map: MapId, landmark: { id: string; name: string }) => Promise<CheckInResult | null>
  saveFavorite: (userId: string, favorite: FavoriteLandmark) => Promise<FavoriteLandmark>
  removeFavorite: (userId: string, favoriteId: string) => Promise<void>
  addFavoriteToPlan: (userId: string, favoriteId: string) => Promise<AddToPlanResult>
}

let pendingLoad: Promise<void> | null = null
let pendingUser = ''
const messageFor = (reason: unknown) => reason instanceof Error ? reason.message : '数据同步失败，请稍后重试'

function cityMatches(plan: TravelPlan, map: MapId) {
  return plan.destination_city === map || plan.destination_city === MAPS[map].name
}

function itemMatches(item: TravelPlanItem, map: MapId, landmark: { id: string; name: string }) {
  if (item.landmark_key === landmark.id) return true
  const config = CITY_LANDMARKS[map]?.find((entry) => entry.id === landmark.id)
  const city = MAPS[map].name
  const names = new Set([landmark.name, config?.name, config?.shortName])
  if (config?.name.startsWith(city)) names.add(config.name.slice(city.length))
  return names.has(item.landmark_name)
}

function upsertPlan(plans: TravelPlan[], plan: TravelPlan) {
  return sortTravelPlans(plans.some((item) => item.id === plan.id)
    ? plans.map((item) => item.id === plan.id ? plan : item)
    : [...plans, plan])
}

export const useJourneyStore = create<JourneyState>()(persist((set, get) => ({
  plans: [],
  favorites: [],
  activePlanId: null,
  ownerId: null,
  loadedFor: null,
  loading: false,
  error: '',

  load: async (userId) => {
    if (!supabase && get().loadedFor === userId) return
    if (pendingLoad && pendingUser === userId) {
      await pendingLoad
      return
    }
    const previousOwner = get().ownerId
    if (previousOwner && previousOwner !== userId) set({ plans: [], favorites: [], activePlanId: null, loadedFor: null })
    set({ loading: true, error: '' })
    pendingUser = userId
    const request: Promise<void> = Promise.all([fetchTravelPlans(userId), fetchFavorites(userId)])
      .then(([plans, favorites]) => {
        set({ plans, favorites, ownerId: userId, loadedFor: userId, loading: false })
      })
      .catch((reason: unknown) => {
        set({ loading: false, error: messageFor(reason) })
        throw reason
      })
      .finally(() => { pendingLoad = null; pendingUser = '' })
    pendingLoad = request
    await request
  },

  savePlan: async (userId, plan) => {
    try {
      const saved = await saveTravelPlan(userId, plan)
      set((state) => ({ plans: upsertPlan(state.plans, saved), ownerId: userId, loadedFor: userId, error: '' }))
      return saved
    } catch (reason) {
      set({ error: messageFor(reason) })
      throw reason
    }
  },

  removePlan: async (userId, planId) => {
    await deleteTravelPlan(userId, planId)
    set((state) => ({
      plans: state.plans.filter((plan) => plan.id !== planId),
      activePlanId: state.activePlanId === planId ? null : state.activePlanId,
    }))
  },

  setActivePlan: (activePlanId) => set({ activePlanId }),

  checkIn: async (userId, map, landmark) => {
    const candidates = get().plans
      .filter((plan) => cityMatches(plan, map) && plan.items.some((item) => itemMatches(item, map, landmark)))
      .sort((a, b) => {
        if (a.id === get().activePlanId) return -1
        if (b.id === get().activePlanId) return 1
        if (a.plan_status !== b.plan_status) return a.plan_status === 'planned' ? -1 : 1
        return a.start_date.localeCompare(b.start_date)
      })
    const plan = candidates[0]
    if (!plan) return null
    const matching = plan.items.filter((item) => itemMatches(item, map, landmark))
    const item = matching.find((entry) => !entry.is_checked_in) ?? matching[0]
    if (!item) return null
    if (item.is_checked_in) return { plan, item, alreadyChecked: true }

    const checkedAt = new Date().toISOString()
    const nextPlan: TravelPlan = {
      ...plan,
      items: plan.items.map((entry) => entry.id === item.id
        ? { ...entry, landmark_key: entry.landmark_key ?? landmark.id, is_checked_in: true, checked_in_at: checkedAt }
        : entry),
    }
    if (nextPlan.plan_status === 'planned' && nextPlan.items.length > 0 && nextPlan.items.every((entry) => entry.is_checked_in)) {
      nextPlan.plan_status = 'completed'
    }
    const saved = await get().savePlan(userId, nextPlan)
    set({ activePlanId: saved.id })
    return { plan: saved, item: saved.items.find((entry) => entry.id === item.id) ?? item, alreadyChecked: false }
  },

  saveFavorite: async (userId, favorite) => {
    const saved = await saveFavorite(userId, favorite)
    set((state) => ({
      favorites: state.favorites.some((item) => item.id === saved.id)
        ? state.favorites.map((item) => item.id === saved.id ? saved : item)
        : [saved, ...state.favorites],
      ownerId: userId,
      loadedFor: userId,
      error: '',
    }))
    return saved
  },

  removeFavorite: async (userId, favoriteId) => {
    await deleteFavorite(userId, favoriteId)
    set((state) => ({ favorites: state.favorites.filter((item) => item.id !== favoriteId) }))
  },

  addFavoriteToPlan: async (userId, favoriteId) => {
    const favorite = get().favorites.find((item) => item.id === favoriteId)
    if (!favorite) throw new Error('收藏不存在，请刷新后重试')
    const matchingPlans = get().plans.filter((plan) => plan.destination_city === favorite.city && plan.plan_status !== 'completed')
    const plan = matchingPlans.find((item) => item.id === get().activePlanId) ?? matchingPlans[0]
    const nextPlan = plan ? structuredClone(plan) : {
      ...createEmptyPlan(favorite.city),
      plan_name: `${favorite.city}收藏之旅`,
      plan_status: 'planned' as const,
    }
    const duplicate = nextPlan.items.find((item) => item.landmark_key === favorite.landmarkKey || item.landmark_name === favorite.name)
    if (duplicate) return { plan: nextPlan, item: duplicate, createdPlan: false, alreadyAdded: true }

    const item = {
      ...createPlanItem(nextPlan.start_date, nextPlan.items.length),
      landmark_key: favorite.landmarkKey,
      landmark_name: favorite.name,
      note: favorite.detail,
    }
    nextPlan.items.push(item)
    const saved = await get().savePlan(userId, nextPlan)
    set({ activePlanId: saved.id })
    return { plan: saved, item: saved.items.find((entry) => entry.id === item.id) ?? item, createdPlan: !plan, alreadyAdded: false }
  },
}), {
  name: 'nemo-journey-sync-v1',
  partialize: (state) => ({
    plans: state.plans,
    favorites: state.favorites,
    activePlanId: state.activePlanId,
    ownerId: state.ownerId,
    loadedFor: state.loadedFor,
  }),
}))

export interface PlanNavigationStop {
  item: TravelPlanItem
  landmark: CityLandmarkConfig
}

function primaryLandmark(map: MapId): CityLandmarkConfig {
  const city = MAPS[map]
  return {
    id: `${map}-landmark`,
    name: city.landmarkName,
    shortName: city.landmarkName,
    file: `${map}.glb`,
    detail: `${city.name}城市地标 · 主景观区`,
    height: city.landmarkHeight,
    width: city.landmarkWidth,
    depth: city.landmarkDepth,
    radius: Math.max(city.landmarkWidth, city.landmarkDepth) * 0.7,
    position: { x: WORLD.landmarkPosition.x, z: WORLD.landmarkPosition.z },
    view: {
      x: WORLD.landmarkPosition.x,
      z: WORLD.landmarkPosition.z - Math.min(56, Math.max(24, city.landmarkHeight * 1.75)),
      yaw: Math.PI,
    },
    mapLeft: '50%',
    mapTop: '14%',
  }
}

export function getPlanNavigation(plan: TravelPlan | null, map: MapId): PlanNavigationStop[] {
  if (!plan || !cityMatches(plan, map)) return []
  const landmarks = CITY_LANDMARKS[map] ?? [primaryLandmark(map)]
  return plan.items.flatMap((item) => {
    const landmark = landmarks.find((entry) => entry.id === item.landmark_key)
      ?? landmarks.find((entry) => itemMatches(item, map, { id: entry.id, name: entry.name }))
    return landmark ? [{ item, landmark }] : []
  }).sort((a, b) => a.item.visit_date.localeCompare(b.item.visit_date) || a.item.sort_order - b.item.sort_order)
}
