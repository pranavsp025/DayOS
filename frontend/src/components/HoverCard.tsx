import { format } from 'date-fns'
import { type CalEvent, STATUS_COLOR, STATUS_LABEL, durH, hrs } from '../lib/time'

export interface Hover { ev: CalEvent; rect: DOMRect }

const W = 288 // card width (w-72)

/** Floating preview shown while hovering a calendar event. */
export default function HoverCard({ ev, rect }: Hover) {
  const right = rect.right + 8 + W < window.innerWidth
  const left = right ? rect.right + 8 : Math.max(8, rect.left - W - 8)
  const top = Math.min(Math.max(8, rect.top), window.innerHeight - 260)
  const transcript = ev.kind === 'meeting' && ev.note ? ev.note.split('\n').slice(-6).join('\n') : ''

  return (
    <div className="pointer-events-none fixed z-40 w-72 rounded-2xl border border-line bg-panel/95 p-4 shadow-2xl backdrop-blur"
      style={{ left, top, borderTop: `3px solid ${ev.color}` }}>
      <p className="font-semibold leading-snug">{ev.title}</p>
      <p className="mt-0.5 text-xs text-muted">
        {format(ev.start, 'EEE d MMM, HH:mm')} – {format(ev.end, 'HH:mm')} · <span className="text-fg">{hrs(durH(ev.start, ev.end))}</span>
      </p>

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {ev.status && (
          <span className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold"
            style={{ background: STATUS_COLOR[ev.status] + '22', color: STATUS_COLOR[ev.status] }}>
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_COLOR[ev.status] }} />
            {STATUS_LABEL[ev.status]}
          </span>
        )}
        {ev.live && <span className="rounded-md bg-rose-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-rose-400">● LIVE</span>}
        {ev.tags.map((t) => (
          <span key={t} className="rounded-md bg-card px-1.5 py-0.5 text-[10px] text-muted">{t}</span>
        ))}
      </div>

      {ev.kind === 'log' && ev.note && (
        <div className="note-content mt-3 max-h-48 overflow-hidden border-t border-line pt-2 text-xs"
          dangerouslySetInnerHTML={{ __html: ev.note }} />
      )}
      {transcript && (
        <pre className="mt-3 max-h-40 overflow-hidden whitespace-pre-wrap border-t border-line pt-2 font-mono text-[10px] text-muted">{transcript}</pre>
      )}
      {!ev.note && <p className="mt-3 text-xs italic text-muted">No notes</p>}
    </div>
  )
}
