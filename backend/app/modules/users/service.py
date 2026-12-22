"""Employees: onboarding and listing.

Onboarding rules (from core/permissions.py):
- Super Admin can onboard Managers, Recruiters and Marketers.
- Manager can onboard Recruiters and Marketers, not Managers.
The new employee gets a random temporary password by email and must change it
at first sign-in.
"""

import logging

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased

from app.core.email import EmailNotSentError, send_new_user_email
from app.core.passwords import generate_temporary_password, password_hasher
from app.core.permissions import Role, onboardable_roles
from app.core.security import utc_now
from app.modules.auth.schemas import UserProfile
from app.modules.users.models import Role as RoleRow
from app.modules.users.models import User, user_roles
from app.modules.users.schemas import EmployeeOut, OnboardEmployeeRequest, StaffListItem

logger = logging.getLogger("uvicorn.error")

ROLE_LABELS = {Role.MARKETER: "Bench Sales Marketer"}


def onboard_employee(db: Session, actor: UserProfile, data: OnboardEmployeeRequest) -> EmployeeOut:
    allowed = {role.value for role in onboardable_roles(set(actor.permissions))}
    if data.role.value not in allowed:
        raise HTTPException(403, f"You are not allowed to onboard a {data.role.value}.")

    role = db.scalars(select(RoleRow).where(RoleRow.role_name == data.role.value)).one_or_none()
    if role is None:
        raise HTTPException(409, f"The role '{data.role.value}' is missing in dbo.Roles.")

    email = data.email.lower()
    if db.scalars(select(User.user_id).where(func.lower(User.email) == email)).first():
        raise HTTPException(409, "An employee with this email already exists.")

    temporary_password = generate_temporary_password()
    now = utc_now()
    user = User(
        first_name=data.first_name,
        last_name=data.last_name,
        full_name=f"{data.first_name} {data.last_name}",
        phone_number=data.phone_number,
        email=email,
        password_hash=password_hasher.hash(temporary_password),
        is_active=True,
        must_change_password=True,
        failed_login_count=0,
        created_at=now,
        created_by=actor.user_id,
        roles=[role],
    )

    try:
        db.add(user)
        db.flush()  # get user_id; nothing is saved until commit
        # Send the email BEFORE committing: if it fails, the employee is not created
        # and the admin can simply try again.
        send_new_user_email(
            to_address=email,
            first_name=data.first_name,
            role_label=ROLE_LABELS.get(data.role, data.role.value),
            temporary_password=temporary_password,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(409, "An employee with this email already exists.") from exc
    except EmailNotSentError as exc:
        db.rollback()
        logger.error("Onboard employee: %s", exc)
        raise HTTPException(
            502,
            "The login email could not be sent, so the employee was not created. "
            "Check the email settings in backend/.env and try again.",
        ) from exc

    return get_employee(db, user.user_id)


def _employee_query():
    creator = aliased(User)
    return (
        select(User, creator.full_name.label("created_by_name"))
        .outerjoin(creator, creator.user_id == User.created_by)
    )


def _to_out(user: User, created_by_name: str | None) -> EmployeeOut:
    return EmployeeOut(
        user_id=user.user_id,
        first_name=user.first_name,
        last_name=user.last_name,
        full_name=user.full_name,
        phone_number=user.phone_number,
        email=user.email,
        is_active=user.is_active,
        roles=user.role_names,
        must_change_password=user.must_change_password,
        created_at=user.created_at,
        created_by=created_by_name,
        last_login_at=user.last_login_at,
    )


def get_employee(db: Session, user_id: int) -> EmployeeOut:
    row = db.execute(_employee_query().where(User.user_id == user_id)).one()
    return _to_out(row[0], row[1])


def list_employees(db: Session) -> list[EmployeeOut]:
    rows = db.execute(_employee_query().order_by(User.full_name, User.user_id))
    return [_to_out(user, created_by_name) for user, created_by_name in rows]


def list_active_by_role(db: Session, role: Role) -> list[StaffListItem]:
    statement = (
        select(User.full_name, User.user_id, User.email)
        .join(user_roles, user_roles.c.user_id == User.user_id)
        .join(RoleRow, RoleRow.role_id == user_roles.c.role_id)
        .where(RoleRow.role_name == role.value, User.is_active.is_(True))
        .order_by(User.full_name, User.email)
    )
    return [StaffListItem(full_name=n, login_id=i, email=e) for n, i, e in db.execute(statement)]