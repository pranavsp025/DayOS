import { useEffect, useRef, useState } from 'react'
import { ExternalLink, GripVertical, Loader2, Plus, Trash2, X } from 'lucide-react'
import { api, type Bookmark } from '../lib/api'

const W = 268, H = 350
// notched card: tab on top-right, tab on bottom-left (fixed size → clip-path path)
const SHAPE = `path('M0,52 Q0,32 20,32 L104,32 C126,32 126,0 148,0 L248,0 Q268,0 268,20 L268,298 Q268,318 248,318 L164,318 C142,318 142,350 120,350 L20,350 Q0,350 0,330 Z')`
const COLORS = ['#3b82f6', '#f97316', '#a855f7', '#22c55e', '#ec4899', '#06b6d4']

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return u } }

export default function LinkBoard() {
  const [items, setItems] = useState<Bookmark[]>([])
  const [adding, setAdding] = useState(false)
  const [err, setErr] = useState('')
  const board = useRef<HTMLDivElement>(null)

  const load = () => api.bookmarks().then(setItems).catch((e) => setErr(e.message))
  useEffect(() => { load() }, [])

  // ---- dragging (pointer events; click without movement opens the link) ----
  const drag = useRef<{ id: number; dx: number; dy: number; moved: boolean } | null>(null)
  const onDown = (e: React.PointerEvent, b: Bookmark) => {
    if ((e.target as HTMLElement).closest('[data-nodrag]')) return
    const r = board.current!.getBoundingClientRect()
    drag.current = { id: b.id, dx: e.clientX - r.left + board.current!.scrollLeft - b.x, dy: e.clientY - r.top + board.current!.scrollTop - b.y, moved: false }
    ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
    setItems((xs) => [...xs.filter((x) => x.id !== b.id), b]) // bring to front
  }
  const onMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const r = board.current!.getBoundingClientRect()
    const x = Math.max(0, e.clientX - r.left + board.current!.scrollLeft - d.dx)
    const y = Math.max(0, e.clientY - r.top + board.current!.scrollTop - d.dy)
    d.moved = true
    setItems((xs) => xs.map((b) => (b.id === d.id ? { ...b, x, y } : b)))
  }
  const onUp = (b: Bookmark) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    if (!d.moved) return void window.open(b.url, '_blank', 'noopener')
    const cur = items.find((x) => x.id === b.id)
    if (cur) api.updateBookmark(b.id, { x: cur.x, y: cur.y }).catch(() => null)
  }

  const remove = async (id: number) => { await api.deleteBookmark(id); load() }

  const nextSpot = () => {
    const cols = Math.max(1, Math.floor(((board.current?.clientWidth ?? 900) - 24) / (W + 24)))
    const n = items.length
    return { x: 24 + (n % cols) * (W + 24), y: 24 + Math.floor(n / cols) * (H + 24) }
  }
  const maxX = Math.max(0, ...items.map((b) => b.x + W + 24))
  const maxY = Math.max(0, ...items.map((b) => b.y + H + 24))

  return (
    <div className="flex h-full flex-col">
      <header className="mb-5 flex items-end justify-between">
        <div>
          <p className="text-sm text-muted">{items.length} saved</p>
          <h1 className="text-3xl font-bold tracking-tight">Links</h1>
        </div>
        <button className="btn-primary" onClick={() => setAdding(true)}><Plus size={16} /> Add link</button>
      </header>
      {err && <div className="mb-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2 text-sm text-rose-400">{err}</div>}

      <div ref={board} className="relative min-h-0 flex-1 overflow-auto rounded-2xl border border-line bg-panel/60 backdrop-blur"
        style={{ backgroundImage: 'radial-gradient(var(--line) 1px, transparent 1px)', backgroundSize: '22px 22px' }}>
        <div style={{ width: maxX, height: maxY }} />
        {items.length === 0 && <p className="absolute inset-0 grid place-items-center text-sm text-muted">No links yet. Add one ↗</p>}
        {items.map((b) => (
          <div key={b.id} onPointerDown={(e) => onDown(e, b)} onPointerMove={onMove} onPointerUp={() => onUp(b)}
            className="group absolute cursor-grab touch-none select-none transition-[filter] active:cursor-grabbing hover:drop-shadow-[0_18px_30px_rgba(0,0,0,0.45)]"
            style={{ left: b.x, top: b.y, width: W, height: H }}>
            <Card b={b} onDelete={() => remove(b.id)} />
          </div>
        ))}
      </div>

      {adding && <AddDialog spot={nextSpot()} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load() }} />}
    </div>
  )
}

