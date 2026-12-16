import { supabase } from '@/lib/supabase'
import { deleteLocalRecord, importLegacyRecords, putLocalRecord, readLocalRecords } from '@/lib/localDatabase'
import { syncLocalData } from '@/lib/localSync'

const localFavoritePrefix = 'nemo-favorite-landmarks-v1'

export interface FavoriteLandmark {
  id: string
  city: string
  landmarkKey: string
  name: string
  detail: string
  modelUrl: string
  source: 'roam' | 'manual'
  createdAt: string
  updatedAt: string
}

interface FavoriteRow {
  target_id: string
  city_name: string | null
  landmark_key: string | null
  landmark_name: string | null
  description: string | null
  model_url: string | null
  source: string | null
  created_at: string
  updated_at: string | null
}

const localKey = (userId: string) => `${localFavoritePrefix}:${userId}`
const timestamp = () => new Date().toISOString()

function normalizeFavorite(input: FavoriteLandmark): FavoriteLandmark {
  const city = input.city.trim()
  const name = input.name.trim()
  if (!city) throw new Error('请填写收藏城市')
  if (!name) throw new Error('请填写收藏名称')
  if (city.length > 80) throw new Error('城市名称最多 80 个字符')
  if (name.length > 100) throw new Error('收藏名称最多 100 个字符')
  if (input.detail.length > 500) throw new Error('收藏备注最多 500 个字符')
  return {
    ...input,
    city,
    name,
    landmarkKey: input.landmarkKey.trim().slice(0, 120) || `custom-${input.id}`,
    detail: input.detail.trim(),
    modelUrl: input.modelUrl.trim(),
    updatedAt: timestamp(),
  }
}

function fromRow(row: FavoriteRow): FavoriteLandmark {
  return {
    id: row.target_id,
    city: row.city_name ?? '',
    landmarkKey: row.landmark_key ?? `custom-${row.target_id}`,
    name: row.landmark_name ?? '未命名收藏',
    detail: row.description ?? '',
    modelUrl: row.model_url ?? '',
    source: row.source === 'roam' ? 'roam' : 'manual',
    createdAt: row.created_at,
    updatedAt: row.updated_at ?? row.created_at,
  }
}

function readLocal(userId: string): FavoriteLandmark[] {
  try {
    const value = JSON.parse(localStorage.getItem(localKey(userId)) ?? '[]') as FavoriteLandmark[]
    return Array.isArray(value) ? value.filter((item) => item && item.id && item.name).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)) : []
  } catch {
    return []
  }
}

function requireSupabase() {
  if (!supabase) throw new Error('尚未连接 Supabase，云端收藏暂时不可用。')
  return supabase
}

async function migrateLegacyFavorites(userId: string) {
  await importLegacyRecords(userId, 'favorite', readLocal(userId))
}

async function readSqliteFavorites(userId: string) {
  const records = await readLocalRecords<FavoriteLandmark>(userId, 'favorite')
  return records.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
}

export async function fetchCloudFavorites(userId: string): Promise<FavoriteLandmark[]> {
  const client = requireSupabase()
  const { data, error } = await client.from('user_favorites')
    .select('target_id,city_name,landmark_key,landmark_name,description,model_url,source,created_at,updated_at')
    .eq('user_id', userId)
    .eq('favorite_type', 'landmark')
    .order('updated_at', { ascending: false })
  if (error) throw error
  return ((data ?? []) as unknown as FavoriteRow[]).map(fromRow)
}

export async function fetchFavorites(userId: string): Promise<FavoriteLandmark[]> {
  await migrateLegacyFavorites(userId)
  await syncLocalData(userId)
  return readSqliteFavorites(userId)
}

export async function saveFavorite(userId: string, input: FavoriteLandmark): Promise<FavoriteLandmark> {
  await migrateLegacyFavorites(userId)
  const favorite = normalizeFavorite(input)
  await putLocalRecord(userId, 'favorite', favorite.id, favorite)
  void syncLocalData(userId)
  return favorite
}

export async function pushCloudFavorite(userId: string, favorite: FavoriteLandmark): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('user_favorites').upsert({
    id: favorite.id,
    target_id: favorite.id,
    user_id: userId,
    favorite_type: 'landmark',
    city_name: favorite.city,
    landmark_key: favorite.landmarkKey,
    landmark_name: favorite.name,
    description: favorite.detail,
    model_url: favorite.modelUrl || null,
    source: favorite.source,
    created_at: favorite.createdAt,
    updated_at: favorite.updatedAt,
  })
  if (error) throw error
}

export async function deleteFavorite(userId: string, favoriteId: string): Promise<void> {
  await migrateLegacyFavorites(userId)
  const removed = await deleteLocalRecord(userId, 'favorite', favoriteId)
  if (!removed) throw new Error('收藏不存在，或已经移除。')
  void syncLocalData(userId)
}

export async function deleteCloudFavorite(userId: string, favoriteId: string): Promise<void> {
  const client = requireSupabase()
  const { error } = await client.from('user_favorites').delete()
    .eq('user_id', userId)
    .eq('favorite_type', 'landmark')
    .eq('target_id', favoriteId)
  if (error) throw error
}

export function createManualFavorite(): FavoriteLandmark {
  const now = timestamp()
  return { id: crypto.randomUUID(), city: '', landmarkKey: '', name: '', detail: '', modelUrl: '', source: 'manual', createdAt: now, updatedAt: now }
}
