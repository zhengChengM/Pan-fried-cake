"""接口出入参模型。"""

from typing import Literal, Optional

from pydantic import BaseModel, Field

Difficulty = Literal["easy", "normal", "hard", "expert"]
Mode = Literal["classic", "limited"]
Metric = Literal["steps", "time"]
Scope = Literal["national", "province", "city"]


class LoginIn(BaseModel):
    code: str = Field(min_length=1, max_length=256)


class LoginOut(BaseModel):
    openid: str


class GeoIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class GeoOut(BaseModel):
    province: str
    city: str


class ScoreIn(BaseModel):
    openid: str = Field(min_length=1, max_length=128)
    nickname: str = Field(default="", max_length=64)
    avatar: str = ""
    province: str = Field(default="", max_length=32)
    city: str = Field(default="", max_length=32)
    difficulty: Difficulty
    mode: Mode
    steps: int = Field(ge=1, le=999)
    time_ms: int = Field(ge=1, le=24 * 3600 * 1000)


class ScoreRow(BaseModel):
    rank: int
    openid: str
    nickname: str
    avatar: str
    province: str
    city: str
    steps: int
    time_ms: int


class BoardOut(BaseModel):
    entries: list[ScoreRow]
    total: int
    me: Optional[ScoreRow] = None
