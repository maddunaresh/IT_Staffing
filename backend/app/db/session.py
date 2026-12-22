"""Database connection.

- `engine`: the single connection pool for the whole app.
- `get_db`: FastAPI dependency that gives each request its own Session
  and always closes it afterwards.

Usage in a router:
    from app.db.session import DbSession

    @router.get("/things")
    def list_things(db: DbSession): ...
"""

from collections.abc import Iterator
from typing import Annotated

from fastapi import Depends
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings

engine = create_engine(
    settings.database_url,
    pool_pre_ping=True,  # reconnect automatically if SQL Server dropped the connection
    pool_size=10,
    max_overflow=20,
)

SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Iterator[Session]:
    with SessionLocal() as db:
        yield db


DbSession = Annotated[Session, Depends(get_db)]