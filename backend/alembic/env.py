"""Alembic setup: connects with the app's own settings and models."""

from logging.config import fileConfig

from alembic import context

from app.db.base import Base
from app.db.session import engine

# Import every module's models here so Alembic can see their tables.
import app.modules.users.models  # noqa: F401

config = context.config
if config.config_file_name is not None:
    fileConfig(config.config_file_name)

target_metadata = Base.metadata


def include_object(obj, name, type_, reflected, compare_to):
    # Tables that exist in SQL Server but are not yet moved to the shared Base
    # (Consultants, Submissions, ...) are ignored, so Alembic never tries to drop them.
    if type_ == "table" and reflected and compare_to is None:
        return False
    return True


def run_migrations_offline() -> None:
    """`alembic upgrade head --sql` prints the SQL instead of running it."""
    context.configure(
        url=engine.url,
        dialect_name="mssql",
        target_metadata=target_metadata,
        include_object=include_object,
        include_schemas=True,
        version_table_schema="dbo",
        literal_binds=True,
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online() -> None:
    with engine.connect() as connection:
        context.configure(
            connection=connection,
            target_metadata=target_metadata,
            include_object=include_object,
            include_schemas=True,
            version_table_schema="dbo",
            compare_type=True,
        )
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()