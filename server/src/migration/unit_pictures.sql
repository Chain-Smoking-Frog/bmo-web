-- A unit's own picture (docs/accounts.md, 「A unit's picture」): the bytes with their type, who set it and when,
-- one to a unit.
CREATE TABLE public.unit_pictures (
    unit_id integer PRIMARY KEY,
    picture bytea NOT NULL,
    picture_type text NOT NULL,
    set_by bigint,
    set_at bigint NOT NULL
);
