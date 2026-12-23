from datetime import datetime as _dt

from pydantic import NaiveDatetime as datetime
from typing import Optional

from sqlalchemy import JSON, Column
from sqlmodel import Field, SQLModel


class Tag(SQLModel, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    name: str = Field(unique=True, index=True)
    color: str = "#8b5cf6"


class TagUpdate(SQLModel):
    name: Optional[str] = None
    color: Optional[str] = None


class Setting(SQLModel, table=True):
    """Key/value app settings shared by the web app and the transcriber."""
    key: str = Field(primary_key=True)
    value: Optional[dict | list | str | int | float | bool] = Field(default=None, sa_column=Column(JSON))


class TaskBase(SQLModel):
    title: str
    description: str = ""
    status: str = "pending"  # pending | in_progress | done
    tags: list[str] = Field(default_factory=list, sa_column=Column(JSON))


class Task(TaskBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)
    created_at: datetime = Field(default_factory=_dt.now)


class TaskUpdate(SQLModel):
    title: Optional[str] = None
    description: Optional[str] = None
    status: Optional[str] = None
    tags: Optional[list[str]] = None


class TimeLogBase(SQLModel):
    task_id: int = Field(foreign_key="task.id", index=True)
    start: datetime
    end: datetime
    note: str = ""


class TimeLog(TimeLogBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)


class TimeLogUpdate(SQLModel):
    task_id: Optional[int] = None
    start: Optional[datetime] = None
    end: Optional[datetime] = None
    note: Optional[str] = None


# Filled later by the transcriber app
class MeetingBase(SQLModel):
    title: str = "Meeting"
    start: datetime
    end: Optional[datetime] = None
    status: str = "live"  # live | processing | done
    source: str = "other"
    transcript: str = ""
    original_transcript: str = ""  # set on first manual edit; "" = never edited
    minutes: str = ""              # JSON text from Gemini (see main.generate_minutes); "" = none
    minutes_at: str = ""           # when minutes were generated (ISO)
    tags: list[str] = Field(default_factory=lambda: ["meeting"], sa_column=Column(JSON))
    task_id: Optional[int] = Field(default=None, foreign_key="task.id")


class Meeting(MeetingBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)


class MeetingUpdate(SQLModel):
    title: Optional[str] = None
    start: Optional[datetime] = None
    end: Optional[datetime] = None
    status: Optional[str] = None
    transcript: Optional[str] = None
    original_transcript: Optional[str] = None
    minutes: Optional[str] = None
    tags: Optional[list[str]] = None
    task_id: Optional[int] = None


class BookmarkBase(SQLModel):
    url: str
    title: str = ""
    description: str = ""
    image: str = ""
    color: str = "#3b82f6"
    x: float = 24
    y: float = 24


class Bookmark(BookmarkBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)


class BookmarkUpdate(SQLModel):
    url: Optional[str] = None
    title: Optional[str] = None
    description: Optional[str] = None
    image: Optional[str] = None
    color: Optional[str] = None
    x: Optional[float] = None
    y: Optional[float] = None


# ---- Gym ----
class GymDay(SQLModel, table=True):
    date: str = Field(primary_key=True)  # YYYY-MM-DD
    focus: list[str] = Field(default_factory=list, sa_column=Column(JSON))  # chest, triceps, rest...
    calories_burned: int = 0
    calories_in: int = 0
    duration_min: int = 0
    steps: int = 0
    note: str = ""


class GymDayUpdate(SQLModel):
    focus: Optional[list[str]] = None
    calories_burned: Optional[int] = None
    calories_in: Optional[int] = None
    duration_min: Optional[int] = None
    steps: Optional[int] = None
    note: Optional[str] = None


class ExerciseBase(SQLModel):
    date: str = Field(index=True)
    name: str
    muscle: str = ""
    sets: list[dict] = Field(default_factory=list, sa_column=Column(JSON))  # [{reps, weight, done}]
    order: int = 0
    note: str = ""
    x: float = 0  # position on the day flow board
    y: float = 0


class Exercise(ExerciseBase, table=True):
    id: Optional[int] = Field(default=None, primary_key=True)


class ExerciseUpdate(SQLModel):
    date: Optional[str] = None
    name: Optional[str] = None
    muscle: Optional[str] = None
    sets: Optional[list[dict]] = None
    order: Optional[int] = None
    note: Optional[str] = None
    x: Optional[float] = None
    y: Optional[float] = None
