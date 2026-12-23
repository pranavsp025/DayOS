import { useCallback, useEffect, useMemo, useState } from 'react'
import {
  addDays, addMonths, addWeeks, endOfDay, endOfMonth, endOfWeek, format,
  startOfDay, startOfMonth, startOfWeek,
} from 'date-fns'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api, type Meeting, type Stats, type Tag, type Task, type TimeLog } from './lib/api'
import { type CalEvent, iso, parse } from './lib/time'
import Rail, { TABS, type Page } from './components/Rail'

const pageFromUrl = (): Page | null => {
  const p = location.pathname.split('/')[1]
  return TABS.some((t) => t.page === p) ? (p as Page) : null
}
import LinkBoard from './components/LinkBoard'
import Gym from './components/Gym'
import CommandPalette from './components/CommandPalette'
import Dashboard from './components/Dashboard'
import Transcripts from './components/Transcripts'
import Settings from './components/Settings'
import { type ThemeMode, getPrefs, isDark, setPref } from './lib/prefs'
import SidePanel from './components/SidePanel'
import MonthView from './components/MonthView'
import TimeGrid from './components/TimeGrid'
import EventModal, { type ModalState } from './components/EventModal'
import HoverCard, { type Hover } from './components/HoverCard'
import DropMenu, { type Drop } from './components/DropMenu'
import { STATUS_COLOR, STATUS_LABEL } from './lib/time'

export type View = 'month' | 'week' | 'day'
const WEEK = { weekStartsOn: 1 as const }

