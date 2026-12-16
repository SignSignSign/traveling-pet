const ACCOUNT_EMAIL_DOMAIN = 'nemo.travel'

export function normalizeAccountName(value: string) {
  return value.normalize('NFKC').trim()
}

export function accountNameKey(value: string) {
  return normalizeAccountName(value).toLowerCase()
}

export async function accountNameToEmail(value: string) {
  const normalized = accountNameKey(value)
  if (!normalized) throw new Error('请输入旅行账号名')
  const bytes = new TextEncoder().encode(normalized)
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  const hash = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hash.slice(0, 40)}@${ACCOUNT_EMAIL_DOMAIN}`
}
