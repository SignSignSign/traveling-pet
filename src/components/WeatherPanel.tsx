import { useCallback, useEffect, useState } from 'react'
import type { FormEvent } from 'react'
import { CalendarDays, Cloud, Droplets, LoaderCircle, MapPin, RefreshCw, Search, Thermometer, Wind } from 'lucide-react'
import { CALENDAR_WEEKDAYS, fromDateKey } from '@/lib/calendar'
import { DEFAULT_WEATHER_LOCATION, formatWind, searchWeatherLocations, travelAdvice } from '@/lib/weather'
import type { WeatherLocation } from '@/lib/weather'
import { useCityWeather } from '@/hooks/useCityWeather'
import { WeatherAdviceIcon, WeatherIcon } from '@/components/WeatherBits'
import { AI_WORK_EVENT, takePendingAIWorkAction } from '@/lib/aiWork'
import type { AIWorkAction } from '@/lib/aiWork'

export default function WeatherPanel() {
  const [location, setLocation] = useState<WeatherLocation>(DEFAULT_WEATHER_LOCATION)
  const [query, setQuery] = useState(DEFAULT_WEATHER_LOCATION.name)
  const [results, setResults] = useState<WeatherLocation[]>([])
  const [searching, setSearching] = useState(false)
  const [searchError, setSearchError] = useState('')
  const { data, loading, error, refresh } = useCityWeather(location)

  useEffect(() => {
    const timer = window.setInterval(refresh, 10 * 60 * 1000)
    return () => window.clearInterval(timer)
  }, [refresh])

  const searchCity = useCallback(async (value: string) => {
    const text = value.trim()
    if (!text) {
      setSearchError('请输入要查询的城市名称')
      setResults([])
      return
    }
    setSearching(true)
    setSearchError('')
    setQuery(text)
    try {
      const matches = await searchWeatherLocations(text)
      setResults(matches)
      if (matches.length) {
        setLocation(matches[0])
        setQuery(matches[0].name)
      } else {
        setSearchError(`没有找到“${text}”，可以试试更完整的城市名称`)
      }
    } catch (reason) {
      setSearchError(reason instanceof Error ? reason.message : '城市搜索暂时不可用，请稍后重试')
    } finally {
      setSearching(false)
    }
  }, [])

  useEffect(() => {
    const applyAction = (action: AIWorkAction) => {
      if (action.type === 'show_weather') void searchCity(action.city)
    }
    const pending = takePendingAIWorkAction('show_weather')
    if (pending) applyAction(pending)
    const onAction = (event: Event) => applyAction((event as CustomEvent<AIWorkAction>).detail)
    window.addEventListener(AI_WORK_EVENT, onAction)
    return () => window.removeEventListener(AI_WORK_EVENT, onAction)
  }, [searchCity])

  const search = async (event: FormEvent) => {
    event.preventDefault()
    await searchCity(query)
  }

  const chooseLocation = (next: WeatherLocation) => {
    setLocation(next)
    setQuery(next.name)
    setResults([])
    setSearchError('')
  }

  const currentLocation = data?.location ?? location
  const region = [...new Set([currentLocation.admin1, currentLocation.country].filter(Boolean))].join(' · ')
  const today = data?.daily[0]
  const observedTime = data ? formatObservedTime(data.current.observedAt, data.timezone) : ''

  return (
    <div className="weather-live">
      <div className="weather-live-toolbar">
        <form className="weather-city-search" onSubmit={search} role="search">
          <label htmlFor="weather-city"><MapPin /><span>目的地城市</span></label>
          <div className="weather-search-controls">
            <input id="weather-city" value={query} maxLength={80} autoComplete="off" placeholder="搜索国内外城市，例如桂林、东京" onChange={(event) => setQuery(event.target.value)} />
            <button type="submit" className="weather-search-button" disabled={searching}>{searching ? <LoaderCircle className="is-spinning" /> : <Search />}{searching ? '搜索中' : '搜索'}</button>
          </div>
        </form>
        <button type="button" className="weather-refresh" onClick={refresh} disabled={loading}><RefreshCw className={loading ? 'is-spinning' : ''} />{loading ? '查询中' : '刷新天气'}</button>
      </div>
      {searchError && <p className="weather-search-feedback is-error" role="alert">{searchError}</p>}
      {results.length > 0 && <div className="weather-location-results" aria-label="城市搜索结果"><span>选择要查看的城市</span><div>{results.map((item) => <button type="button" key={item.id} className={item.id === location.id ? 'is-active' : ''} onClick={() => chooseLocation(item)}><strong>{item.name}</strong><small>{[item.admin1, item.country].filter(Boolean).join(' · ') || '城市'}</small></button>)}</div></div>}
      {error && <div className="weather-error" role="alert"><Cloud /><div><strong>这朵云暂时没有回应</strong><p>{error}</p></div><button type="button" onClick={refresh}>重新查询</button></div>}
      {loading && <div className="weather-loading" role="status"><WeatherIcon kind="cloud" /><LoaderCircle className="is-spinning" /><span>正在把{location.name}的天空搬进小屋…</span></div>}
      {data && !loading && <>
        <section className={`weather-hero kind-${data.current.kind}`} aria-label={`${currentLocation.name}当日天气`}>
          <div className="weather-sky-art" aria-hidden="true"><span className="weather-art-orbit" /><WeatherIcon kind={data.current.kind} /><span className="weather-art-cloud cloud-one" /><span className="weather-art-cloud cloud-two" /></div>
          <div className="weather-hero-copy"><span>NOW · {region || '城市实时天气'}</span><h3>{currentLocation.name} · {data.current.condition}</h3><div className="weather-temperature"><strong>{Math.round(data.current.temperature)}°</strong><span>C</span></div><p>体感 {Math.round(data.current.feelsLike)}°C · 当地时间 {observedTime}</p></div>
          <div className="weather-metrics">
            <div><Wind /><span>风力风速</span><strong>{formatWind(data.current.windSpeed)}</strong><small>{windDirection(data.current.windDirection)}</small></div>
            <div><Droplets /><span>空气湿度</span><strong>{data.current.humidity}%</strong><small>{today ? `今日降水概率 ${today.precipitationProbability}%` : '实时观测'}</small></div>
            <div><Thermometer /><span>今日温度</span><strong>{today ? `${Math.round(today.temperatureMin)}° / ${Math.round(today.temperatureMax)}°` : `${Math.round(data.current.temperature)}°`}</strong><small>最低 / 最高</small></div>
          </div>
          <div className="weather-advice"><WeatherAdviceIcon /><div><strong>尼莫的出行建议</strong><p>{travelAdvice(data.current, today)}</p></div></div>
        </section>

        <section className="weather-forecast" aria-label="未来七天天气预报">
          <div className="weather-forecast-heading"><div><CalendarDays /><h3>未来 7 天</h3></div><span>提前看看哪一天更适合出门</span></div>
          <div className="weather-forecast-grid">{data.daily.slice(1, 8).map((day) => {
            const date = fromDateKey(day.date)
            return <article className={`weather-forecast-day kind-${day.kind}`} key={day.date}><span>周{CALENDAR_WEEKDAYS[date.getDay()]}</span><small>{date.getMonth() + 1}月{date.getDate()}日</small><WeatherIcon kind={day.kind} /><strong>{Math.round(day.temperatureMax)}°<i>{Math.round(day.temperatureMin)}°</i></strong><p>{day.condition}</p><div><Droplets />{day.precipitationProbability}%</div><small><Wind />{formatWind(day.windSpeed)}</small></article>
          })}</div>
        </section>
        <footer className="weather-provider"><Cloud /><span>{data.provider} · 每 10 分钟自动更新，也可手动刷新。天气预报可能随时变化，请在出发前再次确认。</span></footer>
      </>}
    </div>
  )
}

function formatObservedTime(value: string, timezone: string) {
  try {
    return new Date(value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit', timeZone: timezone === 'auto' ? undefined : timezone })
  } catch {
    return new Date(value).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })
  }
}

function windDirection(degrees: number) {
  const directions = ['北风', '东北风', '东风', '东南风', '南风', '西南风', '西风', '西北风']
  return directions[Math.round((((degrees % 360) + 360) % 360) / 45) % 8]
}
