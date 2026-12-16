import { useCallback, useEffect, useState } from 'react'
import { fetchCityWeather } from '@/lib/weather'
import type { CityWeather, WeatherCityInput } from '@/lib/weather'

export function useCityWeather(city: WeatherCityInput) {
  const [reloadIndex, setReloadIndex] = useState(0)
  const [data, setData] = useState<CityWeather | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(() => {
      if (cancelled) return
      setError('')
      setData(null)
      if (typeof city === 'string' && !city.trim()) {
        setLoading(false)
        setError('请输入要查询的目的地城市')
        return
      }
      setLoading(true)
      void fetchCityWeather(city, reloadIndex > 0).then((result) => {
        if (!cancelled) setData(result)
      }).catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : '天气暂时查询失败，请稍后重试')
      }).finally(() => {
        if (!cancelled) setLoading(false)
      })
    }, 350)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [city, reloadIndex])

  const refresh = useCallback(() => setReloadIndex((value) => value + 1), [])
  return { data, loading, error, refresh }
}
