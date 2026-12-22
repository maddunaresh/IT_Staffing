"""Login tokens (JWT).

Each token carries the user's "password version" (`pwv`): the time their password
was last changed. When the password changes, every older token stops working,
so changing your password signs out all other browsers.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

import jwt

from app.core.config import settings

ALGORITHM = "HS256"
ISSUER = "it-staffing-api"


@dataclass(frozen=True)
class TokenData:
    user_id: int
    password_version: int


def password_version(password_changed_at: datetime | None) -> int:
    """Whole seconds of the last password change (0 if never changed)."""
    if password_changed_at is None:
        return 0
    return int(password_changed_at.replace(tzinfo=timezone.utc).timestamp())


def create_access_token(user_id: int, password_changed_at: datetime | None) -> str:
    now = datetime.now(timezone.utc)
    return jwt.encode(
        {
            "sub": str(user_id),
            "pwv": password_version(password_changed_at),
            "iss": ISSUER,
            "iat": now,
            "exp": now + timedelta(minutes=settings.access_token_minutes),
        },
        settings.jwt_secret,
        algorithm=ALGORITHM,
    )


def decode_access_token(token: str) -> TokenData:
    """Raises jwt.InvalidTokenError (or ValueError) if the token is bad or expired."""
    claims = jwt.decode(
        token,
        settings.jwt_secret,
        algorithms=[ALGORITHM],
        issuer=ISSUER,
        options={"require": ["sub", "pwv", "iss", "iat", "exp"]},
    )
    return TokenData(user_id=int(claims["sub"]), password_version=int(claims["pwv"]))


def utc_now() -> datetime:
    """Current UTC time without timezone, the way SQL Server DATETIME2 stores it."""
    return datetime.now(timezone.utc).replace(tzinfo=None)