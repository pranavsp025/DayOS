import { useRef, useState } from 'react'
import { format } from 'date-fns'
import { ArrowDown, ArrowUp, Check, ChevronLeft, Dumbbell, Flame, MoreHorizontal, Plus, Trash2, X } from 'lucide-react'
import type { Exercise, GymDay, GymSet } from '../lib/api'
import { ALL_EX, MUSCLES, addDaysKey, chain, colorOf, estimate, key, newSet, parse, volume } from '../lib/gym'

export interface GymOps {
  saveDay: (k: string, p: Partial<GymDay>) => void
  addEx: (k: string, name: string, extra?: Partial<Exercise>) => Promise<void>
  setEx: (id: number, p: Partial<Exercise>, persist?: boolean) => void
  persistSets: (id: number) => void
  removeEx: (id: number) => void
  dupEx: (ex: Exercise, to: string) => void
  moveEx: (ex: Exercise, to: string) => void
}
interface Props { date: string; day: GymDay; list: Exercise[]; kg: number; weekDays: Date[]; hasWork: (k: string) => boolean; ops: GymOps; onPick: (k: string) => void; onClose: () => void }

const W = 304, ANCHOR = 34 // card width, wire anchor height (header middle)
const autoPos = (i: number) => ({ x: 40 + (i % 3) * (W + 90), y: 40 + Math.floor(i / 3) * 400 })
const isWarm = (x: Exercise) => x.muscle === 'Warm-up'

