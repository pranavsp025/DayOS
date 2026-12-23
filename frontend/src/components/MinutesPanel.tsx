import { useState } from 'react'
import { format } from 'date-fns'
import { Check, ClipboardList, Copy, Download, ListPlus, Loader2, RefreshCw, Sparkles } from 'lucide-react'
import { api, type Meeting } from '../lib/api'
import { parse } from '../lib/time'

interface Action { task: string; owner: string; due: string; priority: 'high' | 'medium' | 'low' }
interface Minutes {
  title: string; summary: string; attendees: string[]
  key_points: { topic: string; details: string[] }[]
  decisions: string[]; action_items: Action[]; open_questions: string[]; model?: string
}

const PRIO = { high: 'bg-rose-500/15 text-rose-400', medium: 'bg-amber-500/15 text-amber-400', low: 'bg-emerald-500/15 text-emerald-400' }
const parseMinutes = (s: string): Minutes | null => { try { return s ? JSON.parse(s) : null } catch { return null } }

function toMarkdown(m: Minutes, meeting: Meeting) {
  const L: string[] = [`# ${m.title || meeting.title}`, `_${format(parse(meeting.start), 'EEEE d MMMM yyyy, HH:mm')}_`, '', '## Summary', m.summary]
  if (m.attendees.length) L.push('', '## Attendees', ...m.attendees.map((a) => `- ${a}`))
  if (m.key_points.length) L.push('', '## Discussion', ...m.key_points.flatMap((k) => [`### ${k.topic}`, ...k.details.map((d) => `- ${d}`)]))
  if (m.decisions.length) L.push('', '## Decisions', ...m.decisions.map((d) => `- ${d}`))
  if (m.action_items.length) L.push('', '## Action items', ...m.action_items.map((a) =>
    `- [ ] ${a.task}${a.owner ? ` — **${a.owner}**` : ''}${a.due ? ` (due ${a.due})` : ''}`))
  if (m.open_questions.length) L.push('', '## Open questions', ...m.open_questions.map((q) => `- ${q}`))
  return L.join('\n')
}

