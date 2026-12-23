import html
import json
import os
import re
import urllib.error
import urllib.request
from collections import defaultdict
from urllib.parse import urljoin, urlparse
from contextlib import asynccontextmanager
from datetime import datetime
from typing import Optional

from fastapi import Depends, FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from sqlmodel import Session, SQLModel, create_engine, select

from models import (Exercise, ExerciseBase, ExerciseUpdate, GymDay, GymDayUpdate, Bookmark, BookmarkBase, BookmarkUpdate, Meeting, Setting, TagUpdate, MeetingBase, MeetingUpdate, Tag, Task, TaskBase,
                    TaskUpdate, TimeLog, TimeLogBase, TimeLogUpdate)

import os

def _load_root_env():
    """Read the repo-root .env (ports, GEMINI_API_KEY) when not started via start.sh. Real env vars win."""
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".env")
    if os.path.exists(f):
        for line in open(f):
            k, sep, v = line.strip().partition("=")
            if sep and k and not k.startswith("#"):
                os.environ.setdefault(k.strip(), v.strip())


_load_root_env()

engine = create_engine(os.getenv("DATABASE_URL", "sqlite:///./data.db"), connect_args={"check_same_thread": False})
# kept clear of red/yellow/green, which are used for task status
DEFAULT_TAGS = {"work": "#8b5cf6", "upskill": "#3b82f6",
                "personalProj": "#ec4899", "meeting": "#06b6d4"}
TAG_RENAMES = {"project": "personalProj", "personal": None}  # None = remove


@asynccontextmanager
async def lifespan(_: FastAPI):
    SQLModel.metadata.create_all(engine)
    add_missing_columns()
    with Session(engine) as s:
        if not s.exec(select(Tag)).first():
            s.add_all(Tag(name=n, color=c) for n, c in DEFAULT_TAGS.items())
            s.commit()
        migrate_tags(s)
        if not s.exec(select(Bookmark)).first():
            s.add(Bookmark(**fetch_meta("https://jellykit.site"), color="#3b82f6"))
            s.commit()
    yield


def add_missing_columns():
    """create_all() never alters existing tables; add new nullable columns by hand (SQLite)."""
    from sqlalchemy import inspect, text
    insp = inspect(engine)
    with engine.begin() as c:
        for table in SQLModel.metadata.sorted_tables:
            if not insp.has_table(table.name):
                continue
            have = {col["name"] for col in insp.get_columns(table.name)}
            for col in table.columns:
                if col.name not in have:
                    c.execute(text(f"ALTER TABLE {table.name} ADD COLUMN {col.name} {col.type.compile(engine.dialect)} DEFAULT {0 if col.type.python_type in (int, float) else "''"}"))


def migrate_tags(s: Session):
    """One-time: rename/remove old tags and apply the new default colours.
    Recorded in the settings table so later user edits are never overwritten."""
    if s.get(Setting, "_migrated_tags_v1"):
        return
    for old, new in TAG_RENAMES.items():
        tag = s.exec(select(Tag).where(Tag.name == old)).first()
        if tag:
            exists = new and s.exec(select(Tag).where(Tag.name == new)).first()
            if new and not exists:
                tag.name = new
            else:
                s.delete(tag)
        for model in (Task, Meeting):
            for row in s.exec(select(model)):
                if row.tags and old in row.tags:
                    tags = [new if t == old else t for t in row.tags if new or t != old]
                    row.tags = list(dict.fromkeys(tags))  # dedupe, keep order
                    s.add(row)
    for tag in s.exec(select(Tag)):
        if tag.name in DEFAULT_TAGS:
            tag.color = DEFAULT_TAGS[tag.name]
    s.add(Setting(key="_migrated_tags_v1", value=True))
    s.commit()


app = FastAPI(title="DayOS API", lifespan=lifespan)
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])


def db():
    with Session(engine) as s:
        yield s


def get_or_404(s: Session, model, id: int):
    obj = s.get(model, id)
    if not obj:
        raise HTTPException(404, f"{model.__name__} not found")
    return obj


def save(s: Session, obj):
    s.add(obj)
    s.commit()
    s.refresh(obj)
    return obj


def patch(s: Session, obj, data: SQLModel):
    for k, v in data.model_dump(exclude_unset=True).items():
        setattr(obj, k, v)
    return save(s, obj)


