import { useCallback, useEffect, useRef, useState } from 'react'
import { addDays, addWeeks, format, isToday, startOfWeek } from 'date-fns'
import { Check, ChevronLeft, ChevronRight, Copy, Dumbbell, Flame, Footprints, GripVertical, MoveRight, Plus, Sparkles, Timer, Trash2, Utensils, X } from 'lucide-react'
import { api, type Exercise, type GymDay, type GymSet } from '../lib/api'
import { ALL_EX, MUSCLES, byOrder, colorOf, estimate, key, newSet, parse } from '../lib/gym'
import DayView from './GymDay'

type Drag = { kind: 'ex'; ex: Exercise } | { kind: 'day'; from: string }
type Menu = { x: number; y: number } & ({ kind: 'drop'; drag: Drag; to: string } | { kind: 'ex'; ex: Exercise } | { kind: 'day'; day: string })

export default function Gym() {
  // URL: /gym/week (week board) or /gym/YYYY-MM-DD (day view)
  const urlSeg = location.pathname.split('/')[2] ?? ''
  const urlDay = /^\d{4}-\d{2}-\d{2}$/.test(urlSeg) ? urlSeg : null
  const [week, setWeek] = useState(() => startOfWeek(urlDay ? parse(urlDay) : new Date(), { weekStartsOn: 1 }))
  const [days, setDays] = useState<Record<string, GymDay>>({})
  const [exs, setExs] = useState<Exercise[]>([])
  const [over, setOver] = useState<string | null>(null)
  const [menu, setMenu] = useState<Menu | null>(null)
  const [picker, setPicker] = useState<string | null>(null)
  const [err, setErr] = useState('')
  const [kg, setKg] = useState(70)
  // Day view is the primary view; null = week view
  const [open, setOpen] = useState<string | null>(() => urlDay ?? (urlSeg === 'week' || (!urlSeg && localStorage.gymView === 'week') ? null : key(new Date())))
  useEffect(() => {
    localStorage.gymView = open ? 'day' : 'week'
    if (location.pathname.startsWith('/gym')) history.replaceState(null, '', `/gym/${open ?? 'week'}`)
  }, [open])
  const held = useRef(false)
  useEffect(() => { api.settings().then((s) => setKg(Number(s['gym.weight_kg']) || 70)).catch(() => {}) }, [])
  const drag = useRef<Drag | null>(null)
  const exRef = useRef(exs)
  exRef.current = exs
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(week, i))

  const load = useCallback(() => api.gym(key(week), key(addDays(week, 6)))
    .then((r) => { setDays(Object.fromEntries(r.days.map((d) => [d.date, d]))); setExs(r.exercises); setErr('') })
    .catch((e) => setErr(e.message)), [week])
  useEffect(() => { load() }, [load])
  useEffect(() => { document.getElementById(`gym-${key(new Date())}`)?.scrollIntoView({ inline: 'start', block: 'nearest' }) }, [week])

  const dayOf = (k: string): GymDay => days[k] ?? { date: k, focus: [], calories_burned: 0, calories_in: 0, duration_min: 0, steps: 0, note: '' }
  const saveDay = (k: string, p: Partial<GymDay>) => {
    setDays((d) => ({ ...d, [k]: { ...dayOf(k), ...p } }))
    api.saveGymDay(k, p).catch((e) => setErr(e.message))
  }
  const nextOrder = (k: string) => Math.max(-1, ...exs.filter((e) => e.date === k).map((e) => e.order)) + 1

  const addEx = async (k: string, name: string, extra?: Partial<Exercise>) => {
    if (!name.trim()) return
    const known = ALL_EX.find(([n]) => n.toLowerCase() === name.trim().toLowerCase())
    const muscle = known?.[1] ?? dayOf(k).focus.find((f) => f !== 'Rest') ?? ''
    const x = await api.createExercise({ date: k, name: known?.[0] ?? name.trim(), muscle, order: nextOrder(k), sets: [newSet(), newSet(), newSet()], ...extra })
    setExs((xs) => [...xs, x])
  }
  const fillFromFocus = async (k: string) => {
    let o = nextOrder(k)
    const names = dayOf(k).focus.flatMap((m) => (MUSCLES[m]?.ex ?? []).slice(0, 3).map((n) => [n, m]))
    const made = await Promise.all(names.map(([name, muscle]) => api.createExercise({ date: k, name, muscle, order: o++, sets: [newSet(), newSet(), newSet()] })))
    setExs((xs) => [...xs, ...made])
  }
  const setEx = (id: number, p: Partial<Exercise>, persist = true) => {
    setExs((xs) => xs.map((x) => (x.id === id ? { ...x, ...p } : x)))
    if (persist) api.updateExercise(id, p).catch((e) => setErr(e.message))
  }
  const persistSets = (id: number) => { const x = exRef.current.find((e) => e.id === id); if (x) setEx(id, { sets: x.sets }) }
  const removeEx = (id: number) => { setExs((xs) => xs.filter((x) => x.id !== id)); api.deleteExercise(id) }
  const moveEx = (ex: Exercise, to: string) => setEx(ex.id, { date: to, order: nextOrder(to) })
  const dupEx = async (ex: Exercise, to: string) => {
    const x = await api.createExercise({ date: to, name: ex.name, muscle: ex.muscle, note: ex.note, order: nextOrder(to), sets: ex.sets.map((s) => ({ ...s, done: false })) })
    if (weekDays.some((d) => key(d) === to)) setExs((xs) => [...xs, x])
  }
  const copyDay = (from: string, to: string, move = false) => api.copyGymDay(from, to, move).then(load)
  const copyLastWeek = async () => {
    const prev = addWeeks(week, -1)
    for (let i = 0; i < 7; i++) await api.copyGymDay(key(addDays(prev, i)), key(addDays(week, i)))
    load()
  }
  const reorder = (ex: Exercise, beforeId: number) => {
    const list = exs.filter((e) => e.date === ex.date && e.id !== ex.id).sort(byOrder)
    list.splice(list.findIndex((e) => e.id === beforeId), 0, ex)
    list.forEach((e, i) => e.order !== i && setEx(e.id, { order: i }))
  }

  // ---- drag & drop (desktop). Ctrl/Alt while dropping = duplicate instantly ----
  const onDrop = (e: React.DragEvent, to: string, beforeId?: number) => {
    e.preventDefault(); e.stopPropagation(); setOver(null)
    const d = drag.current
    drag.current = null
    if (!d) return
    if (d.kind === 'ex' && d.ex.date === to) return beforeId && beforeId !== d.ex.id ? reorder(d.ex, beforeId) : undefined
    if (d.kind === 'day' && d.from === to) return
    if (e.ctrlKey || e.altKey) return d.kind === 'ex' ? dupEx(d.ex, to) : copyDay(d.from, to)
    setMenu({ kind: 'drop', drag: d, to, x: e.clientX, y: e.clientY })
  }
  const dropZone = (k: string) => ({
    onDragOver: (e: React.DragEvent) => { e.preventDefault(); setOver(k) },
    onDragLeave: (e: React.DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver(null) },
    onDrop: (e: React.DragEvent) => onDrop(e, k),
  })

  // ---- press & hold (mobile) / right-click → copy/move menu ----
  const hold = useRef<number | undefined>(undefined)
  const holdable = (open: (x: number, y: number) => void) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if ((e.target as HTMLElement).closest('input,button')) return
      held.current = false
      const { clientX: x, clientY: y } = e
      hold.current = window.setTimeout(() => { held.current = true; navigator.vibrate?.(20); open(x, y) }, 500)
    },
    onPointerUp: () => clearTimeout(hold.current),
    onPointerLeave: () => clearTimeout(hold.current),
    onPointerMove: () => clearTimeout(hold.current),
    onContextMenu: (e: React.MouseEvent) => { e.preventDefault(); clearTimeout(hold.current); open(e.clientX, e.clientY) },
  })

  // ---- week stats ----
  const done = exs.flatMap((x) => x.sets.filter((s) => s.done))
  const dayVals = weekDays.map((d) => dayOf(key(d)))
  const burned = (d: GymDay) => d.calories_burned || estimate(d, exs.filter((x) => x.date === d.date), kg)
  const stats = [
    { label: 'Workouts', value: `${weekDays.filter((d) => exs.some((x) => x.date === key(d) && x.sets.some((s) => s.done))).length}/7`, icon: Dumbbell },
    { label: 'Sets done', value: done.length, icon: Check },
    { label: 'Volume', value: `${Math.round(done.reduce((a, s) => a + s.reps * s.weight, 0)).toLocaleString()} kg`, icon: Sparkles },
    { label: 'Burned', value: `${dayVals.reduce((a, d) => a + burned(d), 0).toLocaleString()} kcal`, icon: Flame },
    { label: 'Eaten', value: `${dayVals.reduce((a, d) => a + d.calories_in, 0).toLocaleString()} kcal`, icon: Utensils },
  ]

  const today = key(new Date())
  const toggle = (
    <div className="flex justify-center">
      <div className="flex rounded-full border border-line bg-panel p-1 text-sm">
        {(['Day', 'Week'] as const).map((v) => {
          const on = (v === 'Day') === !!open
          return <button key={v} onClick={() => setOpen(v === 'Week' ? null : weekDays.some((d) => key(d) === today) ? today : key(week))}
            className={`rounded-full px-6 py-1.5 transition ${on ? 'bg-accent font-medium text-white shadow' : 'text-muted hover:text-fg'}`}>{v}</button>
        })}
      </div>
    </div>
  )

  if (open) return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {toggle}
      <DayView date={open} day={dayOf(open)} list={exs.filter((x) => x.date === open)} kg={kg} weekDays={weekDays}
      hasWork={(k) => exs.some((x) => x.date === k)} onPick={setOpen} onClose={() => setOpen(null)}
      ops={{ saveDay, addEx, setEx, persistSets, removeEx, dupEx, moveEx }} />
    </div>
  )

  const chip = 'rounded-md border border-line px-2 py-1 text-xs hover:bg-hover disabled:opacity-30'
  const DayChips = ({ skip, onPick }: { skip: string; onPick: (k: string) => void }) => (
    <div className="grid grid-cols-4 gap-1">
      {weekDays.map((d) => <button key={key(d)} className={chip} disabled={key(d) === skip} onClick={() => { onPick(key(d)); setMenu(null) }}>{format(d, 'EEE')}</button>)}
      <button className={chip} onClick={() => { onPick(key(addDays(parse(skip), 7))); setMenu(null) }}>+1 wk</button>
    </div>
  )

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4">
      {toggle}
      <header className="flex flex-wrap items-center gap-2">
        <h1 className="mr-auto text-xl font-semibold md:text-2xl">Gym</h1>
        <button className="btn-ghost" onClick={copyLastWeek} title="Copy last week's plan into this week"><Copy size={16} />Copy last week</button>
        <button className="btn-ghost px-2" onClick={() => setWeek((w) => addWeeks(w, -1))}><ChevronLeft size={18} /></button>
        <button className="btn-ghost" onClick={() => setWeek(startOfWeek(new Date(), { weekStartsOn: 1 }))}>{format(week, 'd MMM')} – {format(addDays(week, 6), 'd MMM')}</button>
        <button className="btn-ghost px-2" onClick={() => setWeek((w) => addWeeks(w, 1))}><ChevronRight size={18} /></button>
      </header>
      {err && <p className="text-sm text-red-400">{err}</p>}

      <div className="stagger grid grid-cols-2 gap-2 sm:grid-cols-5">
        {stats.map(({ label, value, icon: Icon }) => (
          <div key={label} className="flex items-center gap-3 rounded-2xl border border-line bg-panel px-3 py-2.5">
            <Icon size={18} className="text-accent" />
            <div><p className="text-[11px] text-muted">{label}</p><p className="text-sm font-semibold">{value}</p></div>
          </div>
        ))}
      </div>

      <div className="stagger flex min-h-0 flex-1 snap-x gap-3 overflow-x-auto pb-2">
        {weekDays.map((d) => {
          const k = key(d), day = dayOf(k)
          const list = exs.filter((x) => x.date === k).sort(byOrder)
          const tint = colorOf(day.focus[0] ?? '')
          return (
            <section key={k} id={`gym-${k}`} {...dropZone(k)}
              className={`flex w-[85vw] shrink-0 snap-start flex-col rounded-2xl border bg-panel transition-colors sm:w-72 xl:w-auto xl:min-w-[210px] xl:flex-1 ${over === k ? 'border-accent bg-accent/5' : 'border-line'}`}>
              {/* day header: drag to move/copy whole day, hold/right-click for menu */}
              <div draggable onDragStart={() => { drag.current = { kind: 'day', from: k }; clearTimeout(hold.current) }}
                {...holdable((x, y) => setMenu({ kind: 'day', day: k, x, y }))}
                onClick={(e) => { if (held.current) { held.current = false; return } if (!(e.target as HTMLElement).closest('button')) setOpen(k) }}
                title="Click to open this day · drag to move/copy"
                className="relative cursor-pointer select-none rounded-t-2xl border-b border-line p-3 transition hover:brightness-110"
                style={{ background: day.focus.length ? `linear-gradient(135deg, ${tint}22, transparent)` : undefined }}>
                <div className="flex items-center gap-2">
                  <GripVertical size={14} className="text-muted" />
                  <span className={`text-sm font-semibold ${isToday(d) ? 'text-accent' : ''}`}>{format(d, 'EEE d')}</span>
                  {isToday(d) && <span className="rounded-full bg-accent px-1.5 text-[10px] text-white">today</span>}
                </div>
                <div className="mt-2 flex flex-wrap gap-1">
                  {day.focus.map((f) => (
                    <button key={f} onClick={() => saveDay(k, { focus: day.focus.filter((x) => x !== f) })} title="Remove"
                      className="rounded-full px-2 py-0.5 text-[11px] font-medium text-white" style={{ background: colorOf(f) }}>{f}</button>
                  ))}
                  <button onClick={() => setPicker(picker === k ? null : k)} className="rounded-full border border-dashed border-line px-2 py-0.5 text-[11px] text-muted hover:text-fg">
                    {day.focus.length ? '+' : '+ Focus'}
                  </button>
                </div>
                {picker === k && (
                  <div className="absolute inset-x-2 top-full z-20 mt-1 grid grid-cols-3 gap-1 rounded-xl border border-line bg-panel p-2 shadow-xl">
                    {Object.keys(MUSCLES).map((m) => {
                      const on = day.focus.includes(m)
                      return <button key={m} onClick={() => saveDay(k, { focus: on ? day.focus.filter((x) => x !== m) : [...day.focus, m] })}
                        className="rounded-md px-1.5 py-1 text-[11px] font-medium" style={{ background: on ? colorOf(m) : `${colorOf(m)}22`, color: on ? '#fff' : colorOf(m) }}>{m}</button>
                    })}
                    <button onClick={() => setPicker(null)} className="col-span-3 mt-1 text-[11px] text-muted hover:text-fg">Done</button>
                  </div>
                )}
              </div>

              <div className="flex min-h-24 flex-1 flex-col gap-2 overflow-y-auto p-2">
                {list.map((x) => {
                  const n = x.sets.filter((s) => s.done).length, complete = x.sets.length > 0 && n === x.sets.length
                  return (
                    <article key={x.id} draggable
                      onDragStart={(e) => { drag.current = { kind: 'ex', ex: x }; e.dataTransfer.effectAllowed = 'copyMove'; clearTimeout(hold.current) }}
                      onDragOver={(e) => e.preventDefault()} onDrop={(e) => onDrop(e, k, x.id)}
                      {...holdable((cx, cy) => setMenu({ kind: 'ex', ex: x, x: cx, y: cy }))}
                      className={`group cursor-grab rounded-xl border bg-card p-2 ${complete ? 'border-emerald-500/60' : 'border-line'}`}
                      style={{ borderLeft: `3px solid ${colorOf(x.muscle)}` }}>
                      <div className="flex items-center gap-1">
                        <input value={x.name} onChange={(e) => setEx(x.id, { name: e.target.value }, false)} onBlur={(e) => setEx(x.id, { name: e.target.value })}
                          className="min-w-0 flex-1 bg-transparent text-sm font-semibold outline-none" />
                        <span className={`text-[11px] ${complete ? 'text-emerald-400' : 'text-muted'}`}>{n}/{x.sets.length}</span>
                        <button onClick={() => removeEx(x.id)} className="p-0.5 text-muted opacity-60 hover:text-red-400 md:opacity-0 md:group-hover:opacity-100"><Trash2 size={13} /></button>
                      </div>
                      {x.muscle && <p className="text-[10px]" style={{ color: colorOf(x.muscle) }}>{x.muscle}</p>}
                      <div className="mt-1.5 space-y-1">
                        {x.sets.map((s, i) => {
                          const upd = (p: Partial<GymSet>, persist = false) => setEx(x.id, { sets: x.sets.map((o, j) => (j === i ? { ...o, ...p } : o)) }, persist)
                          const num = 'w-11 rounded-md border border-line bg-panel px-1 py-0.5 text-center text-xs outline-none focus:border-accent'
                          return (
                            <div key={i} className={`flex items-center gap-1 text-xs ${s.done ? 'opacity-60' : ''}`}>
                              <span className="w-4 text-muted">{i + 1}</span>
                              <input type="number" inputMode="numeric" min={0} value={s.reps} onChange={(e) => upd({ reps: +e.target.value || 0 })} onBlur={() => persistSets(x.id)} className={num} />
                              <span className="text-muted">×</span>
                              <input type="number" inputMode="decimal" min={0} step={0.5} value={s.weight} onChange={(e) => upd({ weight: +e.target.value || 0 })} onBlur={() => persistSets(x.id)} className={num} />
                              <span className="text-muted">kg</span>
                              <button onClick={() => upd({ done: !s.done }, true)} title="Done"
                                className={`ml-auto grid h-5 w-5 place-items-center rounded-md border ${s.done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-line'}`}>
                                {s.done && <Check size={12} />}
                              </button>
                              <button onClick={() => setEx(x.id, { sets: x.sets.filter((_, j) => j !== i) })} className="text-muted hover:text-red-400"><X size={12} /></button>
                            </div>
                          )
                        })}
                      </div>
                      <button onClick={() => setEx(x.id, { sets: [...x.sets, newSet(x.sets.at(-1))] })} className="mt-1 text-[11px] text-muted hover:text-accent">+ set</button>
                    </article>
                  )
                })}
                {!list.length && (day.focus.includes('Rest')
                  ? <p className="py-6 text-center text-xs text-muted">Rest day 😴</p>
                  : day.focus.length
                    ? <button onClick={() => fillFromFocus(k)} className="btn-ghost text-xs"><Sparkles size={14} />Suggest {day.focus.join(' + ')} workout</button>
                    : <p className="py-6 text-center text-xs text-muted">Pick a focus or add an exercise</p>)}
                <form onSubmit={(e) => { e.preventDefault(); const f = e.currentTarget.elements.namedItem('n') as HTMLInputElement; addEx(k, f.value); f.value = '' }}
                  className="flex items-center gap-1">
                  <input name="n" list={`gym-list-${k}`} placeholder="Add exercise…" className="input py-1.5 text-xs" />
                  <button className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-accent text-white"><Plus size={15} /></button>
                  <datalist id={`gym-list-${k}`}>
                    {[...ALL_EX].sort((a, b) => +day.focus.includes(b[1]) - +day.focus.includes(a[1])).map(([n, m]) => <option key={n} value={n}>{m}</option>)}
                  </datalist>
                </form>
              </div>

              <div className="grid grid-cols-2 gap-2 border-t border-line p-2 text-xs">
                {([['duration_min', Timer, 'text-sky-400', 'Workout minutes', 'min'], ['steps', Footprints, 'text-violet-400', 'Steps', 'steps'], ['calories_burned', Flame, 'text-orange-400', 'Burned kcal (blank = auto estimate)', `~${estimate(day, list, kg)} kcal`], ['calories_in', Utensils, 'text-emerald-400', 'Eaten kcal', 'kcal eaten']] as const).map(([f, Icon, c, t, ph]) => (
                  <label key={f} title={t} className="flex items-center gap-1 rounded-lg bg-card px-2 py-1">
                    <Icon size={13} className={c} />
                    <input type="number" inputMode="numeric" min={0} placeholder={ph} value={day[f] || ''}
                      onChange={(e) => setDays((ds) => ({ ...ds, [k]: { ...day, [f]: +e.target.value || 0 } }))}
                      onBlur={(e) => saveDay(k, { [f]: +e.target.value || 0 })} className="w-full bg-transparent outline-none" />
                  </label>
                ))}
              </div>
            </section>
          )
        })}
      </div>
      <p className="hidden text-[11px] text-muted md:block">Drag a card or day header to another day to move/duplicate (hold Ctrl/Alt to duplicate instantly). Drag within a day to reorder. Right-click or press &amp; hold for more. Click a day's header to open it.</p>

      {menu && (
        <Popover x={menu.x} y={menu.y} onClose={() => setMenu(null)}>
          {menu.kind === 'drop' ? (
            <>
              <p className="px-2 pb-1 text-xs font-semibold">{menu.drag.kind === 'ex' ? menu.drag.ex.name : `${format(parse(menu.drag.from), 'EEE')} workout`} → {format(parse(menu.to), 'EEE d')}</p>
              {(() => { const d = menu.drag, to = menu.to; return (<>
                <MenuItem icon={MoveRight} label="Move here" onClick={() => { d.kind === 'ex' ? moveEx(d.ex, to) : copyDay(d.from, to, true); setMenu(null) }} />
                <MenuItem icon={Copy} label="Duplicate here" onClick={() => { d.kind === 'ex' ? dupEx(d.ex, to) : copyDay(d.from, to); setMenu(null) }} />
              </>) })()}
            </>
          ) : menu.kind === 'ex' ? (() => { const ex = menu.ex; return (
            <div className="space-y-2 p-1">
              <p className="text-xs font-semibold">{ex.name}</p>
              <p className="text-[11px] text-muted">Duplicate to</p><DayChips skip={ex.date} onPick={(to) => dupEx(ex, to)} />
              <p className="text-[11px] text-muted">Move to</p><DayChips skip={ex.date} onPick={(to) => moveEx(ex, to)} />
              <MenuItem icon={Trash2} label="Delete" danger onClick={() => { removeEx(ex.id); setMenu(null) }} />
            </div>) })() : (() => { const day = menu.day; return (
            <div className="space-y-2 p-1">
              <p className="text-xs font-semibold">{format(parse(day), 'EEEE')} workout</p>
              <p className="text-[11px] text-muted">Duplicate day to</p><DayChips skip={day} onPick={(to) => copyDay(day, to)} />
              <p className="text-[11px] text-muted">Move day to</p><DayChips skip={day} onPick={(to) => copyDay(day, to, true)} />
              <MenuItem icon={Check} label="Mark all sets done" onClick={() => { exs.filter((x) => x.date === day).forEach((x) => setEx(x.id, { sets: x.sets.map((s) => ({ ...s, done: true })) })); setMenu(null) }} />
              <MenuItem icon={Trash2} label="Clear day" danger onClick={() => { exs.filter((x) => x.date === day).forEach((x) => removeEx(x.id)); saveDay(day, { focus: [] }); setMenu(null) }} />
            </div>) })()}
        </Popover>
      )}
    </div>
  )
}

function Popover({ x, y, onClose, children }: { x: number; y: number; onClose: () => void; children: React.ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', k)
    return () => window.removeEventListener('keydown', k)
  }, [onClose])
  const W = 240
  return (
    <div className="fixed inset-0 z-50" onPointerDown={onClose}>
      <div className="absolute rounded-2xl border border-line bg-panel p-1.5 shadow-2xl" onPointerDown={(e) => e.stopPropagation()}
        style={{ width: W, left: Math.max(8, Math.min(x + 8, window.innerWidth - W - 8)), top: Math.max(8, Math.min(y + 8, window.innerHeight - 300)) }}>
        {children}
      </div>
    </div>
  )
}

function MenuItem({ icon: Icon, label, onClick, danger }: { icon: typeof Copy; label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button onClick={onClick} className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm hover:bg-hover ${danger ? 'text-red-400' : ''}`}>
      <Icon size={15} className={danger ? '' : 'text-accent'} />{label}
    </button>
  )
}
