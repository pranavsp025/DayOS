import { useEffect, useState } from 'react'
import { Check, Download, ExternalLink, Monitor, Moon, Palette, Plus, Sun, Tag as TagIcon, Trash2 } from 'lucide-react'
import { api, type Tag } from '../lib/api'
import { TABS } from './Rail'
import { ACCENTS, type CalView, type Prefs, type ThemeMode, getPrefs, setPref } from '../lib/prefs'

const MODELS: [string, string][] = [
  ['tiny', 'Tiny · fastest, lowest accuracy'],
  ['base', 'Base · fast'],
  ['small', 'Small · balanced (default)'],
  ['medium', 'Medium · slower, better'],
  ['large-v3-turbo', 'Large v3 turbo · best, may lag on CPU'],
]
const LANGS: [string, string][] = [['', 'Auto-detect'], ['en', 'English'], ['hi', 'Hindi'], ['ml', 'Malayalam'], ['ta', 'Tamil'], ['te', 'Telugu'], ['kn', 'Kannada'], ['de', 'German'], ['fr', 'French'], ['es', 'Spanish']]

export default function Settings({ onThemeChange }: { onThemeChange: (m: ThemeMode) => void }) {
  const [prefs, setPrefs] = useState<Prefs>(getPrefs)
  const [tags, setTags] = useState<Tag[]>([])
  const [srv, setSrv] = useState<Record<string, unknown> | null>(null)
  const [err, setErr] = useState('')
  const [saved, setSaved] = useState('')
  const [ai, setAi] = useState<{ configured: boolean; model: string } | null>(null)
  useEffect(() => { api.aiStatus().then(setAi).catch(() => null) }, [])

  const load = () => Promise.all([api.tags(), api.settings()])
    .then(([t, s]) => { setTags(t); setSrv(s); setErr('') })
    .catch((e) => setErr(`Backend unreachable: ${e.message}`))
  useEffect(() => { load() }, [])

  const flash = (msg: string) => { setSaved(msg); setTimeout(() => setSaved(''), 1500) }
  const pref = <K extends keyof Prefs>(k: K, v: Prefs[K]) => {
    setPref(k, v); setPrefs((p) => ({ ...p, [k]: v }))
    if (k === 'theme') onThemeChange(v as ThemeMode)
    flash('Saved')
  }
  const server = async (k: string, v: unknown) => {
    try { setSrv(await api.saveSettings({ [k]: v })); flash('Saved') } catch (e) { setErr((e as Error).message) }
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="mb-5 flex items-end justify-between">
        <div>
          <p className="text-sm text-muted">Preferences</p>
          <h1 className="text-3xl font-bold tracking-tight">Settings</h1>
        </div>
        {saved && <span className="flex items-center gap-1 rounded-lg bg-emerald-500/15 px-2.5 py-1 text-xs text-emerald-400"><Check size={13} />{saved}</span>}
      </header>
      {err && <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-400">{err}</div>}

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="stagger mx-auto grid max-w-5xl grid-cols-1 gap-4 pb-6 xl:grid-cols-2">
          {/* Appearance */}
          <Section title="Appearance" hint="Saved in this browser">
            <Row label="Theme">
              <Segmented value={prefs.theme} onChange={(v) => pref('theme', v)}
                options={[['dark', <><Moon size={14} />Dark</>], ['light', <><Sun size={14} />Light</>], ['system', <><Monitor size={14} />System</>]]} />
            </Row>
            <Row label="Accent colour">
              <div className="flex flex-wrap items-center gap-2">
                {ACCENTS.map((c) => (
                  <button key={c} onClick={() => pref('accent', c)} title={c}
                    className={`h-7 w-7 rounded-full transition ${prefs.accent === c ? 'ring-2 ring-fg ring-offset-2 ring-offset-[var(--panel)]' : 'hover:scale-110'}`}
                    style={{ background: c }} />
                ))}
                <label className="relative grid h-7 w-7 cursor-pointer place-items-center rounded-full border border-dashed border-line text-muted hover:text-fg" title="Custom colour">
                  <Palette size={14} />
                  <input type="color" value={prefs.accent} onChange={(e) => pref('accent', e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
                </label>
              </div>
            </Row>
          </Section>

          {/* Work */}
          <Section title="Tabs" hint="Choose which tabs appear in the sidebar · saved in this browser">
            <div className="flex flex-wrap gap-2">
              {TABS.filter((t) => t.page !== 'settings').map(({ icon: Icon, label, page }) => {
                const on = !prefs.hiddenTabs.includes(page!)
                return (
                  <button key={label} onClick={() => pref('hiddenTabs', on ? [...prefs.hiddenTabs, page!] : prefs.hiddenTabs.filter((p) => p !== page))}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2 text-sm transition ${on ? 'border-accent bg-accent/10 text-fg' : 'border-line text-muted line-through opacity-60 hover:opacity-100'}`}>
                    <Icon size={16} className={on ? 'text-accent' : ''} />{label}
                  </button>
                )
              })}
            </div>
            <p className="mt-2 text-xs text-muted">Settings is always shown.</p>
          </Section>

          <Section title="Work & calendar" hint="Saved in this browser">
            <Row label="Daily goal" sub="Used by the dashboard timer and activity">
              <div className="flex items-center gap-2">
                <input type="range" min={1} max={12} step={0.5} value={prefs.dailyGoal} onChange={(e) => pref('dailyGoal', Number(e.target.value))}
                  className="w-36 accent-[var(--accent)]" />
                <span className="w-12 text-right text-sm font-semibold tabular-nums">{prefs.dailyGoal}h</span>
              </div>
            </Row>
            <Row label="Default calendar view">
              <Segmented value={prefs.defaultView} onChange={(v) => pref('defaultView', v as CalView)}
                options={[['day', 'Day'], ['week', 'Week'], ['month', 'Month']]} />
            </Row>
            <Row label="Day view starts at" sub="Where week/day view scrolls to">
              <select className="input !w-28" value={prefs.startHour} onChange={(e) => pref('startHour', Number(e.target.value))}>
                {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{String(h).padStart(2, '0')}:00</option>)}
              </select>
            </Row>
          </Section>

          {/* Tags */}
          <Section title="Tags" hint="Renames update every task and meeting" className="xl:row-span-2">
            <TagManager tags={tags} onChange={load} onError={setErr} onSaved={() => flash('Saved')} />
          </Section>

          {/* Transcriber */}
          <Section title="Transcriber" hint="Applied when the next recording starts">
            {srv ? (
              <>
                <Row label="Whisper model" sub="First use downloads the model">
                  <select className="input !w-64" value={String(srv['transcriber.model'] ?? 'small')} onChange={(e) => server('transcriber.model', e.target.value)}>
                    {MODELS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </Row>
                <Row label="Language" sub="Setting one is faster and more accurate">
                  <select className="input !w-48" value={String(srv['transcriber.language'] ?? '')} onChange={(e) => server('transcriber.language', e.target.value)}>
                    {LANGS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </select>
                </Row>
                <Row label="Live update every" sub="Shorter = faster updates, more CPU">
                  <Segmented value={String(srv['transcriber.chunk_sec'] ?? 30)} onChange={(v) => server('transcriber.chunk_sec', Number(v))}
                    options={[['15', '15s'], ['30', '30s'], ['60', '60s']]} />
                </Row>
              </>
            ) : <p className="text-sm text-muted">Loading…</p>}
          </Section>

          <Section title="Gym" hint="Used to estimate calories burned">
            {srv ? (
              <Row label="Body weight" sub="kg · kcal = MET × weight × hours + steps">
                <input type="number" min={30} max={250} className="input !w-28" value={String(srv['gym.weight_kg'] ?? 70)}
                  onChange={(e) => server('gym.weight_kg', Number(e.target.value) || 0)} />
              </Row>
            ) : <p className="text-sm text-muted">Loading…</p>}
          </Section>

          {/* Data */}
          <Section title="Data & about">
            <Row label="Meeting minutes (Gemini)" sub="Key and model are set in the repo-root .env">
              {ai ? (
                <span className={`rounded-lg px-2 py-1 text-xs ${ai.configured ? 'bg-emerald-500/15 text-emerald-400' : 'bg-amber-500/15 text-amber-400'}`}>
                  {ai.configured ? `Connected · ${ai.model}` : 'Add GEMINI_API_KEY to .env'}
                </span>
              ) : <span className="text-xs text-muted">—</span>}
            </Row>
            <Row label="Export everything" sub="Tasks, logs, meetings, links, tags, settings (JSON)">
              <a className="btn-ghost border border-line" href="/api/export" download={`dayos-${new Date().toISOString().slice(0, 10)}.json`}>
                <Download size={15} /> Export
              </a>
            </Row>
            <Row label="API" sub="Interactive docs for the backend">
              <a className="btn-ghost border border-line" href={`http://${location.hostname}:${import.meta.env.VITE_BE_PORT ?? '8000'}/docs`} target="_blank" rel="noopener">
                <ExternalLink size={15} /> Open
              </a>
            </Row>
            <Row label="Ports" sub="Change in the repo-root .env">
              <span className="text-sm tabular-nums text-muted">FE {location.port || '80'} · BE {String(import.meta.env.VITE_BE_PORT ?? '8000')}</span>
            </Row>
          </Section>
        </div>
      </div>
    </div>
  )
}

function TagManager({ tags, onChange, onError, onSaved }: { tags: Tag[]; onChange: () => void; onError: (e: string) => void; onSaved: () => void }) {
  const [name, setName] = useState('')
  const [color, setColor] = useState(ACCENTS[1])
  const run = async (p: Promise<unknown>) => { try { await p; onSaved(); onChange() } catch (e) { onError((e as Error).message) } }

  return (
    <div className="flex flex-col gap-2">
      {tags.map((t) => <TagRow key={t.id} tag={t} run={run} />)}
      <div className="mt-2 flex items-center gap-2 rounded-xl border border-dashed border-line p-2">
        <label className="relative h-6 w-6 shrink-0 cursor-pointer rounded-full" style={{ background: color }}>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" />
        </label>
        <input className="flex-1 bg-transparent text-sm outline-none" placeholder="New tag name" value={name} onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && name.trim()) { run(api.createTag({ name: name.trim(), color })); setName('') } }} />
        <button className="btn-ghost !p-1.5" disabled={!name.trim()} onClick={() => { run(api.createTag({ name: name.trim(), color })); setName('') }}><Plus size={16} /></button>
      </div>
    </div>
  )
}

function TagRow({ tag, run }: { tag: Tag; run: (p: Promise<unknown>) => void }) {
  const [name, setName] = useState(tag.name)
  useEffect(() => setName(tag.name), [tag.name])
  const commit = () => { if (name.trim() && name.trim() !== tag.name) run(api.updateTag(tag.id, { name: name.trim() })); else setName(tag.name) }
  return (
    <div className="group flex items-center gap-2 rounded-xl bg-card p-2">
      <label className="relative h-6 w-6 shrink-0 cursor-pointer rounded-full ring-2 ring-black/10" style={{ background: tag.color }} title="Change colour">
        <input type="color" value={tag.color} onChange={(e) => run(api.updateTag(tag.id, { color: e.target.value }))} className="absolute inset-0 cursor-pointer opacity-0" />
      </label>
      <TagIcon size={13} className="text-muted" />
      <input className="flex-1 bg-transparent text-sm outline-none" value={name} onChange={(e) => setName(e.target.value)}
        onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      <button title="Delete tag" className="text-muted opacity-0 transition hover:text-rose-400 group-hover:opacity-100"
        onClick={() => confirm(`Delete tag "${tag.name}"? It will be removed from all tasks and meetings.`) && run(api.deleteTag(tag.id))}>
        <Trash2 size={15} />
      </button>
    </div>
  )
}

function Section({ title, hint, children, className = '' }: { title: string; hint?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-line bg-panel p-5 ${className}`}>
      <div className="mb-4 flex items-baseline justify-between gap-2">
        <h2 className="font-semibold">{title}</h2>
        {hint && <span className="text-[11px] text-muted">{hint}</span>}
      </div>
      <div className="flex flex-col gap-4">{children}</div>
    </section>
  )
}

function Row({ label, sub, children }: { label: string; sub?: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <p className="text-sm font-medium">{label}</p>
        {sub && <p className="text-[11px] text-muted">{sub}</p>}
      </div>
      {children}
    </div>
  )
}

function Segmented<T extends string>({ value, onChange, options }: { value: T; onChange: (v: T) => void; options: [T, React.ReactNode][] }) {
  return (
    <div className="flex rounded-xl bg-card p-1 text-sm">
      {options.map(([v, l]) => (
        <button key={v} onClick={() => onChange(v)}
          className={`flex items-center gap-1.5 rounded-lg px-3 py-1 transition-colors ${value === v ? 'bg-accent text-white' : 'text-muted hover:text-fg'}`}>
          {l}
        </button>
      ))}
    </div>
  )
}
