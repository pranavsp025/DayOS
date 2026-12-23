import { useState } from 'react'
import { format } from 'date-fns'
import { Copy, FileText, Lock, Pencil, RotateCcw, Sparkles, Trash2 } from 'lucide-react'
import MinutesPanel from './MinutesPanel'
import { api, type Meeting } from '../lib/api'
import { durH, hrs, parse } from '../lib/time'

interface Props { meeting: Meeting; onClose: () => void; onSaved: () => void }

export default function MeetingEditor({ meeting: m, onClose, onSaved }: Props) {
  const live = m.status !== 'done'
  const [title, setTitle] = useState(m.title)
  const [text, setText] = useState(m.transcript)
  const [editing, setEditing] = useState(false)
  const [err, setErr] = useState('')
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState<'transcript' | 'minutes'>('transcript')
  const hasOriginal = !!m.original_transcript
  const [version, setVersion] = useState<'edited' | 'original'>('edited')
  const viewingOriginal = hasOriginal && version === 'original'

  // while live, the recorder keeps rewriting the transcript → always show the latest
  const shownText = live ? m.transcript : viewingOriginal ? m.original_transcript : text
  const dirty = title.trim() !== m.title || (!live && text !== m.transcript)
  const start = parse(m.start)
  const end = m.end ? parse(m.end) : new Date()

  // speakers named in the transcript; renaming changes every line of that speaker
  const speakers = live || viewingOriginal ? [] : [...new Set([...text.matchAll(/^\[[\d:]+\] ([^:\n]+):/gm)].map((x) => x[1]))]
  const rename = (who: string) => {
    const name = prompt(`Who is ${who}? Using another speaker's name merges them.`, who)?.replace(/[:\s]+/g, ' ').trim()
    if (name && name !== who) setText((t) => t.replace(/^(\[[\d:]+\] )([^:\n]+):/gm, (line, time, w) => (w === who ? `${time}${name}:` : line)))
  }

  const save = async () => {
    try {
      if (!title.trim()) throw new Error('Title is required')
      await api.updateMeeting(m.id, live ? { title: title.trim() } : { title: title.trim(), transcript: text })
      onSaved()
    } catch (x) { setErr((x as Error).message) }
  }
  const restore = async () => {
    if (!confirm('Discard your edits and restore the original transcript?')) return
    await api.updateMeeting(m.id, { transcript: m.original_transcript, original_transcript: '' })
    onSaved()
  }
  const remove = async () => {
    if (confirm('Delete this meeting and its transcript?')) { await api.deleteMeeting(m.id); onSaved() }
  }
  const copy = async () => {
    await navigator.clipboard.writeText(shownText).catch(() => null)
    setCopied(true); setTimeout(() => setCopied(false), 1200)
  }

  return (
    <div className="space-y-4 text-sm">
      <div>
        <span className="mb-1.5 block text-xs font-medium text-muted">Title</span>
        <div className="flex items-center gap-2">
          <input className="input !text-base font-medium" value={title} onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && dirty && save()} />
          <span className={`shrink-0 rounded-md px-1.5 py-0.5 text-[10px] font-semibold uppercase ${live ? 'animate-pulse bg-rose-500/15 text-rose-400' : 'bg-emerald-500/15 text-emerald-400'}`}>
            {m.status}
          </span>
        </div>
        <p className="mt-1.5 text-xs text-muted">
          {format(start, 'EEE d MMM, HH:mm')} – {m.end ? format(end, 'HH:mm') : 'now'} · {hrs(durH(start, end))}
        </p>
      </div>

      <div className="flex rounded-xl bg-card p-1 text-xs">
        {([['transcript', 'Transcript', FileText], ['minutes', 'Minutes', Sparkles]] as const).map(([k, label, Icon]) => (
          <button key={k} onClick={() => setTab(k)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 transition-colors ${tab === k ? 'bg-accent text-white' : 'text-muted hover:text-fg'}`}>
            <Icon size={13} /> {label}{k === 'minutes' && m.minutes && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
          </button>
        ))}
      </div>

      {tab === 'minutes' ? <MinutesPanel meeting={m} /> : (
      <div>
        <div className="mb-1.5 flex items-center gap-2">
          <span className="text-xs font-medium text-muted">Transcript</span>
          {live ? (
            <span className="flex items-center gap-1 text-[10px] text-muted"><Lock size={11} /> editable after recording stops</span>
          ) : viewingOriginal ? (
            <button onClick={restore} className="flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-amber-400 hover:bg-amber-500/10">
              <RotateCcw size={11} /> Restore this version
            </button>
          ) : (
            <button onClick={() => setEditing((e) => !e)}
              className={`flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] transition-colors ${editing ? 'bg-accent/15 text-accent' : 'text-muted hover:text-fg'}`}>
              <Pencil size={11} /> {editing ? 'Editing' : 'Edit'}
            </button>
          )}
          {hasOriginal && !live && (
            <div className="ml-auto flex rounded-lg bg-card p-0.5 text-[11px]">
              {(['edited', 'original'] as const).map((v) => (
                <button key={v} onClick={() => { setVersion(v); if (v === 'original') setEditing(false) }}
                  className={`rounded-md px-2 py-0.5 capitalize transition-colors ${version === v ? 'bg-accent text-white' : 'text-muted hover:text-fg'}`}>
                  {v}
                </button>
              ))}
            </div>
          )}
          <button onClick={copy} disabled={!shownText} className={`${hasOriginal && !live ? "" : "ml-auto"} flex items-center gap-1 text-[11px] text-muted hover:text-fg disabled:opacity-40`}>
            <Copy size={11} /> {copied ? 'Copied!' : 'Copy'}
          </button>
        </div>
        {speakers.length > 0 && (
          <div className="mb-2 flex flex-wrap items-center gap-1.5">
            {speakers.map((s) => (
              <button key={s} onClick={() => rename(s)} title={`Rename ${s}`}
                className="flex items-center gap-1 rounded-md border border-line bg-card px-2 py-0.5 text-[11px] text-muted transition-colors hover:text-fg">
                {s} <Pencil size={10} />
              </button>
            ))}
          </div>
        )}
        {editing && !live ? (
          <textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus spellCheck
            className="input h-80 resize-y font-mono !text-xs leading-relaxed" />
        ) : (
          <div onDoubleClick={() => !live && !viewingOriginal && setEditing(true)} title={live || viewingOriginal ? '' : 'Double-click to edit'}
            className={`max-h-80 ${viewingOriginal ? 'border-dashed opacity-80' : ''} overflow-y-auto whitespace-pre-wrap rounded-xl border border-line bg-card p-3 font-mono text-xs leading-relaxed`}>
            {shownText || <span className="text-muted">Transcript not available yet.</span>}
          </div>
        )}
      </div>
      )}

      {err && <p className="text-rose-400">{err}</p>}

      <div className="flex items-center gap-2">
        <button className="btn-ghost !px-3 text-rose-400 hover:!text-rose-400" onClick={remove} title="Delete meeting"><Trash2 size={16} /></button>
        <button className="btn-ghost ml-auto" onClick={onClose}>{dirty ? 'Cancel' : 'Close'}</button>
        {dirty && <button className="btn-primary" onClick={save}>Save</button>}
      </div>
    </div>
  )
}
