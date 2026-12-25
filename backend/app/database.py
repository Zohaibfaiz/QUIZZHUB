import os

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import settings


class Base(DeclarativeBase):
    """Declarative base shared by all SQLAlchemy ORM models."""


def _normalize_database_url(url: str) -> str:
    """Ensure SQLAlchemy uses psycopg2 regardless of whether URL uses postgres:// or postgresql://."""
    if url.startswith("postgres://"):
        return url.replace("postgres://", "postgresql+psycopg2://", 1)
    if url.startswith("postgresql://"):
        return url.replace("postgresql://", "postgresql+psycopg2://", 1)
    return url


_db_url = _normalize_database_url(settings.DATABASE_URL)
_connect_args = {"connect_timeout": 15} if _db_url.startswith("postgresql") else {}

if os.getenv("VERCEL"):
    # Serverless lambdas should delegate pooling to Neon PgBouncer via NullPool
    engine = create_engine(
        _db_url,
        poolclass=NullPool,
        connect_args=_connect_args,
        echo=False,
    )
else:
    engine = create_engine(
        _db_url,
        pool_pre_ping=True,
        pool_recycle=300,
        pool_size=10,
        max_overflow=20,
        connect_args=_connect_args,
        echo=False,
    )

SessionLocal = sessionmaker(
    autocommit=False,
    autoflush=False,
    bind=engine,
)


def check_db_connection() -> tuple[bool, str]:
    """Verify PostgreSQL connectivity and return (is_connected, details)."""
    try:
        with engine.connect() as connection:
            version = connection.execute(text("SELECT version()")).scalar()
        return True, str(version)
    except Exception as exc:
        return False, str(exc)
