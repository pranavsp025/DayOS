# DayOS

A personal dashboard: work calendar with time logs, meeting transcripts and AI minutes, gym tracker, links board and work-performance reports.

| Folder | Stack |
|---|---|
| `backend/` | FastAPI + SQLModel + SQLite |
| `frontend/` | Vite + React + TypeScript + Tailwind v4 |
| `transcriber/` | Ubuntu tray app: records calls, transcribes locally with faster-whisper |

Detailed docs: [Frontend](docs/frontend.md) · [Backend](docs/backend.md) · [Transcriber](docs/transcriber.md)

## First-time setup

Needs Python 3.12, Node 20+, and (for Docker mode) Docker with Compose.

```bash
cp .env.example .env      # then edit: ports and (optional) GEMINI_API_KEY for meeting minutes
```

`.env` settings:

| Key | Default | Purpose |
|---|---|---|
| `BE_PORT` | 8000 | Backend / API port |
| `FE_PORT` | 5173 | Web app port |
| `GEMINI_API_KEY` | – | Optional, enables "Generate minutes" (https://aistudio.google.com/apikey) |
| `GEMINI_MODEL` | gemini-3.6-flash | Gemini model |

## Launch

```bash
./start.sh                # local dev: backend + frontend (hot reload) + transcriber tray
./start.sh docker         # backend + frontend in Docker, transcriber tray on the host
./start.sh --no-tray      # skip the transcriber (works with docker too)
```

Then open `http://localhost:<FE_PORT>`. **Ctrl+C** stops everything. The first run installs Python and npm packages.

- **After code changes in Docker mode:** `docker compose up -d --build`, then hard-refresh the browser (Ctrl+Shift+R).
- **One-off port override:** `BE_PORT=9000 FE_PORT=5000 ./start.sh`
- **Stop Docker containers:** `docker compose down` (data stays in the `test-proj_db` volume).

### Run each part by hand

```bash
# backend → http://localhost:8000/docs
cd backend && python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --reload --port 8000

# frontend → http://localhost:5173 (proxies /api to the backend)
cd frontend && npm install && npm run dev

# transcriber tray (Ubuntu + PipeWire)
cd transcriber && python3 -m venv --system-site-packages .venv && .venv/bin/pip install -r requirements.txt
MEET_API=http://localhost:8000 .venv/bin/python tray.py
```

To start the transcriber at login: `cp transcriber/meet-transcriber.desktop ~/.config/autostart/` (its `Exec=` assumes the repo is at `~/test-proj/DayOS`).

## Use it from your phone or install it

- **Phone on the same Wi-Fi:** run the frontend with `npx vite --host` (or use Docker mode), then open `http://<laptop-ip>:<FE_PORT>`. There is no login, so only do this on a trusted network.
- **Install as an app:** in Chrome on `http://localhost:<FE_PORT>`, click the install icon in the address bar.

## Tabs and URLs

`/dashboard` · `/calendar` · `/links` · `/gym` (`/gym/week`, `/gym/YYYY-MM-DD`) · `/transcripts` · `/settings`. Press **Ctrl+K** anywhere for search and commands.

## Data

- Local mode: `backend/data.db` (SQLite). Docker mode: the `test-proj_db` volume. They are separate.
- Back up from **Settings → Data & about → Export everything**, or copy `data.db`.
- Transcripts are also saved as text in `~/MeetTranscripts/`.

`.env`, databases, virtual environments, `node_modules` and downloaded models are git-ignored.