# ---- Tags ----
@app.get("/tags")
def list_tags(s: Session = Depends(db)):
    return s.exec(select(Tag)).all()


def _tag_name_free(s: Session, name: str, except_id: Optional[int] = None):
    for t in s.exec(select(Tag)):
        if t.name.lower() == name.lower() and t.id != except_id:
            raise HTTPException(409, f"Tag '{name}' already exists")


def _retag(s: Session, old: str, new: Optional[str]):
    """Rename (or remove when new is None) a tag inside tasks' and meetings' tag lists."""
    for model in (Task, Meeting):
        for row in s.exec(select(model)):
            if row.tags and old in row.tags:
                row.tags = list(dict.fromkeys(new if t == old else t for t in row.tags if new or t != old))
                s.add(row)


@app.post("/tags")
def create_tag(tag: Tag, s: Session = Depends(db)):
    name = tag.name.strip()
    if not name:
        raise HTTPException(400, "Tag name is required")
    _tag_name_free(s, name)
    return save(s, Tag(name=name, color=tag.color))


@app.patch("/tags/{id}")
def update_tag(id: int, data: TagUpdate, s: Session = Depends(db)):
    tag = get_or_404(s, Tag, id)
    if data.name is not None:
        name = data.name.strip()
        if not name:
            raise HTTPException(400, "Tag name is required")
        if name != tag.name:
            _tag_name_free(s, name, except_id=id)
            _retag(s, tag.name, name)
            tag.name = name
    if data.color:
        tag.color = data.color
    return save(s, tag)


@app.delete("/tags/{id}")
def delete_tag(id: int, s: Session = Depends(db)):
    tag = get_or_404(s, Tag, id)
    _retag(s, tag.name, None)
    s.delete(tag)
    s.commit()
    return {"ok": True}


# ---- Tasks ----
@app.get("/tasks")
def list_tasks(status: Optional[str] = None, s: Session = Depends(db)):
    q = select(Task).order_by(Task.created_at.desc())
    if status:
        q = q.where(Task.status == status)
    return s.exec(q).all()


@app.post("/tasks")
def create_task(data: TaskBase, s: Session = Depends(db)):
    return save(s, Task.model_validate(data))


@app.patch("/tasks/{id}")
def update_task(id: int, data: TaskUpdate, s: Session = Depends(db)):
    return patch(s, get_or_404(s, Task, id), data)


@app.delete("/tasks/{id}")
def delete_task(id: int, s: Session = Depends(db)):
    task = get_or_404(s, Task, id)
    for log in s.exec(select(TimeLog).where(TimeLog.task_id == id)):
        s.delete(log)
    s.delete(task)
    s.commit()
    return {"ok": True}


# ---- Time logs (overlaps allowed) ----
def in_range(model, start: Optional[datetime], end: Optional[datetime]):
    q = select(model)
    if start:
        q = q.where(model.end >= start) if model is TimeLog else q.where(model.start >= start)
    if end:
        q = q.where(model.start <= end)
    return q


@app.get("/timelogs")
def list_logs(start: Optional[datetime] = None, end: Optional[datetime] = None, s: Session = Depends(db)):
    return s.exec(in_range(TimeLog, start, end).order_by(TimeLog.start)).all()


@app.post("/timelogs")
def create_log(data: TimeLogBase, s: Session = Depends(db)):
    if data.end <= data.start:
        raise HTTPException(400, "end must be after start")
    get_or_404(s, Task, data.task_id)
    return save(s, TimeLog.model_validate(data))


@app.patch("/timelogs/{id}")
def update_log(id: int, data: TimeLogUpdate, s: Session = Depends(db)):
    return patch(s, get_or_404(s, TimeLog, id), data)


@app.delete("/timelogs/{id}")
def delete_log(id: int, s: Session = Depends(db)):
    s.delete(get_or_404(s, TimeLog, id))
    s.commit()
    return {"ok": True}


# ---- Meetings (used by transcriber later) ----
@app.get("/meetings")
def list_meetings(start: Optional[datetime] = None, end: Optional[datetime] = None, s: Session = Depends(db)):
    return s.exec(in_range(Meeting, start, end).order_by(Meeting.start)).all()


@app.post("/meetings")
def create_meeting(data: MeetingBase, s: Session = Depends(db)):
    return save(s, Meeting.model_validate(data))


