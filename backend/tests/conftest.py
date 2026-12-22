"""Test setup: an in-memory SQLite database instead of SQL Server.

Tests never touch your real database. Run from the backend folder:
    python -m pytest
"""

import datetime as dt
import os

# Settings must exist before the app is imported.
os.environ.setdefault("DB_SERVER", "test")
os.environ.setdefault("DB_NAME", "test")
os.environ.setdefault("JWT_SECRET", "t" * 64)
os.environ["EMAIL_CONSOLE_MODE"] = "false"

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.dialects.mssql import BIT, DATETIME2
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

compiles(DATETIME2, "sqlite")(lambda *a, **k: "DATETIME")
compiles(BIT, "sqlite")(lambda *a, **k: "BOOLEAN")

from app.core.passwords import password_hasher  # noqa: E402
from app.core.permissions import Role  # noqa: E402
from app.core.rate_limit import login_limiter  # noqa: E402
from app.db.base import Base  # noqa: E402
from app.db.session import get_db  # noqa: E402
from app.main import app  # noqa: E402
from app.modules.users.models import Role as RoleRow  # noqa: E402
from app.modules.users.models import User  # noqa: E402

PASSWORD = "Str0ng!Passw0rd#"


@pytest.fixture()
def db_engine():
    engine = create_engine("sqlite://", poolclass=StaticPool, connect_args={"check_same_thread": False})

    @event.listens_for(engine, "connect")
    def on_connect(conn, _):
        conn.execute("ATTACH DATABASE ':memory:' AS dbo")
        conn.create_function("sysutcdatetime", 0, lambda: dt.datetime.now(dt.timezone.utc).replace(tzinfo=None).isoformat(" "))

    Base.metadata.create_all(engine)
    yield engine
    engine.dispose()


@pytest.fixture()
def db(db_engine):
    Session = sessionmaker(bind=db_engine, expire_on_commit=False)
    with Session() as session:
        for index, role in enumerate(Role, start=1):
            session.add(RoleRow(role_id=index, role_name=role.value))
        session.commit()
        yield session


@pytest.fixture()
def client(db_engine, db):
    Session = sessionmaker(bind=db_engine, autoflush=False, expire_on_commit=False)

    def override():
        with Session() as session:
            yield session

    app.dependency_overrides[get_db] = override
    login_limiter.reset()
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture()
def make_user(db):
    def make(email: str, role: Role, *, must_change: bool = False, password: str = PASSWORD) -> User:
        role_row = db.query(RoleRow).filter_by(role_name=role.value).one()
        user = User(
            first_name=email.split("@")[0].title(), last_name="Test",
            full_name=f"{email.split('@')[0].title()} Test", email=email,
            password_hash=password_hasher.hash(password), is_active=True,
            must_change_password=must_change, failed_login_count=0, roles=[role_row],
        )
        db.add(user)
        db.commit()
        return user

    return make


def sign_in(client, email: str, password: str = PASSWORD) -> dict:
    response = client.post("/auth/login", json={"email": email, "password": password})
    assert response.status_code == 200, response.text
    return response.json()


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}