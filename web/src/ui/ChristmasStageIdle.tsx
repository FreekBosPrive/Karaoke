import { lazy, Suspense, useEffect, useRef } from 'react'
import { useReducedMotion } from 'framer-motion'
import type { Container } from '@tsparticles/engine'

const Aurora = lazy(() => import('./react-bits/Aurora'))
const auroraColors = ['#45caad', '#8bdc46', '#ffc96b']
let initSnow: Promise<typeof import('@tsparticles/engine').tsParticles> | undefined

function ChristmasSnow() {
  const host = useRef<HTMLDivElement>(null)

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
        pauseOnBlur: false, pauseOnOutsideViewport: true,
        particles: { number: { value: 38 }, size: { value: { min: 1, max: 4 } },
          color: { value: ['#ffffff', '#8ebdb8', '#b3c8d1'] }, move: { speed: { min: .5, max: 1.5 } } },
      } })
      if (disposed) snow?.destroy()
    }).catch(() => layer.remove())
    return () => {
      disposed = true
      snow?.destroy()
      layer.remove()
    }
  }, [])

  return <div ref={host} aria-hidden="true" className="pointer-events-none absolute inset-0" />
}

export default function ChristmasStageIdle({ animate, showLeader }: { animate: boolean; showLeader: boolean }) {
  const reducedMotion = useReducedMotion()
  return (
    <div className="gauss-stage-welcome absolute inset-0 overflow-hidden">
      {animate && !reducedMotion && <>
        <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[62%]">
          <Suspense fallback={null}>
            <Aurora colorStops={auroraColors} amplitude={.85} blend={.7} speed={.7} layers={1} dpr={.45}
              opacity={.7} lightMode intro={false} mouseInteraction={false} />
          </Suspense>
        </div>
        <ChristmasSnow />
      </>}
      <div className={`gauss-stage-card absolute inset-x-[15%] bottom-[12%] grid place-content-center text-center ${showLeader ? 'top-36' : 'top-24'}`}>
        <div className="mx-auto mb-[2vh] w-fit rounded-2xl bg-[#1c2158] px-5 py-2.5">
          <img src="/images/gauss-fusion-logo-white.png" alt="Gauss Fusion" className="w-[clamp(7rem,16vw,16rem)]" />
        </div>
        <h1 className="text-[clamp(2rem,6vw,8rem)] font-black leading-none tracking-tight">Christmas Party</h1>
        <p className="mt-[2vh] text-[clamp(1rem,2.5vw,3rem)] font-bold text-[#285918]">Bright minds. Festive voices. Fusion energy.</p>
        <p className="mt-[2vh] text-[clamp(.75rem,1.6vw,2rem)] font-semibold">Scan the QR code to pick a song or cheer along.</p>
      </div>
    </div>
  )
}
