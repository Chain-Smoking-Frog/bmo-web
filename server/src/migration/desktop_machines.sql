-- A PC an account's desktop app was paired on (docs/accounts.md, 「Desktop pairing」): the machine name the PC
-- attaches under, the account, the PC's machine fingerprint, which tells the account's PCs apart, the PC's computer
-- name its node is shown by, when it was first paired, when the hub first held it and when the console set it as the
-- account's node.
CREATE TABLE public.desktop_machines (
    agent text PRIMARY KEY,
    user_id bigint NOT NULL,
    fingerprint text NOT NULL,
    computer text,
    made_at bigint NOT NULL,
    attached_at bigint,
    settled_at bigint,
    UNIQUE (user_id, fingerprint)
);
