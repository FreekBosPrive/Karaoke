import { lazy, Suspense, useEffect, useState } from 'react'
import { motion, useReducedMotion } from 'framer-motion'

const ChristmasStageIdle = lazy(() => import('./ChristmasStageIdle'))
const VIDEO_DURATION_MS = 30_000
const WELCOME_DURATION_MS = 15_000

export function PrePartyPresentation({ christmas, welcomeImageUrl }: { christmas: boolean; welcomeImageUrl?: string }) {
  const [welcome, setWelcome] = useState(false)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    let timer: number
    const showWelcome = () => {
      setWelcome(true)
      timer = window.setTimeout(showVideo, WELCOME_DURATION_MS)
    }
    const showVideo = () => {
      setWelcome(false)
      timer = window.setTimeout(showWelcome, VIDEO_DURATION_MS)
    }
    timer = window.setTimeout(showWelcome, VIDEO_DURATION_MS)
    return () => window.clearTimeout(timer)
  }, [])

  return <>
    <motion.div aria-hidden={!welcome} className={`pointer-events-none absolute inset-0 z-[21] ${christmas ? 'gauss-stage-welcome' : 'bg-black'}`}
      initial={false} animate={{ opacity: welcome ? 1 : 0 }} transition={{ duration: reducedMotion ? 0 : .9, ease: 'easeInOut' }}>
      {christmas ? <Suspense fallback={null}><ChristmasStageIdle animate={welcome} showLeader={false} /></Suspense> :
        <div className="absolute inset-x-4 bottom-6 top-24 bg-contain bg-center bg-no-repeat sm:inset-x-8"
          style={{ backgroundImage: `url(${welcomeImageUrl ?? '/images/karaoke-party-welcome.png'})` }} />}
    </motion.div>
  </>
}

export function PartyVideoBorder({ christmas, preParty }: { christmas: boolean; preParty: boolean }) {
  if (!christmas && !preParty) return null
  return <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[22] overflow-hidden">
    {christmas ? <img className="party-christmas-border" src="/images/christmas-party-border.png" alt="" /> : <>
      <div className="pre-party-theme-corner pre-party-theme-corner-left" />
      <div className="pre-party-theme-corner pre-party-theme-corner-right" />
    </>}
  </div>
}
