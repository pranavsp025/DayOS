# Frontend

Single-page React app: work calendar, dashboard with a live timer, a draggable link board, and meeting transcripts produced by the [transcriber](transcriber.md). Talks to the [backend](backend.md) over JSON.

## Stack

| Area | Library | Version |
|---|---|---|
| Build / dev server | Vite (+ `@vitejs/plugin-react`) | 8.4 |
| UI | React + React DOM | 19.3 |
| Language | TypeScript (`strict`) | 7.1 |
| Styling | Tailwind CSS v4 via `@tailwindcss/vite` | 4.3 |
| Dates | date-fns | 4.4 |
| Icons | lucide-react | 1.94 |
| Rich-text notes | TipTap (`@tiptap/react`, `starter-kit`, `extension-list`, `extensions`, `pm`) | 3.35 |
| Font | Poppins (Google Fonts, loaded in `index.html`) | — |

No router, no state library, no data-fetching library: state lives in `App.tsx` / page components and is loaded with `fetch`.

## Run

```bash
cd frontend
npm install
npm run dev          # http://localhost:5173 — proxies /api → http://localhost:8000
npm run build        # tsc -b && vite build → dist/
```

Or from the repo root: `./start.sh` (everything) / `./start.sh docker`.

**Docker**: [`frontend/Dockerfile`](../frontend/Dockerfile) builds with Node 22 and serves `dist/` from nginx 1.27; [`nginx.conf`](../frontend/nginx.conf) proxies `/api/` → `http://backend:8000/`.

## Layout

```
frontend/
├── index.html              theme bootstrap (reads localStorage before paint), favicon, font
├── vite.config.ts          React + Tailwind plugins, /api dev proxy
├── public/favicon.svg      logo; white on dark browser UI, black on light
└── src/
    ├── main.tsx            React root
    ├── App.tsx             shell: theme, page switch, calendar state & data loading, modals
    ├── index.css           Tailwind import, theme tokens, utilities, TipTap note styles
    ├── assets/logo.svg     app logo (rendered as a CSS mask in the rail)
    ├── lib/
    │   ├── api.ts          typed fetch client + all API types
    │   └── time.ts         date helpers, CalEvent type, overlap layout, colour helpers
    └── components/         see below
```

## Pages

The left **Rail** switches pages; the current page is remembered in `localStorage.page`.

### 1. Dashboard (`Dashboard.tsx`), the default page
- **Work timer**: big play/pause button. Start a task, then pause → saved as a time log (sessions under 1 minute are discarded). Shows running time or today's total, a **daily goal** (default 6h, click to change) and a progress bar. The running timer and goal are kept in `localStorage`, so they survive reloads.
- **Open tasks**: in-progress first; ▶ starts or switches the timer (pending → in progress), ✓ marks done.
- **Today's meetings**: tiles for today's recorded meetings (live ones highlighted).
- **This week**: a column per day of time-log cards (status, title, note preview, time and duration); today is tinted.
- **Activity**: percentage of weekly goal (5 × daily goal), change versus last week, and a bar per day.
- **Time by tag**: SVG donut of this week's hours per tag.
- **Up next**: the next 3 scheduled time logs (with **NOW** on any in progress).

### 2. Calendar (`App.tsx` + views)
- **Views**: Month / Week / Day; ‹ › and Today navigation. Weeks start Monday.
- **Overlapping blocks** are laid out side by side (`layoutOverlaps` in `time.ts`).
- **Create**: drag on empty space (snaps to 15 min) or click for a 1h block → opens the log-work window.
- **Move / duplicate**: drag a block (week/day: any day and time; month: onto another day) → `DropMenu` with **Move here (M)**, **Duplicate here (D)**, **Cancel (Esc)**. Duplicating copies the task and note; meetings can only be moved.
- **Colours**: each block uses **all** its tags: split left stripe and a blended background. Built-in tags: work violet, upskill blue, personalProj pink, meeting cyan.
- **Status dot**: 🔴 pending, 🟡 in progress, 🟢 done. A legend sits above the grid.
- **Hover card** (`HoverCard.tsx`): title, time, duration, status, tags and the **formatted note** (or the last 6 transcript lines for meetings).
- **Totals**: per-day hours in headers, a range total top-right; the side panel shows hours per tag.
- **Now line** in week/day view; live meetings pulse and the page polls every 5s while a meeting is live (up to 6h after its start).
- **Side panel** (`SidePanel.tsx`, ≥1024px only): mini month, task list with status filter (click the icon to cycle status), hours by tag.

