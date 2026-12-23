import { differenceInMinutes, format } from 'date-fns'

/** Naive local ISO string (backend stores naive local datetimes) */
export const iso = (d: Date) => format(d, "yyyy-MM-dd'T'HH:mm:ss")
export const parse = (s: string) => new Date(s)
export const hrs = (h: number) => {
  const m = Math.round(h * 60)
  return m < 60 ? `${m}m` : `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`
}
export const durH = (a: Date, b: Date) => differenceInMinutes(b, a) / 60

/** Calendar event shown in the views (time log or meeting) */
export interface CalEvent {
  key: string
  kind: 'log' | 'meeting'
  id: number
  title: string
  start: Date
  end: Date
  color: string
  colors: string[] // one per tag, in order
  tags: string[]
  live?: boolean
  status?: 'pending' | 'in_progress' | 'done'
  note?: string // HTML (logs) or plain transcript (meetings)
}

/** Hard-stop gradient: equal bands per colour (vertical stripe / horizontal fill). */
export const bands = (colors: string[], dir = '180deg', mix?: number) => {
  const c = colors.map((x) => (mix ? `color-mix(in srgb, ${x} ${mix}%, var(--panel))` : x))
  if (c.length === 1) return c[0]
  return `linear-gradient(${dir}, ${c.map((x, i) => `${x} ${(i / c.length) * 100}% ${((i + 1) / c.length) * 100}%`).join(', ')})`
}
/** Soft blend for block backgrounds. */
export const blend = (colors: string[], mix: number) =>
  colors.length === 1 ? `color-mix(in srgb, ${colors[0]} ${mix}%, var(--panel))`
    : `linear-gradient(120deg, ${colors.map((x) => `color-mix(in srgb, ${x} ${mix}%, var(--panel))`).join(', ')})`

export const STATUS_COLOR = { pending: '#ef4444', in_progress: '#eab308', done: '#22c55e' } as const
export const STATUS_LABEL = { pending: 'Pending', in_progress: 'In progress', done: 'Done' } as const

/** Assign side-by-side columns to overlapping events (per day). */
export function layoutOverlaps(events: CalEvent[]) {
  const sorted = [...events].sort((a, b) => +a.start - +b.start || +b.end - +a.end)
  const out: { ev: CalEvent; col: number; cols: number }[] = []
  let cluster: { ev: CalEvent; col: number; cols: number }[] = []
  let colEnds: number[] = []
  let clusterEnd = 0
  const flush = () => {
    cluster.forEach((c) => (c.cols = colEnds.length))
    out.push(...cluster)
    cluster = []
    colEnds = []
    clusterEnd = 0
  }
  for (const ev of sorted) {
    if (cluster.length && +ev.start >= clusterEnd) flush()
    let col = colEnds.findIndex((end) => end <= +ev.start)
    if (col === -1) col = colEnds.push(0) - 1
    colEnds[col] = +ev.end
    clusterEnd = Math.max(clusterEnd, +ev.end)
    cluster.push({ ev, col, cols: 1 })
  }
  flush()
  return out
}
