"""Request/response contracts (mirrors frontend/src/net/api.ts)."""

from typing import Literal

from pydantic import BaseModel, Field, field_validator

Mode = Literal["story", "daily", "speedrun", "endless", "quick"]
Result = Literal["cleared", "breach", "endless"]
BlockColor = Literal["clean", "caught", "escaped", "breach", "empty"]

NAME_PATTERN = r"^[a-z0-9_]{3,16}$"


class StartRunIn(BaseModel):
    mode: Mode
    player_id: str = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9_-]+$")
    name: str = Field(default="night_mod", max_length=32)
    client_version: str = Field(default="0", max_length=24)

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        v = v.strip().lower().replace(" ", "_")
        import re

        return v if re.fullmatch(NAME_PATTERN, v) else "night_mod"


class RunTicket(BaseModel):
    run_id: str
    seed: int
    token: str
    daily: int | None


class ReportIn(BaseModel):
    mode: Mode
    result: Result
    seconds: float = Field(ge=0, le=86_400)
    cleared: int = Field(ge=0, le=100_000_000)
    caught: int = Field(ge=0, le=1_000_000)
    escaped: int = Field(ge=0, le=1_000_000)
    accuracy: float = Field(ge=0, le=1)
    decisions: int = Field(ge=0, le=10_000_000)
    mistakes: int = Field(ge=0, le=10_000_000)
    peak_rate: float = Field(ge=0, le=1_000_000)
    ending: Literal[1, 2, 3] | None = None
    restores: int = Field(ge=0, le=1000)
    blocks: list[BlockColor] = Field(min_length=10, max_length=10)
    best_streak: int = Field(ge=0, le=10_000_000)
    splits: list[float] = Field(default_factory=list, max_length=8)


class FinishIn(BaseModel):
    token: str = Field(max_length=128)
    player_id: str = Field(min_length=8, max_length=64)
    name: str = Field(default="night_mod", max_length=32)
    report: ReportIn

    @field_validator("name")
    @classmethod
    def clean_name(cls, v: str) -> str:
        return StartRunIn.clean_name(v)


class FinishOut(BaseModel):
    accepted: bool
    rank: int | None
    total: int
    percentile: float | None
    share_id: str | None
    flags: list[str]


class LeaderboardEntry(BaseModel):
    rank: int
    name: str
    score: float
    player: str


class Leaderboard(BaseModel):
    board: str
    total: int
    entries: list[LeaderboardEntry]
    me: LeaderboardEntry | None


class LiveStats(BaseModel):
    moderated: int
    online: int


class TelemetryEvent(BaseModel):
    name: str = Field(max_length=40, pattern=r"^[a-z0-9_]+$")
    ts: float | None = None
    props: dict[str, str | int | float | bool | None] | None = Field(default=None, max_length=16)


class TelemetryIn(BaseModel):
    session_id: str = Field(max_length=64)
    player_id: str | None = Field(default=None, max_length=64)
    events: list[TelemetryEvent] = Field(max_length=200)
