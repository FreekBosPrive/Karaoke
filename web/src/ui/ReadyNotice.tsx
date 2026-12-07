import { useEffect } from 'react'
import { createPortal } from 'react-dom'
import 'animate.css/source/bouncing_entrances/bounceIn.css'

export function ReadyNotice({ songTitle, onDismiss, christmas }: { songTitle?: string; onDismiss: () => void; christmas?: boolean }) {
  useEffect(() => {
    try {
      if (typeof navigator.vibrate === 'function') {
        navigator.vibrate([200, 100, 200])
      }
    } catch {
      // Vibration is optional; never interfere with the Get Ready notice.
    }
  }, [])

  return createPortal(
    <aside className="pointer-events-none fixed inset-0 z-50 grid place-items-center px-5" aria-label="Get Ready">
      <div className={`pointer-events-auto relative w-full max-w-sm px-5 py-4 text-center text-white${christmas ? ' gauss-ready bounceIn' : ''}`}>
        <div className="ready-notice pointer-events-none absolute inset-0 rounded-3xl border-2" aria-hidden="true" />
        {!christmas && <div className="pointer-events-none absolute inset-0" aria-hidden="true">
          {Array.from({ length: 16 }, (_, index) => (
            <span key={index} className="ready-spark-ray" style={{ transform: `rotate(${index * 22.5}deg)` }}>
              <span className="ready-spark" style={{ animationDelay: `${(index % 5) * -0.17}s` }} />
            </span>
          ))}
        </div>}
        <div role="status" className="ready-message relative">
          <div className="text-xs font-black uppercase tracking-[0.3em] text-[var(--accent-a)]">Get Ready</div>
          <div className="mt-1 text-3xl font-black">You’re next!</div>
          {songTitle && <div className="mt-1 break-words text-sm text-white/80">{songTitle}</div>}
        </div>
        <button type="button" className="relative mt-3 min-h-11 rounded-xl bg-[var(--accent-a)] px-5 font-bold text-black" onClick={onDismiss}>
          Got it
        </button>
      </div>
    </aside>,
    document.body,
  )
}
