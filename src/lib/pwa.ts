import { registerSW } from 'virtual:pwa-register'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

let deferredPrompt: BeforeInstallPromptEvent | null = null
let initialized = false

export function getInstallState() {
  return deferredPrompt ? 'available' : 'instructions'
}

export function subscribeInstallPrompt(listener: () => void) {
  window.addEventListener('app:install-available', listener)
  return () => window.removeEventListener('app:install-available', listener)
}

export async function requestInstall() {
  if (!deferredPrompt) return false
  const promptEvent = deferredPrompt
  await promptEvent.prompt()
  await promptEvent.userChoice
  deferredPrompt = null
  return true
}

export function initializePwa() {
  if (initialized) return
  initialized = true
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault()
    deferredPrompt = event as BeforeInstallPromptEvent
    window.dispatchEvent(new Event('app:install-available'))
  })
  window.addEventListener('appinstalled', () => { deferredPrompt = null })
  const updateSW = registerSW({
    immediate: true,
    onOfflineReady() { window.dispatchEvent(new Event('app:offline-ready')) },
    onNeedRefresh() { window.dispatchEvent(new CustomEvent('app:update-available', { detail: () => { void updateSW(true) } })) },
  })
}
