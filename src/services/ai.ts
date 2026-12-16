// DeepSeek AI — 实时问答 + 精准天气；私密密钥只保存在服务端。
import { fetchCityWeather } from '@/lib/weather'
import { supabaseAnonKey, supabaseUrl } from '@/lib/supabase'

export type ChatRole = 'system' | 'user' | 'assistant'
export interface ChatMessage { role: ChatRole; content: string }
export interface StreamCallbacks {
  onDelta: (chunk: string) => void
  onDone: () => void
  onError: (err: unknown) => void
}

export interface StreamOptions {
  systemPrompt?: string
  injectWeather?: boolean
}

const API_URL = supabaseUrl ? `${supabaseUrl.replace(/\/$/, '')}/functions/v1/ai-chat` : null

function buildSystemPrompt(): string {
  const now = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  const ymd = `${now.getFullYear()}年${pad(now.getMonth() + 1)}月${pad(now.getDate())}日`
  const hms = `${pad(now.getHours())}:${pad(now.getMinutes())}`
  const weekdays = ['周日','周一','周二','周三','周四','周五','周六']
  const weekday = weekdays[now.getDay()]
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone
  return `你是"城市漫游"应用的 AI 答疑助手小柯基。本应用是 Three.js + React + Vite 打造的 3D 城市漫游 App，用户操控柯基等萌兽在 3D 房间自由行走。功能：形象镜实时倒影、地球仪切换地图、多城市地标、虚拟摇杆/WASD、第一/第三人称切换。你可以回答城市游玩、交通、美食、住宿、预算和实用旅行建议；如果不确定，请坦诚说明。

当前真实时间：${ymd} ${weekday} ${hms}（时区 ${tz}）。回答所有涉及"现在""今天""明天""最近"的问题时，必须以此为基准计算日期，不要用自己记忆里的时间。

简洁友好口语化，150字以内，纯文本不要 Markdown。`
}

const WEATHER_KW = /天气|气温|温度|现在几度|多少度|下雨|下雪|晴天|阴天|雾霾|台风|冷|热|体感|湿度|风向|风力|weather/i

function extractCity(text: string): string | null {
  const CITIES = ['北京','上海','广州','深圳','武汉','成都','重庆','西安','杭州','南京','苏州','天津','长沙','青岛','厦门','大理','丽江','三亚','昆明','哈尔滨','沈阳','大连','济南','郑州','合肥','福州','宁波','无锡','东莞','佛山','珠海','太原','石家庄','长春','呼和浩特','兰州','西宁','银川','拉萨','乌鲁木齐','贵阳','南宁','海口']
  for (const c of CITIES) if (text.includes(c)) return c
  return null
}

async function injectWeatherContext(userMsg: string, history: ChatMessage[]): Promise<ChatMessage | null> {
  if (!WEATHER_KW.test(userMsg)) return null
  let city = extractCity(userMsg)
  if (!city) {
    for (let i = history.length - 1; i >= 0; i--) {
      city = extractCity(history[i].content)
      if (city) break
    }
  }
  if (!city) return null
  try {
    const w = await fetchCityWeather(city, true)
    const today = new Date()
    const pad = (n: number) => String(n).padStart(2, '0')
    const weekdayCN = (offset: number) => ['周一','周二','周三','周四','周五','周六','周日'][((today.getDay() - 1 + offset) % 7 + 7) % 7]
    const days = w.daily.slice(0, 7).map((d, i) => {
      const dateObj = new Date(today)
      dateObj.setDate(today.getDate() + i)
      const isToday = i === 0
      const label = isToday ? '今天' : `${pad(dateObj.getMonth() + 1)}/${pad(dateObj.getDate())} ${weekdayCN(i)}`
      return `${label}：${d.condition}，${d.temperatureMin}℃~${d.temperatureMax}℃，降水概率${d.precipitationProbability}%，最大风速${d.windSpeed}km/h`
    })
    const windNow = `${w.current.windDirection}° ${w.current.windSpeed}km/h`
    const lines = [
      `【系统注入：${city}天气数据（Open-Meteo 权威源，时区 ${w.timezone}）】`,
      `当前实时：${w.current.temperature}℃，体感${w.current.feelsLike}℃，${w.current.condition}，${windNow}，湿度${w.current.humidity}%`,
      `今日预报：${w.daily[0]?.condition}，${w.daily[0]?.temperatureMin}℃~${w.daily[0]?.temperatureMax}℃，降水概率${w.daily[0]?.precipitationProbability}%`,
      `未来7天预报：`,
      ...days,
      `数据来源：${w.provider}，更新于 ${w.updatedAt}`,
      `请直接使用以上数据回答天气问题，不要自己搜索。如果用户问"X天后"，对应上面第 X+1 天的条目。如果用户问的是其他城市，说"我只查到了${city}的天气哦~"。`,
    ]
    return { role: 'system', content: lines.join('\n') }
  } catch {
    return null
  }
}

export async function streamChat(history: ChatMessage[], cb: StreamCallbacks, options: StreamOptions = {}) {
  try {
    const lastUser = [...history].reverse().find(m => m.role === 'user')
    const injected = options.injectWeather === false || !lastUser ? null : await injectWeatherContext(lastUser.content, history)

    const messages: ChatMessage[] = [
      { role: 'system', content: options.systemPrompt ?? buildSystemPrompt() },
      ...(injected ? [injected] : []),
      ...history.slice(-19),
    ]

    if (!API_URL || !supabaseAnonKey) throw new Error('答疑服务尚未配置云端密钥代理')

    const res = await fetch(API_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: supabaseAnonKey,
        Authorization: `Bearer ${supabaseAnonKey}`,
      },
      body: JSON.stringify({ messages }),
    })
    if (!res.ok || !res.body) {
      throw new Error(`答疑服务暂时不可用（${res.status}），请稍后重试`)
    }
    const reader = res.body.getReader()
    const dec = new TextDecoder()
    let buf = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buf += dec.decode(value, { stream: true })
      let i: number
      while ((i = buf.indexOf('\n\n')) !== -1) {
        const raw = buf.slice(0, i); buf = buf.slice(i + 2)
        for (const line of raw.split('\n')) {
          if (!line.startsWith('data:')) continue
          const data = line.slice(5).trim()
          if (!data || data === '[DONE]') continue
          try {
            const j = JSON.parse(data)
            const d = j.choices?.[0]?.delta?.content
            if (d) cb.onDelta(d)
          } catch { /* ignore */ }
        }
      }
    }
    cb.onDone()
  } catch (err) { cb.onError(err) }
}
