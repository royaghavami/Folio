"""phase 3 citation counts and relationship sources

Revision ID: e7c41a90b2d6
Revises: c3a91e7b2f10
Create Date: 2026-12-01 23:00:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "e7c41a90b2d6"
down_revision: Union[str, Sequence[str], None] = "c3a91e7b2f10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("resources") as batch:
        batch.add_column(sa.Column("citation_count", sa.Integer(), nullable=True))
    with op.batch_alter_table("relationships") as batch:
        batch.add_column(sa.Column("reference", sa.Text(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table("relationships") as batch:
        batch.drop_column("reference")
    with op.batch_alter_table("resources") as batch:
        batch.drop_column("citation_count")
