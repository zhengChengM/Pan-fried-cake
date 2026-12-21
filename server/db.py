"""
数据库连接：默认 SQLite（本地开发 / 小规模上线直接可用），
生产环境把 DATABASE_URL 换成 MySQL 即可，例如：
    mysql+pymysql://user:password@host:3306/pancake?charset=utf8mb4
"""

import os

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

DATABASE_URL = os.getenv("DATABASE_URL", "sqlite:///./pancake.db")

# SQLite 允许多线程共享连接；MySQL 不需要这个参数
_connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(DATABASE_URL, pool_pre_ping=True, connect_args=_connect_args, future=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    pass