@app.patch("/meetings/{id}")
def update_meeting(id: int, data: MeetingUpdate, s: Session = Depends(db)):
    m = get_or_404(s, Meeting, id)
    # first manual edit of a finished transcript → keep the recorder's version
    if (data.transcript is not None and m.status == "done" and not m.original_transcript
            and data.transcript != m.transcript and "original_transcript" not in data.model_fields_set):
        m.original_transcript = m.transcript
    return patch(s, m, data)


@app.delete("/meetings/{id}")
def delete_meeting(id: int, s: Session = Depends(db)):
    s.delete(get_or_404(s, Meeting, id))
    s.commit()
    return {"ok": True}


# ---- Stats ----
@app.get("/stats")
def stats(start: datetime, end: datetime, s: Session = Depends(db)):
    tasks = {t.id: t for t in s.exec(select(Task))}
    by_tag, by_task, by_day = defaultdict(float), defaultdict(float), defaultdict(float)
    total = 0.0
    for log in s.exec(in_range(TimeLog, start, end)):
        a, b = max(log.start, start), min(log.end, end)
        hrs = max((b - a).total_seconds() / 3600, 0)
        total += hrs
        task = tasks.get(log.task_id)
        by_task[task.title if task else "?"] += hrs
        by_day[a.date().isoformat()] += hrs
        for tag in (task.tags if task and task.tags else ["untagged"]):
            by_tag[tag] += hrs
    for m in s.exec(in_range(Meeting, start, end)):
        a, b = max(m.start, start), min(m.end or datetime.now(), end)
        hrs = max((b - a).total_seconds() / 3600, 0)
        total += hrs
        by_task[m.title] += hrs
        by_day[a.date().isoformat()] += hrs
        for tag in m.tags or ["meeting"]:
            by_tag[tag] += hrs
    r = lambda d: {k: round(v, 2) for k, v in sorted(d.items(), key=lambda x: -x[1])}
    return {"total": round(total, 2), "by_tag": r(by_tag), "by_task": r(by_task), "by_day": r(by_day)}


# ---- Gym ----
@app.get("/gym")
def gym_range(start: str, end: str, s: Session = Depends(db)):
    """Days and exercises with start <= date <= end (YYYY-MM-DD)."""
    days = s.exec(select(GymDay).where(GymDay.date >= start, GymDay.date <= end)).all()
    ex = s.exec(select(Exercise).where(Exercise.date >= start, Exercise.date <= end).order_by(Exercise.order, Exercise.id)).all()
    return {"days": days, "exercises": ex}


@app.put("/gym/days/{date}")
def upsert_gym_day(date: str, data: GymDayUpdate, s: Session = Depends(db)):
    return patch(s, s.get(GymDay, date) or GymDay(date=date), data)


@app.post("/gym/days/{date}/copy")
def copy_gym_day(date: str, to: str, move: bool = False, s: Session = Depends(db)):
    """Copy (or move) a day's focus + exercises onto another date; copied sets start undone."""
    src = s.get(GymDay, date)
    if src:
        dst = s.get(GymDay, to) or GymDay(date=to)
        dst.focus = list(src.focus)
        s.add(dst)
        if move:
            s.delete(src)
    for e in s.exec(select(Exercise).where(Exercise.date == date)).all():
        if move:
            e.date = to
            s.add(e)
        else:
            s.add(Exercise(**e.model_dump(exclude={"id", "date", "sets"}), date=to,
                           sets=[{**x, "done": False} for x in e.sets]))
    s.commit()
    return {"ok": True}


@app.post("/gym/exercises")
def create_exercise(data: ExerciseBase, s: Session = Depends(db)):
    return save(s, Exercise.model_validate(data))


@app.patch("/gym/exercises/{id}")
def update_exercise(id: int, data: ExerciseUpdate, s: Session = Depends(db)):
    return patch(s, get_or_404(s, Exercise, id), data)


@app.delete("/gym/exercises/{id}")
def delete_exercise(id: int, s: Session = Depends(db)):
    s.delete(get_or_404(s, Exercise, id))
    s.commit()
    return {"ok": True}


