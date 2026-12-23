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
    <nav className="fixed inset-x-2 bottom-2 z-40 flex h-14 items-center justify-around rounded-2xl border border-line bg-panel/95 px-1 backdrop-blur md:relative md:inset-auto md:z-30 md:m-3 md:mr-0 md:h-auto md:w-16 md:flex-col md:justify-start md:gap-2 md:px-0 md:py-5">
      <span role="img" aria-label="Logo" title="DayOS" data-tip="DayOS"
        className="mb-6 hidden h-10 w-10 md:block bg-fg transition-all duration-300 hover:scale-110 hover:bg-accent"
        style={{ WebkitMask: `url(${logo}) center / contain no-repeat`, mask: `url(${logo}) center / contain no-repeat` }} />
      {TABS.filter((t) => !hidden.includes(t.page!)).map(({ icon: Icon, label, page: target }) => {
        const active = target === page
        return (
        <button key={label} data-tip={label} aria-label={label} aria-current={active ? 'page' : undefined} onClick={() => target && setPage(target)} disabled={!target}
          className={`group relative grid h-11 w-11 place-items-center rounded-xl transition-all duration-200 md:before:absolute md:before:-left-3 md:before:h-6 md:before:w-1 md:before:rounded-r-full md:before:bg-accent md:before:transition-transform md:before:duration-300 ${active ? 'bg-accent/15 text-accent md:before:scale-y-100' : 'text-muted hover:bg-hover hover:text-fg md:before:scale-y-0'}`}>
          <Icon size={20} className={active ? 'icon-pop' : 'transition-transform group-hover:scale-110'} />
          {active && <span className="absolute -bottom-1 h-1 w-1 rounded-full bg-accent md:hidden" />}
        </button>
      )})}
      <button onClick={onSearch} data-tip="Search  ·  Ctrl K" aria-label="Search"
        className="grid h-11 w-11 md:mt-4 place-items-center rounded-xl text-muted transition-colors hover:bg-hover hover:text-fg">
        <Search size={20} />
      </button>
      <button onClick={onAdd} data-tip="Log work" aria-label="Log work"
        className="grid h-11 w-11 place-items-center rounded-xl bg-accent text-white shadow-lg shadow-accent/30 transition-all duration-200 hover:-translate-y-0.5 hover:rotate-90 hover:shadow-xl hover:shadow-accent/40">
        <Plus size={22} />
      </button>
      <button onClick={toggleTheme} data-tip="Toggle theme" aria-label="Toggle theme"
        className="hidden h-11 w-11 md:mt-auto md:grid place-items-center rounded-xl text-muted transition-colors hover:bg-hover hover:text-fg">
        <span key={String(dark)} className="icon-pop">{dark ? <Sun size={20} /> : <Moon size={20} />}</span>
      </button>
    </nav>
  )
}
