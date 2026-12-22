"""Users: security and audit columns.

Adds:
  first_name, last_name, phone_number   (only if the old script did not add them)
  must_change_password                  force a new password at first login
  password_changed_at                   log out tokens issued before a password change
  failed_login_count, locked_until      lock the account after repeated wrong passwords
  last_login_at
  created_at, created_by, updated_at    who onboarded whom, and when

Every step checks first, so it is safe to run on a database that already has
some of these columns.

Revision ID: 0002
Revises: 0001
"""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None

# (column, definition). Columns with a DEFAULT get a named constraint DF_Users_<column>
# so the downgrade can remove it cleanly.
COLUMNS = [
    ("first_name", "NVARCHAR(75) NULL"),
    ("last_name", "NVARCHAR(75) NULL"),
    ("phone_number", "NVARCHAR(30) NULL"),
    ("must_change_password", "BIT NOT NULL CONSTRAINT DF_Users_must_change_password DEFAULT 0"),
    ("password_changed_at", "DATETIME2 NULL"),
    ("failed_login_count", "INT NOT NULL CONSTRAINT DF_Users_failed_login_count DEFAULT 0"),
    ("locked_until", "DATETIME2 NULL"),
    ("last_login_at", "DATETIME2 NULL"),
    ("created_at", "DATETIME2 NOT NULL CONSTRAINT DF_Users_created_at DEFAULT SYSUTCDATETIME()"),
    ("created_by", "INT NULL"),
    ("updated_at", "DATETIME2 NULL"),
]

# Removed again on downgrade. first_name/last_name/phone_number stay: the app already uses them.
NEW_IN_THIS_MIGRATION = [
    "must_change_password",
    "password_changed_at",
    "failed_login_count",
    "locked_until",
    "last_login_at",
    "created_at",
    "created_by",
    "updated_at",
]


def upgrade() -> None:
    for name, definition in COLUMNS:
        op.execute(
            f"IF COL_LENGTH('dbo.Users', '{name}') IS NULL "
            f"ALTER TABLE dbo.Users ADD {name} {definition};"
        )

    # created_by -> the employee (admin/manager) who onboarded this user.
    op.execute(
        "IF OBJECT_ID('dbo.fk_Users_created_by_Users', 'F') IS NULL "
        "ALTER TABLE dbo.Users ADD CONSTRAINT fk_Users_created_by_Users "
        "FOREIGN KEY (created_by) REFERENCES dbo.Users (user_id);"
    )

    # Emails are the login ID: they must be unique.
    op.execute(
        "IF NOT EXISTS (SELECT 1 FROM sys.indexes i "
        "  JOIN sys.index_columns ic ON ic.object_id = i.object_id AND ic.index_id = i.index_id "
        "  JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id "
        "  WHERE i.object_id = OBJECT_ID('dbo.Users') AND i.is_unique = 1 AND c.name = 'email') "
        "CREATE UNIQUE INDEX uq_Users_email ON dbo.Users (email);"
    )


def downgrade() -> None:
    op.execute(
        "IF OBJECT_ID('dbo.fk_Users_created_by_Users', 'F') IS NOT NULL "
        "ALTER TABLE dbo.Users DROP CONSTRAINT fk_Users_created_by_Users;"
    )
    for name in NEW_IN_THIS_MIGRATION:
        op.execute(
            f"IF OBJECT_ID('dbo.DF_Users_{name}', 'D') IS NOT NULL "
            f"ALTER TABLE dbo.Users DROP CONSTRAINT DF_Users_{name};"
        )
        op.execute(
            f"IF COL_LENGTH('dbo.Users', '{name}') IS NOT NULL "
            f"ALTER TABLE dbo.Users DROP COLUMN {name};"
        )