export default function MinutesPanel({ meeting }: { meeting: Meeting }) {
  const [raw, setRaw] = useState(meeting.minutes)
  const [at, setAt] = useState(meeting.minutes_at)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [picked, setPicked] = useState<Set<number>>(new Set())
  const [created, setCreated] = useState<Set<number>>(new Set())
  const min = parseMinutes(raw)
  const live = meeting.status !== 'done'

  const generate = async () => {
    setBusy(true); setErr('')
    try {
      const m = await api.generateMinutes(meeting.id)
      setRaw(m.minutes); setAt(m.minutes_at); setPicked(new Set()); setCreated(new Set())
    } catch (x) { setErr((x as Error).message) }
    setBusy(false)
  }
  const copy = async () => {
    if (!min) return
    await navigator.clipboard.writeText(toMarkdown(min, meeting)).catch(() => null)
    setCopied(true); setTimeout(() => setCopied(false), 1200)
  }
  const download = () => {
    if (!min) return
    const blob = new Blob([toMarkdown(min, meeting)], { type: 'text/markdown' })
    const a = Object.assign(document.createElement('a'), {
      href: URL.createObjectURL(blob),
      download: `minutes_${(min.title || meeting.title).replace(/[^\w-]+/g, '_')}_${meeting.start.slice(0, 10)}.md`,
    })
    a.click(); URL.revokeObjectURL(a.href)
  }
  const createTasks = async () => {
    if (!min) return
    const when = format(parse(meeting.start), 'd MMM')
    for (const i of picked) {
      const a = min.action_items[i]
      await api.createTask({
        title: a.task, status: 'pending', tags: ['meeting'],
        description: `From "${meeting.title}" (${when})${a.owner ? ` · owner: ${a.owner}` : ''}${a.due ? ` · due: ${a.due}` : ''}`,
      })
    }
    setCreated((c) => new Set([...c, ...picked])); setPicked(new Set())
  }

  if (!min) {
    return (
      <div className="grid place-items-center rounded-xl border border-dashed border-line bg-card p-8 text-center">
        <Sparkles size={26} className="mb-2 text-accent" />
        <p className="font-medium">Minutes of meeting</p>
        <p className="mb-4 mt-1 max-w-xs text-xs text-muted">
          Gemini turns the transcript into a summary, decisions, action items and open questions. Only the text is sent; the audio stays on this machine.
        </p>
        <button className="btn-primary" onClick={generate} disabled={busy || live || !meeting.transcript.trim()}>
          {busy ? <><Loader2 size={15} className="animate-spin" /> Generating…</> : <><Sparkles size={15} /> Generate minutes</>}
        </button>
        {live && <p className="mt-2 text-[11px] text-muted">Available once the recording has stopped.</p>}
        {err && <p className="mt-3 max-w-sm text-xs text-rose-400">{err}</p>}
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2 text-[11px] text-muted">
        <Sparkles size={12} className="text-accent" />
        {min.model ?? 'Gemini'}{at && ` · ${format(new Date(at), 'd MMM, HH:mm')}`}
        <span className="text-emerald-400">· saved</span>
        <button onClick={copy} className="ml-auto flex items-center gap-1 hover:text-fg"><Copy size={11} /> {copied ? 'Copied!' : 'Copy as Markdown'}</button>
        <button onClick={download} className="flex items-center gap-1 hover:text-fg"><Download size={11} /> .md</button>
        <button onClick={generate} disabled={busy} className="flex items-center gap-1 hover:text-fg disabled:opacity-40" title="Regenerate (e.g. after editing the transcript)">
          <RefreshCw size={11} className={busy ? 'animate-spin' : ''} /> {busy ? 'Regenerating…' : 'Regenerate'}
        </button>
      </div>
      {err && <p className="text-xs text-rose-400">{err}</p>}

      <div className="max-h-[26rem] space-y-4 overflow-y-auto rounded-xl border border-line bg-card p-4 text-sm">
        <div>
          <p className="text-base font-semibold">{min.title}</p>
          <p className="mt-1.5 leading-relaxed text-fg/90">{min.summary}</p>
          {min.attendees.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-1">
              {min.attendees.map((a) => <span key={a} className="rounded-md bg-panel px-1.5 py-0.5 text-[11px] text-muted">{a}</span>)}
            </div>
          )}
        </div>

        {min.key_points.length > 0 && (
          <Block title="Discussion">
            {min.key_points.map((k) => (
              <div key={k.topic} className="mb-2">
                <p className="font-medium">{k.topic}</p>
                <ul className="ml-4 list-disc text-fg/85">{k.details.map((d, i) => <li key={i}>{d}</li>)}</ul>
              </div>
            ))}
          </Block>
        )}

        {min.decisions.length > 0 && (
          <Block title="Decisions">
            <ul className="space-y-1">{min.decisions.map((d, i) => <li key={i} className="flex gap-2"><Check size={15} className="mt-0.5 shrink-0 text-emerald-400" />{d}</li>)}</ul>
          </Block>
        )}

        {min.action_items.length > 0 && (
          <Block title="Action items" right={
            <button onClick={createTasks} disabled={!picked.size}
              className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-accent hover:bg-accent/10 disabled:opacity-40">
              <ListPlus size={12} /> Create {picked.size || ''} task{picked.size === 1 ? '' : 's'}
            </button>}>
            <div className="space-y-1.5">
              {min.action_items.map((a, i) => {
                const done = created.has(i)
                return (
                  <label key={i} className={`flex cursor-pointer items-start gap-2.5 rounded-lg p-2 transition-colors hover:bg-panel ${done ? 'opacity-60' : ''}`}>
                    <input type="checkbox" disabled={done} checked={done || picked.has(i)} className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                      onChange={(e) => setPicked((p) => { const n = new Set(p); if (e.target.checked) n.add(i); else n.delete(i); return n })} />
                    <div className="min-w-0 flex-1">
                      <p>{a.task}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11px] text-muted">
                        {a.owner && <span>👤 {a.owner}</span>}
                        {a.due && <span>📅 {a.due}</span>}
                        <span className={`rounded px-1 font-semibold uppercase ${PRIO[a.priority] ?? PRIO.medium}`}>{a.priority}</span>
                        {done && <span className="text-emerald-400">✓ task created</span>}
                      </p>
                    </div>
                  </label>
                )
              })}
            </div>
          </Block>
        )}

        {min.open_questions.length > 0 && (
          <Block title="Open questions">
            <ul className="ml-4 list-disc text-fg/85">{min.open_questions.map((q, i) => <li key={i}>{q}</li>)}</ul>
          </Block>
        )}
      </div>
    </div>
  )
}

function Block({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="border-t border-line pt-3">
      <div className="mb-2 flex items-center">
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-muted"><ClipboardList size={12} />{title}</p>
        <span className="ml-auto">{right}</span>
      </div>
      {children}
    </div>
  )
}
