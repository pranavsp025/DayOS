import { useEffect, useRef, useState } from 'react'
import { addMinutes, differenceInMinutes, format, isSameDay, isToday, startOfDay } from 'date-fns'
import { type CalEvent, STATUS_COLOR, bands, blend, durH, hrs, layoutOverlaps } from '../lib/time'
import type { Hover } from './HoverCard'
import { getPrefs } from '../lib/prefs'

const HOUR = 56 // px per hour
const SNAP = 15 // minutes

export type DropFn = (ev: CalEvent, start: Date, end: Date, x: number, y: number) => void

interface Props {
  days: Date[]; events: CalEvent[]
  onCreate: (s: Date, e: Date) => void; onEventClick: (e: CalEvent) => void
  onHover: (h: Hover | null) => void; onDrop: DropFn
}

/** dragging an existing block */
interface Move { ev: CalEvent; offset: number; dur: number; day: Date; start: number; x0: number; y0: number; moved: boolean }

const snap = (m: number) => Math.round(m / SNAP) * SNAP

export default function TimeGrid({ days, events, onCreate, onEventClick, onHover, onDrop }: Props) {
  const scroller = useRef<HTMLDivElement>(null)
  const [drag, setDrag] = useState<{ day: Date; a: number; b: number } | null>(null)
  const [mv, setMv] = useState<Move | null>(null)
  const [now, setNow] = useState(new Date())

  useEffect(() => { scroller.current?.scrollTo({ top: HOUR * getPrefs().startHour }) }, [])
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 60_000); return () => clearInterval(t) }, [])

  const rawMinutes = (e: React.MouseEvent, el: HTMLElement) => ((e.clientY - el.getBoundingClientRect().top) / HOUR) * 60
  const minutesAt = (e: React.MouseEvent) => Math.max(0, Math.min(1440, snap(rawMinutes(e, e.currentTarget as HTMLElement))))

  const startMove = (e: React.MouseEvent, ev: CalEvent) => {
    e.stopPropagation()
    if (e.button !== 0) return
    onHover(null)
    const col = (e.currentTarget as HTMLElement).parentElement!
    const startM = differenceInMinutes(ev.start, startOfDay(ev.start))
    setMv({ ev, offset: rawMinutes(e, col) - startM, dur: differenceInMinutes(ev.end, ev.start), day: ev.start, start: startM, x0: e.clientX, y0: e.clientY, moved: false })
  }

  const onColMove = (e: React.MouseEvent, d: Date) => {
    if (mv) {
      const moved = mv.moved || Math.abs(e.clientX - mv.x0) + Math.abs(e.clientY - mv.y0) > 4
      const start = Math.max(0, Math.min(1440 - Math.min(mv.dur, 1440), snap(rawMinutes(e, e.currentTarget as HTMLElement) - mv.offset)))
      setMv({ ...mv, day: d, start, moved })
    } else if (drag && isSameDay(drag.day, d)) {
      setDrag({ ...drag, b: minutesAt(e) })
    }
  }

  const onUp = (e: React.MouseEvent) => {
    if (mv) {
      const m = mv
      setMv(null)
      if (!m.moved) return onEventClick(m.ev)
      const ns = addMinutes(startOfDay(m.day), m.start)
      if (+ns !== +m.ev.start) onDrop(m.ev, ns, addMinutes(ns, m.dur), e.clientX, e.clientY)
      return
    }
    if (!drag) return
    const [a, b] = [Math.min(drag.a, drag.b), Math.max(drag.a, drag.b)]
    const d0 = startOfDay(drag.day)
    onCreate(addMinutes(d0, a), addMinutes(d0, b > a ? b : a + 60))
    setDrag(null)
  }
  const cancel = () => { setMv(null); setDrag(null) }

  const dayTotal = (d: Date) => events.filter((e) => isSameDay(e.start, d)).reduce((s, e) => s + durH(e.start, e.end), 0)

  return (
    <div className="flex h-full flex-col">
      {/* day headers */}
      <div className="flex border-b border-line pl-14">
        {days.map((d) => {
          const t = dayTotal(d)
          return (
            <div key={+d} className="group flex-1 py-3 text-center">
              <p className="text-xs text-muted">{format(d, 'EEE')}</p>
              <p className={`mx-auto mt-1 grid h-8 w-8 place-items-center rounded-lg text-lg font-semibold ${isToday(d) ? 'bg-accent text-white shadow-md shadow-accent/30' : ''}`}>
                {format(d, 'd')}
              </p>
              <p className="mt-1 h-4 text-[10px] text-muted">{t > 0 ? hrs(t) : ''}</p>
            </div>
          )
        })}
      </div>

      <div ref={scroller} className={`relative flex-1 overflow-y-auto select-none ${mv?.moved ? 'cursor-grabbing' : ''}`}
        onMouseUp={onUp} onMouseLeave={cancel}>
        <div className="relative flex" style={{ height: HOUR * 24 }}>
          {/* hour labels */}
          <div className="w-14 shrink-0">
            {Array.from({ length: 24 }, (_, h) => (
              <div key={h} className="relative text-right text-[10px] text-muted" style={{ height: HOUR }}>
                {h > 0 && <span className="absolute -top-2 right-2">{String(h).padStart(2, '0')}:00</span>}
              </div>
            ))}
          </div>

          {days.map((d) => {
            const placed = layoutOverlaps(events.filter((e) => isSameDay(e.start, d)))
            const isDrag = drag && isSameDay(drag.day, d)
            const ghost = mv?.moved && isSameDay(mv.day, d) ? mv : null
            return (
              <div key={+d} className={`relative flex-1 border-l border-line ${mv ? '' : 'cursor-crosshair'}`}
                onMouseDown={(e) => { if (e.button === 0) { const m = minutesAt(e); setDrag({ day: d, a: m, b: m }) } }}
                onMouseMove={(e) => onColMove(e, d)}>
                {Array.from({ length: 24 }, (_, h) => (
                  <div key={h} className="border-b border-line/60" style={{ height: HOUR }} />
                ))}

                {isToday(d) && (
                  <div className="pointer-events-none absolute inset-x-0 z-20 flex items-center"
                    style={{ top: ((now.getHours() * 60 + now.getMinutes()) / 60) * HOUR }}>
                    <span className="-ml-1 h-2 w-2 rounded-full bg-rose-500" />
                    <span className="h-px flex-1 bg-rose-500" />
                  </div>
                )}

                {placed.map(({ ev, col, cols }) => {
                  const startM = ev.start.getHours() * 60 + ev.start.getMinutes()
                  const endM = isSameDay(ev.start, ev.end) ? ev.end.getHours() * 60 + ev.end.getMinutes() : 1440
                  const h = Math.max(((endM - startM) / 60) * HOUR, 20)
                  const dragging = mv?.moved && mv.ev.key === ev.key
                  return (
                    <button key={ev.key}
                      onMouseDown={(e) => startMove(e, ev)}
                      onMouseEnter={(m) => !mv && onHover({ ev, rect: m.currentTarget.getBoundingClientRect() })} onMouseLeave={() => onHover(null)}
                      className={`group absolute z-10 cursor-grab overflow-hidden rounded-lg py-1 pl-2.5 pr-2 text-left text-xs transition hover:z-30 hover:shadow-xl hover:brightness-110 ${dragging ? 'opacity-35' : ''}`}
                      style={{
                        top: (startM / 60) * HOUR + 1, height: h - 2,
                        left: `calc(${(col / cols) * 100}% + 2px)`, width: `calc(${100 / cols}% - 4px)`,
                        background: blend(ev.colors, 28),
                      }}>
                      <span className="absolute inset-y-0 left-0 w-[4px]" style={{ background: bands(ev.colors) }} />
                      <p className="flex items-center gap-1 truncate font-medium">
                        {ev.live && <span className="h-1.5 w-1.5 shrink-0 animate-pulse rounded-full bg-rose-500" />}
                        {ev.status && <span className="h-2 w-2 shrink-0 rounded-full ring-2 ring-black/20" style={{ background: STATUS_COLOR[ev.status] }} />}
                        {ev.title}
                      </p>
                      {h > 34 && <p className="truncate text-[10px] text-muted">{format(ev.start, 'HH:mm')} – {format(ev.end, 'HH:mm')}</p>}
                    </button>
                  )
                })}

                {ghost && (
                  <div className="pointer-events-none absolute inset-x-1 z-40 rounded-lg border-2 border-dashed px-2 py-1 text-xs font-medium shadow-2xl"
                    style={{
                      top: (ghost.start / 60) * HOUR, height: Math.max((Math.min(ghost.dur, 1440 - ghost.start) / 60) * HOUR, 20),
                      borderColor: ghost.ev.color, background: blend(ghost.ev.colors, 40),
                    }}>
                    <p className="truncate">{ghost.ev.title}</p>
                    <p className="text-[10px] text-muted">
                      {format(addMinutes(startOfDay(d), ghost.start), 'HH:mm')} – {format(addMinutes(startOfDay(d), ghost.start + ghost.dur), 'HH:mm')}
                    </p>
                  </div>
                )}

                {isDrag && drag.a !== drag.b && (
                  <div className="pointer-events-none absolute inset-x-1 z-20 rounded-lg border border-accent bg-accent/25 px-2 py-1 text-[10px] font-medium"
                    style={{ top: (Math.min(drag.a, drag.b) / 60) * HOUR, height: (Math.abs(drag.b - drag.a) / 60) * HOUR }}>
                    {hrs(Math.abs(drag.b - drag.a) / 60)}
                  </div>
                )}
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}
