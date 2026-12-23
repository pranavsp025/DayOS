/** Per-browser preferences (localStorage). Backend-wide settings live in /settings. */
export type ThemeMode = 'dark' | 'light' | 'system'
export type CalView = 'month' | 'week' | 'day'

export interface Prefs {
  theme: ThemeMode
  accent: string
  dailyGoal: number
  defaultView: CalView
  startHour: number
  hiddenTabs: string[]
}

export const DEFAULT_PREFS: Prefs = { theme: 'dark', accent: '#ff6b35', dailyGoal: 6, defaultView: 'week', startHour: 8, hiddenTabs: [] }
export const ACCENTS = ['#ff6b35', '#ffc93c', '#34d399', '#4db5ff', '#6c63ff', '#a78bfa', '#ff6fae', '#f97316']

const read = (k: string): string | null => { try { return localStorage.getItem(k) } catch { return null } }
const write = (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } }

export function getPrefs(): Prefs {
  const n = (k: string, d: number) => { const v = Number(read(k)); return Number.isFinite(v) && v > 0 ? v : d }
  return {
    theme: (read('theme') as ThemeMode) || DEFAULT_PREFS.theme,
    accent: read('accent') || DEFAULT_PREFS.accent,
    dailyGoal: n('dailyGoal', DEFAULT_PREFS.dailyGoal), // JSON number, shared with Dashboard
    defaultView: (read('defaultView') as CalView) || DEFAULT_PREFS.defaultView,
    startHour: Math.min(23, Number(read('startHour') ?? DEFAULT_PREFS.startHour) || 0),
    hiddenTabs: (read('hiddenTabs') || '').split(',').filter(Boolean),
  }
}

export function setPref<K extends keyof Prefs>(k: K, v: Prefs[K]) {
  write(k, String(v))
  if (k === 'accent') applyAccent(v as string)
  if (k === 'theme') applyTheme(v as ThemeMode)
  window.dispatchEvent(new Event('prefs'))
}

export const isDark = (mode: ThemeMode) =>
  mode === 'system' ? window.matchMedia('(prefers-color-scheme: dark)').matches : mode === 'dark'

let lastPointer = { x: window.innerWidth / 2, y: 0 }
window.addEventListener('pointerdown', (e) => { lastPointer = { x: e.clientX, y: e.clientY } }, true)

export function applyTheme(mode: ThemeMode) {
  const root = document.documentElement, dark = isDark(mode)
  const run = () => { root.classList.toggle('dark', dark) }
  const d = document as Document & { startViewTransition?: (cb: () => void) => { ready: Promise<void> } }
  if (!d.startViewTransition || root.classList.contains('dark') === dark || matchMedia('(prefers-reduced-motion: reduce)').matches) return run()
  const { x, y } = lastPointer, r = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y))
  d.startViewTransition(run).ready.then(() => root.animate(
    { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
    { duration: 550, easing: 'cubic-bezier(.2,.8,.2,1)', pseudoElement: '::view-transition-new(root)' },
  ))
}
export function applyAccent(c: string) { document.documentElement.style.setProperty('--accent', c) }
