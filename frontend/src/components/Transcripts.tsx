import { useEffect, useMemo, useState } from 'react'
import { format, isThisWeek, isToday, isYesterday } from 'date-fns'
import { Download, FileText, Mic, Search } from 'lucide-react'
import { api, type Meeting } from '../lib/api'
import { durH, hrs, parse } from '../lib/time'
import MeetingEditor from './MeetingEditor'

const dayLabel = (d: Date) =>
  isToday(d) ? 'Today' : isYesterday(d) ? 'Yesterday' : isThisWeek(d, { weekStartsOn: 1 }) ? format(d, 'EEEE') : format(d, 'EEE, d MMM yyyy')

/** Escape regex specials, then highlight matches in a snippet. */
function Highlight({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>
  const parts = text.split(new RegExp(`(${q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'))
  return <>{parts.map((p, i) => (p.toLowerCase() === q.toLowerCase() ? <mark key={i} className="rounded bg-accent/30 px-0.5 text-fg">{p}</mark> : p))}</>
}

function snippet(m: Meeting, q: string) {
  const t = m.transcript.replace(/\[\d\d:\d\d:\d\d\] /g, '')
  if (!q) return t.slice(0, 140)
  const i = t.toLowerCase().indexOf(q.toLowerCase())
  return i < 0 ? t.slice(0, 140) : (i > 40 ? '…' : '') + t.slice(Math.max(0, i - 40), i + 100)
}

export default function Transcripts() {
  const [meetings, setMeetings] = useState<Meeting[]>([])
  const [sel, setSel] = useState<number | null>(() => Number(new URLSearchParams(location.search).get('m')) || null)
  useEffect(() => {
    const f = (e: Event) => setSel((e as CustomEvent<number>).detail)
    window.addEventListener('open-meeting', f)
    return () => window.removeEventListener('open-meeting', f)
  }, [])
  const [q, setQ] = useState('')
  const [err, setErr] = useState('')

  const load = () => api.allMeetings().then((m) => { setMeetings(m); setErr('') }).catch((e) => setErr(`Backend unreachable: ${e.message}`))
  useEffect(() => { load() }, [])

  // keep a live recording fresh
  const live = meetings.some((m) => m.status !== 'done')
  useEffect(() => { if (!live) return; const t = setInterval(load, 5000); return () => clearInterval(t) }, [live])

  const groups = useMemo(() => {
    const ql = q.trim().toLowerCase()
    const list = meetings
      .filter((m) => !ql || m.title.toLowerCase().includes(ql) || m.transcript.toLowerCase().includes(ql))
      .sort((a, b) => b.start.localeCompare(a.start))
    const map = new Map<string, Meeting[]>()
    for (const m of list) {
      const k = m.start.slice(0, 10)
      map.set(k, [...(map.get(k) ?? []), m])
    }
    return [...map.entries()]
  }, [meetings, q])

  const selected = meetings.find((m) => m.id === sel) ?? null
  const totalH = meetings.reduce((s, m) => s + durH(parse(m.start), m.end ? parse(m.end) : new Date()), 0)

  const download = (m: Meeting) => {
    const blob = new Blob([`${m.title}\n${format(parse(m.start), 'PPpp')}\n\n${m.transcript}`], { type: 'text/plain' })
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: `${m.title.replace(/[^\w-]+/g, '_')}_${m.start.slice(0, 10)}.txt` })
    a.click(); URL.revokeObjectURL(a.href)
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-muted">{meetings.length} recordings · {hrs(totalH)} total</p>
          <h1 className="text-3xl font-bold tracking-tight">Transcripts</h1>
        </div>
        <label className="flex w-full max-w-xs items-center gap-2 rounded-xl border border-line bg-panel px-3 py-2 text-sm focus-within:border-accent">
          <Search size={15} className="text-muted" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search titles & transcripts…" className="w-full bg-transparent outline-none" />
        </label>
      </header>
      {err && <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-400">{err}</div>}

      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[360px_1fr]">
        {/* list grouped by date */}
        <div className={`min-h-0 overflow-y-auto rounded-2xl border border-line bg-panel p-3 ${selected ? 'hidden lg:block' : ''}`}>
          {groups.length === 0 && (
            <div className="grid h-full place-items-center p-8 text-center text-sm text-muted">
              <div><Mic size={28} className="mx-auto mb-2 text-accent" />{q ? 'No matches.' : 'No recordings yet. Start one from the 🎤 icon in your top bar.'}</div>
            </div>
          )}
          {groups.map(([day, items]) => {
            const d = parse(`${day}T00:00:00`)
            const dayH = items.reduce((s, m) => s + durH(parse(m.start), m.end ? parse(m.end) : new Date()), 0)
            return (
              <section key={day} className="mb-3">
                <div className="sticky top-0 z-10 mb-1.5 flex items-center justify-between bg-panel px-1 py-1 text-xs">
                  <span className="font-semibold uppercase tracking-wide text-muted">{dayLabel(d)}</span>
                  <span className="text-muted">{items.length} · {hrs(dayH)}</span>
                </div>
                <div className="flex flex-col gap-1.5">
                  {items.map((m) => {
                    const s = parse(m.start), e = m.end ? parse(m.end) : new Date()
                    const active = m.id === sel
                    return (
                      <button key={m.id} onClick={() => setSel(m.id)}
                        className={`rounded-xl p-3 text-left transition-colors ${active ? 'bg-accent/15 ring-1 ring-accent/50' : 'bg-card hover:bg-hover'}`}>
                        <div className="flex items-center gap-2">
                          <span className="truncate text-sm font-medium"><Highlight text={m.title} q={q} /></span>
                          {m.status !== 'done' && <span className="shrink-0 animate-pulse rounded bg-rose-500/15 px-1 text-[9px] font-bold uppercase text-rose-400">{m.status}</span>}
                          {m.minutes && <span className="shrink-0 rounded bg-accent/15 px-1 text-[9px] font-semibold text-accent" title="Minutes generated">minutes</span>}
                          {m.original_transcript && <span className="shrink-0 rounded bg-amber-500/15 px-1 text-[9px] font-semibold text-amber-400" title="Transcript edited">edited</span>}
                          <span className="ml-auto shrink-0 text-[11px] text-muted">{format(s, 'HH:mm')}–{m.end ? format(e, 'HH:mm') : 'now'}</span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-xs text-muted">
                          {m.transcript ? <Highlight text={snippet(m, q.trim())} q={q.trim()} /> : <i>No speech yet</i>}
                        </p>
                        <p className="mt-1.5 text-[10px] text-muted">{hrs(durH(s, e))}</p>
                      </button>
                    )
                  })}
                </div>
              </section>
            )
          })}
        </div>

        {/* detail */}
        <div className={`min-h-0 overflow-y-auto rounded-2xl border border-line bg-panel p-4 md:p-6 ${selected ? '' : 'hidden lg:block'}`}>
          {selected ? (
            <>
              <div className="mb-4 flex items-center justify-between">
                <p className="text-xs text-muted">{dayLabel(parse(selected.start))}</p>
                <button className="btn-ghost !py-1 text-xs" onClick={() => download(selected)}><Download size={14} /> .txt</button>
              </div>
              <MeetingEditor key={selected.id} meeting={selected}
                onClose={() => setSel(null)} onSaved={load} />
            </>
          ) : (
            <div className="grid h-full place-items-center text-center text-sm text-muted">
              <div><FileText size={28} className="mx-auto mb-2" />Select a recording to read, edit or export it.</div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
