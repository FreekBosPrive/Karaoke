import { useEffect, useRef } from 'react'
import { animateStellarator } from './animateStellarator'
import './ChristmasStellarator.css'

export function ChristmasStellarator({ charge }: { charge: number }) {
  const scene = useRef<HTMLDivElement>(null)
  const coils = useRef<SVGGElement>(null)
  const flakes = useRef<SVGGElement>(null)
  const trigger = useRef<(() => void) | undefined>(undefined)
  const lastCharge = useRef(charge)

  useEffect(() => {
    if (!scene.current || !coils.current || !flakes.current) return
    const animation = animateStellarator(scene.current, coils.current, flakes.current)
    trigger.current = animation.charge
    return () => {
      trigger.current = undefined
      animation.dispose()
    }
  }, [])

  useEffect(() => {
    if (charge !== lastCharge.current) trigger.current?.()
    lastCharge.current = charge
  }, [charge])

  return (
    <div ref={scene} className="christmas-stellarator" aria-hidden="true">
      <svg className="machine" viewBox="0 0 560 330" preserveAspectRatio="xMinYMax meet" focusable="false">
        <defs>
          <radialGradient id="stellarator-ice-light"><stop stopColor="#bd60fd" stopOpacity=".48"/><stop offset="1" stopColor="#6845b1" stopOpacity="0"/></radialGradient>
          <linearGradient id="stellarator-plasma" x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#762cff"/><stop offset=".4" stopColor="#ef8cff"/><stop offset=".76" stopColor="#be59ff"/><stop offset="1" stopColor="#8548ff"/></linearGradient>
          <filter id="stellarator-plasma-bloom" x="-25%" y="-50%" width="150%" height="200%"><feGaussianBlur stdDeviation="7"/></filter>
          <linearGradient id="stellarator-metal" x2=".4" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#c9e2ed"/><stop offset=".34" stopColor="#729baa"/><stop offset=".8" stopColor="#2a495e"/><stop offset="1" stopColor="#517587"/></linearGradient>
          <linearGradient id="stellarator-snow" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#ffffff"/><stop offset=".7" stopColor="#d0edf9"/><stop offset="1" stopColor="#a8c9e0"/></linearGradient>
        </defs>
        <ellipse cx="281" cy="185" rx="278" ry="147" fill="url(#stellarator-ice-light)" className="ambient"/>
        <ellipse cx="278" cy="282" rx="205" ry="29" fill="#060f1a" opacity=".55"/>
        <path d="M20 286Q99 267 183 280T338 280T528 287Q477 300 313 301T20 286Z" fill="#9cd4de" opacity=".19"/>
        <g className="stellarator-rotor">
          <g ref={coils} fill="none" strokeLinecap="round" strokeLinejoin="round"></g>
          <g ref={flakes} fill="#eefaff"></g>
        </g>
      </svg>
    </div>
  )
}
