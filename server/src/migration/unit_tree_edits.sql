-- Whether a unit is open to tree editing by its own heads (docs/accounts.md, 「Companies and organisation units」):
-- one row a unit open, who opened it and when; a unit not open has no row.
CREATE TABLE public.unit_tree_edits (
    unit_id integer PRIMARY KEY,
    allowed_by bigint,
    allowed_at bigint NOT NULL
);
