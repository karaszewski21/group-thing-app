"""multiple swap proposals

A listed SWAP item may now hold several pending proposals, one per proposer:

- the unique partial index
  `uq_swap_proposals_listing_item_id_proposer_party_id_proposed` (declared on
  `app/groups/models.py`) backs the application check under the preference
  lock. It is built in the transaction, not CONCURRENTLY, because
  `swap_proposals` is small;
- `matchable_listings` drops the PROPOSED filter, since a pending proposal no
  longer hides a listing, and the `swap_proposals` term of `changed_at`.
  Every column keeps its position and type, so `CREATE OR REPLACE VIEW`
  suffices. Nothing is backfilled.

`WITHDRAWN` (`swap_proposals.status`) and `SWAP_WITHDRAWN`
(`notifications.kind`) are new values of VARCHAR columns, so they need no DDL.

The downgrade is unguarded. The 0120 code cannot load either value
(`Enum(native_enum=False)` raises `LookupError`), so it turns WITHDRAWN
proposals into REJECTED ones (withdraw already released the proposer's leg,
so they read as rejected afterwards), deletes the SWAP_WITHDRAWN bells and
their unsent mail (the old code has no mail rule for the kind; sent mail
stays as history), drops the index and restores the 0101 view from the
verbatim copy below.

Revision ID: 0121
Revises: 0120
Create Date: 2026-12-02
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "0121"
down_revision: str | None = "0120"
branch_labels: Sequence[str] | None = None
depends_on: Sequence[str] | None = None

INDEX_NAME = "uq_swap_proposals_listing_item_id_proposer_party_id_proposed"

MATCHABLE_LISTINGS = """
CREATE OR REPLACE VIEW matchable_listings AS
SELECT
    p.item_id,
    p.owner_party_id,
    p.visibility,
    p.mode,
    p.created_at,
    fold_pl(pr.name) AS name_folded,
    pr.search_vector,
    category_path.ids AS category_path,
    lo.id AS locality_id,
    lo.lat,
    lo.lng,
    greatest(p.created_at, p.updated_at, i.updated_at, b.updated_at, e.updated_at) AS changed_at,
    e.embedding AS embedding,
    e.model_id AS model_id
FROM item_listing_preferences p
JOIN inventory_items i ON i.id = p.item_id AND i.deleted_at IS NULL
JOIN inventory_balances b ON b.item_id = i.id AND b.status = 'AVAILABLE'
JOIN products pr ON pr.id = i.product_id
LEFT JOIN product_embeddings e ON e.product_id = pr.id
JOIN locations loc ON loc.id = i.location_id AND loc.deleted_at IS NULL
JOIN localities lo ON lo.id = loc.locality_id
CROSS JOIN LATERAL (
    WITH RECURSIVE path AS (
        SELECT c.id, c.parent_id FROM categories c WHERE c.id = pr.category_id
        UNION ALL
        SELECT parent.id, parent.parent_id
        FROM categories parent
        JOIN path ON parent.id = path.parent_id
    )
    SELECT array_agg(path.id) AS ids FROM path
) AS category_path
"""

# Verbatim copy of 0101's `MATCHABLE_LISTINGS`, restored by the downgrade.
MATCHABLE_LISTINGS_0101 = """
CREATE OR REPLACE VIEW matchable_listings AS
SELECT
    p.item_id,
    p.owner_party_id,
    p.visibility,
    p.mode,
    p.created_at,
    fold_pl(pr.name) AS name_folded,
    pr.search_vector,
    category_path.ids AS category_path,
    lo.id AS locality_id,
    lo.lat,
    lo.lng,
    greatest(
        p.created_at, p.updated_at, i.updated_at, b.updated_at,
        (SELECT max(s.updated_at) FROM swap_proposals s WHERE s.listing_item_id = p.item_id),
        e.updated_at
    ) AS changed_at,
    e.embedding AS embedding,
    e.model_id AS model_id
FROM item_listing_preferences p
JOIN inventory_items i ON i.id = p.item_id AND i.deleted_at IS NULL
JOIN inventory_balances b ON b.item_id = i.id AND b.status = 'AVAILABLE'
JOIN products pr ON pr.id = i.product_id
LEFT JOIN product_embeddings e ON e.product_id = pr.id
JOIN locations loc ON loc.id = i.location_id AND loc.deleted_at IS NULL
JOIN localities lo ON lo.id = loc.locality_id
CROSS JOIN LATERAL (
    WITH RECURSIVE path AS (
        SELECT c.id, c.parent_id FROM categories c WHERE c.id = pr.category_id
        UNION ALL
        SELECT parent.id, parent.parent_id
        FROM categories parent
        JOIN path ON parent.id = path.parent_id
    )
    SELECT array_agg(path.id) AS ids FROM path
) AS category_path
WHERE NOT EXISTS (
    SELECT 1 FROM swap_proposals s
    WHERE s.listing_item_id = p.item_id AND s.status = 'PROPOSED'
)
"""


def upgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute(MATCHABLE_LISTINGS)
    op.create_index(
        INDEX_NAME,
        "swap_proposals",
        ["listing_item_id", "proposer_party_id"],
        unique=True,
        postgresql_where=sa.text("status = 'PROPOSED'"),
    )


def downgrade() -> None:
    op.execute("SET LOCAL lock_timeout = '5s'")
    op.execute("UPDATE swap_proposals SET status = 'REJECTED' WHERE status = 'WITHDRAWN'")
    op.execute(
        "DELETE FROM email_messages WHERE notification_kind = 'SWAP_WITHDRAWN' "
        "AND status IN ('PENDING', 'SENDING')"
    )
    op.execute("DELETE FROM notifications WHERE kind = 'SWAP_WITHDRAWN'")
    op.drop_index(INDEX_NAME, table_name="swap_proposals")
    op.execute(MATCHABLE_LISTINGS_0101)