export default function App() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => getPrefs().theme)
  const [dark, setDark] = useState(() => isDark(getPrefs().theme))
  const [view, setView] = useState<View>(() => (window.innerWidth < 768 ? 'day' : getPrefs().defaultView))
  // each tab has its own URL: /dashboard, /calendar, /links, /gym, /transcripts, /settings
  const [page, setPageState] = useState<Page>(() => pageFromUrl() ?? (localStorage.page as Page) ?? 'dashboard')
  const setPage = useCallback((p: Page) => {
    setPageState(p)
    if (pageFromUrl() !== p) history.pushState(null, '', `/${p}`)
  }, [])
  useEffect(() => {
    if (pageFromUrl() !== page) history.replaceState(null, '', `/${page}`)
    const onPop = () => setPageState(pageFromUrl() ?? 'dashboard')
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try { localStorage.page = page } catch { /* ignore */ }
    document.title = `${TABS.find((t) => t.page === page)?.label ?? 'Calendar'} · DayOS`
  }, [page])
  const [cursor, setCursor] = useState(new Date())
  const [palette, setPalette] = useState(false)
  const [tags, setTags] = useState<Tag[]>([])
  const [tasks, setTasks] = useState<Task[]>([])
  const [logs, setLogs] = useState<TimeLog[]>([])
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [stats, setStats] = useState<Stats | null>(null)
  const [modal, setModal] = useState<ModalState | null>(null)
  const [error, setError] = useState('')
  const [hover, setHover] = useState<Hover | null>(null)
  const [drop, setDrop] = useState<Drop | null>(null)
  const onDrop = (ev: CalEvent, start: Date, end: Date, x: number, y: number) => setDrop({ ev, start, end, x, y })
  const applyDrop = async (mode: 'move' | 'duplicate') => {
    if (!drop) return
    const { ev, start, end } = drop
    setDrop(null)
    try {
      const body = { start: iso(start), end: iso(end) }
      if (ev.kind === 'meeting') await api.updateMeeting(ev.id, body)
      else if (mode === 'move') await api.updateLog(ev.id, body)
      else {
        const log = logs.find((l) => l.id === ev.id)
        if (log) await api.createLog({ task_id: log.task_id, note: log.note, ...body })
      }
      load()
    } catch (x) { setError((x as Error).message) }
  }

  // theme: explicit dark/light, or follow the OS when set to "system"
  useEffect(() => { document.documentElement.classList.toggle('dark', dark) }, [dark])
  useEffect(() => {
    setDark(isDark(themeMode))
    if (themeMode !== 'system') return
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    const h = () => setDark(mq.matches)
    mq.addEventListener('change', h)
    return () => mq.removeEventListener('change', h)
  }, [themeMode])
  const toggleTheme = () => { const m: ThemeMode = dark ? 'light' : 'dark'; setPref('theme', m); setThemeMode(m) }

  const [rs, re] = useMemo(() => {
    if (view === 'month') return [startOfWeek(startOfMonth(cursor), WEEK), endOfWeek(endOfMonth(cursor), WEEK)]
    if (view === 'week') return [startOfWeek(cursor, WEEK), endOfWeek(cursor, WEEK)]
    return [startOfDay(cursor), endOfDay(cursor)]
  }, [view, cursor])

  const load = useCallback(async () => {
    try {
      const [s, e] = [iso(rs), iso(re)]
      const [tg, tk, lg, mt, st] = await Promise.all([
        api.tags(), api.tasks(), api.logs(s, e), api.meetings(s, e), api.stats(s, e),
      ])
      setTags(tg); setTasks(tk); setLogs(lg); setMeetings(mt); setStats(st); setError('')
    } catch (err) {
      setError(`Backend unreachable: ${(err as Error).message}`)
    }
  }, [rs, re])

  useEffect(() => { if (page === 'calendar') load() }, [load, page])

  // poll while a meeting is being recorded / processed
  const hasLive = meetings.some((m) => m.status !== 'done' && Date.now() - +parse(m.start) < 6 * 3600_000)
  useEffect(() => {
    if (!hasLive) return
    const t = setInterval(load, 5000)
    return () => clearInterval(t)
  }, [hasLive, load])

  const tagColor = useCallback(
    (name?: string) => tags.find((t) => t.name === name)?.color ?? '#6c63ff', [tags])

  const events = useMemo<CalEvent[]>(() => {
    const byId = new Map(tasks.map((t) => [t.id, t]))
    const fromLogs = logs.map((l): CalEvent => {
      const t = byId.get(l.task_id)
      return {
        key: `l${l.id}`, kind: 'log', id: l.id, title: t?.title ?? 'Untitled',
        start: parse(l.start), end: parse(l.end), tags: t?.tags ?? [], color: tagColor(t?.tags[0]), colors: t?.tags.length ? t.tags.map(tagColor) : [tagColor()],
        status: t?.status, note: l.note,
      }
    })
    const fromMeetings = meetings.map((m): CalEvent => ({
      key: `m${m.id}`, kind: 'meeting', id: m.id, title: m.title, start: parse(m.start),
      end: m.end ? parse(m.end) : new Date(), tags: m.tags, color: tagColor('meeting'), colors: [tagColor('meeting')], live: m.status !== 'done', note: m.transcript,
    }))
    return [...fromLogs, ...fromMeetings]
  }, [logs, meetings, tasks, tagColor])

  const step = (dir: 1 | -1) =>
    setCursor((c) => (view === 'month' ? addMonths(c, dir) : view === 'week' ? addWeeks(c, dir) : addDays(c, dir)))

  const openNew = (start = new Date(new Date().setMinutes(0, 0, 0)), end?: Date, taskId?: number) =>
    setModal({ start, end: end ?? new Date(+start + 3600_000), taskId })

  const openEvent = (ev: CalEvent) => {
    if (ev.kind === 'meeting') return setModal({ meeting: meetings.find((m) => m.id === ev.id), start: ev.start, end: ev.end })
    const log = logs.find((l) => l.id === ev.id)
    setModal({ log, taskId: log?.task_id, start: ev.start, end: ev.end })
  }

  const title = view === 'day' ? format(cursor, 'EEEE, d MMMM') : format(cursor, 'MMMM')

  return (
    <div className="relative flex h-full overflow-hidden">
      {/* soft background glow */}
      <div className="pointer-events-none absolute -top-40 -left-40 h-[28rem] w-[28rem] rounded-full bg-accent/20 blur-3xl" />
      <div className="pointer-events-none absolute -bottom-48 right-0 h-[30rem] w-[30rem] rounded-full bg-fuchsia-500/10 blur-3xl" />

      <Rail dark={dark} toggleTheme={toggleTheme} onAdd={() => { setPage('calendar'); openNew() }} page={page} setPage={setPage} onSearch={() => setPalette(true)} />
      <CommandPalette open={palette} setOpen={setPalette} setPage={setPage} dark={dark} toggleTheme={toggleTheme}
        logWork={(id) => { setPage('calendar'); openNew(undefined, undefined, id) }} />

      {page === 'dashboard' ? (
        <main className="relative z-10 flex min-w-0 flex-1 flex-col animate-page p-3 pb-20 md:p-6 md:pl-3"><Dashboard goTo={setPage} /></main>
      ) : page === 'transcripts' ? (
        <main className="relative z-10 flex min-w-0 flex-1 flex-col animate-page p-3 pb-20 md:p-6 md:pl-3"><Transcripts /></main>
      ) : page === 'settings' ? (
        <main className="relative z-10 flex min-w-0 flex-1 flex-col animate-page p-3 pb-20 md:p-6 md:pl-3"><Settings onThemeChange={setThemeMode} /></main>
      ) : page === 'gym' ? (
        <main className="relative z-10 flex min-w-0 flex-1 flex-col animate-page p-3 pb-20 md:p-6 md:pl-3"><Gym /></main>
      ) : page === 'links' ? (
        <main className="relative z-10 flex min-w-0 flex-1 flex-col animate-page p-3 pb-20 md:p-6 md:pl-3"><LinkBoard /></main>
      ) : (<>
      <SidePanel
        cursor={cursor} setCursor={setCursor} tasks={tasks} tags={tags} logs={logs} stats={stats}
        tagColor={tagColor} onTaskChange={load}
        onTaskClick={(t) => openNew(undefined, undefined, t.id)}
      />

      <main className="relative z-10 flex min-w-0 flex-1 flex-col animate-page p-3 pb-20 md:p-6 md:pl-2">
        <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-sm text-muted">{format(cursor, 'yyyy')}</p>
            <div className="flex items-center gap-3">
              <h1 className="text-2xl font-bold tracking-tight md:text-3xl">{title}</h1>
              <button className="btn-ghost !p-1.5" onClick={() => step(-1)}><ChevronLeft size={20} /></button>
              <button className="btn-ghost !p-1.5" onClick={() => step(1)}><ChevronRight size={20} /></button>
              <button className="btn-ghost !py-1 text-xs" onClick={() => setCursor(new Date())}>Today</button>
            </div>
          </div>
          <div className="flex items-center gap-3">
            {stats && (
              <div className="rounded-xl border border-line bg-panel px-4 py-2 text-sm">
                <span className="text-muted">Total </span>
                <span className="font-semibold text-accent">{stats.total}h</span>
              </div>
            )}
            <div className="flex rounded-xl border border-line bg-panel p-1">
              {(['month', 'week', 'day'] as View[]).map((v) => (
                <button key={v} onClick={() => setView(v)}
                  className={`rounded-lg px-4 py-1.5 text-sm capitalize transition-colors ${view === v ? 'bg-accent text-white' : 'text-muted hover:text-fg'}`}>
                  {v}
                </button>
              ))}
            </div>
          </div>
        </header>

        {error && <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-400">{error}</div>}

        <div className="mb-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          {tags.map((t) => (
            <span key={t.name} className="flex items-center gap-1.5">
              <span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.color }} />{t.name}
            </span>
          ))}
          <span className="mx-1 h-3 w-px bg-line" />
          {(Object.keys(STATUS_COLOR) as (keyof typeof STATUS_COLOR)[]).map((k) => (
            <span key={k} className="flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[k] }} />{STATUS_LABEL[k]}
            </span>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-line bg-panel/80 backdrop-blur">
          {view === 'month' ? (
            <MonthView cursor={cursor} events={events}
              onDayClick={(d) => { setCursor(d); setView('day') }} onEventClick={openEvent} onHover={setHover} onDrop={onDrop} />
          ) : (
            <TimeGrid days={view === 'week' ? Array.from({ length: 7 }, (_, i) => addDays(rs, i)) : [cursor]}
              events={events} onCreate={openNew} onEventClick={openEvent} onHover={setHover} onDrop={onDrop} />
          )}
        </div>
      </main>
      </>)}

      {hover && !modal && !drop && <HoverCard {...hover} />}
      {drop && (
        <DropMenu {...drop} onMove={() => applyDrop('move')} onCancel={() => setDrop(null)}
          onDuplicate={drop.ev.kind === 'log' ? () => applyDrop('duplicate') : undefined} />
      )}

      {modal && (
        <EventModal state={modal.meeting ? { ...modal, meeting: meetings.find((m) => m.id === modal.meeting!.id) ?? modal.meeting } : modal} tasks={tasks} tags={tags}
          onClose={() => setModal(null)} onSaved={() => { setModal(null); load() }} />
      )}
    </div>
  )
}
