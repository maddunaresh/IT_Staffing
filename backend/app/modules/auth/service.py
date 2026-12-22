"""Sign-in and password changes.

Rules:
- 5 wrong passwords in a row lock the account for 15 minutes.
- The emailed temporary password must be changed at first sign-in.
- A new password must pass the strong-password rule and differ from the old one.
- Changing the password signs out every other session (see core/security.py).
"""

from datetime import timedelta

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.passwords import DUMMY_HASH, password_hasher, password_problems
from app.core.permissions import onboardable_roles, permissions_for
from app.core.security import create_access_token, utc_now
from app.modules.auth.schemas import LoginResponse, UserProfile
from app.modules.users.models import User

MAX_FAILED_LOGINS = 5
LOCK_MINUTES = 15

INVALID_LOGIN = "Invalid email or password"


def locked(statement):
    """Lock the user row until commit, so two requests cannot update it at the same time.
    (SQLAlchemy's with_for_update() is ignored by SQL Server; this hint is not.)"""
    return statement.with_hint(User, "WITH (UPDLOCK, ROWLOCK)", "mssql")


def to_profile(user: User) -> UserProfile:
    roles = user.role_names
    permissions = permissions_for(roles)
    return UserProfile(
        user_id=user.user_id,
        full_name=user.full_name,
        email=user.email,
        roles=roles,
        permissions=sorted(permission.value for permission in permissions),
        onboard_roles=[role.value for role in onboardable_roles(permissions)],
        must_change_password=user.must_change_password,
    )


def session_for(user: User) -> LoginResponse:
    return LoginResponse(
        access_token=create_access_token(user.user_id, user.password_changed_at),
        user=to_profile(user),
    )


def login(db: Session, email: str, password: str) -> LoginResponse:
    user = db.scalars(
        locked(select(User).where(User.email == email.strip().lower()))
    ).one_or_none()

    # Always run the (slow) password check, even for unknown emails, so response
    # time does not reveal which emails have accounts.
    valid, new_hash = password_hasher.verify_and_update(
        password, user.password_hash if user else DUMMY_HASH
    )

    if user is None or not user.is_active:
        raise HTTPException(401, INVALID_LOGIN)

    now = utc_now()
    if user.locked_until and user.locked_until > now:
        minutes = max(1, int((user.locked_until - now).total_seconds() // 60) + 1)
        raise HTTPException(
            423,
            f"This account is locked after too many wrong passwords. Try again in {minutes} minute(s).",
        )

    if not valid:
        user.failed_login_count += 1
        if user.failed_login_count >= MAX_FAILED_LOGINS:
            user.failed_login_count = 0
            user.locked_until = now + timedelta(minutes=LOCK_MINUTES)
            db.commit()
            raise HTTPException(
                423,
                f"Too many wrong passwords. The account is locked for {LOCK_MINUTES} minutes.",
            )
        db.commit()
        raise HTTPException(401, INVALID_LOGIN)

    user.failed_login_count = 0
    user.locked_until = None
    user.last_login_at = now
    if new_hash:  # hashing settings got stronger since this password was saved
        user.password_hash = new_hash
    db.commit()

    return session_for(user)


def change_password(db: Session, user_id: int, current_password: str, new_password: str) -> LoginResponse:
    user = db.scalars(locked(select(User).where(User.user_id == user_id))).one()

    if not password_hasher.verify(current_password, user.password_hash):
        raise HTTPException(400, "Your current password is not correct.")

    if new_password == current_password:
        raise HTTPException(422, "The new password must be different from the current one.")

    problems = password_problems(
        new_password,
        email=user.email,
        names=tuple(n for n in (user.first_name, user.last_name) if n),
    )
    if problems:
        raise HTTPException(422, "The new password needs " + ", ".join(problems) + ".")

    now = utc_now()
    user.password_hash = password_hasher.hash(new_password)
    user.password_changed_at = now
    user.must_change_password = False
    user.updated_at = now
    db.commit()

    # A fresh token for this browser; all older tokens are now rejected.
    return session_for(user)