### 3. Links (`LinkBoard.tsx`)
- A board of notched black cards (fixed 268×350, shaped with a `clip-path`) on a dotted canvas.
- **Drag anywhere** (pointer events, so touch works too); the position is saved. Click without dragging opens the site.
- **Add link**: URL, optional title, colour. The backend fills in title, description and `og:image`. The card shows the image (or a generated glow pattern), the description, a large faded title and colour dots.
- The board is seeded with **jellykit.site**.

## Windows

| Component | What it does |
|---|---|
| `EventModal.tsx` | Log or edit work: pick an existing task or create one, title, **tags** (toggle; add new with a random colour), **status**, **When**, **Notes**. Delete on edit. Routes meetings to `MeetingEditor`. |
| `WhenPicker.tsx` | Date button with a pop-up month calendar (+ Yesterday/Today/Tomorrow), **From / To** time lists in 15-minute steps that also accept typed times (`9`, `930`, `14:30`, `2pm`), length chips (15m to 3h), live duration, `+1 day` when crossing midnight. Changing From keeps the duration. |
| `NoteEditor.tsx` | TipTap editor: section headings, bold, italic, underline, strike, bullet and numbered lists, **checklists**, divider. Markdown shortcuts work (`- `, `1. `, `[ ] `, `## `). Saved as HTML in `TimeLog.note`. |
| `MeetingEditor.tsx` | Editable title (even while live), transcript view/edit (locked while recording), **Edited / Original** switch with **Restore this version**, copy, delete. |
| `DropMenu.tsx` | Move / Duplicate / Cancel pop-up after dragging a block. |

## Theming

- **Dark by default**; the rail's sun/moon button toggles it, saved in `localStorage.theme`. `index.html` applies it before first paint (no flash).
- Colours are CSS variables on `:root` / `.dark` (`--bg`, `--panel`, `--card`, `--hover`, `--line`, `--fg`, `--muted`, `--accent`), exposed to Tailwind through `@theme inline` → classes such as `bg-panel`, `text-muted`, `border-line`, `bg-accent`. Components rarely need `dark:` variants.
- Custom Tailwind utilities: `input`, `btn`, `btn-primary`, `btn-ghost`.
- Tag colours come from the backend (`Tag.color`); status colours are fixed in `STATUS_COLOR` (`time.ts`).

## Data flow

- `lib/api.ts`: `req()` wraps `fetch('/api' + path)`; every endpoint has a typed method (`api.tasks()`, `api.createLog()`, `api.updateMeeting()`, …).
- `App.tsx` loads tags, tasks, logs, meetings and stats for the **visible range**, and maps logs and meetings into `CalEvent`s (`time.ts`), which every view renders.
- Datetimes are **naive local ISO strings** (`2026-12-22T09:00:00`), produced by `iso()` in `time.ts`.

## Known limitations

- **Not mobile-ready**: fixed side rail, side panel hidden below 1024px, calendar dragging is mouse-only, hover-only previews.
- Multi-day blocks are drawn and counted on their **start day** only.
- Task hours in the side panel count only the visible range.
- The note HTML is rendered with `dangerouslySetInnerHTML` in the hover card; fine for a single user, but sanitise it before adding multi-user support.
- No authentication (see [backend.md](backend.md#security)).

## Gym tab (`components/Gym.tsx`)
Week board (Mon–Sun) with per-day focus chips (Chest, Back, Shoulders, Biceps, Triceps, Legs, Abs, Cardio, Rest), exercise cards with sets (reps × kg, tick when done), calories burned/eaten, and week stats (workouts, sets, volume, kcal).
- Drag a card / day header to another day → Move or Duplicate (Ctrl/Alt = duplicate instantly); drag within a day to reorder.
- Press & hold (mobile) or right-click → duplicate/move to any weekday or +1 week, mark all done, clear day.
- "Suggest … workout" fills a day from its focus; "Copy last week" clones the previous week's plan.
