import { useEffect, useMemo, useRef, useState } from 'react'
import { format } from 'date-fns'
import { BarChart3, CalendarPlus, CornerDownLeft, Dumbbell, ExternalLink, FileText, ListChecks, Moon, Search, Sun } from 'lucide-react'
import { api, type Bookmark, type Meeting, type Tag, type Task } from '../lib/api'
import { STATUS_COLOR } from '../lib/time'
import { TABS, type Page } from './Rail'
import Performance from './Performance'

type Item = { id: string; group: string; label: string; sub?: string; icon: typeof Search; dot?: string; run: () => void }
interface Props { open: boolean; setOpen: (o: boolean) => void; setPage: (p: Page) => void; logWork: (taskId?: number) => void; toggleTheme: () => void; dark: boolean }

const ORDER = ['Go to', 'Actions', 'Tasks', 'Meetings', 'Links']

/** Ctrl/⌘+K: jump to tabs, run actions, find tasks, meetings and links. */
export default function CommandPalette({ open, setOpen, setPage, logWork, toggleTheme, dark }: Props) {
  const [q, setQ] = useState('')
  const [i, setI] = useState(0)
  const [data, setData] = useState<{ tasks: Task[]; meetings: Meeting[]; links: Bookmark[]; tags: Tag[] } | null>(null)
  const [perf, setPerf] = useState(false)
  const list = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen(!open) }
    }
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [open, setOpen])

  useEffect(() => {
    if (!open) return
    setQ(''); setI(0)
    Promise.all([api.tasks(), api.allMeetings(), api.bookmarks(), api.tags()])
      .then(([tasks, meetings, links, tags]) => setData({ tasks, meetings, links, tags })).catch(() => {})
  }, [open])

  const go = (p: Page, path?: string) => { if (path) history.pushState(null, '', path); setPage(p) }
  const today = format(new Date(), 'yyyy-MM-dd')

  const items = useMemo<Item[]>(() => {
    const base: Item[] = [
      ...TABS.map((t) => ({ id: `go-${t.page}`, group: 'Go to', label: t.label, sub: `/${t.page}`, icon: t.icon, run: () => go(t.page!) })),
      { id: 'a-log', group: 'Actions', label: 'Log work', sub: 'New time entry', icon: CalendarPlus, run: () => logWork() },
      { id: 'a-perf', group: 'Actions', label: 'Work performance report', sub: 'Hours, split, trends', icon: BarChart3, run: () => setPerf(true) },
      { id: 'a-gym', group: 'Actions', label: "Today's workout", sub: `/gym/${today}`, icon: Dumbbell, run: () => { localStorage.gymView = 'day'; go('gym', `/gym/${today}`) } },
      { id: 'a-gymw', group: 'Actions', label: 'Gym week board', sub: '/gym/week', icon: Dumbbell, run: () => { localStorage.gymView = 'week'; go('gym', '/gym/week') } },
      { id: 'a-theme', group: 'Actions', label: dark ? 'Switch to light theme' : 'Switch to dark theme', icon: dark ? Sun : Moon, run: toggleTheme },
    ]
    if (!data) return base
    return [
      ...base,
      ...data.tasks.map((t) => ({ id: `t${t.id}`, group: 'Tasks', label: t.title, sub: t.tags.join(', '), icon: ListChecks, dot: STATUS_COLOR[t.status], run: () => logWork(t.id) })),
      ...[...data.meetings].sort((a, b) => b.start.localeCompare(a.start)).map((m) => ({
        id: `m${m.id}`, group: 'Meetings', label: m.title, sub: format(new Date(m.start), 'd MMM, HH:mm'), icon: FileText,
        run: () => { go('transcripts', `/transcripts?m=${m.id}`); window.dispatchEvent(new CustomEvent('open-meeting', { detail: m.id })) },
      })),
      ...data.links.map((b) => ({ id: `l${b.id}`, group: 'Links', label: b.title || b.url, sub: b.url.replace(/^https?:\/\/(www\.)?/, ''), icon: ExternalLink, run: () => window.open(b.url, '_blank', 'noopener') })),
    ]
  }, [data, dark]) // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean)
    const hit = items.filter((x) => words.every((w) => `${x.label} ${x.sub ?? ''} ${x.group}`.toLowerCase().includes(w)))
    // empty query: tabs + actions + a few recent tasks; with a query: up to 6 per group
    return ORDER.flatMap((g) => hit.filter((x) => x.group === g).slice(0, words.length ? 6 : g === 'Tasks' ? 4 : g === 'Go to' || g === 'Actions' ? 20 : 0))
  }, [items, q])

  useEffect(() => { setI(0) }, [q])
  useEffect(() => { list.current?.querySelector(`[data-i="${i}"]`)?.scrollIntoView({ block: 'nearest' }) }, [i])

  const run = (x?: Item) => { if (!x) return; setOpen(false); x.run() }

  return (
    <>
      {perf && data && <Performance tasks={data.tasks} tags={data.tags} onClose={() => setPerf(false)} />}
      {open && (
        <div className="fixed inset-0 z-[60] flex items-start justify-center bg-black/50 p-3 pt-[12vh] backdrop-blur-sm" onPointerDown={() => setOpen(false)}>
          <div onPointerDown={(e) => e.stopPropagation()} className="w-full max-w-xl overflow-hidden rounded-2xl border border-line bg-panel shadow-2xl">
            <div className="flex items-center gap-3 border-b border-line px-4">
              <Search size={18} className="text-muted" />
              <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tabs, actions, tasks, meetings, links…"
                onKeyDown={(e) => {
                  if (e.key === 'ArrowDown') { e.preventDefault(); setI((n) => Math.min(n + 1, shown.length - 1)) }
                  if (e.key === 'ArrowUp') { e.preventDefault(); setI((n) => Math.max(n - 1, 0)) }
                  if (e.key === 'Enter') run(shown[i])
                  if (e.key === 'Escape') setOpen(false)
                }}
                className="h-14 flex-1 bg-transparent text-[15px] outline-none" />
              <kbd className="rounded border border-line px-1.5 text-[10px] text-muted">Esc</kbd>
            </div>
            <div ref={list} className="max-h-[55vh] overflow-y-auto p-2">
              {!shown.length && <p className="px-3 py-8 text-center text-sm text-muted">No results for “{q}”</p>}
              {shown.map((x, n) => (
                <div key={x.id}>
                  {(n === 0 || shown[n - 1].group !== x.group) && <p className="px-3 pb-1 pt-2 text-[10px] font-semibold uppercase tracking-wider text-muted">{x.group}</p>}
                  <button data-i={n} onMouseMove={() => setI(n)} onClick={() => run(x)}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm ${n === i ? 'bg-accent/15 text-fg' : 'text-fg/90'}`}>
                    <x.icon size={16} className={n === i ? 'text-accent' : 'text-muted'} />
                    {x.dot && <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: x.dot }} />}
                    <span className="truncate">{x.label}</span>
                    {x.sub && <span className="ml-auto truncate pl-3 text-xs text-muted">{x.sub}</span>}
                    {n === i && <CornerDownLeft size={13} className="shrink-0 text-muted" />}
                  </button>
                </div>
              ))}
            </div>
            <div className="flex gap-4 border-t border-line px-4 py-2 text-[11px] text-muted">
              <span>↑↓ navigate</span><span>↵ open</span><span className="ml-auto">Ctrl K to toggle</span>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
