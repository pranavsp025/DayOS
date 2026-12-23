import { useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  addDays, eachDayOfInterval, endOfMonth, endOfWeek, format, isAfter, isWeekend,
  startOfDay, startOfMonth, startOfWeek, subDays, subMonths, subWeeks,
} from 'date-fns'
import { Activity, CalendarCheck, Clock, Flame, Layers, Moon, Sparkles, Target, Timer, Trophy, X, Zap } from 'lucide-react'
import { api, type Meeting, type Tag, type Task, type TimeLog } from '../lib/api'
import { STATUS_COLOR, hrs, iso, parse } from '../lib/time'
import { getPrefs } from '../lib/prefs'

// Category palette (validated: CVD + contrast on light & dark surfaces)
const CAT = { work: { label: 'Work', color: '#8b5cf6' }, other: { label: 'Other', color: '#d97706' }, meeting: { label: 'Meetings', color: '#0891b2' } } as const
type Cat = keyof typeof CAT
type Entry = { s: Date; e: Date; h: number; cat: Cat; tags: string[]; label: string; task?: Task }

const RANGES = {
  week: { label: 'This week', get: (n: Date) => [startOfWeek(n, { weekStartsOn: 1 }), endOfWeek(n, { weekStartsOn: 1 })] },
  lastweek: { label: 'Last week', get: (n: Date) => [startOfWeek(subWeeks(n, 1), { weekStartsOn: 1 }), endOfWeek(subWeeks(n, 1), { weekStartsOn: 1 })] },
  month: { label: 'This month', get: (n: Date) => [startOfMonth(n), endOfMonth(n)] },
  lastmonth: { label: 'Last month', get: (n: Date) => [startOfMonth(subMonths(n, 1)), endOfMonth(subMonths(n, 1))] },
  d30: { label: '30 days', get: (n: Date) => [startOfDay(subDays(n, 29)), addDays(startOfDay(n), 1)] },
} as const
type RangeKey = keyof typeof RANGES

function build(logs: TimeLog[], meetings: Meeting[], tasks: Task[], a: Date, b: Date): Entry[] {
  const clip = (s: Date, e: Date) => { const s2 = s < a ? a : s, e2 = e > b ? b : e; return { s: s2, e: e2, h: Math.max(0, (+e2 - +s2) / 36e5) } }
  const out: Entry[] = []
  for (const l of logs) {
    const task = tasks.find((t) => t.id === l.task_id), tags = task?.tags ?? []
    const c = clip(parse(l.start), parse(l.end))
    if (c.h > 0) out.push({ ...c, tags, task, label: task?.title ?? '?', cat: tags.includes('meeting') ? 'meeting' : tags.includes('work') ? 'work' : 'other' })
  }
  for (const m of meetings) {
    const c = clip(parse(m.start), m.end ? parse(m.end) : new Date())
    if (c.h > 0) out.push({ ...c, tags: m.tags?.length ? m.tags : ['meeting'], label: m.title, cat: 'meeting' })
  }
  return out
}

/** Hours where two or more entries run at the same time. */
function overlapH(es: Entry[]) {
  const pts = es.flatMap((x) => [[+x.s, 1], [+x.e, -1]]).sort((p, q) => p[0] - q[0] || p[1] - q[1])
  let n = 0, last = 0, tot = 0
  for (const [t, d] of pts) { if (n >= 2) tot += t - last; n += d; last = t }
  return tot / 36e5
}

function useCount(v: number, ms = 700) {
  const [x, setX] = useState(0)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) { setX(v); return }
    let raf = 0; const t0 = performance.now()
    const tick = (t: number) => { const k = Math.min(1, (t - t0) / ms); setX(v * (1 - (1 - k) ** 3)); if (k < 1) raf = requestAnimationFrame(tick) }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [v, ms])
  return x
}

