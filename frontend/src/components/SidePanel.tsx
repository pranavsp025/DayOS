import { useState } from 'react'
import Performance from './Performance'
import {
  addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth,
  isToday, startOfMonth, startOfWeek,
} from 'date-fns'
import { Check, ChevronLeft, ChevronRight, Circle, CircleDot } from 'lucide-react'
import { api, type Stats, type Status, type Tag, type Task, type TimeLog } from '../lib/api'
import { durH, hrs, parse } from '../lib/time'

const STATUS: { key: Status | 'all'; label: string }[] = [
  { key: 'all', label: 'All' }, { key: 'pending', label: 'Pending' },
  { key: 'in_progress', label: 'Active' }, { key: 'done', label: 'Done' },
]
const NEXT: Record<Status, Status> = { pending: 'in_progress', in_progress: 'done', done: 'pending' }
const ICON = { pending: Circle, in_progress: CircleDot, done: Check }

interface Props {
  cursor: Date; setCursor: (d: Date) => void
  tasks: Task[]; tags: Tag[]; logs: TimeLog[]; stats: Stats | null
  tagColor: (n?: string) => string
  onTaskChange: () => void; onTaskClick: (t: Task) => void
}

export default function SidePanel(p: Props) {
  return (
    <aside className="relative z-10 m-3 hidden w-72 shrink-0 flex-col gap-3 overflow-y-auto lg:flex">
      <MiniCal cursor={p.cursor} setCursor={p.setCursor} />
      <TaskList {...p} />
      <HoursSummary stats={p.stats} tagColor={p.tagColor} tasks={p.tasks} tags={p.tags} />
    </aside>
  )
}

function MiniCal({ cursor, setCursor }: Pick<Props, 'cursor' | 'setCursor'>) {
  const [month, setMonth] = useState(cursor)
  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(month), { weekStartsOn: 1 }),
    end: endOfWeek(endOfMonth(month), { weekStartsOn: 1 }),
  })
  return (
    <section className="rounded-2xl border border-line bg-panel p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-semibold">{format(month, 'MMMM yyyy')}</h3>
        <div className="flex">
          <button className="btn-ghost !p-1" onClick={() => setMonth(addMonths(month, -1))}><ChevronLeft size={16} /></button>
          <button className="btn-ghost !p-1" onClick={() => setMonth(addMonths(month, 1))}><ChevronRight size={16} /></button>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
        {['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'].map((d) => <span key={d} className="pb-1 text-muted">{d}</span>)}
        {days.map((d) => (
          <button key={+d} onClick={() => setCursor(d)}
            className={`mx-auto grid h-8 w-8 place-items-center rounded-lg transition-colors
              ${isSameDay(d, cursor) ? 'bg-accent text-white shadow-md shadow-accent/30'
                : isToday(d) ? 'text-accent font-semibold ring-1 ring-accent/50'
                : isSameMonth(d, month) ? 'hover:bg-hover' : 'text-muted/40 hover:bg-hover'}`}>
            {format(d, 'd')}
          </button>
        ))}
      </div>
    </section>
  )
}

function TaskList({ tasks, logs, tagColor, onTaskChange, onTaskClick }: Props) {
  const [filter, setFilter] = useState<Status | 'all'>('pending')
  const shown = tasks.filter((t) => filter === 'all' || t.status === filter)
  const hoursFor = (id: number) =>
    logs.filter((l) => l.task_id === id).reduce((s, l) => s + durH(parse(l.start), parse(l.end)), 0)

  const cycle = async (t: Task) => { await api.updateTask(t.id, { status: NEXT[t.status] }); onTaskChange() }

  return (
    <section className="flex min-h-48 flex-1 flex-col rounded-2xl border border-line bg-panel p-4">
      <h3 className="mb-3 font-semibold">Tasks</h3>
      <div className="mb-3 flex gap-1 rounded-xl bg-card p-1 text-xs">
        {STATUS.map((s) => (
          <button key={s.key} onClick={() => setFilter(s.key)}
            className={`flex-1 rounded-lg py-1 transition-colors ${filter === s.key ? 'bg-accent text-white' : 'text-muted hover:text-fg'}`}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="-mr-2 flex flex-col gap-2 overflow-y-auto pr-2">
        {shown.length === 0 && <p className="py-6 text-center text-sm text-muted">Nothing here ✨</p>}
        {shown.map((t) => {
          const Icon = ICON[t.status]
          const h = hoursFor(t.id)
          return (
            <div key={t.id} onClick={() => onTaskClick(t)}
              className="group flex cursor-pointer items-center gap-3 rounded-xl bg-card p-3 transition-colors hover:bg-hover">
              <button title="Change status" onClick={(e) => { e.stopPropagation(); cycle(t) }}
                className={`shrink-0 ${t.status === 'done' ? 'text-emerald-400' : t.status === 'in_progress' ? 'text-amber-400' : 'text-muted'} hover:scale-110 transition`}>
                <Icon size={18} />
              </button>
              <div className="min-w-0 flex-1">
                <p className={`truncate text-sm font-medium ${t.status === 'done' ? 'line-through text-muted' : ''}`}>{t.title}</p>
                <div className="mt-1 flex flex-wrap gap-1">
                  {t.tags.map((tg) => (
                    <span key={tg} className="rounded-md px-1.5 text-[10px] font-medium"
                      style={{ background: tagColor(tg) + '26', color: tagColor(tg) }}>{tg}</span>
                  ))}
                </div>
              </div>
              {h > 0 && <span className="text-xs text-muted">{hrs(h)}</span>}
            </div>
          )
        })}
      </div>
    </section>
  )
}

function HoursSummary({ stats, tagColor, tasks, tags }: { stats: Stats | null; tagColor: (n?: string) => string; tasks: Task[]; tags: Tag[] }) {
  const [open, setOpen] = useState(false)
  if (!stats) return null
  const max = Math.max(...Object.values(stats.by_tag), 1)
  return (
    <>
    {open && <Performance tasks={tasks} tags={tags} onClose={() => setOpen(false)} />}
    <section onClick={() => setOpen(true)} title="Open detailed work performance"
      className="group cursor-pointer rounded-2xl border border-line bg-panel p-4 hover:-translate-y-0.5 hover:border-accent/50">
      <div className="mb-3 flex items-baseline justify-between">
        <h3 className="font-semibold">Hours <span className="text-xs font-normal text-muted opacity-0 transition group-hover:opacity-100">details →</span></h3>
        <span className="text-2xl font-bold text-accent">{hrs(stats.total)}</span>
      </div>
      {Object.keys(stats.by_tag).length === 0 && <p className="text-sm text-muted">No time logged in this range.</p>}
      <div className="flex flex-col gap-2.5">
        {Object.entries(stats.by_tag).map(([tag, h]) => (
          <div key={tag} title={`${tag}: ${hrs(h)}`}>
            <div className="mb-1 flex justify-between text-xs">
              <span className="capitalize">{tag}</span><span className="text-muted">{hrs(h)}</span>
            </div>
            <div className="h-1.5 rounded-full bg-card">
              <div className="h-full origin-left animate-grow-x rounded-full transition-[width] duration-500" style={{ width: `${(h / max) * 100}%`, background: tagColor(tag) }} />
            </div>
          </div>
        ))}
      </div>
    </section>
    </>
  )
}
