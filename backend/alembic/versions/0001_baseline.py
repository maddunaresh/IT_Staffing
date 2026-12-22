"""Baseline: the database as it was before Alembic.

The tables (Users, Roles, UserRoles, Consultants, Submissions, ...) were
created earlier by scripts. This migration does nothing; it only marks the
starting point. Run once on the existing database:

    alembic stamp 0001

Revision ID: 0001
Revises:
"""

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    pass


def downgrade() -> None:
    pass