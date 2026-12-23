# Backend

JSON API for the [frontend](frontend.md) and the [transcriber](transcriber.md): tasks, time logs, tags, meetings with transcripts, bookmarks, and hour statistics.

## Stack

| Area | Library | Version |
|---|---|---|
| Web framework | FastAPI | 0.168 |
| ASGI server | Uvicorn (`uvicorn[standard]`) | 0.58 |
| ORM / models | SQLModel (SQLAlchemy 2.1 + Pydantic 2.14) | 0.0.51 |
| Database | SQLite (default `./data.db`); any SQLAlchemy URL via `DATABASE_URL` | — |
| Link previews | Python standard library only (`urllib`, `re`, `html`) | — |
| Runtime | Python 3.12 | — |

All in two files: [`models.py`](../backend/models.py) (tables and request schemas) and [`main.py`](../backend/main.py) (app, startup migrations, routes).

## Run

```bash
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --reload --port 8000      # docs: http://localhost:8000/docs
```

| Env var | Default | Purpose |
|---|---|---|
| `DATABASE_URL` | `sqlite:///./data.db` | Database location (Docker uses `sqlite:////data/data.db` on the `db` volume) |

**Docker**: [`backend/Dockerfile`](../backend/Dockerfile) (python:3.12-slim, port 8000). In [`docker-compose.yml`](../docker-compose.yml) the backend publishes `8000:8000`, so the transcriber running on the host can reach it.

## Data model

| Table | Fields | Notes |
|---|---|---|
| `Tag` | `id`, `name` (unique), `color` | Seeded: work `#8b5cf6`, upskill `#3b82f6`, personalProj `#ec4899`, meeting `#06b6d4` |
| `Task` | `id`, `title`, `description`, `status` (`pending` / `in_progress` / `done`), `tags` (JSON list of tag names), `created_at` | |
| `TimeLog` | `id`, `task_id` → Task, `start`, `end`, `note` | Many per task; **overlaps allowed**. `note` is HTML from the rich editor |
| `Meeting` | `id`, `title`, `start`, `end?`, `status` (`live` / `processing` / `done`), `source`, `transcript`, `original_transcript`, `tags`, `task_id?` | Written by the transcriber |
| `Bookmark` | `id`, `url`, `title`, `description`, `image`, `color`, `x`, `y` | `x` / `y` = card position on the Links board |

- **Datetimes are naive local time** (Pydantic `NaiveDatetime`). This SQLModel version rejects plain `datetime` without a timezone, so `models.py` aliases `NaiveDatetime as datetime`.
- `*Base` classes are the create payloads; `*Update` classes (all fields optional) are the PATCH payloads.

## API

| Method | Path | Notes |
|---|---|---|
| GET / POST | `/tags` | POST lowercases the name |
| GET / POST | `/tasks` | `?status=` filter; newest first |
| PATCH / DELETE | `/tasks/{id}` | DELETE also removes the task's time logs |
| GET / POST | `/timelogs` | GET `?start=&end=` returns logs **overlapping** the range; POST rejects `end <= start` and unknown task |
| PATCH / DELETE | `/timelogs/{id}` | |
| GET / POST | `/meetings` | GET `?start=&end=` (by start time) |
| PATCH / DELETE | `/meetings/{id}` | See *transcript versions* below |
| GET | `/stats?start=&end=` | `{total, by_tag, by_task, by_day}` in hours. Includes time logs **and** meetings, clipped to the range; live meetings count up to now |
| GET / POST | `/bookmarks` | POST fetches a preview (see below) |
| PATCH / DELETE | `/bookmarks/{id}` | PATCH is used to save the dragged position |

CORS currently allows all origins.

### Transcript versions
`PATCH /meetings/{id}` with a changed `transcript` on a meeting whose status is already `done` copies the old text into `original_transcript`, **once only** (later edits keep the first original). The recorder's own updates happen while the meeting is `live` / `processing`, so they never trigger this. To restore, send `{transcript: <original>, original_transcript: ""}`.

### Link previews (`fetch_meta`)
Adds `https://` if missing, downloads up to 300 KB (4s timeout), and reads `og:site_name` / `og:title` / `<title>`, `og:description` / `description`, and `og:image` (made absolute). On any failure it falls back to the domain name as the title. Caller-supplied title, description and image win over fetched ones.

## Startup migrations (`lifespan`)

Run on every start, and safe to repeat:
1. `create_all`: creates missing tables.
2. `add_missing_columns`: `ALTER TABLE … ADD COLUMN` for model fields that existing tables lack (`create_all` never alters tables). This is how `original_transcript` was added.
3. Seeds default tags if the table is empty.
4. `migrate_tags`: applies `TAG_RENAMES` (`project` → `personalProj`, `personal` removed) to tags, tasks and meetings, and resets built-in tag colours to `DEFAULT_TAGS`.
5. Seeds the **jellykit.site** bookmark if there are none (this makes a network request on first start).

There's no Alembic; this approach is fine for SQLite and a single user. Use real migrations before switching to Postgres.

## Security

**No authentication.** Anyone who can reach port 8000 can read and modify all data, including meeting transcripts. Keep it on localhost, or add authentication (a login for the web app and a token for the transcriber) and restrict CORS before hosting it.

## Known limitations

- `/stats` `by_day` puts a block's whole duration on its **start** day.
- `GET /meetings` filters by start time only, so a meeting that started before the range isn't returned.
- Link preview fetching runs synchronously inside the request (up to about 4s).

## Gym
Tables `gymday` (date pk, focus JSON, calories_burned, calories_in, note) and `exercise` (date, name, muscle, sets JSON `[{reps, weight, done}]`, order, note).
`GET /gym?start=&end=` (YYYY-MM-DD) · `PUT /gym/days/{date}` · `POST /gym/days/{date}/copy?to=&move=` · `POST/PATCH/DELETE /gym/exercises[/{id}]`.
