"""Create the first Super Admin account.

Run from the backend folder:
    python -m scripts.create_admin
"""

from getpass import getpass

from email_validator import EmailNotValidError, validate_email
from sqlalchemy import func, select

from app.core.passwords import password_hasher, password_problems
from app.core.permissions import Role
from app.core.security import utc_now
from app.db.session import SessionLocal
from app.modules.users.models import Role as RoleRow
from app.modules.users.models import User


def main() -> None:
    try:
        email = validate_email(input("Admin email: ").strip(), check_deliverability=False).normalized.lower()
    except EmailNotValidError as exc:
        raise SystemExit(str(exc)) from exc

    first_name = input("First name: ").strip() or "System"
    last_name = input("Last name: ").strip() or "Administrator"

    password = getpass("Password: ")
    problems = password_problems(password, email=email, names=(first_name, last_name))
    if problems:
        raise SystemExit("The password needs " + ", ".join(problems) + ".")
    if password != getpass("Confirm password: "):
        raise SystemExit("Passwords do not match.")

    with SessionLocal() as db:
        role = db.scalars(select(RoleRow).where(RoleRow.role_name == Role.SUPER_ADMIN.value)).one_or_none()
        if role is None:
            raise SystemExit("The Super Admin role is missing in dbo.Roles.")

        if db.scalars(select(User.user_id).where(func.lower(User.email) == email)).first():
            raise SystemExit("An account with this email already exists.")

        now = utc_now()
        db.add(User(
            first_name=first_name,
            last_name=last_name,
            full_name=f"{first_name} {last_name}",
            email=email,
            password_hash=password_hasher.hash(password),
            is_active=True,
            must_change_password=False,
            failed_login_count=0,
            password_changed_at=now,
            created_at=now,
            roles=[role],
        ))
        db.commit()

    print(f"Super Admin account created for {email}.")


if __name__ == "__main__":
    main()