import { useEffect, useRef } from 'react'

export function ChristmasLeadFireworks() {
  const canvas = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const element = canvas.current
    if (!element) return
    let disposed = false
    let reset: (() => void) | undefined
    let timer: number | undefined
    void import('canvas-confetti').then(({ default: confetti }) => {
      if (disposed) return
      const fire = confetti.create(element, { resize: true, disableForReducedMotion: true })
      reset = fire.reset
      const colors = ['#5fb030', '#a8ef73', '#ffc96b', '#f5fff8']
      const origin = { x: .5, y: .44 }
      void fire({ particleCount: 58, origin, angle: 72, spread: 68, startVelocity: 36, gravity: .65, ticks: 56, colors })
      void fire({ particleCount: 58, origin, angle: 108, spread: 68, startVelocity: 36, gravity: .65, ticks: 56, colors })
      timer = window.setTimeout(() => {
        const snowflake = confetti.shapeFromText({ text: '❄', scalar: 1.6, color: '#f5fff8' })
        void fire({ particleCount: 26, origin, shapes: [snowflake], scalar: 1.6, angle: 90, spread: 145,
          startVelocity: 26, gravity: .4, ticks: 85, colors: ['#f5fff8', '#cbd5e1'] })
      }, 150)
    }).catch(() => undefined)
    return () => {
      disposed = true
      window.clearTimeout(timer)
      reset?.()
    }
  }, [])

  return <canvas ref={canvas} aria-hidden="true" className="gauss-fireworks" />
}
