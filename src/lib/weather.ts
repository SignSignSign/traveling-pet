import { MAPS } from '@/game/config'
import type { MapId } from '@/game/types'
import { supabase } from '@/lib/supabase'

// 私密天气密钥仅保存在 Supabase Edge Functions；公开天气服务作为无密钥回退。
const CACHE_TIME = 10 * 60 * 1000

export type WeatherKind = 'sun' | 'cloud' | 'rain' | 'snow' | 'storm' | 'fog'

export interface WeatherLocation {
  id: string
  name: string
  latitude: number
  longitude: number
  admin1: string
  country: string
  timezone: string
}

export type WeatherCityInput = WeatherLocation | string

export interface CurrentWeather {
  temperature: number
  feelsLike: number
  condition: string
  kind: WeatherKind
  humidity: number
  windSpeed: number
  windDirection: number
  observedAt: string
}

export interface DailyWeather {
  date: string
  temperatureMax: number
  temperatureMin: number
  condition: string
  kind: WeatherKind
  windSpeed: number
  precipitationProbability: number
}

export interface CityWeather {
  city: string
  location: WeatherLocation
  timezone: string
  current: CurrentWeather
  daily: DailyWeather[]
  provider: string
  updatedAt: string
}

const CITY_COORDINATES: Record<MapId, { lat: number; lon: number }> = {
  beijing: { lat: 39.9042, lon: 116.4074 },
  shanghai: { lat: 31.2304, lon: 121.4737 },
  guangzhou: { lat: 23.1291, lon: 113.2644 },
  shenzhen: { lat: 22.5431, lon: 114.0579 },
  hangzhou: { lat: 30.2741, lon: 120.1551 },
  chengdu: { lat: 30.5728, lon: 104.0668 },
  xian: { lat: 34.3416, lon: 108.9398 },
  wuhan: { lat: 30.5928, lon: 114.3055 },
  nanjing: { lat: 32.0603, lon: 118.7969 },
  changsha: { lat: 28.2282, lon: 112.9388 },
}

const SAMPLE_LOCATIONS = Object.fromEntries(
  (Object.keys(CITY_COORDINATES) as MapId[]).map((id) => [id, {
    id: `sample:${id}`,
    name: MAPS[id].name,
    latitude: CITY_COORDINATES[id].lat,
    longitude: CITY_COORDINATES[id].lon,
    admin1: '',
    country: '中国',
    timezone: 'Asia/Shanghai',
  }]),
) as Record<MapId, WeatherLocation>

export const DEFAULT_WEATHER_LOCATION = SAMPLE_LOCATIONS.beijing

const cache = new Map<string, { data: CityWeather; timestamp: number }>()
const pending = new Map<string, Promise<CityWeather>>()

function weatherCode(code: number): { condition: string; kind: WeatherKind } {
  if (code === 0 || code === 1) return { condition: code === 0 ? '晴朗' : '大致晴朗', kind: 'sun' }
  if (code === 2 || code === 3) return { condition: code === 2 ? '局部多云' : '阴天', kind: 'cloud' }
  if ([45, 48].includes(code)) return { condition: '有雾', kind: 'fog' }
  if ([51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 80, 81, 82].includes(code)) return { condition: code >= 80 ? '阵雨' : code >= 61 ? '降雨' : '毛毛雨', kind: 'rain' }
  if ([71, 73, 75, 77, 85, 86].includes(code)) return { condition: code >= 85 ? '阵雪' : '降雪', kind: 'snow' }
  if ([95, 96, 99].includes(code)) return { condition: '雷雨', kind: 'storm' }
  return { condition: '天气变化中', kind: 'cloud' }
}

async function responseJson<T>(response: Response, label: string): Promise<T> {
  if (!response.ok) throw new Error(`${label}暂时不可用（${response.status}），请稍后重试`)
  return response.json() as Promise<T>
}

interface GeocodingResult {
  id: number
  name: string
  latitude: number
  longitude: number
  admin1?: string
  country?: string
  country_code?: string
  timezone?: string
  population?: number
  feature_code?: string
}

