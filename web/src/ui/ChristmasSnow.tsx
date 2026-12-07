import { useEffect, useRef, useState } from 'react'
import type { Container } from '@tsparticles/engine'

let initSnow: Promise<typeof import('@tsparticles/engine').tsParticles> | undefined

export function ChristmasSnow({ artist = false }: { artist?: boolean }) {
  const host = useRef<HTMLDivElement>(null)
  const [fallback, setFallback] = useState(() => artist && typeof HTMLCanvasElement.prototype.transferControlToOffscreen !== 'function')

  useEffect(() => {
    const element = host.current
    if (!element) return
    const layer = document.createElement('div')
    layer.className = 'absolute inset-0'
    element.append(layer)
    let disposed = false
    let snow: Container | undefined
    initSnow ??= Promise.all([import('@tsparticles/engine'), import('@tsparticles/preset-snow')])
      .then(async ([{ tsParticles }, { loadSnowPreset }]) => {
        await loadSnowPreset(tsParticles)
        return tsParticles
      })
    void initSnow.then(async engine => {
      if (disposed) return
      snow = await engine.load({ element: layer, options: {
        preset: 'snow', fullScreen: { enable: false }, background: { color: 'transparent', opacity: 0 },
        detectRetina: false, fpsLimit: 30,
        pauseOnBlur: artist, pauseOnOutsideViewport: true,
        particles: artist ? { number: { value: 24 }, size: { value: { min: 1.5, max: 3.5 } },
          color: { value: ['#ffffff', '#2c8279', '#58749c'] }, opacity: { value: { min: .35, max: .65 } },
          move: { speed: { min: 1, max: 2 } } } : { number: { value: 38 }, size: { value: { min: 1, max: 4 } },
          color: { value: ['#ffffff', '#8ebdb8', '#b3c8d1'] }, move: { speed: { min: .5, max: 1.5 } } },
      } })
      if (disposed) snow?.destroy()
    }).catch(() => {
      layer.remove()
      if (!disposed && artist) setFallback(true)
    })
    return () => {
      disposed = true
      snow?.destroy()
      layer.remove()
    }
  }, [artist])

  return fallback ? <div className="absolute inset-0">
    {Array.from({ length: 20 }, (_, index) => <i key={index} className="gauss-fallback-flake" style={{
      left: `${(index * 37 + 3) % 100}%`,
      animationDuration: `${9 + index % 7}s`,
      animationDelay: `${-index * 1.31}s`,
    }} />)}
  </div> : <div ref={host} aria-hidden="true" className="pointer-events-none absolute inset-0" />
}

export function ChristmasArtistSnow() {
  const [reducedMotion, setReducedMotion] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const preference = window.matchMedia('(prefers-reduced-motion: reduce)')
    const updateMotion = () => setReducedMotion(preference.matches)
    preference.addEventListener('change', updateMotion)
    return () => preference.removeEventListener('change', updateMotion)
  }, [])

  return reducedMotion ? null : (
    <div aria-hidden="true" className="gauss-artist-snow pointer-events-none fixed inset-0 z-20 overflow-hidden">
      <ChristmasSnow artist />
      <div className="gauss-snowdrift" />
    </div>
  )
}
