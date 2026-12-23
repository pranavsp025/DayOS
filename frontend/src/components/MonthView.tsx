import { eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isToday, startOfMonth, startOfWeek } from 'date-fns'
import { type CalEvent, STATUS_COLOR, bands, blend, durH, hrs } from '../lib/time'
import type { Hover } from './HoverCard'
import type { DropFn } from './TimeGrid'
import { useState } from 'react'
import { addMinutes, differenceInMinutes, startOfDay } from 'date-fns'

interface Props { cursor: Date; events: CalEvent[]; onDayClick: (d: Date) => void; onEventClick: (e: CalEvent) => void; onHover: (h: Hover | null) => void; onDrop: DropFn }

export default function MonthView({ cursor, events, onDayClick, onEventClick, onHover, onDrop }: Props) {
  const [dragEv, setDragEv] = useState<CalEvent | null>(null)
  const [over, setOver] = useState<number | null>(null)
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(cursor), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(cursor), { weekStartsOn: 1 }),
  })
  return (
    <div className="flex h-full flex-col">
      <div className="grid grid-cols-7 border-b border-line">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => (
          <div key={d} className="py-3 text-center text-xs font-medium text-muted">{d}</div>
        ))}
      </div>
      <div className="grid flex-1 grid-cols-7" style={{ gridAutoRows: '1fr' }}>
        {days.map((d) => {
          const evs = events.filter((e) => isSameDay(e.start, d)).sort((a, b) => +a.start - +b.start)
          const total = evs.reduce((s, e) => s + durH(e.start, e.end), 0)
          return (
            <div key={+d} onClick={() => onDayClick(d)}
              onDragOver={(e) => { if (dragEv) { e.preventDefault(); setOver(+d) } }}
              onDragLeave={() => setOver((o) => (o === +d ? null : o))}
              onDrop={(e) => {
                e.preventDefault(); setOver(null)
                if (!dragEv || isSameDay(dragEv.start, d)) return setDragEv(null)
                const ns = addMinutes(startOfDay(d), differenceInMinutes(dragEv.start, startOfDay(dragEv.start)))
                onDrop(dragEv, ns, addMinutes(ns, differenceInMinutes(dragEv.end, dragEv.start)), e.clientX, e.clientY)
                setDragEv(null)
              }}
              className={`group min-h-0 cursor-pointer overflow-hidden border-b border-r border-line p-2 transition-colors hover:bg-hover/50 ${isSameMonth(d, cursor) ? '' : 'opacity-40'} ${over === +d ? '!bg-accent/15 ring-2 ring-inset ring-accent' : ''}`}>
              <div className="mb-1 flex items-center justify-between">
                <span className={`grid h-7 w-7 place-items-center rounded-lg text-sm ${isToday(d) ? 'bg-accent font-semibold text-white' : ''}`}>
                  {format(d, 'd')}
                </span>
                {total > 0 && (
                  <span className="text-[10px] text-muted opacity-0 transition-opacity group-hover:opacity-100">{hrs(total)}</span>
                )}
              </div>
              <div className="flex flex-col gap-1">
                {evs.slice(0, 3).map((e) => (
                  <button key={e.key} draggable
                    onDragStart={(ev) => { ev.dataTransfer.effectAllowed = 'copyMove'; onHover(null); setDragEv(e) }}
                    onDragEnd={() => { setDragEv(null); setOver(null) }}
                    onMouseEnter={(m) => onHover({ ev: e, rect: m.currentTarget.getBoundingClientRect() })} onMouseLeave={() => onHover(null)}
                    onClick={(ev) => { ev.stopPropagation(); onEventClick(e) }}
                    className="deep flex items-center gap-1.5 truncate rounded-md px-1.5 py-0.5 text-left text-[11px] transition hover:brightness-125"
                    style={{ background: blend(e.colors, 36) }}>
                    <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${e.live ? 'animate-pulse' : ''}`} style={{ background: bands(e.colors, '90deg') }} />
                    <span className="truncate">{e.title}</span>
                    <span className="ml-auto shrink-0 text-[10px] text-muted">{format(e.start, 'HH:mm')}</span>
                    {e.status && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[e.status] }} />}
                  </button>
                ))}
                {evs.length > 3 && <span className="px-1.5 text-[10px] text-muted">+{evs.length - 3} more</span>}
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
