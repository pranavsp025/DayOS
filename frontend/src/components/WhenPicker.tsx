import { useEffect, useRef, useState } from 'react'
import {
  addDays, addMinutes, addMonths, differenceInCalendarDays, differenceInMinutes, eachDayOfInterval,
  endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isToday, startOfDay, startOfMonth, startOfWeek,
} from 'date-fns'
import { ArrowRight, CalendarDays, ChevronLeft, ChevronRight, Clock } from 'lucide-react'
import { hrs } from '../lib/time'

interface Props { start: Date; end: Date; onChange: (start: Date, end: Date) => void }

const CHIPS = [15, 30, 60, 90, 120, 180]
const fmtM = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`

/** "9" "930" "9:30" "1430" "9.30" "2pm" "2:15 pm" → minutes, or null */
function parseTime(raw: string): number | null {
  const t = raw.trim().toLowerCase()
  const m = t.match(/^(\d{1,2})(?:[:.]?(\d{2}))?\s*(am|pm)?$/)
  if (!m) return null
  let h = +m[1]
  const min = m[2] ? +m[2] : 0
  if (m[3] === 'pm' && h < 12) h += 12
  if (m[3] === 'am' && h === 12) h = 0
  return h < 24 && min < 60 ? h * 60 + min : null
}

function useOutside(ref: React.RefObject<HTMLElement | null>, close: () => void) {
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close() }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [ref, close])
}

export default function WhenPicker({ start, end, onChange }: Props) {
  const day = startOfDay(start)
  const startM = differenceInMinutes(start, day)
  const dur = Math.max(differenceInMinutes(end, start), 0)
  const plusDays = differenceInCalendarDays(end, start)

  const setDate = (d: Date) => {
    const shift = differenceInCalendarDays(d, day)
    onChange(addDays(start, shift), addDays(end, shift))
  }
  const setStartM = (m: number) => { const s = addMinutes(day, m); onChange(s, addMinutes(s, dur || 60)) }
  const setEndM = (m: number) => onChange(start, addMinutes(day, m <= startM ? m + 1440 : m))

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-2">
        <DateButton value={day} onPick={setDate} />
        <TimeSelect label="From" value={startM} onPick={setStartM} />
        <ArrowRight size={14} className="text-muted" />
        <TimeSelect label="To" value={startM + dur} onPick={setEndM} from={startM} />
        {plusDays > 0 && <span className="rounded-md bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-400">+{plusDays} day</span>}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {CHIPS.map((m) => (
          <button key={m} type="button" onClick={() => onChange(start, addMinutes(start, m))}
            className={`rounded-lg border px-2.5 py-1 text-xs transition-colors ${dur === m
              ? 'border-accent bg-accent/15 text-accent' : 'border-line text-muted hover:border-accent/50 hover:text-fg'}`}>
            {hrs(m / 60)}
          </button>
        ))}
        <span className="ml-auto text-xs text-muted">
          Duration <span className={`font-semibold ${dur > 0 ? 'text-fg' : 'text-rose-400'}`}>{dur > 0 ? hrs(dur / 60) : '—'}</span>
        </span>
      </div>
    </div>
  )
}

function DateButton({ value, onPick }: { value: Date; onPick: (d: Date) => void }) {
  const [open, setOpen] = useState(false)
  const [month, setMonth] = useState(value)
  const ref = useRef<HTMLDivElement>(null)
  useOutside(ref, () => setOpen(false))
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  })

  return (
    <div ref={ref} className="relative">
      <button type="button" onClick={() => { setMonth(value); setOpen((o) => !o) }}
        className={`flex items-center gap-2 rounded-xl border bg-card px-3 py-2 text-sm transition-colors ${open ? 'border-accent' : 'border-line hover:border-accent/50'}`}>
        <CalendarDays size={15} className="text-accent" />
        {isToday(value) ? 'Today' : format(value, 'EEE, d MMM')}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-50 mt-2 w-64 rounded-2xl border border-line bg-panel p-3 shadow-2xl">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-semibold">{format(month, 'MMMM yyyy')}</span>
            <div className="flex">
              <button type="button" className="btn-ghost !p-1" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={15} /></button>
              <button type="button" className="btn-ghost !p-1" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={15} /></button>
            </div>
          </div>
          <div className="grid grid-cols-7 gap-y-0.5 text-center text-xs">
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => <span key={i} className="pb-1 text-muted">{d}</span>)}
            {days.map((d) => (
              <button key={+d} type="button" onClick={() => { onPick(d); setOpen(false) }}
                className={`mx-auto grid h-8 w-8 place-items-center rounded-lg transition-colors
                  ${isSameDay(d, value) ? 'bg-accent text-white shadow-md shadow-accent/30'
                    : isToday(d) ? 'font-semibold text-accent ring-1 ring-accent/50'
                    : isSameMonth(d, month) ? 'hover:bg-hover' : 'text-muted/40 hover:bg-hover'}`}>
                {format(d, 'd')}
              </button>
            ))}
          </div>
          <div className="mt-2 flex gap-1 border-t border-line pt-2">
            {[['Yesterday', -1], ['Today', 0], ['Tomorrow', 1]].map(([l, n]) => (
              <button key={l} type="button" onClick={() => { onPick(addDays(new Date(), n as number)); setOpen(false) }}
                className="flex-1 rounded-lg py-1 text-xs text-muted hover:bg-hover hover:text-fg">{l}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}

function TimeSelect({ label, value, onPick, from }: { label: string; value: number; onPick: (m: number) => void; from?: number }) {
  const [open, setOpen] = useState(false)
  const [text, setText] = useState(fmtM(value))
  const ref = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  useOutside(ref, () => setOpen(false))
  useEffect(() => setText(fmtM(value)), [value])

  // end-time list starts just after the start time and wraps 24h; start list is the whole day
  const base = from ?? 0
  const opts = Array.from({ length: 96 }, (_, i) => (from !== undefined ? base + (i + 1) * 15 : i * 15))

  useEffect(() => {
    if (open) list.current?.querySelector('[data-sel="true"]')?.scrollIntoView({ block: 'center' })
  }, [open])

  const commit = () => {
    const m = parseTime(text)
    if (m === null) setText(fmtM(value))
    else onPick(m)
  }

  return (
    <div ref={ref} className="relative">
      <div className={`flex items-center gap-1.5 rounded-xl border bg-card px-3 py-2 text-sm transition-colors ${open ? 'border-accent' : 'border-line hover:border-accent/50'}`}>
        <Clock size={14} className="text-muted" />
        <span className="text-[10px] uppercase tracking-wide text-muted">{label}</span>
        <input value={text} onChange={(e) => setText(e.target.value)} onFocus={(e) => { setOpen(true); e.target.select() }}
          onBlur={commit} onKeyDown={(e) => { if (e.key === 'Enter') { commit(); setOpen(false); (e.target as HTMLInputElement).blur() } }}
          className="w-12 bg-transparent font-medium tabular-nums outline-none" />
      </div>
      {open && (
        <div ref={list} className="absolute left-0 top-full z-50 mt-2 max-h-56 w-40 overflow-y-auto rounded-xl border border-line bg-panel p-1 shadow-2xl">
          {opts.map((m) => {
            const sel = m % 1440 === value % 1440
            return (
              <button key={m} type="button" data-sel={sel} onMouseDown={(e) => e.preventDefault()}
                onClick={() => { onPick(m % 1440); setOpen(false) }}
                className={`flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-sm tabular-nums transition-colors ${sel ? 'bg-accent text-white' : 'hover:bg-hover'}`}>
                {fmtM(m % 1440)}
                {from !== undefined && <span className={`text-[10px] ${sel ? 'text-white/70' : 'text-muted'}`}>{hrs((m - base) / 60)}</span>}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
