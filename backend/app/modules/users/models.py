"""Employees (users), roles, and which role each user has.

These map the existing tables dbo.Users, dbo.Roles and dbo.UserRoles.
Columns are added to the database by Alembic migrations, never by hand.
"""

from datetime import datetime

from sqlalchemy import Boolean, Column, ForeignKey, Integer, Table, Unicode, func
from sqlalchemy.dialects.mssql import DATETIME2
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db.base import Base

user_roles = Table(
    "UserRoles",
    Base.metadata,
    Column("user_id", ForeignKey("dbo.Users.user_id"), primary_key=True),
    Column("role_id", ForeignKey("dbo.Roles.role_id"), primary_key=True),
)


class Role(Base):
    __tablename__ = "Roles"

    role_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    role_name: Mapped[str] = mapped_column(Unicode(50), unique=True)


class User(Base):
    __tablename__ = "Users"

    user_id: Mapped[int] = mapped_column(Integer, primary_key=True)
    first_name: Mapped[str | None] = mapped_column(Unicode(75))
    last_name: Mapped[str | None] = mapped_column(Unicode(75))
    full_name: Mapped[str] = mapped_column(Unicode(150))
    phone_number: Mapped[str | None] = mapped_column(Unicode(30))
    email: Mapped[str] = mapped_column(Unicode(254), unique=True)
    password_hash: Mapped[str] = mapped_column(Unicode(255))
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)

    # ---- Security (added by migration 0002) ----
    # True for every new employee: the emailed password must be changed at first login.
    must_change_password: Mapped[bool] = mapped_column(Boolean, default=False)
    # Tokens issued before this moment are rejected (logs out other sessions).
    password_changed_at: Mapped[datetime | None] = mapped_column(DATETIME2)
    # Wrong-password counter and temporary lock.
    failed_login_count: Mapped[int] = mapped_column(Integer, default=0)
    locked_until: Mapped[datetime | None] = mapped_column(DATETIME2)
    last_login_at: Mapped[datetime | None] = mapped_column(DATETIME2)

    # ---- Audit ----
    created_at: Mapped[datetime] = mapped_column(DATETIME2, server_default=func.sysutcdatetime())
    created_by: Mapped[int | None] = mapped_column(ForeignKey("dbo.Users.user_id"))
    updated_at: Mapped[datetime | None] = mapped_column(DATETIME2)

    roles: Mapped[list[Role]] = relationship(secondary=user_roles, lazy="selectin")

    @property
    def role_names(self) -> list[str]:
        return sorted(role.role_name for role in self.roles)