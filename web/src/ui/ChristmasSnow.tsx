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
          color: { value: ['#ffffff', '#a8dedb', '#ccdfff'] }, opacity: { value: { min: .35, max: .65 } },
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

  return <>
    <svg aria-hidden="true" focusable="false" className="gauss-snowman" viewBox="0 0 112 132">
      <ellipse cx="56" cy="122" rx="43" ry="7" fill="#a5c9df" />
      <path d="M30 91 10 69l-6-2m11 8 2-11m66 26 20-22 5-1m-10 7-2-11" fill="none" stroke="#d3a580" strokeWidth="3.5" strokeLinecap="round" />
      <ellipse cx="56" cy="95" rx="31" ry="28" fill="#d2e6f5" />
      <ellipse cx="51" cy="92" rx="23" ry="24" fill="#f7fcff" />
      <circle cx="55" cy="54" r="24" fill="#f7fcff" />
      <path d="M34 67q19 9 41 0l3 8q-8 4-15 5l3 17-10 2-3-18q-12 0-23-6Z" fill="#e4556d" />
      <path d="m41 32 3-19h24l5 21m-38-1 42 1" fill="#18243c" stroke="#18243c" strokeWidth="6" strokeLinecap="round" />
      <path d="m41 27 30 1" stroke="#dfa54e" strokeWidth="5" />
      <path d="m54 53 20 6-19 2Z" fill="#ff9f57" />
      <path d="M51 64q5 4 10 0" fill="none" stroke="#263950" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M48 49h.1m14 0h.1M49 93h.1m3 13h.1" stroke="#263950" strokeWidth="5" strokeLinecap="round" />
    </svg>
    {!reducedMotion && (
      <div aria-hidden="true" className="gauss-artist-snow pointer-events-none fixed inset-0 z-20 overflow-hidden">
        <ChristmasSnow artist />
        <div className="gauss-snowdrift" />
      </div>
    )}
  </>
}