// 常见中文别名仅用于翻译搜索词，不限制可查询的城市；英文和当地名称也可直接搜索。
const CITY_QUERY_ALIASES: Record<string, string> = {
  东京: 'Tokyo', 大阪: 'Osaka', 京都: 'Kyoto', 首尔: 'Seoul', 台北: 'Taipei', 香港: 'Hong Kong', 澳门: 'Macau',
  曼谷: 'Bangkok', 新加坡: 'Singapore', 吉隆坡: 'Kuala Lumpur', 马尼拉: 'Manila', 雅加达: 'Jakarta',
  河内: 'Hanoi', 胡志明市: 'Ho Chi Minh City', 岘港: 'Da Nang', 暹粒: 'Siem Reap', 加德满都: 'Kathmandu',
  新德里: 'New Delhi', 孟买: 'Mumbai', 科伦坡: 'Colombo', 迪拜: 'Dubai', 多哈: 'Doha', 伊斯坦布尔: 'Istanbul',
  巴黎: 'Paris', 伦敦: 'London', 罗马: 'Rome', 米兰: 'Milan', 威尼斯: 'Venice', 巴塞罗那: 'Barcelona',
  马德里: 'Madrid', 柏林: 'Berlin', 慕尼黑: 'Munich', 阿姆斯特丹: 'Amsterdam', 布拉格: 'Prague',
  维也纳: 'Vienna', 苏黎世: 'Zurich', 日内瓦: 'Geneva', 莫斯科: 'Moscow', 开罗: 'Cairo', 开普敦: 'Cape Town',
  纽约: 'New York', 洛杉矶: 'Los Angeles', 旧金山: 'San Francisco', 芝加哥: 'Chicago', 波士顿: 'Boston',
  西雅图: 'Seattle', 拉斯维加斯: 'Las Vegas', 华盛顿: 'Washington', 多伦多: 'Toronto', 温哥华: 'Vancouver',
  蒙特利尔: 'Montreal', 墨西哥城: 'Mexico City', 圣保罗: 'Sao Paulo', 里约热内卢: 'Rio de Janeiro',
  布宜诺斯艾利斯: 'Buenos Aires', 利马: 'Lima', 悉尼: 'Sydney', 墨尔本: 'Melbourne', 奥克兰: 'Auckland',
}

async function searchOpenMeteo(name: string) {
  const params = new URLSearchParams({ name, count: '12', language: 'zh', format: 'json' })
  const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params}`, { signal: AbortSignal.timeout(12000) })
  const data = await responseJson<{ results?: GeocodingResult[] }>(response, '城市搜索服务')
  return data.results ?? []
}

function locationScore(item: GeocodingResult, query: string) {
  const administrativeScore = item.feature_code === 'PPLC' ? 90 : item.feature_code === 'PPLA' ? 70 : item.feature_code === 'PPLA2' ? 60 : item.feature_code === 'PPLA3' ? 40 : item.feature_code === 'PPL' ? 20 : 0
  const exactScore = item.name === query || item.name === CITY_QUERY_ALIASES[query] ? 25 : 0
  return administrativeScore + exactScore + Math.log10((item.population ?? 0) + 1) * 12
}

export async function searchWeatherLocations(query: string): Promise<WeatherLocation[]> {
  const name = query.trim()
  if (!name) return []
  const alias = CITY_QUERY_ALIASES[name]
  const citySuffix = /[\u3400-\u9fff]/.test(name) && !name.endsWith('市') && !alias ? `${name}市` : undefined
  const searchNames = [...new Set([name, alias, citySuffix].filter((item): item is string => Boolean(item)))]
  const resultGroups = await Promise.all(searchNames.map(searchOpenMeteo))
  const unique = new Map<number, GeocodingResult>()
  resultGroups.flat().forEach((item) => unique.set(item.id, item))
  return [...unique.values()]
    .filter((item) => item.name && Number.isFinite(item.latitude) && Number.isFinite(item.longitude))
    .sort((a, b) => locationScore(b, name) - locationScore(a, name))
    .slice(0, 8)
    .map((item) => ({
      id: `geo:${item.id}`,
      name: item.name,
      latitude: item.latitude,
      longitude: item.longitude,
      admin1: item.admin1 || '',
      country: item.country || item.country_code || '',
      timezone: item.timezone || 'auto',
    }))
}

function sampleLocation(query: string) {
  const id = (Object.keys(SAMPLE_LOCATIONS) as MapId[]).find((item) => item === query || MAPS[item].name === query)
  return id ? SAMPLE_LOCATIONS[id] : undefined
}

async function resolveLocation(input: WeatherCityInput): Promise<WeatherLocation> {
  if (typeof input !== 'string') return input
  const query = input.trim()
  if (!query) throw new Error('请输入要查询的目的地城市')
  const sample = sampleLocation(query)
  if (sample) return sample
  const results = await searchWeatherLocations(query)
  if (!results.length) throw new Error(`没有找到“${query}”，可以试试更完整的城市名称`)
  return results[0]
}

interface OpenMeteoResponse {
  timezone: string
  utc_offset_seconds: number
  current: {
    time: string
    temperature_2m: number
    apparent_temperature: number
    relative_humidity_2m: number
    weather_code: number
    wind_speed_10m: number
    wind_direction_10m: number
  }
  daily: {
    time: string[]
    weather_code: number[]
    temperature_2m_max: number[]
    temperature_2m_min: number[]
    precipitation_probability_max: number[]
    wind_speed_10m_max: number[]
  }
}

function observedTimeToIso(localTime: string, offsetSeconds: number) {
  const withSeconds = localTime.length === 16 ? `${localTime}:00` : localTime
  const timestamp = Date.parse(`${withSeconds}Z`)
  return Number.isFinite(timestamp) ? new Date(timestamp - offsetSeconds * 1000).toISOString() : new Date().toISOString()
}

async function fetchOpenMeteo(location: WeatherLocation): Promise<CityWeather> {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,wind_speed_10m_max',
    timezone: 'auto',
    forecast_days: '8',
  })
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params}`, { signal: AbortSignal.timeout(15000) })
  const data = await responseJson<OpenMeteoResponse>(response, '公开天气服务')
  const currentKind = weatherCode(data.current.weather_code)
  const resolvedLocation = { ...location, timezone: data.timezone || location.timezone }
  return {
    city: location.id,
    location: resolvedLocation,
    timezone: data.timezone || location.timezone,
    current: {
      temperature: data.current.temperature_2m,
      feelsLike: data.current.apparent_temperature,
      condition: currentKind.condition,
      kind: currentKind.kind,
      humidity: data.current.relative_humidity_2m,
      windSpeed: data.current.wind_speed_10m / 3.6,
      windDirection: data.current.wind_direction_10m,
      observedAt: observedTimeToIso(data.current.time, data.utc_offset_seconds),
    },
    daily: data.daily.time.map((date, index) => {
      const kind = weatherCode(data.daily.weather_code[index])
      return {
        date,
        temperatureMax: data.daily.temperature_2m_max[index],
        temperatureMin: data.daily.temperature_2m_min[index],
        condition: kind.condition,
        kind: kind.kind,
        windSpeed: data.daily.wind_speed_10m_max[index] / 3.6,
        precipitationProbability: data.daily.precipitation_probability_max[index] ?? 0,
      }
    }),
    provider: 'Open-Meteo 实时公开天气',
    updatedAt: new Date().toISOString(),
  }
}

