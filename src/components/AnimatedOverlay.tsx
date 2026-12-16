import { useEffect, useRef, useState } from 'react'

const EXIT_MS = 160
const focusableSelector = 'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** Keeps every overlay mounted long enough for the shared exit transition. */
export default function AnimatedOverlay({ open, className, children, onBackdropClick, onEscape }: {
  open: boolean
  className: string
  children: React.ReactNode
  onBackdropClick?: () => void
  onEscape?: () => void
}) {
  const [present, setPresent] = useState(open)
  const [content, setContent] = useState(children)
  const [returnFocus, setReturnFocus] = useState<HTMLElement | null>(() => open && document.activeElement instanceof HTMLElement ? document.activeElement : null)
  const rootRef = useRef<HTMLDivElement>(null)
  const escapeRef = useRef(onEscape)
  const closing = !open && present

  // Capture the opener before child dialog effects move focus to their close
  // buttons. Retained content and focus return survive the delayed exit.
  if (open && !present) {
    setReturnFocus(document.activeElement instanceof HTMLElement ? document.activeElement : null)
    setPresent(true)
  }
  if (open && children && content !== children) setContent(children)

  useEffect(() => { escapeRef.current = onEscape }, [onEscape])
  useEffect(() => {
    if (open || !present) return
    const timer = window.setTimeout(() => {
      setPresent(false)
    }, window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : EXIT_MS)
    return () => window.clearTimeout(timer)
  }, [open, present])

  useEffect(() => {
    if (!present) return
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && escapeRef.current) {
        event.preventDefault()
        escapeRef.current()
        return
      }
      if (event.key !== 'Tab' || !rootRef.current) return
      const focusable = [...rootRef.current.querySelectorAll<HTMLElement>(focusableSelector)].filter((element) => element.getClientRects().length > 0)
      if (!focusable.length) return
      const first = focusable[0]
      const last = focusable[focusable.length - 1]
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('keydown', onKeyDown)
      returnFocus?.focus()
    }
  }, [present, returnFocus])

  if (!present) return null
  return <div
    ref={rootRef}
    className={`${className}${closing ? ' is-closing' : ''}`}
    role="presentation"
    onPointerDown={(event) => { if (!closing && event.target === event.currentTarget) onBackdropClick?.() }}
  >{content}</div>
}
