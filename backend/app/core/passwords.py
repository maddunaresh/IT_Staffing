"""Password hashing, the strong-password rule, and temporary passwords."""

import re
import secrets

from pwdlib import PasswordHash

password_hasher = PasswordHash.recommended()  # Argon2

# Used when the email does not exist, so a wrong email takes as long as a wrong password
# (attackers cannot find out which emails have accounts by timing the response).
DUMMY_HASH = password_hasher.hash("unused-password-for-timing-check")

MIN_LENGTH = 12
MAX_LENGTH = 128

COMMON_PASSWORDS = {
    "password", "password1", "password123", "passw0rd", "qwerty", "qwerty123",
    "letmein", "welcome", "welcome1", "admin", "admin123", "abc123", "iloveyou",
    "123456", "12345678", "123456789", "1234567890", "changeme", "default",
}


def password_problems(password: str, *, email: str = "", names: tuple[str, ...] = ()) -> list[str]:
    """Everything wrong with a new password. An empty list means it is strong enough."""
    problems: list[str] = []

    if len(password) < MIN_LENGTH:
        problems.append(f"at least {MIN_LENGTH} characters")
    if len(password) > MAX_LENGTH:
        problems.append(f"at most {MAX_LENGTH} characters")
    if not re.search(r"[A-Z]", password):
        problems.append("an upper-case letter")
    if not re.search(r"[a-z]", password):
        problems.append("a lower-case letter")
    if not re.search(r"[0-9]", password):
        problems.append("a number")
    if not re.search(r"[^A-Za-z0-9]", password):
        problems.append("a symbol such as ! @ # $")
    if password != password.strip():
        problems.append("no spaces at the start or end")

    lowered = password.lower()
    if lowered in COMMON_PASSWORDS or re.sub(r"[^a-z]", "", lowered) in COMMON_PASSWORDS:
        problems.append("not a commonly used password")

    personal = [email.split("@")[0].lower()] + [n.lower() for n in names]
    if any(len(part) >= 3 and part in lowered for part in personal if part):
        problems.append("not your name or email")

    return problems


def generate_temporary_password(length: int = 16) -> str:
    """Random password with upper, lower, digit and symbol, without look-alike characters."""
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