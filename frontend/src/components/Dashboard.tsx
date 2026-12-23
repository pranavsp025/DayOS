import { useCallback, useEffect, useMemo, useState } from 'react'
import { addDays, addWeeks, endOfDay, endOfWeek, format, isSameDay, isToday, startOfDay, startOfWeek } from 'date-fns'
import { Check, ChevronRight, Mic, Pause, Play, Target, Video } from 'lucide-react'
import { api, type Meeting, type Stats, type Tag, type Task, type TimeLog } from '../lib/api'
import { STATUS_COLOR, STATUS_LABEL, durH, hrs, iso, parse } from '../lib/time'

const WEEK = { weekStartsOn: 1 as const }
const store = {
  get: <T,>(k: string, d: T): T => { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d } catch { return d } },
  set: (k: string, v: unknown) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, JSON.stringify(v)) } catch { /* ignore */ } },
}
const clock = (sec: number) => [sec / 3600, (sec % 3600) / 60, sec % 60].map((n) => String(Math.floor(n)).padStart(2, '0')).join(':')
const plain = (htmlStr: string) => htmlStr.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim()

interface Timer { taskId: number; start: string }

export default function Dashboard({ goTo }: { goTo: (p: 'calendar') => void }) {
  const now0 = new Date()
  const [ws, we] = [startOfWeek(now0, WEEK), endOfWeek(now0, WEEK)]
  const [tags, setTags] = useState<Tag[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [logs, setLogs] = useState<TimeLog[]>([])
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [prev, setPrev] = useState<Stats | null>(null)
  const [timer, setTimer] = useState<Timer | null>(() => store.get('timer', null))
  const [goal, setGoal] = useState<number>(() => store.get('dailyGoal', 6))
  const [now, setNow] = useState(new Date())
  const [err, setErr] = useState('')

  const load = useCallback(async () => {
    try {
      const [s, e] = [iso(ws), iso(we)]
      const [tg, tk, lg, mt, st, pv] = await Promise.all([
        api.tags(), api.tasks(), api.logs(s, e), api.meetings(iso(startOfDay(now0)), iso(endOfDay(now0))),
        api.stats(s, e), api.stats(iso(addWeeks(ws, -1)), iso(addWeeks(we, -1))),
      ])
      setTags(tg); setTasks(tk); setLogs(lg); setMeetings(mt); setStats(st); setPrev(pv); setErr('')
    } catch (x) { setErr(`Backend unreachable: ${(x as Error).message}`) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { load() }, [load])
  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])
  useEffect(() => store.set('timer', timer), [timer])
  useEffect(() => store.set('dailyGoal', goal), [goal])

  const tagColor = (n?: string) => tags.find((t) => t.name === n)?.color ?? '#6c63ff'
  const taskById = useMemo(() => new Map(tasks.map((t) => [t.id, t])), [tasks])

  // ---- timer ----
  const elapsed = timer ? Math.max(0, (+now - +parse(timer.start)) / 1000) : 0
  const stopTimer = async () => {
    if (!timer) return
    const t = timer
    setTimer(null)
    if (elapsed >= 60) await api.createLog({ task_id: t.taskId, start: t.start, end: iso(new Date()) }).catch(() => null)
    load()
  }
  const startTimer = async (task: Task) => {
    if (timer) await stopTimer()
    setTimer({ taskId: task.id, start: iso(new Date()) })
    if (task.status === 'pending') { await api.updateTask(task.id, { status: 'in_progress' }); load() }
  }
  const markDone = async (task: Task) => {
    if (timer?.taskId === task.id) await stopTimer()
    await api.updateTask(task.id, { status: 'done' }); load()
  }

  const todayKey = format(now, 'yyyy-MM-dd')
  const todayH = (stats?.by_day[todayKey] ?? 0) + elapsed / 3600
  const openTasks = tasks.filter((t) => t.status !== 'done').sort((a, b) => (a.status === 'in_progress' ? -1 : 0) - (b.status === 'in_progress' ? -1 : 0))
  const current = timer ? taskById.get(timer.taskId) : openTasks[0]

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-5 flex items-end justify-between">
        <div>
          <p className="text-sm text-muted">{format(now, 'EEEE, d MMMM')}</p>
          <h1 className="text-3xl font-bold tracking-tight">Dashboard</h1>
        </div>
      </header>
      {err && <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-400">{err}</div>}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto xl:grid-cols-[1fr_300px]">
        {/* ---------- main column ---------- */}
        <div className="stagger flex min-w-0 flex-col gap-4">
          <div className="stagger grid grid-cols-1 gap-4 lg:grid-cols-3">
            {/* timer */}
            <Card className="flex flex-col items-center text-center">
              <p className="truncate text-lg font-semibold">{current?.title ?? 'No open tasks'}</p>
              <p className="h-5 text-xs text-muted">{current?.tags.join(' · ')}</p>
              <button disabled={!current} onClick={() => (timer ? stopTimer() : current && startTimer(current))}
                title={timer ? 'Stop & save as time block' : 'Start timer'}
                className={`my-5 grid h-24 w-24 place-items-center rounded-full text-white transition hover:scale-105 disabled:opacity-40
                  ${timer ? 'bg-gradient-to-br from-orange-500 to-rose-600 shadow-[0_0_40px_-4px] shadow-rose-500/60' : 'bg-gradient-to-br from-accent to-fuchsia-500 shadow-[0_0_40px_-8px] shadow-accent/60'}`}>
                {timer ? <Pause size={34} fill="currentColor" /> : <Play size={34} fill="currentColor" className="ml-1" />}
              </button>
              <div className="grid w-full grid-cols-2 divide-x divide-line rounded-xl bg-card py-2.5 text-xs">
                <div>
                  <p className="text-muted">{timer ? 'Running' : 'Today'}</p>
                  <p className="mt-0.5 font-semibold tabular-nums text-fg">{timer ? clock(elapsed) : clock(todayH * 3600)}</p>
                </div>
                <button title="Click to change daily goal" onClick={() => { const v = Number(prompt('Daily goal (hours)', String(goal))); if (v > 0 && v <= 24) setGoal(v) }}>
                  <p className="text-muted">Goal</p>
                  <p className="mt-0.5 font-semibold tabular-nums">{clock(goal * 3600)}</p>
                </button>
              </div>
              <div className="mt-3 h-1.5 w-full rounded-full bg-card">
                <div className="h-full rounded-full bg-gradient-to-r from-accent to-fuchsia-500 transition-all" style={{ width: `${Math.min(100, (todayH / goal) * 100)}%` }} />
              </div>
            </Card>

            {/* today's tasks */}
            <Card>
              <CardHead title="Open tasks" count={openTasks.length} action="Calendar" onAction={() => goTo('calendar')} />
              <div className="-mr-2 flex max-h-56 flex-col gap-2 overflow-y-auto pr-2">
                {openTasks.length === 0 && <Empty>All caught up ✨</Empty>}
                {openTasks.map((t) => {
                  const running = timer?.taskId === t.id
                  return (
                    <div key={t.id} className={`flex items-center gap-3 rounded-xl p-2.5 transition-colors ${running ? 'bg-rose-500/10 ring-1 ring-rose-500/40' : 'bg-card hover:bg-hover'}`}>
                      <button onClick={() => (running ? stopTimer() : startTimer(t))}
                        className={`grid h-8 w-8 shrink-0 place-items-center rounded-full transition ${running ? 'bg-rose-500 text-white' : 'bg-accent/15 text-accent hover:bg-accent hover:text-white'}`}>
                        {running ? <Pause size={13} fill="currentColor" /> : <Play size={13} fill="currentColor" className="ml-0.5" />}
                      </button>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium">{t.title}</p>
                        <p className="truncate text-[11px]" style={{ color: tagColor(t.tags[0]) }}>{t.tags.join(' · ') || STATUS_LABEL[t.status]}</p>
                      </div>
                      <button title="Mark done" onClick={() => markDone(t)} className="text-muted transition hover:text-emerald-400"><Check size={16} /></button>
                    </div>
                  )
                })}
              </div>
            </Card>

            {/* today's meetings */}
            <Card>
              <CardHead title="Today's meetings" count={meetings.length} />
              <div className="grid grid-cols-2 gap-2">
                {meetings.slice(0, 3).map((m) => {
                  const live = m.status !== 'done'
                  return (
                    <div key={m.id} className={`rounded-xl p-3 ${live ? 'bg-rose-500/10 ring-1 ring-rose-500/40' : 'bg-card'}`}>
                      <div className="flex items-center justify-between">
                        <span className={`text-[10px] font-semibold uppercase ${live ? 'text-rose-400' : 'text-muted'}`}>{live ? '● live' : format(parse(m.start), 'a')}</span>
                        <Video size={13} className="text-muted" />
                      </div>
                      <p className="mt-1 text-lg font-semibold tabular-nums">{format(parse(m.start), 'HH:mm')}</p>
                      <p className="truncate text-[11px] text-muted">{m.title}</p>
                    </div>
                  )
                })}
                <div className="grid place-items-center rounded-xl border border-dashed border-line p-3 text-center text-[11px] text-muted">
                  <Mic size={16} className="mb-1 text-accent" />Record from the top-bar 🎤
                </div>
              </div>
            </Card>
          </div>

          {/* week board */}
          <Card className="min-h-[340px] flex-1 !p-0">
            <div className="flex items-center justify-between px-5 pt-4">
              <h3 className="text-lg font-semibold">This week</h3>
              <span className="text-sm text-muted">{format(ws, 'd MMM')} – {format(we, 'd MMM')}</span>
            </div>
            <div className="mt-3 grid h-[calc(100%-3.25rem)] grid-cols-7 overflow-x-auto border-t border-line" style={{ minWidth: 0 }}>
              {Array.from({ length: 7 }, (_, i) => addDays(ws, i)).map((d) => {
                const dayLogs = logs.filter((l) => isSameDay(parse(l.start), d)).sort((a, b) => a.start.localeCompare(b.start))
                const today = isToday(d)
                return (
                  <div key={+d} className={`flex min-w-[150px] flex-col border-r border-line last:border-r-0 ${today ? 'bg-rose-500/[0.06]' : ''}`}>
                    <div className={`flex items-center justify-between border-b border-line px-3 py-2 text-xs font-semibold uppercase ${today ? 'text-rose-400' : 'text-muted'}`}>
                      <span>{format(d, 'EEE d')}</span>
                      <span className="font-normal normal-case">{hrs(stats?.by_day[format(d, 'yyyy-MM-dd')] ?? 0)}</span>
                    </div>
                    <div className="flex flex-1 flex-col gap-2 overflow-y-auto p-2">
                      {dayLogs.map((l) => {
                        const t = taskById.get(l.task_id)
                        const s = parse(l.start), e = parse(l.end)
                        const c = tagColor(t?.tags[0])
                        return (
                          <div key={l.id} className="rounded-xl border border-line p-2.5 text-xs"
                            style={{ background: `color-mix(in srgb, ${c} 12%, var(--card))` }}>
                            {t && (
                              <span className="flex items-center gap-1.5 text-[10px] text-muted">
                                <span className="h-1.5 w-1.5 rounded-full" style={{ background: STATUS_COLOR[t.status] }} />{STATUS_LABEL[t.status]}
                              </span>
                            )}
                            <p className="mt-1 font-semibold leading-snug">{t?.title ?? 'Untitled'}</p>
                            {l.note && <p className="mt-1 line-clamp-2 text-[11px] text-muted">{plain(l.note)}</p>}
                            <p className="mt-2 flex items-center justify-between text-[10px] text-muted">
                              <span>{format(s, 'HH:mm')}–{format(e, 'HH:mm')}</span>
                              <span className="rounded-md bg-black/20 px-1.5 py-0.5 text-fg">{hrs(durH(s, e))}</span>
                            </p>
                          </div>
                        )
                      })}
                      {dayLogs.length === 0 && <p className="mt-4 text-center text-[11px] text-muted/50">—</p>}
                    </div>
                  </div>
                )
              })}
            </div>
          </Card>
        </div>

        {/* ---------- right column ---------- */}
        <div className="flex flex-col gap-4">
          <Activity stats={stats} prev={prev} goal={goal} weekStart={ws} />
          <Projects stats={stats} tagColor={tagColor} />
          <UpNext logs={logs} taskById={taskById} now={now} />
        </div>
      </div>
    </div>
  )
}

function Activity({ stats, prev, goal, weekStart }: { stats: Stats | null; prev: Stats | null; goal: number; weekStart: Date }) {
  const total = stats?.total ?? 0
  const pct = Math.round((total / (goal * 5)) * 100)
  const delta = prev && prev.total > 0 ? Math.round(((total - prev.total) / prev.total) * 100) : null
  return (
    <Card>
      <div className="flex items-center gap-2">
        <h3 className="font-semibold">Activity</h3>
        {delta !== null && (
          <span className={`rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${delta >= 0 ? 'bg-emerald-500/15 text-emerald-400' : 'bg-rose-500/15 text-rose-400'}`}>
            {delta >= 0 ? '+' : ''}{delta}%
          </span>
        )}
      </div>
      <p className="mt-1 text-3xl font-bold">{pct}%<span className="ml-2 text-xs font-normal text-muted">of weekly goal · {hrs(total)}</span></p>
      <div className="mt-4 flex h-36 gap-1.5">
        {Array.from({ length: 7 }, (_, i) => addDays(weekStart, i)).map((d) => {
          const h = stats?.by_day[format(d, 'yyyy-MM-dd')] ?? 0
          const p = Math.min(100, Math.round((h / goal) * 100))
          const today = isToday(d)
          return (
            <div key={+d} className="flex flex-1 flex-col items-center gap-1.5" title={`${format(d, 'EEE')}: ${hrs(h)}`}>
              <div className="relative w-full flex-1 overflow-hidden rounded-lg"
                style={{ background: 'repeating-linear-gradient(135deg, var(--card) 0 4px, transparent 4px 8px)' }}>
                <div className={`absolute inset-x-0 bottom-0 rounded-lg transition-all ${today ? 'bg-gradient-to-t from-accent to-fuchsia-500' : 'bg-fg/15'}`} style={{ height: `${p}%` }} />
              </div>
              <span className={`text-[10px] ${today ? 'font-semibold text-accent' : 'text-muted'}`}>{format(d, 'EEEEE')}</span>
              <span className="text-[10px] font-semibold">{p}%</span>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function Projects({ stats, tagColor }: { stats: Stats | null; tagColor: (n?: string) => string }) {
  const entries = Object.entries(stats?.by_tag ?? {})
  const sum = entries.reduce((s, [, v]) => s + v, 0) || 1
  const R = 38, C = 2 * Math.PI * R
  let acc = 0
  return (
    <Card>
      <h3 className="mb-3 font-semibold">Time by tag</h3>
      <div className="flex items-center gap-4">
        <svg viewBox="0 0 100 100" className="h-28 w-28 shrink-0">
          <circle cx="50" cy="50" r={R} fill="none" stroke="var(--card)" strokeWidth="11" />
          {entries.map(([tag, v]) => {
            const len = (v / sum) * C
            const el = <circle key={tag} cx="50" cy="50" r={R} fill="none" stroke={tagColor(tag)} strokeWidth="11"
              strokeDasharray={`${Math.max(len - 2, 0)} ${C}`} strokeDashoffset={-acc} strokeLinecap="round" transform="rotate(-90 50 50)" />
            acc += len
            return el
          })}
          <text x="50" y="47" textAnchor="middle" className="fill-fg text-[18px] font-bold">{entries.length}</text>
          <text x="50" y="62" textAnchor="middle" className="fill-[var(--muted)] text-[9px]">tags</text>
        </svg>
        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          {entries.length === 0 && <Empty>No time this week</Empty>}
          {entries.map(([tag, v]) => (
            <div key={tag} className="flex items-center gap-2 text-xs">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: tagColor(tag) }} />
              <span className="truncate">{tag}</span>
              <span className="ml-auto font-semibold">{Math.round((v / sum) * 100)}%</span>
            </div>
          ))}
        </div>
      </div>
    </Card>
  )
}

function UpNext({ logs, taskById, now }: { logs: TimeLog[]; taskById: Map<number, Task>; now: Date }) {
  const next = logs.filter((l) => parse(l.end) > now).sort((a, b) => a.start.localeCompare(b.start)).slice(0, 3)
  return (
    <Card>
      <h3 className="mb-3 flex items-center gap-2 font-semibold"><Target size={16} className="text-accent" />Up next</h3>
      <div className="flex flex-col gap-2">
        {next.length === 0 && <Empty>Nothing scheduled for the rest of the week</Empty>}
        {next.map((l) => {
          const t = taskById.get(l.task_id)
          const s = parse(l.start)
          const live = s <= now
          return (
            <div key={l.id} className="rounded-xl bg-card p-3">
              <div className="flex items-center justify-between">
                <span className="text-xl font-bold tabular-nums">{format(s, 'HH:mm')}</span>
                {live ? <span className="text-[10px] font-semibold text-rose-400">● NOW</span>
                  : <span className="text-[10px] text-muted">{isToday(s) ? 'Today' : format(s, 'EEE')}</span>}
              </div>
              <p className="mt-0.5 flex items-center gap-1.5 truncate text-xs text-muted">
                {t && <span className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: STATUS_COLOR[t.status] }} />}
                {t?.title ?? 'Untitled'}
              </p>
            </div>
          )
        })}
      </div>
    </Card>
  )
}

function Card({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  return <section className={`rounded-2xl border border-line bg-panel p-5 ${className}`}>{children}</section>
}
function CardHead({ title, count, action, onAction }: { title: string; count?: number; action?: string; onAction?: () => void }) {
  return (
    <div className="mb-3 flex items-center gap-2">
      <h3 className="font-semibold">{title}</h3>
      {count !== undefined && <span className="rounded-md bg-card px-1.5 text-xs text-muted">{count}</span>}
      {action && <button onClick={onAction} className="ml-auto flex items-center text-xs text-accent hover:underline">{action}<ChevronRight size={14} /></button>}
    </div>
  )
}
const Empty = ({ children }: { children: React.ReactNode }) => <p className="py-4 text-center text-xs text-muted">{children}</p>
