-- A node install an account asked for (docs/accounts.md, 「A node added by an install code」): the fresh machine name it
-- attaches under, the hash of the code its one-line installs carry, when the code closes, when the hub first held the
-- machine and when the console set it as the account's node.
CREATE TABLE public.node_installs (
    agent text PRIMARY KEY,
    code_hash text NOT NULL UNIQUE,
    user_id bigint NOT NULL,
    made_at bigint NOT NULL,
    closes_at bigint NOT NULL,
    attached_at bigint,
    settled_at bigint
);
CREATE INDEX node_installs_user ON public.node_installs USING btree (user_id);
