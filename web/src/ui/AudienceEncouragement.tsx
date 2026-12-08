import { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion'
import { createAudiencePromptTimer } from './audiencePrompts'

export function AudienceEncouragement({ lastReactionId }: { lastReactionId?: string }) {
  const [text, setText] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof createAudiencePromptTimer> | null>(null)
  const reducedMotion = useReducedMotion()

  useEffect(() => {
    const current = createAudiencePromptTimer(setText)
    timer.current = current
    return () => { current.stop(); timer.current = null }
  }, [])

  useEffect(() => { timer.current?.activity() }, [lastReactionId])

  return <div className="pointer-events-none absolute inset-x-0 bottom-8 z-[55] flex justify-center px-[clamp(8rem,13vw,15rem)]" aria-live="polite">
    <AnimatePresence>
      {text && <motion.div key={text} initial={{ opacity: 0, y: reducedMotion ? 0 : 12 }} animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0, y: reducedMotion ? 0 : 8 }} transition={{ duration: reducedMotion ? 0 : .4 }}
        className="flex items-center justify-center gap-3 rounded-full border border-amber-200/50 bg-black/85 px-6 py-3 text-center text-[clamp(1rem,1.8vw,2rem)] font-bold text-amber-100 shadow-lg">
        <span>{text}</span>
        <span aria-hidden="true" className="flex shrink-0 items-center whitespace-nowrap">
          <span>📱</span>
          <motion.span className="inline-block" animate={reducedMotion ? { x: 0 } : { x: [0, -8, 0] }}
            transition={reducedMotion ? { duration: 0 } : { duration: 1.8, repeat: Infinity, ease: 'easeInOut' }}>👈</motion.span>
        </span>
      </motion.div>}
    </AnimatePresence>
  </div>
}
