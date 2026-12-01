"""phase 2 notes and dictionary fields

Revision ID: c3a91e7b2f10
Revises: 45d7a1444450
Create Date: 2026-12-01 22:15:00
"""

from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "c3a91e7b2f10"
down_revision: Union[str, Sequence[str], None] = "45d7a1444450"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("notes") as batch:
        batch.add_column(sa.Column("pinned", sa.Integer(), nullable=False, server_default="0"))
        batch.add_column(sa.Column("archived", sa.Integer(), nullable=False, server_default="0"))
    with op.batch_alter_table("dictionary_entries") as batch:
        batch.add_column(sa.Column("examples", sa.Text(), nullable=True))
    with op.batch_alter_table("dictionary_aliases") as batch:
        batch.add_column(sa.Column("kind", sa.String(length=16), nullable=False, server_default="alias"))
    op.create_index("uq_note_link_target", "note_links", ["note_id", "target_type", "target_id"], unique=True)
    op.create_table(
        "note_tags",
        sa.Column("note_id", sa.String(length=36), nullable=False),
        sa.Column("tag_id", sa.String(length=36), nullable=False),
        sa.ForeignKeyConstraint(["note_id"], ["notes.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tag_id"], ["tags.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("note_id", "tag_id"),
    )
    op.create_table(
        "dictionary_tags",
        sa.Column("entry_id", sa.String(length=36), nullable=False),
        sa.Column("tag_id", sa.String(length=36), nullable=False),
        sa.ForeignKeyConstraint(["entry_id"], ["dictionary_entries.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["tag_id"], ["tags.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("entry_id", "tag_id"),
    )


def downgrade() -> None:
    op.drop_table("dictionary_tags")
    op.drop_table("note_tags")
    op.drop_index("uq_note_link_target", table_name="note_links")
    with op.batch_alter_table("dictionary_aliases") as batch:
        batch.drop_column("kind")
    with op.batch_alter_table("dictionary_entries") as batch:
        batch.drop_column("examples")
    with op.batch_alter_table("notes") as batch:
        batch.drop_column("archived")
        batch.drop_column("pinned")