export default function Performance({ tasks, tags, onClose }: { tasks: Task[]; tags: Tag[]; onClose: () => void }) {
  const [range, setRange] = useState<RangeKey>('week')
  const [data, setData] = useState<{ cur: Entry[]; prev: Entry[]; a: Date; b: Date } | null>(null)
  const [err, setErr] = useState('')
  const goal = getPrefs().dailyGoal
  const tagColor = (n: string) => tags.find((t) => t.name === n)?.color ?? '#64748b'

  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])

  useEffect(() => {
    const [a, b] = RANGES[range].get(new Date())
    const len = +b - +a, pa = new Date(+a - len), pb = a
    setData(null)
    Promise.all([api.logs(iso(a), iso(b)), api.meetings(iso(a), iso(b)), api.logs(iso(pa), iso(pb)), api.meetings(iso(pa), iso(pb))])
      .then(([l, m, pl, pm]) => setData({ cur: build(l, m, tasks, a, b), prev: build(pl, pm, tasks, pa, pb), a, b }))
      .catch((e) => setErr(e.message))
  }, [range, tasks])

  const s = useMemo(() => {
    if (!data) return null
    const { cur, prev, a, b } = data
    const sum = (es: Entry[], c?: Cat) => es.filter((x) => !c || x.cat === c).reduce((t, x) => t + x.h, 0)
    const lastDay = isAfter(b, new Date()) ? new Date() : new Date(+b - 1)
    const days = eachDayOfInterval({ start: a, end: new Date(+b - 1) }).map((d) => {
      const k = format(d, 'yyyy-MM-dd'), es = cur.filter((x) => format(x.s, 'yyyy-MM-dd') === k)
      return { d, k, work: sum(es, 'work'), other: sum(es, 'other'), meeting: sum(es, 'meeting'), total: sum(es), future: d > lastDay }
    })
    const past = days.filter((d) => !d.future), active = past.filter((d) => d.total > 0)
    let streak = 0
    for (let i = past.length - 1; i >= 0 && past[i].total > 0; i--) streak++
    const byHour = Array(24).fill(0) as number[]
    for (const x of cur) for (let t = +x.s; t < +x.e;) { const nxt = Math.min(+x.e, (Math.floor(t / 36e5) + 1) * 36e5); byHour[new Date(t).getHours()] += (nxt - t) / 36e5; t = nxt }
    const wk = Array.from({ length: 7 }, (_, i) => { const ds = past.filter((d) => (d.d.getDay() + 6) % 7 === i); return { label: format(addDays(startOfWeek(new Date(), { weekStartsOn: 1 }), i), 'EEE'), h: ds.length ? ds.reduce((t, d) => t + d.total, 0) / ds.length : 0 } })
    const byTag: Record<string, number> = {}
    for (const x of cur) for (const t of x.tags.length ? x.tags : ['untagged']) byTag[t] = (byTag[t] ?? 0) + x.h
    const byTask = new Map<string, { label: string; h: number; task?: Task; tags: string[]; n: number }>()
    for (const x of cur) { const k = x.task ? `t${x.task.id}` : `m${x.label}`; const o = byTask.get(k) ?? { label: x.label, h: 0, task: x.task, tags: x.tags, n: 0 }; o.h += x.h; o.n++; byTask.set(k, o) }
    const touched = [...new Set(cur.map((x) => x.task).filter(Boolean))] as Task[]
    const work = cur.filter((x) => x.cat === 'work')
    return {
      total: sum(cur), work: sum(cur, 'work'), other: sum(cur, 'other'), meeting: sum(cur, 'meeting'),
      pTotal: sum(prev), pWork: sum(prev, 'work'), pOther: sum(prev, 'other'), pMeeting: sum(prev, 'meeting'),
      days, active: active.length, past: past.length, best: active.reduce((m, d) => (d.total > (m?.total ?? 0) ? d : m), undefined as (typeof days)[number] | undefined),
      goalDays: past.filter((d) => d.total >= goal).length, streak,
      sessions: cur.length, avgSession: cur.length ? sum(cur) / cur.length : 0, longest: Math.max(0, ...cur.map((x) => x.h)),
      deep: work.filter((x) => x.h >= 1.5).reduce((t, x) => t + x.h, 0), deepN: work.filter((x) => x.h >= 1.5).length,
      overlap: overlapH(cur), afterHours: cur.reduce((t, x) => t + afterH(x), 0), weekend: cur.filter((x) => isWeekend(x.s)).reduce((t, x) => t + x.h, 0),
      byHour, wk, byTag: Object.entries(byTag).sort((p, q) => q[1] - p[1]), top: [...byTask.values()].sort((p, q) => q.h - p.h).slice(0, 8),
      status: { done: touched.filter((t) => t.status === 'done').length, in_progress: touched.filter((t) => t.status === 'in_progress').length, pending: touched.filter((t) => t.status === 'pending').length },
    }
  }, [data, goal])

  // portal to <body> so no parent stacking context (sidebar, animated page) can cover or clip it
  return createPortal(
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-0 backdrop-blur-sm animate-fade md:p-6" onPointerDown={onClose}>
      <div onPointerDown={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-6xl flex-col overflow-hidden border border-line bg-bg shadow-2xl animate-pop md:h-auto md:max-h-[92vh] md:rounded-3xl">
        <header className="flex flex-wrap items-center gap-3 border-b border-line bg-panel px-5 py-4">
          <div className="mr-auto">
            <h2 className="text-lg font-semibold">Work performance</h2>
            {data && <p className="text-xs text-muted">{format(data.a, 'd MMM')} – {format(new Date(+data.b - 1), 'd MMM yyyy')} · compared with the previous period</p>}
          </div>
          <div className="flex flex-wrap rounded-full border border-line bg-card p-1 text-xs">
            {(Object.keys(RANGES) as RangeKey[]).map((k) => (
              <button key={k} onClick={() => setRange(k)} className={`rounded-full px-3 py-1.5 transition ${range === k ? 'bg-accent font-medium text-white shadow' : 'text-muted hover:text-fg'}`}>{RANGES[k].label}</button>
            ))}
          </div>
          <button onClick={onClose} className="grid h-9 w-9 place-items-center rounded-full text-muted transition hover:rotate-90 hover:bg-hover hover:text-fg"><X size={18} /></button>
        </header>

        <div className="flex-1 space-y-4 overflow-y-auto p-4 md:p-5">
          {err && <p className="text-sm text-red-400">{err}</p>}
          {!s ? <Skeleton /> : (
            <>
              {/* headline numbers */}
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <Kpi label="Combined" v={s.total} prev={s.pTotal} sub={`${s.active} active day${s.active === 1 ? '' : 's'}`} i={0} />
                {(Object.keys(CAT) as Cat[]).map((c, i) => <Kpi key={c} label={CAT[c].label} color={CAT[c].color} v={s[c]} prev={c === 'work' ? s.pWork : c === 'other' ? s.pOther : s.pMeeting}
                  sub={s.total ? `${Math.round((s[c] / s.total) * 100)}% of time` : '—'} i={i + 1} />)}
              </div>

              {/* combined split */}
              <Card title="How your time split" i={1}>
                <div className="flex h-4 gap-[2px] overflow-hidden rounded-full">
                  {(Object.keys(CAT) as Cat[]).filter((c) => s[c] > 0).map((c) => (
                    <div key={c} title={`${CAT[c].label}: ${hrs(s[c])}`} className="h-full origin-left animate-grow-x" style={{ width: `${(s[c] / (s.total || 1)) * 100}%`, background: CAT[c].color }} />
                  ))}
                  {!s.total && <div className="h-full flex-1 bg-card" />}
                </div>
                <Legend items={(Object.keys(CAT) as Cat[]).map((c) => [CAT[c].label, CAT[c].color, `${hrs(s[c])} · ${s.total ? Math.round((s[c] / s.total) * 100) : 0}%`])} />
              </Card>

              {/* daily */}
              <Card title="Daily hours" hint={`dashed line = ${goal}h daily goal`} i={2}>
                <Daily days={s.days} goal={goal} />
                <Legend items={(Object.keys(CAT) as Cat[]).map((c) => [CAT[c].label, CAT[c].color, ''])} />
              </Card>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="By tag" hint="an entry with several tags counts for each" i={3}>
                  <div className="space-y-2.5">
                    {s.byTag.map(([t, h], i) => (
                      <div key={t}>
                        <div className="mb-1 flex justify-between text-xs"><span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full" style={{ background: tagColor(t) }} />{t}</span><span className="text-muted">{hrs(h)}</span></div>
                        <div className="h-2 rounded-full bg-card"><div className="h-full origin-left animate-grow-x rounded-full" style={{ width: `${(h / (s.byTag[0][1] || 1)) * 100}%`, background: tagColor(t), animationDelay: `${i * 60}ms` }} /></div>
                      </div>
                    ))}
                    {!s.byTag.length && <Empty />}
                  </div>
                </Card>
                <Card title="When you work" hint="hours logged per hour of day" i={4}>
                  <Bars values={s.byHour} labels={s.byHour.map((_, h) => (h % 6 === 0 ? `${h}:00` : ''))} tip={(v, i) => `${i}:00–${i + 1}:00 · ${hrs(v)}`} />
                </Card>
                <Card title="Average by weekday" hint="per day in range" i={5}>
                  <Bars values={s.wk.map((w) => w.h)} labels={s.wk.map((w) => w.label)} tip={(v, i) => `${s.wk[i].label} · avg ${hrs(v)}`} goal={goal} />
                </Card>
                <Card title="Tasks touched" i={6}>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    {(['done', 'in_progress', 'pending'] as const).map((k) => (
                      <div key={k} className="rounded-2xl bg-card p-3">
                        <p className="text-2xl font-bold"><Count v={s.status[k]} int /></p>
                        <p className="mt-1 flex items-center justify-center gap-1.5 text-xs text-muted"><span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[k] }} />{k === 'in_progress' ? 'In progress' : k === 'done' ? 'Done' : 'Pending'}</p>
                      </div>
                    ))}
                  </div>
                </Card>
              </div>

              {/* insights */}
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                <Tile icon={Clock} label="Avg / active day" value={hrs(s.active ? s.total / s.active : 0)} i={0} />
                <Tile icon={Trophy} label="Best day" value={s.best ? hrs(s.best.total) : '—'} sub={s.best ? format(s.best.d, 'EEE d MMM') : ''} i={1} />
                <Tile icon={Target} label="Goal hit" value={`${s.goalDays}/${s.past}`} sub={`days ≥ ${goal}h`} i={2} />
                <Tile icon={Flame} label="Streak" value={`${s.streak} day${s.streak === 1 ? '' : 's'}`} sub="active in a row" i={3} />
                <Tile icon={Activity} label="Sessions" value={String(s.sessions)} sub={`avg ${hrs(s.avgSession)}`} i={4} />
                <Tile icon={Timer} label="Longest session" value={hrs(s.longest)} i={5} />
                <Tile icon={Zap} label="Deep work" value={hrs(s.deep)} sub={`${s.deepN} work blocks ≥ 1h30`} i={6} />
                <Tile icon={Layers} label="Overlapping" value={hrs(s.overlap)} sub="multitasking time" i={7} />
                <Tile icon={Moon} label="After hours" value={hrs(s.afterHours)} sub="before 9:00 / after 19:00" i={8} />
                <Tile icon={CalendarCheck} label="Weekend" value={hrs(s.weekend)} i={9} />
                <Tile icon={Sparkles} label="Focus ratio" value={`${s.total ? Math.round(((s.work + s.other) / s.total) * 100) : 0}%`} sub="non-meeting time" i={10} />
                <Tile icon={Activity} label="Active days" value={`${s.active}/${s.past}`} sub={`${s.days.length - s.past} still ahead`} i={11} />
              </div>

              {/* top tasks (also the table view of the data) */}
              <Card title="Top tasks & meetings" i={7}>
                {!s.top.length ? <Empty /> : (
                  <table className="w-full text-sm">
                    <thead><tr className="text-left text-xs text-muted"><th className="pb-2 font-normal">Name</th><th className="hidden pb-2 font-normal sm:table-cell">Tags</th><th className="pb-2 text-right font-normal">Entries</th><th className="pb-2 text-right font-normal">Hours</th><th className="hidden w-40 pb-2 sm:table-cell" /></tr></thead>
                    <tbody>
                      {s.top.map((t, i) => (
                        <tr key={i} className="border-t border-line animate-rise" style={{ animationDelay: `${i * 40}ms` }}>
                          <td className="py-2 pr-2"><span className="flex items-center gap-2">{t.task && <span className="h-2 w-2 shrink-0 rounded-full" title={t.task.status} style={{ background: STATUS_COLOR[t.task.status] }} />}<span className="truncate">{t.label}</span></span></td>
                          <td className="hidden py-2 sm:table-cell"><span className="flex flex-wrap gap-1">{t.tags.map((g) => <span key={g} className="rounded-full px-1.5 text-[10px] text-white" style={{ background: tagColor(g) }}>{g}</span>)}</span></td>
                          <td className="py-2 text-right text-muted">{t.n}</td>
                          <td className="py-2 text-right font-medium">{hrs(t.h)}</td>
                          <td className="hidden py-2 pl-3 sm:table-cell"><div className="h-1.5 rounded-full bg-card"><div className="h-full origin-left animate-grow-x rounded-full bg-accent" style={{ width: `${(t.h / s.top[0].h) * 100}%` }} /></div></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </Card>
            </>
          )}
        </div>
      </div>
    </div>,
    document.body,
  )
}

const afterH = (x: Entry) => {
  let t = 0
  for (let c = +x.s; c < +x.e;) { const nxt = Math.min(+x.e, (Math.floor(c / 9e5) + 1) * 9e5); const h = new Date(c).getHours(); if (h < 9 || h >= 19) t += (nxt - c) / 36e5; c = nxt }
  return t
}

function Count({ v, int }: { v: number; int?: boolean }) {
  const x = useCount(v)
  return <>{int ? Math.round(x) : hrs(x)}</>
}

function Kpi({ label, v, prev, sub, color, i }: { label: string; v: number; prev: number; sub: string; color?: string; i: number }) {
  const d = prev ? ((v - prev) / prev) * 100 : v ? 100 : 0
  return (
    <div className="rounded-2xl border border-line bg-panel p-4 transition hover:-translate-y-0.5 hover:shadow-lg animate-rise" style={{ animationDelay: `${i * 60}ms` }}>
      <p className="flex items-center gap-2 text-xs text-muted">{color && <span className="h-2.5 w-2.5 rounded-sm" style={{ background: color }} />}{label}</p>
      <p className={`mt-1 text-2xl font-bold ${color ? '' : 'text-accent'}`}><Count v={v} /></p>
      <p className="mt-1 flex items-center justify-between gap-2 text-[11px]">
        <span className="text-muted">{sub}</span>
        <span className={d > 0 ? 'text-emerald-400' : d < 0 ? 'text-red-400' : 'text-muted'} title={`Previous period: ${hrs(prev)}`}>{d > 0 ? '▲' : d < 0 ? '▼' : ''} {Math.abs(Math.round(d))}%</span>
      </p>
    </div>
  )
}

function Card({ title, hint, children, i = 0 }: { title: string; hint?: string; children: React.ReactNode; i?: number }) {
  return (
    <section className="rounded-2xl border border-line bg-panel p-4 animate-rise" style={{ animationDelay: `${i * 50}ms` }}>
      <div className="mb-3 flex items-baseline justify-between gap-2"><h3 className="text-sm font-semibold">{title}</h3>{hint && <span className="text-[11px] text-muted">{hint}</span>}</div>
      {children}
    </section>
  )
}

function Tile({ icon: Icon, label, value, sub, i }: { icon: typeof X; label: string; value: string; sub?: string; i: number }) {
  return (
    <div className="rounded-2xl border border-line bg-panel p-3 transition hover:-translate-y-0.5 hover:border-accent/50 animate-rise" style={{ animationDelay: `${i * 35}ms` }}>
      <Icon size={16} className="text-accent" />
      <p className="mt-2 text-[11px] text-muted">{label}</p>
      <p className="font-semibold">{value}</p>
      {sub && <p className="truncate text-[10px] text-muted">{sub}</p>}
    </div>
  )
}

function Legend({ items }: { items: (readonly [string, string, string])[] }) {
  return (
    <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
      {items.map(([l, c, v]) => <span key={l} className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm" style={{ background: c }} />{l}{v && <span className="text-muted">{v}</span>}</span>)}
    </div>
  )
}

function Daily({ days, goal }: { days: { d: Date; work: number; other: number; meeting: number; total: number; future: boolean }[]; goal: number }) {
  const max = Math.max(goal, ...days.map((d) => d.total), 1) * 1.1
  const every = days.length > 14 ? 5 : 1
  return (
    <div className="relative">
      <div className="relative flex h-44 items-end gap-1 border-b border-line">
        <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted/50" style={{ bottom: `${(goal / max) * 100}%` }} />
        {days.map((d, i) => (
          <div key={i} className="group relative flex h-full flex-1 flex-col justify-end">
            <div className="flex origin-bottom animate-grow-y flex-col-reverse gap-[2px] overflow-hidden rounded-t" style={{ height: `${(d.total / max) * 100}%`, animationDelay: `${i * 25}ms` }}>
              {(Object.keys(CAT) as Cat[]).filter((c) => d[c] > 0).map((c) => <div key={c} style={{ flexGrow: d[c], background: CAT[c].color }} />)}
            </div>
            {d.future && <div className="absolute inset-x-0 bottom-0 h-1 rounded bg-card" />}
            <div className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-2 hidden w-36 -translate-x-1/2 rounded-xl border border-line bg-panel p-2 text-[11px] shadow-xl group-hover:block">
              <p className="mb-1 font-semibold">{format(d.d, 'EEE d MMM')} · {hrs(d.total)}</p>
              {(Object.keys(CAT) as Cat[]).map((c) => <p key={c} className="flex justify-between"><span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: CAT[c].color }} />{CAT[c].label}</span><span>{hrs(d[c])}</span></p>)}
            </div>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1 text-[10px] text-muted">
        {days.map((d, i) => <span key={i} className="flex-1 text-center">{i % every === 0 ? format(d.d, days.length > 8 ? 'd' : 'EEE') : ''}</span>)}
      </div>
    </div>
  )
}

function Bars({ values, labels, tip, goal }: { values: number[]; labels: string[]; tip: (v: number, i: number) => string; goal?: number }) {
  const max = Math.max(goal ?? 0, ...values, 0.01) * 1.1
  return (
    <div>
      <div className="relative flex h-32 items-end gap-[2px] border-b border-line">
        {goal && <div className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted/50" style={{ bottom: `${(goal / max) * 100}%` }} />}
        {values.map((v, i) => (
          <div key={i} className="group relative flex h-full flex-1 items-end">
            <div className="w-full origin-bottom animate-grow-y rounded-t bg-accent transition-opacity group-hover:opacity-100" style={{ height: `${(v / max) * 100}%`, opacity: 0.35 + 0.65 * (v / max), animationDelay: `${i * 20}ms` }} />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 whitespace-nowrap rounded-lg border border-line bg-panel px-2 py-1 text-[11px] shadow-lg group-hover:block">{tip(v, i)}</span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-[2px] text-[10px] text-muted">{labels.map((l, i) => <span key={i} className="flex-1 whitespace-nowrap text-center">{l}</span>)}</div>
    </div>
  )
}

const Empty = () => <p className="text-sm text-muted">Nothing logged in this range.</p>

function Skeleton() {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-24 skeleton" />)}</div>
      <div className="h-56 skeleton" />
      <div className="grid gap-4 lg:grid-cols-2"><div className="h-44 skeleton" /><div className="h-44 skeleton" /></div>
    </div>
  )
}

