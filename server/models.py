"""成绩表：每局通关写一行，查询时再按玩家去重取最好成绩。"""

from datetime import datetime, timezone

from sqlalchemy import DateTime, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from db import Base


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Score(Base):
    __tablename__ = "scores"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    openid: Mapped[str] = mapped_column(String(128), index=True)
    nickname: Mapped[str] = mapped_column(String(64), default="")
    avatar: Mapped[str] = mapped_column(Text, default="")
    province: Mapped[str] = mapped_column(String(32), default="", index=True)
    city: Mapped[str] = mapped_column(String(32), default="", index=True)
    difficulty: Mapped[str] = mapped_column(String(16), index=True)
    mode: Mapped[str] = mapped_column(String(16), index=True)
    steps: Mapped[int] = mapped_column(Integer)
    time_ms: Mapped[int] = mapped_column(Integer)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=_utc_now, index=True)

    __table_args__ = (
        # 榜单主查询：同难度同模式下按地区筛，再按步数/耗时排序
        Index("ix_scores_board", "difficulty", "mode", "province", "city", "steps", "time_ms"),
    )