# ---- Bookmarks ----
def fetch_meta(url: str) -> dict:
    """Best-effort title/description/og:image scrape; never raises."""
    if not re.match(r"^https?://", url):
        url = "https://" + url
    meta = {"url": url, "title": urlparse(url).hostname.removeprefix("www.").split(".")[0].capitalize()}
    try:
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0 (bookmark preview)"})
        with urllib.request.urlopen(req, timeout=4) as r:
            page = r.read(300_000).decode(r.headers.get_content_charset() or "utf-8", "ignore")
        def tag(*names):
            for n in names:
                m = re.search(rf'<meta[^>]+(?:property|name)=["\']{n}["\'][^>]*content=["\']([^"\']*)', page, re.I) \
                    or re.search(rf'<meta[^>]+content=["\']([^"\']*)["\'][^>]*(?:property|name)=["\']{n}["\']', page, re.I)
                if m and m.group(1).strip():
                    return html.unescape(m.group(1).strip())
            return ""
        title = tag("og:site_name", "og:title") or (re.search(r"<title[^>]*>(.*?)</title>", page, re.I | re.S) or [None, ""])[1]
        if title.strip():
            meta["title"] = html.unescape(title.strip())[:60]
        meta["description"] = tag("og:description", "description", "twitter:description")[:160]
        if img := tag("og:image", "twitter:image"):
            meta["image"] = urljoin(url, img)
    except Exception as e:  # offline, blocked, bad TLS… keep the fallback title
        print(f"[bookmarks] preview fetch failed for {url}: {e}")
    return meta


@app.get("/bookmarks")
def list_bookmarks(s: Session = Depends(db)):
    return s.exec(select(Bookmark)).all()


@app.post("/bookmarks")
def create_bookmark(data: BookmarkBase, s: Session = Depends(db)):
    meta = fetch_meta(data.url)
    fields = data.model_dump()
    for k in ("url", "title", "description", "image"):
        if not fields.get(k) or k == "url":
            fields[k] = meta.get(k, fields.get(k, ""))
    return save(s, Bookmark(**fields))


@app.patch("/bookmarks/{id}")
def update_bookmark(id: int, data: BookmarkUpdate, s: Session = Depends(db)):
    return patch(s, get_or_404(s, Bookmark, id), data)


@app.delete("/bookmarks/{id}")
def delete_bookmark(id: int, s: Session = Depends(db)):
    s.delete(get_or_404(s, Bookmark, id))
    s.commit()
    return {"ok": True}


# ---- Settings (shared with the transcriber) ----
SETTING_DEFAULTS = {
    "transcriber.model": "small",
    "transcriber.language": "",      # "" = auto-detect
    "transcriber.chunk_sec": 30,
    "gym.weight_kg": 70,             # body weight for kcal estimates
}


@app.get("/settings")
def get_settings(s: Session = Depends(db)):
    stored = {r.key: r.value for r in s.exec(select(Setting)) if not r.key.startswith("_")}
    return {**SETTING_DEFAULTS, **stored}


@app.put("/settings")
def put_settings(data: dict, s: Session = Depends(db)):
    for k, v in data.items():
        if k.startswith("_"):
            continue
        row = s.get(Setting, k) or Setting(key=k)
        row.value = v
        s.add(row)
    s.commit()
    return get_settings(s)


# ---- Export ----
@app.get("/export")
def export_all(s: Session = Depends(db)):
    dump = lambda model: [r.model_dump(mode="json") for r in s.exec(select(model))]
    return {
        "exported_at": datetime.now().isoformat(timespec="seconds"),
        "tags": dump(Tag), "tasks": dump(Task), "timelogs": dump(TimeLog),
        "meetings": dump(Meeting), "bookmarks": dump(Bookmark), "settings": get_settings(s),
    }


# ---- AI: meeting minutes (Gemini) ----
GEMINI_URL = "https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
gemini_model = lambda: os.getenv("GEMINI_MODEL") or "gemini-flash-latest"

MINUTES_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "title": {"type": "STRING", "description": "Short meeting title (max 8 words)"},
        "summary": {"type": "STRING", "description": "3-5 sentence overview"},
        "attendees": {"type": "ARRAY", "items": {"type": "STRING"}},
        "key_points": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
            "topic": {"type": "STRING"}, "details": {"type": "ARRAY", "items": {"type": "STRING"}}},
            "required": ["topic", "details"]}},
        "decisions": {"type": "ARRAY", "items": {"type": "STRING"}},
        "action_items": {"type": "ARRAY", "items": {"type": "OBJECT", "properties": {
            "task": {"type": "STRING"}, "owner": {"type": "STRING"}, "due": {"type": "STRING"},
            "priority": {"type": "STRING", "enum": ["high", "medium", "low"]}},
            "required": ["task", "owner", "due", "priority"]}},
        "open_questions": {"type": "ARRAY", "items": {"type": "STRING"}},
    },
    "required": ["title", "summary", "attendees", "key_points", "decisions", "action_items", "open_questions"],
}

