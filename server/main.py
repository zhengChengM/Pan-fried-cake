"""
《煎饼排序》排行榜服务（FastAPI + SQLAlchemy）

榜单规则：
- 同一玩家（openid）在同一难度 + 同一模式下只取一条成绩参与排名，避免刷榜；
- metric=steps 时按「步数升序 → 耗时升序」排；
- metric=time 时按「耗时升序 → 步数升序」排；
- scope=national 全国榜；province 省榜（需要 province 参数）；city 市榜（需要 city 参数）。

环境变量：
- DATABASE_URL   默认 sqlite:///./pancake.db；生产可换 mysql+pymysql://user:pass@host:3306/db?charset=utf8mb4
- AMAP_KEY       高德 Web 服务 key，用于经纬度逆地理；未配置时 /api/v1/geo/resolve 返回 503，客户端降级为手选省份
- DOUYIN_APPID   抖音小游戏 AppID，默认已填本项目的 AppID；未配置 Secret 时 /api/v1/login 返回 503，客户端使用本地匿名 ID
- DOUYIN_SECRET  抖音小游戏 Secret（务必通过环境变量注入，不要写进仓库）

启动：uvicorn main:app --host 0.0.0.0 --port 8000
"""

import os
from contextlib import asynccontextmanager
from typing import Optional

import httpx
from fastapi import Depends, FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, aliased

from db import Base, SessionLocal, engine
from models import Score
from schemas import BoardOut, Difficulty, GeoIn, GeoOut, LoginIn, LoginOut, Metric, Mode, ScoreIn, ScoreRow, Scope


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(engine)
    yield


app = FastAPI(title="Pancake Sort Leaderboard", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in os.getenv("ALLOW_ORIGINS", "*").split(",") if o.strip()],
    allow_methods=["*"],
    allow_headers=["*"],
)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def _as_text(value) -> str:
    """高德接口个别字段可能返回空数组，统一转成字符串。"""
    if isinstance(value, str):
        return value
    if isinstance(value, list) and value and isinstance(value[0], str):
        return value[0]
    return ""


@app.get("/health")
def health():
    return {"status": "ok", "database": "sqlite" if str(engine.url).startswith("sqlite") else "mysql"}


@app.get("/v1/ping")
def ping():
    """抖音云通过该接口判断服务存活，必须返回 200。"""
    return {"status": "ok"}


@app.post("/api/v1/login", response_model=LoginOut)
async def login(body: LoginIn):
    """抖音 code2session 换 openid；未配置 AppID/Secret 时让客户端使用本地匿名 ID。"""
    appid = os.getenv("DOUYIN_APPID", "tt3b984d25a5ef554602")
    secret = os.getenv("DOUYIN_SECRET", "")
    if not appid or not secret:
        raise HTTPException(status_code=503, detail="未配置 DOUYIN_APPID / DOUYIN_SECRET")

    try:
        async with httpx.AsyncClient(timeout=5) as client:
            resp = await client.post(
                "https://developer.toutiao.com/api/apps/v2/jscode2session",
                json={"appid": appid, "secret": secret, "code": body.code},
            )
        data = resp.json()
    except Exception as exc:  # 网络异常
        raise HTTPException(status_code=502, detail=f"code2session 请求失败: {exc}") from exc

    openid = (data.get("data") or {}).get("openid")
    if not openid:
        raise HTTPException(status_code=401, detail=f"code2session 失败: {data.get('err_tips') or data}")
    return LoginOut(openid=openid)


@app.post("/api/v1/geo/resolve", response_model=GeoOut)
async def geo_resolve(body: GeoIn):
    """经纬度逆地理 → 省 / 市。高德 key 缺失时返回 503，客户端降级手选省份。"""
    key = os.getenv("AMAP_KEY", "")
    if not key:
        raise HTTPException(status_code=503, detail="未配置 AMAP_KEY")

    params = {
        "key": key,
        "location": f"{body.longitude:.6f},{body.latitude:.6f}",
        "output": "JSON",
    }
    try:
        async with httpx.AsyncClient(timeout=5) as client:
            resp = await client.get("https://restapi.amap.com/v3/geocode/regeo", params=params)
        data = resp.json()
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"高德请求失败: {exc}") from exc

    if str(data.get("status")) != "1":
        raise HTTPException(status_code=502, detail=f"高德返回错误: {data.get('info')}")

    comp = (data.get("regeocode") or {}).get("addressComponent") or {}
    province = _as_text(comp.get("province"))
    city = _as_text(comp.get("city"))
    if not city:
        # 直辖市 city 字段为空，直接用省名
        city = province
    return GeoOut(province=province, city=city)


@app.post("/api/v1/scores")
def submit_score(body: ScoreIn, db: Session = Depends(get_db)):
    """上报一局通关成绩。每局都落库，榜单查询时按玩家取最好的一条。"""
    row = Score(
        openid=body.openid,
        nickname=body.nickname.strip(),
        avatar=body.avatar,
        province=body.province,
        city=body.city,
        difficulty=body.difficulty,
        mode=body.mode,
        steps=body.steps,
        time_ms=body.time_ms,
    )
    db.add(row)
    db.commit()
    return {"ok": True, "id": row.id}


