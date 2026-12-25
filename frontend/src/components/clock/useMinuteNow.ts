import { useEffect, useState } from 'react'

/** Epoch milliseconds, updated at each minute boundary. Stops while the tab is hidden and re-syncs on return. */
export function useMinuteNow(): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    let timer: number | undefined
    const tick = () => {
      window.clearTimeout(timer)
      if (document.hidden) return
      const t = Date.now()
      setNow(t)
      timer = window.setTimeout(tick, 60_000 - (t % 60_000) + 20)
    }
    tick()
    document.addEventListener('visibilitychange', tick)
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', tick) }
  }, [])
  return now
}
