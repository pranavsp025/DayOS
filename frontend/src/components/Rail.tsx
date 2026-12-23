import { Search, Bookmark, Dumbbell, CalendarDays, LayoutDashboard, Mic, Moon, Plus, Settings, Sun } from 'lucide-react'

import { useEffect, useState } from 'react'
import logo from '../assets/logo.svg'
import { getPrefs } from '../lib/prefs'

export type Page = 'dashboard' | 'calendar' | 'links' | 'gym' | 'transcripts' | 'settings'

export const TABS: { icon: typeof Mic; label: string; page?: Page }[] = [
  { icon: LayoutDashboard, label: 'Dashboard', page: 'dashboard' },
  { icon: CalendarDays, label: 'Calendar', page: 'calendar' },
  { icon: Bookmark, label: 'Links', page: 'links' },
  { icon: Dumbbell, label: 'Gym', page: 'gym' },
  { icon: Mic, label: 'Transcripts', page: 'transcripts' },
  { icon: Settings, label: 'Settings', page: 'settings' },
]

export default function Rail({ dark, toggleTheme, onAdd, page, setPage, onSearch }: { dark: boolean; toggleTheme: () => void; onAdd: () => void; page: Page; setPage: (p: Page) => void; onSearch: () => void }) {
  const [hidden, setHidden] = useState(() => getPrefs().hiddenTabs)
  useEffect(() => {
    const f = () => setHidden(getPrefs().hiddenTabs)
    window.addEventListener('prefs', f)
    return () => window.removeEventListener('prefs', f)
  }, [])
  useEffect(() => { if (hidden.includes(page)) setPage(TABS.find((t) => !hidden.includes(t.page!))?.page ?? 'settings') }, [hidden, page, setPage])
  return (
    <nav className="fixed inset-x-2 bottom-2 z-40 flex h-14 items-center justify-around rounded-full border border-line bg-panel/95 px-1 backdrop-blur md:static md:z-30 md:h-auto md:justify-start md:gap-3 md:border-0 md:bg-transparent md:bg-none md:px-6 md:pt-4 md:backdrop-blur-none">
      <span className="hidden items-center gap-2 text-lg font-bold tracking-tight md:flex">
        <span aria-hidden className="h-8 w-8 bg-fg" style={{ WebkitMask: `url(${logo}) center / contain no-repeat`, mask: `url(${logo}) center / contain no-repeat` }} />DayOS
      </span>
      <div className="contents md:flex md:rounded-full md:border md:border-line md:bg-panel md:p-1">
        {TABS.filter((t) => !hidden.includes(t.page!)).map(({ icon: Icon, label, page: target }) => {
          const active = target === page
          return (
            <button key={label} aria-label={label} title={label} aria-current={active ? 'page' : undefined} onClick={() => target && setPage(target)} disabled={!target}
              className={`flex h-11 min-w-11 items-center justify-center gap-2 rounded-full text-sm font-medium transition-all duration-200 md:h-9 md:px-3.5 ${active ? 'bg-fg text-bg' : 'text-muted hover:bg-hover hover:text-fg'}`}>
              <Icon size={17} className={active ? 'icon-pop' : ''} /><span className="hidden lg:inline">{label}</span>
            </button>
          )
        })}
      </div>
      <button onClick={onSearch} aria-label="Search" title="Search (Ctrl K)"
        className="grid h-11 w-11 place-items-center rounded-full text-muted hover:text-fg md:ml-auto md:flex md:h-10 md:w-auto md:gap-2 md:border md:border-line md:bg-panel md:px-3.5 md:text-sm md:hover:bg-hover">
        <Search size={17} /><kbd className="hidden font-mono text-[11px] md:inline">Ctrl K</kbd>
      </button>
      <button onClick={toggleTheme} aria-label="Toggle theme" title="Toggle theme"
        className="hidden h-10 w-10 place-items-center rounded-full border border-line bg-panel text-muted hover:bg-hover hover:text-fg md:grid">
        <span key={String(dark)} className="icon-pop">{dark ? <Sun size={17} /> : <Moon size={17} />}</span>
      </button>
      <button onClick={onAdd} aria-label="Log work" title="Log work"
        className="ink grid h-11 w-11 place-items-center rounded-full bg-[#ff7f50] font-semibold hover:brightness-110 md:flex md:h-10 md:w-auto md:gap-1.5 md:px-4 md:text-sm">
        <Plus size={18} /><span className="hidden md:inline">Log work</span>
      </button>
    </nav>
  )
}
