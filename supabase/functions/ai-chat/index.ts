/* global Deno */
import { corsHeaders, jsonResponse } from '../_shared/security.ts'

interface ChatPayload {
  messages?: unknown
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders })
  if (request.method !== 'POST') return jsonResponse({ error: '仅支持 POST 请求' }, 405)

  const apiKey = Deno.env.get('DEEPSEEK_API_KEY')
  if (!apiKey) return jsonResponse({ error: '答疑服务尚未配置' }, 503)

  try {
    const body = await request.json() as ChatPayload
    if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 24) {
      return jsonResponse({ error: '消息数量无效' }, 400)
    }
    const messages = body.messages.map((message) => {
      if (!message || typeof message !== 'object') return null
      const item = message as { role?: unknown; content?: unknown }
      if (!['system', 'user', 'assistant'].includes(String(item.role)) || typeof item.content !== 'string' || item.content.length > 12000) return null
      return { role: item.role, content: item.content }
    })
    if (messages.some((message) => message === null)) return jsonResponse({ error: '消息格式无效' }, 400)

    const upstream = await fetch('https://api.deepseek.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: Deno.env.get('DEEPSEEK_MODEL') || 'deepseek-chat',
        messages,
        stream: true,
        temperature: 0.7,
      }),
      signal: AbortSignal.timeout(60000),
    })
    if (!upstream.ok || !upstream.body) return jsonResponse({ error: '答疑服务暂时不可用' }, 502)

    return new Response(upstream.body, {
      status: 200,
      headers: {
        ...corsHeaders,
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-store',
        'Connection': 'keep-alive',
      },
    })
  } catch {
    return jsonResponse({ error: '答疑服务暂时不可用' }, 500)
  }
})
