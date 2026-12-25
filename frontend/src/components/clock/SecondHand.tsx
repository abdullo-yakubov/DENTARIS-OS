import { useEffect, useRef } from 'react'

/**
 * Moves on its own, without React re-renders. Sweeps with a CSS animation offset to the real second
 * (re-synced every minute and when the tab returns); under reduced motion it steps once a second.
 * Zone offsets are whole minutes, so the device clock gives the right second for any zone.
 */
export function SecondHand() {
  const ref = useRef<SVGGElement>(null)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
    let timer: number | undefined
    const sync = () => {
      window.clearTimeout(timer)
      if (document.hidden) { el.style.animationPlayState = 'paused'; return }
      const t = Date.now()
      el.style.animation = 'none'
      if (motion.matches) {
        el.style.transform = `rotate(${Math.floor((t % 60_000) / 1000) * 6}deg)`
        timer = window.setTimeout(sync, 1000 - (t % 1000) + 10)
        return
      }
      el.getBoundingClientRect() // flush styles so that the animation restarts
      el.style.transform = ''
      el.style.animation = ''
      el.style.animationDelay = `-${(t % 60_000) / 1000}s`
      timer = window.setTimeout(sync, 60_000)
    }
    sync()
    document.addEventListener('visibilitychange', sync)
    motion.addEventListener('change', sync)
    return () => {
      window.clearTimeout(timer)
      document.removeEventListener('visibilitychange', sync)
      motion.removeEventListener('change', sync)
    }
  }, [])
  return (
    <g ref={ref} className="clock-second">
      <line x1="100" y1="118" x2="100" y2="28" className="clock-second-line" />
      <circle cx="100" cy="100" r="3.5" className="clock-second-cap" />
    </g>
  )
}
