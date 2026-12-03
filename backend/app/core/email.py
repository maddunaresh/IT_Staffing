"""Sending emails (SMTP) - used to send login details to new users.

Settings come from backend/.env (see SMTP_* settings).
For local testing without a mail server set EMAIL_CONSOLE_MODE=true:
emails are printed in the FastAPI terminal instead of being sent.
Never turn that on in production (it prints passwords to the log).
"""

import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formataddr, parseaddr
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict


class EmailSettings(BaseSettings):
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_security: Literal["starttls", "ssl", "none"] = "starttls"
    app_login_url: str = "http://localhost:5173"
    email_console_mode: bool = False

    model_config = SettingsConfigDict(
        env_file=Path(__file__).resolve().parents[2] / ".env",
        extra="ignore",
    )


email_settings = EmailSettings()


class EmailNotSentError(Exception):
    """Raised when an email could not be delivered to the mail server."""


def send_email(to_address: str, subject: str, body: str) -> None:
    settings = email_settings

    if settings.email_console_mode:
        print(
            "\n----- EMAIL (console mode, not sent) -----\n"
            f"To: {to_address}\nSubject: {subject}\n\n{body}\n"
            "------------------------------------------\n",
            flush=True,
        )
        return

    if not settings.smtp_host or not settings.smtp_from:
        raise EmailNotSentError(
            "Email is not configured. Set SMTP_HOST and SMTP_FROM in backend/.env."
        )

    message = EmailMessage()
    name, address = parseaddr(settings.smtp_from)
    message["From"] = formataddr((name, address))
    message["To"] = to_address
    message["Subject"] = subject
    message.set_content(body)

    try:
        if settings.smtp_security == "ssl":
            server = smtplib.SMTP_SSL(
                settings.smtp_host,
                settings.smtp_port,
                timeout=20,
                context=ssl.create_default_context(),
            )
        else:
            server = smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20)

        with server:
            if settings.smtp_security == "starttls":
                server.starttls(context=ssl.create_default_context())
            if settings.smtp_username:
                server.login(settings.smtp_username, settings.smtp_password)
            server.send_message(message)
    except (smtplib.SMTPException, OSError) as exc:
        raise EmailNotSentError(f"Could not send email: {exc}") from exc


def send_new_user_email(
    to_address: str,
    first_name: str,
    role_label: str,
    temporary_password: str,
) -> None:
    login_url = email_settings.app_login_url
    body = f"""Hi {first_name},

An account has been created for you on the IT Staffing portal as a {role_label}.

Sign in here: {login_url}
Email:        {to_address}
Password:     {temporary_password}

Keep this password private. If you did not expect this email, contact your administrator.

IT Staffing Team
"""
    send_email(to_address, "Your IT Staffing account login details", body)