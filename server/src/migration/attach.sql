-- What attaches (docs/accounts.md, 「The tables」): each service's attachment, and the owner records followed by
-- their revision.
CREATE TABLE public.attachments (
    service text PRIMARY KEY,
    address text NOT NULL,
    offer text NOT NULL
);

CREATE TABLE public.owner_records (
    owner text PRIMARY KEY,
    name text NOT NULL,
    room text,
    archived boolean NOT NULL,
    deleted boolean NOT NULL,
    people text NOT NULL,
    revision bigint NOT NULL UNIQUE
);
