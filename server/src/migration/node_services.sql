-- The services units read on a person's own node (docs/accounts.md, 「Node services」): each by its key, the name it is
-- shown by, how a node is asked whether it holds what the service reads there, and when it was last declared.
CREATE TABLE public.node_services (
    key text PRIMARY KEY,
    label text NOT NULL,
    node_probe jsonb,
    declared_at bigint NOT NULL
);
