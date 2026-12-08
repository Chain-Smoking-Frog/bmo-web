-- A person's registered picture (docs/accounts.md, 「A person's picture」): the bytes with their type, who set it and
-- when, one to a user.
CREATE TABLE public.user_pictures (
    user_id integer PRIMARY KEY,
    picture bytea NOT NULL,
    picture_type text NOT NULL,
    set_by bigint,
    set_at bigint NOT NULL
);
