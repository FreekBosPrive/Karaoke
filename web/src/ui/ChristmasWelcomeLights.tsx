import { useEffect, useState } from 'react'

const BULBS = 12

/** Decorative Christmas lights for the Artist name-selection screen. */
export function ChristmasWelcomeLights() {
  const [flickeringBulb, setFlickeringBulb] = useState<number | null>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timeout: number
    let clear: number
    const flicker = () => {
      setFlickeringBulb(Math.floor(Math.random() * BULBS))
      clear = window.setTimeout(() => setFlickeringBulb(null), 80 + Math.random() * 140)
      timeout = window.setTimeout(flicker, 1800 + Math.random() * 4000)
    }
    timeout = window.setTimeout(flicker, 1200 + Math.random() * 2500)
    return () => {
      window.clearTimeout(timeout)
      window.clearTimeout(clear)
    }
  }, [])

  return (
    <div className="gauss-light-string mx-auto" aria-hidden="true">
      {Array.from({ length: BULBS }, (_, index) => (
        <i key={index} className={flickeringBulb === index ? undefined : 'gauss-light-lit'} />
      ))}
    </div>
  )
}
