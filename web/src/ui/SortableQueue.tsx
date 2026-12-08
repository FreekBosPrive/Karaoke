import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { motion, useReducedMotion } from 'framer-motion'

const queueButton = 'min-h-10 rounded-lg border border-white/10 bg-black/30 px-2 text-xs font-semibold text-white/80 hover:bg-black/40 disabled:opacity-40'

export function SortableQueue<Entry extends { id: string }>({ queue, getLabel, getRowSurface, renderRow, onReorder, disabled = false, ...heading }: { queue: Entry[]; getLabel: (entry: Entry) => string; getRowSurface?: (entry: Entry) => string | undefined; renderRow: (entry: Entry, label: string) => ReactNode; onReorder: (entryId: string, targetEntryId: string) => Promise<void>; disabled?: boolean; "aria-labelledby": string }) {
  const [draggedId, setDraggedId] = useState<string>()
  const [targetIndex, setTargetIndex] = useState<number>()
  const [preview, setPreview] = useState<{ left: number; top: number; width: number }>()
  const [saving, setSaving] = useState(false)
  const pointer = useRef<{ id: number; y: number; offsetX: number; offsetY: number; width: number; height: number }>(null)
  const list = useRef<HTMLOListElement>(null)
  const reduceMotion = useReducedMotion()
  const from = queue.findIndex(entry => entry.id === draggedId)
  const orderedQueue = [...queue]
  if (from >= 0 && targetIndex !== undefined && from !== targetIndex) {
    const [entry] = orderedQueue.splice(from, 1)
    orderedQueue.splice(targetIndex, 0, entry)
  }

  const clearDrag = useCallback(() => {
    pointer.current = null
    setDraggedId(undefined)
    setTargetIndex(undefined)
    setPreview(undefined)
  }, [])

  const finishDrag = useCallback(async (entryId: string, index?: number) => {
    const targetEntryId = list.current?.querySelector<HTMLElement>(`[data-queue-index="${index}"]`)?.dataset.hostQueueEntry
    if (!targetEntryId || targetEntryId === entryId) {
      clearDrag()
      return
    }
    pointer.current = null
    setPreview(undefined)
    setTargetIndex(index)
    setSaving(true)
    try {
      await onReorder(entryId, targetEntryId)
    } finally {
      clearDrag()
      setSaving(false)
    }
  }, [clearDrag, onReorder])

  useEffect(() => {
    if (!draggedId || !pointer.current) return
    const destinationAt = (y: number) => {
      const position = pointer.current
      if (!position || !list.current) return undefined
      const center = y - position.offsetY + position.height / 2 - list.current.getBoundingClientRect().top
      return [...list.current.querySelectorAll<HTMLElement>('[data-host-queue-entry]')].filter(row =>
        row.dataset.hostQueueEntry !== draggedId && center > row.offsetTop + row.offsetHeight / 2,
      ).length
    }
    const move = (event: PointerEvent) => {
      const position = pointer.current
      if (event.pointerId !== position?.id) return
      position.y = event.clientY
      setPreview({ left: event.clientX - position.offsetX, top: event.clientY - position.offsetY, width: position.width })
      setTargetIndex(destinationAt(event.clientY))
    }
    const drop = (event: PointerEvent) => {
      if (event.pointerId !== pointer.current?.id) return
      void finishDrag(draggedId, destinationAt(event.clientY))
    }
    const cancel = (event: PointerEvent) => {
      if (event.pointerId === pointer.current?.id) clearDrag()
    }
    let frame: number
    const scroll = () => {
      const position = pointer.current
      if (position) {
        const edge = 56
        const distance = position.y < edge ? position.y - edge : Math.max(0, position.y - (window.innerHeight - edge))
        if (distance) {
          window.scrollBy(0, Math.sign(distance) * Math.min(20, Math.ceil(Math.abs(distance) / 4)))
          setTargetIndex(destinationAt(position.y))
        }
      }
      frame = window.requestAnimationFrame(scroll)
    }
    frame = window.requestAnimationFrame(scroll)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', drop)
    window.addEventListener('pointercancel', cancel)
    const interrupt = () => { if (pointer.current) clearDrag() }
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') interrupt() }
    window.addEventListener('blur', interrupt)
    window.addEventListener('keydown', escape)
    return () => {
      window.cancelAnimationFrame(frame)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', drop)
      window.removeEventListener('pointercancel', cancel)
      window.removeEventListener('blur', interrupt)
      window.removeEventListener('keydown', escape)
    }
  }, [draggedId, clearDrag, finishDrag])

  return (
    <ol {...heading} ref={list} className="relative mt-3 flex flex-col gap-2">
      {orderedQueue.map((entry, index) => {
        const label = getLabel(entry)
        const held = draggedId === entry.id && !saving
        const rowClass = 'grid min-w-0 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 rounded-xl border p-3'
        const surface = getRowSurface?.(entry)
        const contents = (
          <>
            <button
              type="button"
              data-queue-grip
              aria-label={`Drag to reorder ${label}`}
              aria-pressed={held}
              title="Drag to reorder, or press Space then use the arrow keys"
              disabled={disabled || queue.length < 2}
              className={`${queueButton} touch-none select-none cursor-grab active:cursor-grabbing`}
              onKeyDown={event => {
                if (disabled || saving || pointer.current || (draggedId && !held)) return
                if (event.key === ' ' || event.key === 'Enter') {
                  event.preventDefault()
                  if (event.repeat) return
                  if (held) void finishDrag(entry.id, targetIndex)
                  else setDraggedId(entry.id)
                } else if (held && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) {
                  event.preventDefault()
                  const next = index + (event.key === 'ArrowUp' ? -1 : 1)
                  if (next >= 0 && next < queue.length) {
                    const grip = event.currentTarget
                    setTargetIndex(next)
                    requestAnimationFrame(() => grip.focus({ preventScroll: true }))
                  }
                } else if (held && (event.key === 'Escape' || event.key === 'Tab')) {
                  clearDrag()
                }
              }}
            >
              ⠿
            </button>
        {renderRow(entry, label)}
          </>
        )
        return (
          <motion.li
            key={entry.id}
            layout={reduceMotion ? false : 'position'}
            transition={{ layout: { duration: .18, ease: 'easeOut' } }}
            data-host-queue-entry={entry.id}
            data-queue-index={queue.indexOf(entry)}
            className={`${rowClass} ${held && preview ? 'border-dashed border-[var(--accent-a)] bg-white/5' : surface ?? 'border-white/10 bg-black/30'} ${held && !preview ? 'ring-1 ring-[var(--accent-a)]' : ''}`}
            onPointerDown={event => {
              if (disabled || saving || draggedId || pointer.current || queue.length < 2 || !event.isPrimary || event.button !== 0) return
              const button = (event.target as Element).closest('button')
              if (button && !button.hasAttribute('data-queue-grip')) return
              const { left, top, width, height } = event.currentTarget.getBoundingClientRect()
              event.preventDefault()
              pointer.current = { id: event.pointerId, y: event.clientY, offsetX: event.clientX - left, offsetY: event.clientY - top, width, height }
              setPreview({ left, top, width })
              setDraggedId(entry.id)
            }}
          >
            <div className={held && preview ? 'invisible contents' : 'contents'}>{contents}</div>
            {held && preview && createPortal(
              <div aria-hidden="true" inert className={`${rowClass} ${surface ?? 'border-white/10'} pointer-events-none fixed z-50 bg-slate-950 opacity-85 shadow-2xl ring-1 ring-[var(--accent-a)]`} style={preview}>{contents}</div>,
              document.body,
            )}
          </motion.li>
        )
      })}
    </ol>
  )
}
