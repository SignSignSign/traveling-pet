/* global Deno */
import { corsHeaders, jsonResponse, requireUser } from '../_shared/security.ts'

interface WeatherDescription {
  id: number
  description: string
}

interface OpenWeatherResponse {
  timezone: string
  timezone_offset: number
  current: {
    dt: number
    temp: number
    feels_like: number
    humidity: number
    wind_speed: number
    wind_deg: number
    weather: WeatherDescription[]
  }
  daily: Array<{
    dt: number
    temp: { min: number; max: number }
    wind_speed: number
    pop?: number
    weather: WeatherDescription[]
  }>
}

function weatherKind(id: number) {
  if (id >= 200 && id < 300) return 'storm'
  if (id >= 600 && id < 700) return 'snow'
  if ((id >= 300 && id < 600)) return 'rain'
  if (id >= 700 && id < 800) return 'fog'
  if (id === 800 || id === 801) return 'sun'
  return 'cloud'
}

function localDate(timestamp: number, offset: number) {
  return new Date((timestamp + offset) * 1000).toISOString().slice(0, 10)
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: '仅支持 POST 请求' }, 405)
  const user = await requireUser(request)
  if (!user) return jsonResponse({ error: '请先登录后查询天气' }, 401)

  const apiKey = Deno.env.get('OPENWEATHER_API_KEY')
  if (!apiKey) return jsonResponse({ error: '天气服务尚未配置' }, 503)

  try {
    const body = await request.json() as { city?: unknown; lat?: unknown; lon?: unknown }
    const city = typeof body.city === 'string' ? body.city.trim().slice(0, 80) : ''
    const lat = Number(body.lat)
    const lon = Number(body.lon)
    if (!city || !Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) {
      return jsonResponse({ error: '城市或坐标无效' }, 400)
    }

    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      exclude: 'minutely,hourly,alerts',
      units: 'metric',
      lang: 'zh_cn',
      appid: apiKey,
    })
    const upstream = await fetch(`https://api.openweathermap.org/data/3.0/onecall?${params}`, {
      signal: AbortSignal.timeout(15000),
    })
    if (!upstream.ok) return jsonResponse({ error: '天气服务暂时不可用' }, 502)
    const data = await upstream.json() as OpenWeatherResponse
    if (!data.current || !Array.isArray(data.daily) || data.daily.length < 8) {
      return jsonResponse({ error: '天气数据不完整' }, 502)
    }

    const currentDescription = data.current.weather[0]
    return jsonResponse({
      city: `openweather:${lat},${lon}`,
      location: {
        id: `openweather:${lat},${lon}`,
        name: city,
        latitude: lat,
        longitude: lon,
        admin1: '',
        country: '',
        timezone: data.timezone,
      },
      timezone: data.timezone,
      current: {
        temperature: data.current.temp,
        feelsLike: data.current.feels_like,
        condition: currentDescription?.description || '天气变化中',
        kind: weatherKind(currentDescription?.id ?? 0),
        humidity: data.current.humidity,
        windSpeed: data.current.wind_speed,
        windDirection: data.current.wind_deg,
        observedAt: new Date(data.current.dt * 1000).toISOString(),
      },
      daily: data.daily.slice(0, 8).map((day) => {
        const description = day.weather[0]
        return {
          date: localDate(day.dt, data.timezone_offset),
          temperatureMax: day.temp.max,
          temperatureMin: day.temp.min,
          condition: description?.description || '天气变化中',
          kind: weatherKind(description?.id ?? 0),
          windSpeed: day.wind_speed,
          precipitationProbability: Math.round((day.pop ?? 0) * 100),
        }
      }),
      provider: 'OpenWeather 实时天气',
      updatedAt: new Date().toISOString(),
    })
  } catch {
    return jsonResponse({ error: '天气服务暂时不可用' }, 500)
  }
})