async function fetchRemoteWeather(location: WeatherLocation): Promise<CityWeather> {
  if (!supabase) return fetchOpenMeteo(location)
  try {
    const { data, error } = await supabase.functions.invoke<CityWeather>('weather', {
      body: { city: location.name, lat: location.latitude, lon: location.longitude },
    })
    if (error || !data) throw new Error('远程天气服务暂时不可用')
    const validCurrent = data.current && Number.isFinite(data.current.temperature) && Number.isFinite(data.current.feelsLike)
    const validDaily = Array.isArray(data.daily) && data.daily.length >= 8 && data.daily.every((day) => (
      typeof day.date === 'string' && Number.isFinite(day.temperatureMax) && Number.isFinite(day.temperatureMin)
    ))
    if (!validCurrent || !validDaily) throw new Error('远程天气数据格式不完整')
    return {
      ...data,
      city: location.id,
      location: data.location?.name ? data.location : location,
      timezone: data.timezone || data.location?.timezone || location.timezone,
      provider: data.provider || '远程实时天气',
    }
  } catch {
    const fallback = await fetchOpenMeteo(location)
    return { ...fallback, provider: 'Open-Meteo 实时公开天气' }
  }
}

function inputCacheKey(input: WeatherCityInput) {
  return typeof input === 'string' ? `query:${input.trim().toLocaleLowerCase()}` : `location:${input.id}`
}

export async function fetchCityWeather(input: WeatherCityInput, force = false): Promise<CityWeather> {
  const key = inputCacheKey(input)
  if (force) cache.delete(key)
  const cached = cache.get(key)
  if (!force && cached && Date.now() - cached.timestamp < CACHE_TIME) return cached.data
  if (!force && pending.has(key)) return pending.get(key)!
  const request = resolveLocation(input).then(fetchRemoteWeather)
    .then((data) => {
      if (data.daily.length < 8) throw new Error('七日预报数据不完整，请稍后重新查询')
      cache.set(key, { data, timestamp: Date.now() })
      return data
    })
    .finally(() => pending.delete(key))
  pending.set(key, request)
  return request
}

export function weatherOnDate(weather: CityWeather, date: string) {
  return weather.daily.find((day) => day.date === date)
}

export function travelAdvice(weather: CurrentWeather, today?: DailyWeather) {
  if (weather.kind === 'storm') return '可能有雷雨，尽量减少户外停留，把景点安排到室内。'
  if (weather.kind === 'snow') return '有降雪且路面可能湿滑，穿防滑鞋并为路上多留一些时间。'
  if (weather.kind === 'rain') return '出门记得带伞，优先安排室内景点，注意路面湿滑。'
  if (weather.kind === 'fog') return '能见度可能较低，早晚出行注意交通安全，拍照不妨再等等。'
  if ((today?.temperatureMax ?? weather.temperature) >= 35) return '天气较热，注意补水防晒，正午尽量安排室内休息。'
  if ((today?.temperatureMin ?? weather.temperature) <= 0) return '气温较低，注意保暖，户外游览可以适当缩短停留时间。'
  if (weather.windSpeed >= 10.8) return '风力较强，注意防风，登高或湖边游览时多加留意。'
  return '天气适合出门漫游，记得根据早晚温差准备一件方便穿脱的外套。'
}

export function formatWind(windSpeed: number) {
  return `${Math.round(windSpeed * 3.6)} km/h`
}
