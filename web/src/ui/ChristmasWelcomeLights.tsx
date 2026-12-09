import { useEffect, useState } from 'react'

const BULBS = 12

/** Decorative Christmas lights for the Artist name-selection screen. */
export function ChristmasWelcomeLights() {
  const [litBulb, setLitBulb] = useState<number | null>(null)

  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let timeout: number
    let clear: number
    const flicker = () => {
      setLitBulb(Math.floor(Math.random() * BULBS))
      clear = window.setTimeout(() => setLitBulb(null), 130 + Math.random() * 220)
      timeout = window.setTimeout(flicker, 900 + Math.random() * 2500)
    }
    timeout = window.setTimeout(flicker, 700 + Math.random() * 1500)
    return () => {
      window.clearTimeout(timeout)
      window.clearTimeout(clear)
    }
  }, [])

  return (
    <div className="gauss-light-string mx-auto" aria-hidden="true">
      {Array.from({ length: BULBS }, (_, index) => (
        <i key={index} className={litBulb === index ? 'gauss-light-lit' : undefined} />
      ))}
    </div>
  )
}
