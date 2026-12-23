import { useState } from 'react'
import { format } from 'date-fns'
import { Plus, Trash2, X } from 'lucide-react'
import { api, type Meeting, type Status, type Tag, type Task, type TimeLog } from '../lib/api'
import { durH, hrs, iso } from '../lib/time'
import NoteEditor from './NoteEditor'
import WhenPicker from './WhenPicker'
import MeetingEditor from './MeetingEditor'

export interface ModalState { start: Date; end: Date; taskId?: number; log?: TimeLog; meeting?: Meeting }

interface Props {
  state: ModalState; tasks: Task[]; tags: Tag[]
  onClose: () => void; onSaved: () => void
}


export default function EventModal({ state, tasks, tags, onClose, onSaved }: Props) {
  const existing = tasks.find((t) => t.id === state.taskId)
  const [taskId, setTaskId] = useState<number | 'new'>(existing?.id ?? 'new')
  const [allTags, setAllTags] = useState(tags)
  const [title, setTitle] = useState(existing?.title ?? '')
  const [selTags, setSelTags] = useState<string[]>(existing?.tags ?? ['work'])
  const [status, setStatus] = useState<Status>(existing?.status ?? 'in_progress')
  const [start, setStart] = useState(state.start)
  const [end, setEnd] = useState(state.end)
  const [note, setNote] = useState(state.log?.note ?? '')
  const [newTag, setNewTag] = useState('')
  const [err, setErr] = useState('')

  const pickTask = (v: string) => {
    const t = tasks.find((x) => x.id === Number(v))
    setTaskId(t ? t.id : 'new')
    setTitle(t?.title ?? ''); setSelTags(t?.tags ?? ['work']); setStatus(t?.status ?? 'in_progress')
  }
  const toggleTag = (n: string) => setSelTags((s) => (s.includes(n) ? s.filter((x) => x !== n) : [...s, n]))

  const addTag = async () => {
    const n = newTag.trim().toLowerCase()
    if (!n) return
    if (!allTags.some((t) => t.name === n)) {
      const color = hslToHex(`hsl(${Math.floor(Math.random() * 360)} 70% 60%)`)
      const t = await api.createTag({ name: n, color }).catch(() => ({ id: -1, name: n, color }))
      setAllTags((a) => [...a, t])
    }
    setSelTags((s) => [...new Set([...s, n])]); setNewTag('')
  }

  const save = async () => {
    try {
      if (!title.trim()) throw new Error('Title is required')
      const s = start, e = end
      if (e <= s) throw new Error('End must be after start')
      const task = taskId === 'new'
        ? await api.createTask({ title: title.trim(), tags: selTags, status })
        : await api.updateTask(taskId, { title: title.trim(), tags: selTags, status })
      const body = { task_id: task.id, start: iso(s), end: iso(e), note }
      if (state.log) await api.updateLog(state.log.id, body)
      else await api.createLog(body)
      onSaved()
    } catch (x) { setErr((x as Error).message) }
  }

  const remove = async () => { if (state.log) { await api.deleteLog(state.log.id); onSaved() } }

  const dur = durH(start, end)

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-line bg-panel p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-semibold">
            {state.meeting ? 'Meeting' : state.log ? 'Edit work log' : 'Log work'}
          </h2>
          <button className="btn-ghost !p-1.5" onClick={onClose}><X size={18} /></button>
        </div>

        {state.meeting ? (
          <MeetingEditor meeting={state.meeting} onClose={onClose} onSaved={onSaved} />
        ) : (
          <div className="space-y-4">
            <Field label="Task">
              <select className="input" value={taskId} onChange={(e) => pickTask(e.target.value)}>
                <option value="new">+ New task</option>
                {tasks.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
              </select>
            </Field>
            <Field label="Title">
              <input className="input" autoFocus value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What did you work on?" />
            </Field>

            <Field label="Tags">
              <div className="flex flex-wrap gap-2">
                {allTags.map((t) => {
                  const on = selTags.includes(t.name)
                  return (
                    <button key={t.name} onClick={() => toggleTag(t.name)}
                      className="rounded-lg border px-2.5 py-1 text-xs font-medium capitalize transition"
                      style={{ borderColor: on ? t.color : 'var(--line)', background: on ? t.color + '2a' : 'transparent', color: on ? t.color : 'var(--muted)' }}>
                      {t.name}
                    </button>
                  )
                })}
                <div className="flex items-center rounded-lg border border-dashed border-line">
                  <input value={newTag} onChange={(e) => setNewTag(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addTag()}
                    placeholder="new tag" className="w-20 bg-transparent px-2 py-1 text-xs outline-none" />
                  <button onClick={addTag} className="pr-1.5 text-muted hover:text-fg"><Plus size={14} /></button>
                </div>
              </div>
            </Field>

            <Field label="Status">
              <div className="flex gap-1 rounded-xl bg-card p-1 text-xs">
                {(['pending', 'in_progress', 'done'] as Status[]).map((s) => (
                  <button key={s} onClick={() => setStatus(s)}
                    className={`flex-1 rounded-lg py-1.5 capitalize transition-colors ${status === s ? 'bg-accent text-white' : 'text-muted hover:text-fg'}`}>
                    {s.replace('_', ' ')}
                  </button>
                ))}
              </div>
            </Field>

            <div>
              <span className="mb-1.5 block text-xs font-medium text-muted">When</span>
              <WhenPicker start={start} end={end} onChange={(a, b) => { setStart(a); setEnd(b) }} />
            </div>
            <div>
              <span className="mb-1.5 block text-xs font-medium text-muted">Notes</span>
              <NoteEditor value={note} onChange={setNote} />
            </div>

            {err && <p className="text-sm text-rose-400">{err}</p>}

            <div className="flex items-center gap-2 pt-1">
              {state.log && (
                <button className="btn-ghost !px-3 text-rose-400 hover:!text-rose-400" onClick={remove} title="Delete this log"><Trash2 size={16} /></button>
              )}
              <span className="text-sm text-muted">{dur > 0 ? hrs(dur) : ''}</span>
              <button className="btn-ghost ml-auto" onClick={onClose}>Cancel</button>
              <button className="btn-primary" onClick={save}>Save</button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-muted">{label}</span>
      {children}
    </label>
  )
}

function hslToHex(hsl: string) {
  const [h, s, l] = hsl.match(/[\d.]+/g)!.map(Number)
  const a = (s / 100) * Math.min(l / 100, 1 - l / 100)
  const f = (n: number) => {
    const k = (n + h / 30) % 12
    const c = l / 100 - a * Math.max(Math.min(k - 3, 9 - k, 1), -1)
    return Math.round(c * 255).toString(16).padStart(2, '0')
  }
  return `#${f(0)}${f(8)}${f(4)}`
}
