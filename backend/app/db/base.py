"""The single SQLAlchemy Base for all new models.

Every model in every module will inherit from `Base` (we move the existing
modules over to it step by step). One Base means one set of tables that
Alembic can see and manage.

The naming convention gives every constraint a predictable name, e.g.
    uq_Users_email, fk_Consultants_recruiter_id_Users
so migrations can find and change them later.
"""

from sqlalchemy import MetaData
from sqlalchemy.orm import DeclarativeBase

NAMING_CONVENTION = {
    "ix": "ix_%(table_name)s_%(column_0_N_name)s",
    "uq": "uq_%(table_name)s_%(column_0_N_name)s",
    "ck": "ck_%(table_name)s_%(constraint_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s_%(referred_table_name)s",
    "pk": "pk_%(table_name)s",
}


class Base(DeclarativeBase):
    metadata = MetaData(schema="dbo", naming_convention=NAMING_CONVENTION)