export default function DayView({ date, day, list, kg, weekDays, hasWork, ops, onPick, onClose }: Props) {
  const [mode, setMode] = useState<'flow' | 'list'>(() => (localStorage.gymMode as 'flow' | 'list') || 'flow')
  const [warmOn, setWarmOn] = useState(true)
  const [adding, setAdding] = useState<null | 'ex' | 'warm'>(null)
  const [menu, setMenu] = useState<number | null>(null)
  const flow = chain(list)
  const doneSets = list.flatMap((x) => x.sets).filter((s) => s.done).length
  const allDone = list.length > 0 && list.every((x) => x.sets.every((s) => s.done))
  const autoMin = Math.round(day.duration_min || doneSets * 2.5)
  const pickMode = (m: 'flow' | 'list') => { setMode(m); localStorage.gymMode = m }

  const shift = (x: Exercise, dir: -1 | 1) => {
    const arr = [...flow], i = arr.indexOf(x), j = i + dir
    if (j < 0 || j >= arr.length) return
    ;[arr[i], arr[j]] = [arr[j], arr[i]]
    arr.forEach((e, n) => e.order !== n && ops.setEx(e.id, { order: n }))
  }

  // ---- card dragging on the flow board ----
  const drag = useRef<{ id: number; sx: number; sy: number; ox: number; oy: number } | null>(null)
  const posOf = (x: Exercise) => (x.x || x.y ? { x: x.x, y: x.y } : autoPos(flow.indexOf(x)))
  const handle = (x: Exercise) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('input,button')) return
      const p = posOf(x)
      drag.current = { id: x.id, sx: e.clientX, sy: e.clientY, ox: p.x, oy: p.y }
      e.currentTarget.setPointerCapture(e.pointerId)
    },
    onPointerMove: (e: React.PointerEvent) => {
      const d = drag.current
      if (d?.id === x.id) ops.setEx(x.id, { x: Math.max(0, d.ox + e.clientX - d.sx), y: Math.max(0, d.oy + e.clientY - d.sy) }, false)
    },
    onPointerUp: (e: React.PointerEvent) => {
      const d = drag.current
      drag.current = null
      if (d?.id === x.id && (e.clientX !== d.sx || e.clientY !== d.sy))
        ops.setEx(x.id, { x: Math.max(0, d.ox + e.clientX - d.sx), y: Math.max(0, d.oy + e.clientY - d.sy) })
    },
  })

  const card = (x: Exercise, i: number, onFlow = false) => (
    <ExerciseCard key={x.id} x={x} step={i + 1} onFlow={onFlow} ops={ops} handle={onFlow ? handle(x) : undefined}
      menuOpen={menu === x.id} setMenu={(o) => setMenu(o ? x.id : null)} weekDays={weekDays}
      onUp={() => shift(x, -1)} onDown={() => shift(x, 1)} />
  )

  const pts = flow.map(posOf)
  const boardW = Math.max(...pts.map((p) => p.x), 0) + W + 240, boardH = Math.max(...pts.map((p) => p.y), 0) + 700

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {/* header */}
      <div className="flex items-center gap-3">
        <button onClick={onClose} className="grid h-10 w-10 place-items-center rounded-full border border-line hover:bg-hover"><ChevronLeft size={18} /></button>
        <div className="flex-1 text-center">
          <p className="text-lg font-semibold underline decoration-muted decoration-dotted underline-offset-4">{day.focus.filter((f) => f !== 'Rest').join(' + ') || 'Workout'}</p>
          <p className="text-xs text-muted">{format(parse(date), 'EEEE, d MMM')}</p>
        </div>
        <button title="Mark all sets done" onClick={() => list.forEach((x) => ops.setEx(x.id, { sets: x.sets.map((s) => ({ ...s, done: !allDone })) }))}
          className={`grid h-10 w-10 place-items-center rounded-full transition ${allDone ? 'bg-accent text-white shadow-lg shadow-accent/40' : 'border border-line text-muted hover:text-fg'}`}><Check size={18} /></button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_auto] lg:items-center">
        <div className="space-y-3">
          {/* day switcher */}
          <div className="flex justify-center gap-2 lg:justify-start">
            {weekDays.map((d) => {
              const k = key(d), on = k === date
              return (
                <button key={k} onClick={() => onPick(k)} title={format(d, 'EEEE')}
                  className={`relative grid h-10 w-10 place-items-center rounded-full text-sm font-semibold transition ${on ? 'bg-fg text-bg' : 'bg-card text-muted hover:text-fg'}`}>
                  {format(d, 'EEEEE')}
                  {hasWork(k) && !on && <span className="absolute bottom-1 h-1 w-1 rounded-full bg-accent" />}
                </button>
              )
            })}
          </div>
          {/* focus chips */}
          <div className="flex flex-wrap justify-center gap-1.5 lg:justify-start">
            {Object.keys(MUSCLES).filter((m) => m !== 'Warm-up').map((m) => {
              const on = day.focus.includes(m)
              return <button key={m} onClick={() => ops.saveDay(date, { focus: on ? day.focus.filter((f) => f !== m) : [...day.focus, m] })}
                className="rounded-full px-2.5 py-1 text-[11px] font-medium transition" style={{ background: on ? colorOf(m) : `${colorOf(m)}1f`, color: on ? '#fff' : colorOf(m) }}>{m}</button>
            })}
          </div>
        </div>
        {/* stats */}
        <div className="grid grid-cols-3 gap-y-3 rounded-3xl border border-line bg-panel px-2 py-3 sm:grid-cols-5 lg:min-w-[520px]">
          <Stat label="kcal"><Num k={date} v={day.calories_burned} ph={`~${estimate(day, list, kg)}`} save={(n) => ops.saveDay(date, { calories_burned: n })} /></Stat>
          <Stat label="time"><Num k={date} v={day.duration_min} ph={`${autoMin}`} unit="min" save={(n) => ops.saveDay(date, { duration_min: n })} /></Stat>
          <Stat label="volume"><span>{volume(list).toLocaleString()}<span className="text-xs text-muted"> kg</span></span></Stat>
          <Stat label="steps"><Num k={date} v={day.steps} ph="0" save={(n) => ops.saveDay(date, { steps: n })} /></Stat>
          <Stat label="eaten"><Num k={date} v={day.calories_in} ph="0" unit="kcal" save={(n) => ops.saveDay(date, { calories_in: n })} /></Stat>
        </div>
      </div>

      <div className="hidden self-center rounded-full border border-line bg-panel p-1 text-xs md:flex">
        {(['flow', 'list'] as const).map((m) => (
          <button key={m} onClick={() => pickMode(m)} className={`rounded-full px-4 py-1.5 transition ${mode === m ? 'bg-hover font-medium text-fg' : 'text-muted'}`}>{m === 'flow' ? 'Flow board' : 'List'}</button>
        ))}
      </div>

      {mode === 'flow' ? (
        <>
          {/* desktop: draggable cards wired in workout order */}
          <div className="relative hidden min-h-[480px] flex-1 overflow-auto rounded-3xl border border-line bg-panel/40 md:block"
            style={{ backgroundImage: 'radial-gradient(var(--line) 1.2px, transparent 1.2px)', backgroundSize: '22px 22px' }}>
            <div className="relative" style={{ width: boardW, height: boardH }}>
              <svg className="pointer-events-none absolute inset-0" width={boardW} height={boardH}>
                {flow.slice(1).map((b, i) => {
                  const p = pts[i], q = pts[i + 1]
                  const x1 = p.x + W, y1 = p.y + ANCHOR, x2 = q.x, y2 = q.y + ANCHOR
                  const c = Math.max(70, Math.abs(x2 - x1) / 2)
                  const col = colorOf(b.muscle)
                  return (
                    <g key={b.id}>
                      <path d={`M${x1},${y1} C${x1 + c},${y1} ${x2 - c},${y2} ${x2},${y2}`} fill="none" stroke={col} strokeOpacity={0.25} strokeWidth={6} />
                      <path d={`M${x1},${y1} C${x1 + c},${y1} ${x2 - c},${y2} ${x2},${y2}`} fill="none" stroke={col} strokeWidth={2} strokeDasharray="6 6" className="gym-wire" />
                      <circle cx={x1} cy={y1} r={5} fill="var(--panel)" stroke={colorOf(flow[i].muscle)} strokeWidth={2} />
                      <circle cx={x2} cy={y2} r={5} fill={col} />
                    </g>
                  )
                })}
              </svg>
              {flow.map((x, i) => <div key={x.id} className="absolute" style={{ left: pts[i].x, top: pts[i].y, width: W, zIndex: menu === x.id ? 20 : undefined }}>{card(x, i, true)}</div>)}
              {!flow.length && <p className="absolute left-10 top-10 text-sm text-muted">Empty day. Add an exercise, then drag cards around; wires follow the workout order.</p>}
            </div>
          </div>
          <div className="md:hidden">{listView()}</div>
        </>
      ) : listView()}

      <button onClick={() => setAdding('ex')}
        className="fixed bottom-20 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full bg-fg px-7 py-3 text-sm font-medium text-bg shadow-2xl transition hover:scale-105 md:bottom-8">
        <Plus size={18} />Add an Exercise
      </button>
      {adding && <AddSheet warm={adding === 'warm'} focus={day.focus} onClose={() => setAdding(null)}
        onAdd={(name) => ops.addEx(date, name, adding === 'warm' ? { muscle: 'Warm-up', sets: [{ reps: 5, weight: 0, done: false }] } : undefined)} />}
    </div>
  )

  function listView() {
    const warm = flow.filter(isWarm), main = flow.filter((x) => !isWarm(x))
    return (
      <div className="mx-auto w-full max-w-xl space-y-3 pb-24">
        <section className="rounded-3xl border border-line bg-panel p-4">
          <div className="flex items-center justify-between">
            <h3 className="font-semibold">Warm-up</h3>
            <button onClick={() => setWarmOn(!warmOn)} className={`relative h-7 w-12 rounded-full transition ${warmOn ? 'bg-emerald-500' : 'bg-hover'}`}>
              <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${warmOn ? 'left-6' : 'left-1'}`} />
            </button>
          </div>
          {warmOn && (
            <div className="mt-3 space-y-2">
              {warm.map((x) => {
                const s = x.sets[0] ?? newSet()
                const set = (p: Partial<GymSet>, persist = true) => ops.setEx(x.id, { sets: [{ ...s, ...p }] }, persist)
                return (
                  <div key={x.id} className="flex items-center gap-3">
                    <Thumb muscle={x.muscle} done={s.done} onClick={() => set({ done: !s.done })} />
                    <div className="min-w-0 flex-1">
                      <p className={`truncate font-medium ${s.done ? 'text-muted line-through' : ''}`}>{x.name}</p>
                      <p className="flex items-center gap-1 text-xs text-muted">
                        <input type="number" min={0} value={s.reps} onChange={(e) => set({ reps: +e.target.value || 0 }, false)} onBlur={() => ops.persistSets(x.id)}
                          className="w-8 rounded bg-card text-center outline-none" /> min • {Math.round((3.5 * kg * s.reps) / 60)} kcal
                      </p>
                    </div>
                    <button onClick={() => ops.removeEx(x.id)} className="grid h-8 w-8 place-items-center rounded-full bg-card text-muted hover:text-red-400"><X size={14} /></button>
                  </div>
                )
              })}
              <button onClick={() => setAdding('warm')} className="flex w-full items-center justify-center gap-1 border-t border-line pt-3 text-sm text-lime-500"><Plus size={15} />Add a warm-up exercise</button>
            </div>
          )}
        </section>
        {main.map((x) => card(x, flow.indexOf(x)))}
        {!main.length && <p className="py-8 text-center text-sm text-muted">No exercises yet. Tap “Add an Exercise”.</p>}
      </div>
    )
  }
}

function ExerciseCard({ x, step, onFlow, ops, handle, menuOpen, setMenu, weekDays, onUp, onDown }: {
  x: Exercise; step: number; onFlow: boolean; ops: GymOps; handle?: object; menuOpen: boolean; setMenu: (o: boolean) => void
  weekDays: Date[]; onUp: () => void; onDown: () => void
}) {
  const col = colorOf(x.muscle)
  const done = x.sets.filter((s) => s.done).length, complete = x.sets.length > 0 && done === x.sets.length
  const upd = (i: number, p: Partial<GymSet>, persist = false) => ops.setEx(x.id, { sets: x.sets.map((o, j) => (j === i ? { ...o, ...p } : o)) }, persist)
  const chips = (label: string, act: (to: string) => void) => (
    <div>
      <p className="px-1 pb-1 text-[10px] uppercase tracking-wider text-muted">{label}</p>
      <div className="grid grid-cols-4 gap-1">
        {weekDays.map((d) => <button key={key(d)} disabled={key(d) === x.date} onClick={() => { act(key(d)); setMenu(false) }}
          className="rounded-md border border-line py-1 text-[11px] hover:bg-hover disabled:opacity-30">{format(d, 'EEE')}</button>)}
        <button onClick={() => { act(addDaysKey(x.date, 7)); setMenu(false) }} className="rounded-md border border-line py-1 text-[11px] hover:bg-hover">+1 wk</button>
      </div>
    </div>
  )
  return (
    <div className={`relative rounded-3xl border bg-panel p-3 shadow-sm transition ${complete ? 'border-emerald-500/50' : 'border-line'} ${onFlow ? 'shadow-xl' : ''}`}>
      <div {...handle} className={`flex items-center gap-3 ${onFlow ? 'cursor-grab touch-none select-none active:cursor-grabbing' : ''}`}>
        <Thumb muscle={x.muscle} step={onFlow ? step : undefined} />
        <div className="min-w-0 flex-1">
          <input value={x.name} onChange={(e) => ops.setEx(x.id, { name: e.target.value }, false)} onBlur={(e) => ops.setEx(x.id, { name: e.target.value })}
            className="w-full truncate bg-transparent text-[15px] font-semibold outline-none" />
          <p className="text-xs"><span style={{ color: col }}>{x.muscle || 'Other'}</span><span className="text-muted"> • {x.sets.length} sets{done ? ` • ${done} done` : ''}</span></p>
        </div>
        <button onClick={() => setMenu(!menuOpen)} className="grid h-8 w-8 place-items-center rounded-full bg-card text-muted hover:text-fg"><MoreHorizontal size={16} /></button>
      </div>
      {menuOpen && (
        <div className="absolute right-3 top-12 z-30 w-56 space-y-2 rounded-2xl border border-line bg-panel p-2 shadow-2xl">
          <div className="flex gap-1">
            <button onClick={onUp} className="flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs hover:bg-hover"><ArrowUp size={13} />Earlier</button>
            <button onClick={onDown} className="flex flex-1 items-center justify-center gap-1 rounded-lg py-1.5 text-xs hover:bg-hover"><ArrowDown size={13} />Later</button>
          </div>
          {chips('Duplicate to', (to) => ops.dupEx(x, to))}
          {chips('Move to', (to) => ops.moveEx(x, to))}
          <button onClick={() => ops.removeEx(x.id)} className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-red-400 hover:bg-hover"><Trash2 size={14} />Delete</button>
        </div>
      )}
      <div className="relative mt-3 space-y-2">
        {x.sets.length > 1 && <span className="absolute bottom-4 left-4 top-4 w-0.5 rounded-full" style={{ background: `${col}55` }} />}
        {x.sets.map((s, i) => (
          <div key={i} className="relative flex items-center gap-2">
            <button onClick={() => upd(i, { done: !s.done }, true)} title="Tap when done"
              className={`z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full text-sm font-medium transition ${s.done ? 'bg-emerald-500 text-white' : 'bg-card'}`}>
              {s.done ? <Check size={14} /> : i + 1}
            </button>
            <Pill v={s.weight} unit="kg" step={0.5} onChange={(n) => upd(i, { weight: n })} onBlur={() => ops.persistSets(x.id)} />
            <X size={13} className="shrink-0 text-muted" />
            <Pill v={s.reps} unit="reps" onChange={(n) => upd(i, { reps: n })} onBlur={() => ops.persistSets(x.id)} />
            <button onClick={() => ops.setEx(x.id, { sets: x.sets.filter((_, j) => j !== i) })}
              className="ml-auto grid h-8 w-8 shrink-0 place-items-center rounded-full bg-red-500/15 text-red-400 hover:bg-red-500/25"><span className="h-0.5 w-3 rounded bg-current" /></button>
          </div>
        ))}
      </div>
      <button onClick={() => ops.setEx(x.id, { sets: [...x.sets, newSet(x.sets.at(-1))] })}
        className="mt-3 flex w-full items-center justify-between border-t border-line pt-2.5 pl-1 text-sm text-muted hover:text-fg">
        <span className="flex-1 text-center">Add approach</span><span className="grid h-8 w-8 place-items-center rounded-full bg-card"><Plus size={16} /></span>
      </button>
    </div>
  )
}

function Thumb({ muscle, step, done, onClick }: { muscle: string; step?: number; done?: boolean; onClick?: () => void }) {
  const col = colorOf(muscle)
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className="relative grid h-11 w-11 shrink-0 place-items-center rounded-2xl" style={{ background: `${col}22`, color: col }}>
      {done ? <Check size={20} /> : muscle === 'Cardio' || muscle === 'Warm-up' ? <Flame size={20} /> : <Dumbbell size={20} />}
      {step && <span className="absolute -left-2 -top-2 grid h-5 w-5 place-items-center rounded-full bg-accent text-[10px] font-bold text-white">{step}</span>}
    </button>
  )
}

function Pill({ v, unit, step = 1, onChange, onBlur }: { v: number; unit: string; step?: number; onChange: (n: number) => void; onBlur: () => void }) {
  return (
    <label className="flex min-w-0 items-center gap-1 rounded-full bg-card px-3 py-1.5 text-sm">
      <input type="number" inputMode="decimal" min={0} step={step} value={v} onChange={(e) => onChange(+e.target.value || 0)} onBlur={onBlur}
        className="w-9 min-w-0 bg-transparent text-right outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
      <span className="text-muted">{unit}</span>
    </label>
  )
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="px-2 text-center"><p className="text-[10px] uppercase tracking-widest text-muted">{label}</p><div className="mt-1 text-base font-semibold">{children}</div></div>
}

function Num({ k, v, ph, unit, save }: { k: string; v: number; ph: string; unit?: string; save: (n: number) => void }) {
  return (
    <span className="inline-flex items-baseline justify-center gap-1">
      <input key={k + v} type="number" inputMode="numeric" min={0} defaultValue={v || ''} placeholder={ph} onBlur={(e) => +e.target.value !== v && save(+e.target.value || 0)}
        className="w-16 bg-transparent text-center outline-none placeholder:text-fg/50 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none" />
      {unit && <span className="text-xs text-muted">{unit}</span>}
    </span>
  )
}

function AddSheet({ warm, focus, onAdd, onClose }: { warm: boolean; focus: string[]; onAdd: (name: string) => Promise<void>; onClose: () => void }) {
  const [q, setQ] = useState('')
  const groups = warm ? ['Warm-up'] : [...focus.filter((f) => MUSCLES[f]?.ex.length), ...Object.keys(MUSCLES).filter((m) => !focus.includes(m) && m !== 'Warm-up' && MUSCLES[m].ex.length)]
  const add = (n: string) => { if (n.trim()) onAdd(n.trim()); onClose() }
  const match = (n: string) => n.toLowerCase().includes(q.toLowerCase())
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 backdrop-blur-sm md:items-center" onPointerDown={onClose}>
      <div className="max-h-[80vh] w-full max-w-lg overflow-y-auto rounded-t-3xl border border-line bg-panel p-5 md:rounded-3xl" onPointerDown={(e) => e.stopPropagation()}>
        <div className="mb-3 flex items-center justify-between">
          <h3 className="font-semibold">{warm ? 'Add a warm-up' : 'Add an exercise'}</h3>
          <button onClick={onClose} className="text-muted hover:text-fg"><X size={18} /></button>
        </div>
        <form onSubmit={(e) => { e.preventDefault(); add(q) }} className="flex gap-2">
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search or type a custom name…" className="input" />
          <button className="btn-primary px-3"><Plus size={16} /></button>
        </form>
        {groups.map((g) => {
          const items = MUSCLES[g].ex.filter(match)
          return items.length ? (
            <div key={g} className="mt-4">
              <p className="mb-1.5 text-xs font-medium" style={{ color: colorOf(g) }}>{g}</p>
              <div className="flex flex-wrap gap-1.5">
                {items.map((n) => <button key={n} onClick={() => add(n)} className="rounded-full border border-line px-3 py-1.5 text-xs hover:border-accent hover:text-accent">{n}</button>)}
              </div>
            </div>
          ) : null
        })}
        {q && !ALL_EX.some(([n]) => match(n)) && <p className="mt-4 text-xs text-muted">Press Enter to add “{q}” as a custom exercise.</p>}
      </div>
    </div>
  )
}