MINUTES_PROMPT = """You write concise, accurate minutes of meeting from an automatic transcript.
The transcript lines look like "[HH:MM:SS] Speaker: text". "You" is the person who recorded it;
"Speaker 1", "Speaker 2" and so on are remote participants told apart by voice, which can be wrong at times;
other names were filled in by the user. "Others" is a remote participant who could not be identified.
The transcript was produced by speech recognition and may contain misheard words; infer intent sensibly
but never invent facts, names, numbers or dates that are not supported by the transcript.
Use "" for unknown owner/due. Write in English even if the meeting mixed languages.
Keep it skimmable: short bullet-style strings, no filler.

Meeting: {title}
Date: {date}

Transcript:
{transcript}"""


def _gemini_call(body: dict, key: str) -> tuple[dict, str]:
    """POST to Gemini; retry overload/rate-limit errors with backoff, then try the fallback model."""
    import time
    models = list(dict.fromkeys([gemini_model(), os.getenv("GEMINI_FALLBACK_MODEL") or "gemini-flash-lite-latest"]))
    last = "unknown error"
    for model in models:
        for attempt in range(3):
            req = urllib.request.Request(GEMINI_URL.format(model=model), data=json.dumps(body).encode(),
                                         headers={"Content-Type": "application/json", "x-goog-api-key": key}, method="POST")
            try:
                with urllib.request.urlopen(req, timeout=90) as r:
                    return json.load(r), model
            except urllib.error.HTTPError as e:
                try:
                    msg = json.load(e).get("error", {}).get("message", "")
                except Exception:
                    msg = ""
                last = f"Gemini error {e.code}: {msg or e.reason}"
                if e.code not in (429, 500, 503, 504):
                    raise HTTPException(502, last[:300])   # bad key/request: retrying won't help
                print(f"[minutes] {model} attempt {attempt + 1}: {e.code}, retrying")
                time.sleep(2 * (attempt + 1))
            except (urllib.error.URLError, TimeoutError) as e:
                last = f"Could not reach Gemini: {getattr(e, 'reason', e)}"
                print(f"[minutes] {model} attempt {attempt + 1}: {last}")
                break  # network/timeout: don't hammer the same model, go to the fallback
    raise HTTPException(503, f"{last[:250]} (after retries and fallback model)")


@app.get("/ai/status")
def ai_status():
    return {"configured": bool(os.getenv("GEMINI_API_KEY")), "model": gemini_model()}


@app.post("/meetings/{id}/minutes")
def generate_minutes(id: int, s: Session = Depends(db)):
    m = get_or_404(s, Meeting, id)
    key = os.getenv("GEMINI_API_KEY")
    if not key:
        raise HTTPException(400, "GEMINI_API_KEY is not set in .env — add it and restart the backend")
    if m.status != "done":
        raise HTTPException(400, "Wait until the recording has finished")
    if len(m.transcript.strip()) < 20:
        raise HTTPException(400, "Transcript is empty or too short")

    body = {
        "contents": [{"role": "user", "parts": [{"text": MINUTES_PROMPT.format(
            title=m.title, date=m.start.strftime("%A %d %B %Y, %H:%M"), transcript=m.transcript[:400_000])}]}],
        "generationConfig": {"responseMimeType": "application/json", "responseSchema": MINUTES_SCHEMA, "temperature": 0.2},
    }
    data, used = _gemini_call(body, key)

    try:
        text = data["candidates"][0]["content"]["parts"][0]["text"]
        minutes = json.loads(text)
    except (KeyError, IndexError, ValueError):
        reason = (data.get("promptFeedback") or {}).get("blockReason") or (data.get("candidates") or [{}])[0].get("finishReason")
        raise HTTPException(502, f"Gemini returned no minutes ({reason or 'unexpected response'})")

    minutes["model"] = used
    m.minutes = json.dumps(minutes, ensure_ascii=False)
    m.minutes_at = datetime.now().isoformat(timespec="seconds")
    return save(s, m)