def _region_filters(scope: str, province: str, city: str) -> list:
    if scope == "province":
        if not province:
            raise HTTPException(status_code=400, detail="省榜需要 province 参数")
        return [Score.province == province]
    if scope == "city":
        if not city:
            raise HTTPException(status_code=400, detail="市榜需要 city 参数")
        filters = [Score.city == city]
        if province:
            filters.append(Score.province == province)
        return filters
    return []


def _best_per_player(metric: str, province: str = "", city: str = ""):
    """
    「该玩家在该榜单范围内最好的一条」筛选条件：
    用 NOT EXISTS 排除被同玩家另一条更优成绩压住的记录。
    """
    peer = aliased(Score)
    same = [peer.openid == Score.openid, peer.difficulty == Score.difficulty, peer.mode == Score.mode]
    if province:
        same.append(peer.province == Score.province)
    if city:
        same.append(peer.city == Score.city)

    if metric == "time":
        better = or_(
            peer.time_ms < Score.time_ms,
            and_(peer.time_ms == Score.time_ms, peer.steps < Score.steps),
            # 步数与用时完全相同时只保留最早的一条，避免同一玩家重复占榜
            and_(peer.time_ms == Score.time_ms, peer.steps == Score.steps, peer.id < Score.id),
        )
    else:
        better = or_(
            peer.steps < Score.steps,
            and_(peer.steps == Score.steps, peer.time_ms < Score.time_ms),
            and_(peer.steps == Score.steps, peer.time_ms == Score.time_ms, peer.id < Score.id),
        )
    return ~select(peer.id).where(and_(*same, better)).exists()


def _order_by(metric: str):
    if metric == "time":
        return (Score.time_ms.asc(), Score.steps.asc(), Score.id.asc())
    return (Score.steps.asc(), Score.time_ms.asc(), Score.id.asc())


def _to_row(rank: int, row: Score) -> ScoreRow:
    return ScoreRow(
        rank=rank,
        openid=row.openid,
        nickname=row.nickname,
        avatar=row.avatar,
        province=row.province,
        city=row.city,
        steps=row.steps,
        time_ms=row.time_ms,
    )


def _my_row(db: Session, openid: str, filters: list, dedupe, metric: str) -> Optional[ScoreRow]:
    mine = db.execute(
        select(Score).where(*filters, dedupe, Score.openid == openid).order_by(*_order_by(metric)).limit(1)
    ).scalars().first()
    if not mine:
        return None

    if metric == "time":
        better = or_(Score.time_ms < mine.time_ms, and_(Score.time_ms == mine.time_ms, Score.steps < mine.steps))
    else:
        better = or_(Score.steps < mine.steps, and_(Score.steps == mine.steps, Score.time_ms < mine.time_ms))

    ahead = db.scalar(
        select(func.count(Score.id)).where(*filters, dedupe, better, Score.openid != openid)
    ) or 0
    return _to_row(int(ahead) + 1, mine)


@app.get("/api/v1/leaderboard", response_model=BoardOut)
def leaderboard(
    db: Session = Depends(get_db),
    scope: Scope = "national",
    metric: Metric = "steps",
    difficulty: Difficulty = "easy",
    mode: Mode = "classic",
    province: str = "",
    city: str = "",
    limit: int = Query(default=10, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    openid: str = "",
):
    filters = [Score.difficulty == difficulty, Score.mode == mode]
    filters += _region_filters(scope, province, city)

    peer_province = province if scope in ("province", "city") else ""
    peer_city = city if scope == "city" else ""
    dedupe = _best_per_player(metric, peer_province, peer_city)

    rows = db.execute(
        select(Score).where(*filters, dedupe).order_by(*_order_by(metric)).offset(offset).limit(limit)
    ).scalars().all()
    total = db.scalar(select(func.count(Score.id)).where(*filters, dedupe)) or 0

    entries = [_to_row(offset + i + 1, row) for i, row in enumerate(rows)]
    me = _my_row(db, openid, filters, dedupe, metric) if openid else None
    return BoardOut(entries=entries, total=int(total), me=me)


@app.get("/api/v1/rank/me", response_model=Optional[ScoreRow])
def rank_me(
    db: Session = Depends(get_db),
    openid: str = Query(min_length=1),
    scope: Scope = "national",
    metric: Metric = "steps",
    difficulty: Difficulty = "easy",
    mode: Mode = "classic",
    province: str = "",
    city: str = "",
):
    filters = [Score.difficulty == difficulty, Score.mode == mode]
    filters += _region_filters(scope, province, city)
    peer_province = province if scope in ("province", "city") else ""
    peer_city = city if scope == "city" else ""
    dedupe = _best_per_player(metric, peer_province, peer_city)
    return _my_row(db, openid, filters, dedupe, metric)
