import { useEffect } from 'react'
import { format, isSameDay } from 'date-fns'
import { Copy, MoveRight, X } from 'lucide-react'
import type { CalEvent } from '../lib/time'

export interface Drop { ev: CalEvent; start: Date; end: Date; x: number; y: number }

interface Props extends Drop { onMove: () => void; onDuplicate?: () => void; onCancel: () => void }

/** Small popover shown where a calendar block was dropped. */
export default function DropMenu({ ev, start, end, x, y, onMove, onDuplicate, onCancel }: Props) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel()
      if (e.key === 'Enter' || e.key.toLowerCase() === 'm') onMove()
      if (e.key.toLowerCase() === 'd' && onDuplicate) onDuplicate()
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onMove, onDuplicate, onCancel])

  const W = 232
  const left = Math.min(x + 8, window.innerWidth - W - 8)
  const top = Math.min(y + 8, window.innerHeight - 190)
  const sameDay = isSameDay(start, ev.start)

  const item = 'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition-colors hover:bg-hover'
  const kbd = 'ml-auto rounded border border-line px-1 text-[10px] text-muted'

  return (
    <div className="fixed inset-0 z-50" onMouseDown={onCancel}>
      <div className="absolute rounded-2xl border border-line bg-panel p-1.5 shadow-2xl" style={{ left, top, width: W }}
        onMouseDown={(e) => e.stopPropagation()}>
        <div className="px-2.5 pb-1.5 pt-1">
          <p className="truncate text-xs font-semibold">{ev.title}</p>
          <p className="text-[11px] text-muted">
            <span className="line-through opacity-60">{format(ev.start, sameDay ? 'HH:mm' : 'EEE d, HH:mm')}</span>
            {' → '}
            <span className="text-fg">{format(start, sameDay ? 'HH:mm' : 'EEE d, HH:mm')}–{format(end, 'HH:mm')}</span>
          </p>
        </div>
        <button className={item} onClick={onMove}><MoveRight size={15} className="text-accent" />Move here<span className={kbd}>M</span></button>
        {onDuplicate && (
          <button className={item} onClick={onDuplicate}><Copy size={15} className="text-emerald-400" />Duplicate here<span className={kbd}>D</span></button>
        )}
        <button className={`${item} text-muted`} onClick={onCancel}><X size={15} />Cancel<span className={kbd}>Esc</span></button>
      </div>
    </div>
  )
}
