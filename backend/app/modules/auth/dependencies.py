"""Who is calling, and are they allowed?

- get_current_user: any signed-in user who has already set their own password.
- get_user_allowing_password_change: also lets in users who still have the
  emailed temporary password (only for /auth/me and /auth/change-password).
- require_permission(...): the user must have at least one of these permissions.
"""

from typing import Annotated

import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.core.permissions import Permission
from app.core.security import decode_access_token, password_version
from app.db.session import DbSession
from app.modules.auth.schemas import UserProfile
from app.modules.auth.service import to_profile
from app.modules.users.models import User

bearer = HTTPBearer(auto_error=False)

PASSWORD_CHANGE_REQUIRED = "Please change your temporary password to continue."


def get_user_allowing_password_change(
    db: DbSession,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer),
) -> UserProfile:
    unauthorized = HTTPException(
        status_code=401,
        detail="Missing or invalid access token",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None:
        raise unauthorized

    try:
        token = decode_access_token(credentials.credentials)
    except (jwt.InvalidTokenError, ValueError):
        raise unauthorized from None

    user = db.get(User, token.user_id)
    if (
        user is None
        or not user.is_active
        # Password changed after this token was issued -> signed out.
        or token.password_version != password_version(user.password_changed_at)
    ):
        raise unauthorized

    return to_profile(user)


def get_current_user(
    user: UserProfile = Depends(get_user_allowing_password_change),
) -> UserProfile:
    if user.must_change_password:
        raise HTTPException(status_code=403, detail=PASSWORD_CHANGE_REQUIRED)
    return user


def require_permission(*needed: Permission):
    """Dependency: the user needs at least ONE of the given permissions."""

    def check(user: UserProfile = Depends(get_current_user)) -> UserProfile:
        if not set(needed).intersection(user.permissions):
            raise HTTPException(status_code=403, detail="You do not have permission for this action")
        return user

    return check


CurrentUser = Annotated[UserProfile, Depends(get_current_user)]