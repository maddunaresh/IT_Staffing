import logging
import secrets
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, EmailStr, Field
from sqlalchemy import column, select, table, text
from sqlalchemy.exc import IntegrityError

from app.core.email import EmailNotSentError, send_new_user_email
from app.db.session import engine
from app.modules.auth.dependencies import get_current_user
from app.modules.auth.schemas import UserProfile
from app.modules.auth.service import password_hasher

logger = logging.getLogger("uvicorn.error")

router = APIRouter(prefix="/admin", tags=["Admin Users"])


class CreateUserRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    first_name: str = Field(min_length=1, max_length=75)
    last_name: str = Field(min_length=1, max_length=75)
    phone_number: str = Field(pattern=r"^\+?[0-9 ()\-]{7,20}$")
    email: EmailStr = Field(max_length=254)
    role: Literal["Manager", "Recruiter", "Bench Sales Marketer"]


def generate_temporary_password(length: int = 14) -> str:
    """Random password with upper, lower, digit and symbol; no look-alike characters."""
    upper = "ABCDEFGHJKLMNPQRSTUVWXYZ"
    lower = "abcdefghijkmnopqrstuvwxyz"
    digits = "23456789"
    symbols = "@#$%&*!?"
    alphabet = upper + lower + digits + symbols

    while True:
        password = "".join(secrets.choice(alphabet) for _ in range(length))
        if (
            any(c in upper for c in password)
            and any(c in lower for c in password)
            and any(c in digits for c in password)
            and any(c in symbols for c in password)
        ):
            return password


class UserListItem(BaseModel):
    user_id: int
    first_name: str | None
    last_name: str | None
    full_name: str
    phone_number: str | None
    email: str
    is_active: bool
    roles: list[str]


class StaffListItem(BaseModel):
    full_name: str
    login_id: int
    email: EmailStr


# Query definitions for the existing SQL Server tables.
users_table = table(
    "Users",
    column("user_id"),
    column("full_name"),
    column("email"),
    column("is_active"),
    schema="dbo",
)

user_roles_table = table(
    "UserRoles",
    column("user_id"),
    column("role_id"),
    schema="dbo",
)

roles_table = table(
    "Roles",
    column("role_id"),
    column("role_name"),
    schema="dbo",
)


def require_super_admin(
    current_user: UserProfile = Depends(get_current_user),
) -> None:
    if "Super Admin" not in current_user.roles:
        raise HTTPException(
            status_code=403,
            detail="Super Admin access required",
        )


@router.post(
    "/users",
    response_model=UserProfile,
    status_code=201,
    dependencies=[Depends(require_super_admin)],
)
def create_user(request: CreateUserRequest) -> UserProfile:
    first_name = request.first_name
    last_name = request.last_name
    full_name = f"{first_name} {last_name}"
    email = request.email.lower()

    # The admin no longer types a password: we generate one and email it.
    temporary_password = generate_temporary_password()
    password_hash = password_hasher.hash(temporary_password)

    try:
        # engine.begin() commits only if everything inside succeeds.
        # If the email cannot be sent, the new user is rolled back.
        with engine.begin() as connection:
            role_id = connection.execute(
                text("SELECT role_id FROM dbo.Roles WHERE role_name = :role"),
                {"role": request.role},
            ).scalar_one_or_none()

            if role_id is None:
                raise HTTPException(
                    status_code=409,
                    detail="This role has not been configured in SQL Server",
                )

            user_id = connection.execute(
                text("""
                    INSERT INTO dbo.Users
                        (first_name, last_name, full_name, phone_number, email, password_hash)
                    OUTPUT INSERTED.user_id
                    VALUES
                        (:first_name, :last_name, :full_name, :phone_number, :email, :password_hash)
                """),
                {
                    "first_name": first_name,
                    "last_name": last_name,
                    "full_name": full_name,
                    "phone_number": request.phone_number,
                    "email": email,
                    "password_hash": password_hash,
                },
            ).scalar_one()

            connection.execute(
                text("""
                    INSERT INTO dbo.UserRoles (user_id, role_id)
                    VALUES (:user_id, :role_id)
                """),
                {"user_id": user_id, "role_id": role_id},
            )

            send_new_user_email(
                to_address=email,
                first_name=first_name,
                role_label=request.role,
                temporary_password=temporary_password,
            )
    except IntegrityError as exc:
        raise HTTPException(
            status_code=409,
            detail="Account could not be created. Check whether the email is already in use.",
        ) from exc
    except EmailNotSentError as exc:
        logger.error("Create user: %s", exc)
        raise HTTPException(
            status_code=502,
            detail=(
                "The login email could not be sent, so the account was not created. "
                "Check the email settings in backend/.env and try again."
            ),
        ) from exc

    return UserProfile(
        user_id=user_id,
        full_name=full_name,
        email=email,
        roles=[request.role],
    )


@router.get(
    "/users",
    response_model=list[UserListItem],
    dependencies=[Depends(require_super_admin)],
)
def get_users() -> list[UserListItem]:
    """All users with their roles, for the Super Admin Users tab."""
    with engine.connect() as connection:
        rows = connection.execute(
            text("""
                SELECT u.user_id, u.first_name, u.last_name, u.full_name,
                       u.phone_number, u.email, u.is_active, r.role_name
                FROM dbo.Users AS u
                LEFT JOIN dbo.UserRoles AS ur ON ur.user_id = u.user_id
                LEFT JOIN dbo.Roles AS r ON r.role_id = ur.role_id
                ORDER BY u.full_name, u.user_id
            """)
        ).mappings()

        users: dict[int, UserListItem] = {}
        for row in rows:
            user = users.get(row["user_id"])
            if user is None:
                user = UserListItem(
                    user_id=row["user_id"],
                    first_name=row["first_name"],
                    last_name=row["last_name"],
                    full_name=row["full_name"],
                    phone_number=row["phone_number"],
                    email=row["email"],
                    is_active=bool(row["is_active"]),
                    roles=[],
                )
                users[row["user_id"]] = user
            if row["role_name"]:
                user.roles.append(row["role_name"])

    return list(users.values())


def list_staff_by_role(role_name: str) -> list[StaffListItem]:
    staff_with_roles = users_table.join(
        user_roles_table,
        users_table.c.user_id == user_roles_table.c.user_id,
    ).join(
        roles_table,
        user_roles_table.c.role_id == roles_table.c.role_id,
    )

    statement = (
        select(
            users_table.c.full_name,
            users_table.c.user_id.label("login_id"),
            users_table.c.email,
        )
        .select_from(staff_with_roles)
        .where(roles_table.c.role_name == role_name)
        .where(users_table.c.is_active == 1)
        .order_by(users_table.c.full_name, users_table.c.email)
    )

    with engine.connect() as connection:
        rows = connection.execute(statement).mappings()
        return [StaffListItem(**row) for row in rows]


@router.get(
    "/recruiters",
    response_model=list[StaffListItem],
    dependencies=[Depends(require_super_admin)],
)
def get_recruiters() -> list[StaffListItem]:
    return list_staff_by_role("Recruiter")


@router.get(
    "/marketers",
    response_model=list[StaffListItem],
    dependencies=[Depends(require_super_admin)],
)
def get_marketers() -> list[StaffListItem]:
    return list_staff_by_role("Bench Sales Marketer")