import { Cloud, CloudFog, CloudLightning, CloudRain, CloudSnow, CloudSun, LoaderCircle, Sun, Umbrella } from 'lucide-react'
import { useCityWeather } from '@/hooks/useCityWeather'
import { formatWind, weatherOnDate } from '@/lib/weather'
import type { WeatherKind } from '@/lib/weather'
import { CALENDAR_WEEKDAYS, fromDateKey } from '@/lib/calendar'

export function WeatherIcon({ kind, className = '' }: { kind: WeatherKind; className?: string }) {
  const props = { className, 'aria-hidden': true }
  if (kind === 'sun') return <Sun {...props} />
  if (kind === 'rain') return <CloudRain {...props} />
  if (kind === 'snow') return <CloudSnow {...props} />
  if (kind === 'storm') return <CloudLightning {...props} />
  if (kind === 'fog') return <CloudFog {...props} />
  return <CloudSun {...props} />
}

export function WeatherDateBadge({ city, date }: { city: string; date: string }) {
  const { data, loading, error } = useCityWeather(city)
  if (loading) return <div className="weather-date-badge is-loading"><LoaderCircle className="is-spinning" /> 正在查询当日天气…</div>
  if (error) return <div className="weather-date-badge is-unavailable" title={error}><Cloud /> 当日天气暂不可用</div>
  const day = data ? weatherOnDate(data, date) : undefined
  if (!day) return <div className="weather-date-badge is-unavailable"><Cloud /> 该日期暂未发布预报</div>
  return (
    <div className={`weather-date-badge kind-${day.kind}`}>
      <WeatherIcon kind={day.kind} />
      <div><strong>{day.condition} · {Math.round(day.temperatureMin)}° / {Math.round(day.temperatureMax)}°</strong><small>{day.precipitationProbability > 0 ? `降水 ${day.precipitationProbability}% · ` : ''}风 {formatWind(day.windSpeed)}</small></div>
    </div>
  )
}

export function TravelWeatherCard({ city, startDate, endDate }: { city: string; startDate: string; endDate: string }) {
  const { data, loading, error, refresh } = useCityWeather(city)
  const days = data?.daily.filter((day) => day.date >= startDate && day.date <= endDate) ?? []
  return (
    <section className="travel-weather-card" aria-label="行程目的地天气">
      <div className="travel-weather-heading"><div><CloudSun /><span><strong>目的地天气</strong><small>随城市和出行日期自动关联</small></span></div><button type="button" onClick={refresh} disabled={loading}>{loading ? <LoaderCircle className="is-spinning" /> : <CloudSun />}刷新</button></div>
      {error && <p className="travel-weather-message is-error" role="alert">{error}</p>}
      {loading && <p className="travel-weather-message"><LoaderCircle className="is-spinning" /> 正在查看目的地的天空…</p>}
      {!loading && !error && days.length === 0 && <p className="travel-weather-message">这段日期暂未发布逐日预报，临近出行时再来看看。</p>}
      {days.length > 0 && <div className="travel-weather-days">{days.map((day) => {
        const date = fromDateKey(day.date)
        return <div className={`travel-weather-day kind-${day.kind}`} key={day.date}><span>{date.getMonth() + 1}/{date.getDate()} 周{CALENDAR_WEEKDAYS[date.getDay()]}</span><WeatherIcon kind={day.kind} /><strong>{Math.round(day.temperatureMax)}°<small>{Math.round(day.temperatureMin)}°</small></strong><p>{day.condition}</p></div>
      })}</div>}
      {data && <small className="travel-weather-provider">{data.location.name} · {data.provider} · 临近出行的预报更准确</small>}
    </section>
  )
}

export function WeatherAdviceIcon() {
  return <Umbrella aria-hidden="true" />
}
