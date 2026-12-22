"""All application settings, read once from backend/.env.

Every other file imports `settings` from here - nothing else reads .env.
Add new settings here (with a placeholder in .env.example).
"""

from functools import cached_property
from pathlib import Path
from typing import Literal

from pydantic import Field, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy.engine import URL

BACKEND_DIR = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=BACKEND_DIR / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # ---------- App ----------
    environment: Literal["development", "production"] = "development"
    cors_origins: str = "http://localhost:5173"

    # ---------- Database (SQL Server) ----------
    db_server: str
    db_name: str
    db_driver: str = "ODBC Driver 18 for SQL Server"
    db_trusted_connection: bool = True
    db_username: str = ""
    db_password: str = ""
    db_trust_server_certificate: bool = False

    # ---------- Login tokens ----------
    jwt_secret: str = Field(min_length=64)
    access_token_minutes: int = Field(30, ge=5, le=24 * 60)

    # ---------- Email ----------
    smtp_host: str = ""
    smtp_port: int = 587
    smtp_username: str = ""
    smtp_password: str = ""
    smtp_from: str = ""
    smtp_security: Literal["starttls", "ssl", "none"] = "starttls"
    app_login_url: str = "http://localhost:5173"
    email_console_mode: bool = False

    @model_validator(mode="after")
    def check_settings(self):
        if not self.db_trusted_connection and not (self.db_username and self.db_password):
            raise ValueError("Set DB_USERNAME and DB_PASSWORD, or DB_TRUSTED_CONNECTION=true")
        if self.environment == "production" and self.email_console_mode:
            raise ValueError("EMAIL_CONSOLE_MODE must be false in production (it prints passwords)")
        return self

    @cached_property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @cached_property
    def database_url(self) -> URL:
        parts = [
            f"DRIVER={{{self.db_driver}}}",
            f"SERVER={self.db_server}",
            f"DATABASE={self.db_name}",
            "Encrypt=yes",
            f"TrustServerCertificate={'yes' if self.db_trust_server_certificate else 'no'}",
        ]
        if self.db_trusted_connection:
            parts.append("Trusted_Connection=yes")
        else:
            parts.append(f"UID={self.db_username}")
            parts.append(f"PWD={{{self.db_password.replace('}', '}}')}}}")
        return URL.create("mssql+pyodbc", query={"odbc_connect": ";".join(parts) + ";"})


settings = Settings()