function Card({ b, onDelete }: { b: Bookmark; onDelete: () => void }) {
  const c = b.color
  const art = `radial-gradient(120% 90% at 85% 15%, ${c}cc 0%, transparent 55%),
    repeating-linear-gradient(100deg, ${c}55 0 6px, transparent 6px 14px),
    radial-gradient(80% 120% at 10% 110%, ${c} 0%, transparent 60%), #05050a`
  const words = (b.title || host(b.url)).split(' ')
  const big = words.length > 2 ? words.slice(0, 2).join(' ') : b.title || host(b.url)

  return (
    <div className="relative h-full w-full bg-black text-white" style={{ clipPath: SHAPE }}>
      {/* top-right tab label */}
      <p className="absolute right-4 top-[9px] max-w-[110px] truncate text-[11px] font-medium text-white/90">— {host(b.url)}®</p>

      {/* artwork / preview */}
      <div className="absolute inset-x-4 top-12 h-[156px] overflow-hidden rounded-xl" style={{ background: art }}>
        {b.image && (
          <img src={b.image} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover opacity-80"
            onError={(e) => (e.currentTarget.style.display = 'none')} />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/10 to-transparent" />
        <p className="absolute inset-x-4 bottom-3 line-clamp-2 text-[15px] font-semibold leading-tight">
          {b.description || b.title || host(b.url)}
        </p>
      </div>

      {/* big thin title */}
      <p className="absolute inset-x-5 top-[222px] truncate text-[44px] font-light leading-none tracking-tight text-white/55">
        {big}.
      </p>

      {/* bottom-left dots */}
      <div className="absolute bottom-[10px] left-6 flex gap-1.5">
        {[1, 0.35, 0.2].map((o, i) => <span key={i} className="h-2 w-2 rounded-full" style={{ background: c, opacity: o }} />)}
      </div>

      {/* hover actions */}
      <div data-nodrag className="absolute bottom-[42px] right-4 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100">
        <span className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 text-white/60" title="Drag to move"><GripVertical size={14} /></span>
        <a href={b.url} target="_blank" rel="noopener" title="Open"
          className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 hover:bg-white/20"><ExternalLink size={14} /></a>
        <button title="Delete" onClick={() => confirm(`Delete ${host(b.url)}?`) && onDelete()}
          className="grid h-7 w-7 place-items-center rounded-lg bg-white/10 text-rose-300 hover:bg-rose-500/30"><Trash2 size={14} /></button>
      </div>
    </div>
  )
}

function AddDialog({ spot, onClose, onSaved }: { spot: { x: number; y: number }; onClose: () => void; onSaved: () => void }) {
  const [url, setUrl] = useState('')
  const [title, setTitle] = useState('')
  const [color, setColor] = useState(COLORS[Math.floor(Math.random() * COLORS.length)])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  const save = async () => {
    if (!url.trim()) return setErr('URL is required')
    setBusy(true)
    try { await api.createBookmark({ url: url.trim(), title: title.trim(), color, ...spot }); onSaved() }
    catch (e) { setErr((e as Error).message); setBusy(false) }
  }

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/50 p-4 backdrop-blur-sm" onMouseDown={onClose}>
      <div className="w-full max-w-sm space-y-4 rounded-2xl border border-line bg-panel p-6 shadow-2xl" onMouseDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">Add link</h2>
          <button className="btn-ghost !p-1.5" onClick={onClose}><X size={18} /></button>
        </div>
        <input className="input" autoFocus placeholder="https://example.com" value={url}
          onChange={(e) => setUrl(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        <input className="input" placeholder="Title (optional — fetched from the site)" value={title} onChange={(e) => setTitle(e.target.value)} />
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted">Colour</span>
          {COLORS.map((c) => (
            <button key={c} onClick={() => setColor(c)} className={`h-6 w-6 rounded-full transition ${color === c ? 'ring-2 ring-fg ring-offset-2 ring-offset-[var(--panel)]' : ''}`}
              style={{ background: c }} />
          ))}
        </div>
        {err && <p className="text-sm text-rose-400">{err}</p>}
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose}>Cancel</button>
          <button className="btn-primary" onClick={save} disabled={busy}>
            {busy ? <><Loader2 size={15} className="animate-spin" /> Fetching…</> : 'Save'}
          </button>
        </div>
      </div>
    </div>
  )
}
