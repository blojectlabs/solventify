import { useLayoutEffect, useState } from 'react'

export function Preloader() {
  const [phase, setPhase] = useState<'loading' | 'leaving' | 'done'>('loading')

  useLayoutEffect(() => {
    const root = document.documentElement
    const shell = document.querySelector<HTMLElement>('.shell')
    root.classList.add('solventify-loading')
    if (shell) shell.inert = true

    let finished = false
    let exitTimer: ReturnType<typeof setTimeout> | undefined
    const cleanup = () => {
      root.classList.remove('solventify-loading')
      if (shell) shell.inert = false
      setPhase('done')
    }
    const finish = () => {
      if (finished) return
      finished = true
      clearTimeout(fallback)
      if (shell) shell.inert = false
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        cleanup()
        return
      }
      setPhase('leaving')
      exitTimer = setTimeout(cleanup, 300)
    }
    const fallback = setTimeout(finish, 10000)
    window.addEventListener('load', finish, { once: true })
    if (document.readyState === 'complete') finish()
    return () => {
      clearTimeout(fallback)
      clearTimeout(exitTimer)
      window.removeEventListener('load', finish)
      root.classList.remove('solventify-loading')
      if (shell) shell.inert = false
    }
  }, [])

  if (phase === 'done') return null
  return (
    <div id="solventify-preloader" className={phase === 'leaving' ? 'is-leaving' : undefined} role="status" aria-live="polite">
      <div className="sv-load-content">
        <div className="sv-load-emblem" aria-hidden="true">
          <span className="sv-load-ring" />
          <svg viewBox="0 0 24 24" focusable="false"><use href="#sv-brand" /></svg>
        </div>
        <div className="sv-load-name">Solventify</div>
        <div className="sv-load-by">by Bloject</div>
      </div>
    </div>
  )
}
