-- The rooms an account pinned for itself (docs/accounts.md, 「A person's own pinned rooms」), by its console login,
-- with the user where the sign-in has one: the room numbers as a JSON list, first to last. An account that never
-- pinned one has no row.
CREATE TABLE public.web_pinned_rooms (
    user_name text PRIMARY KEY,
    user_id bigint,
    rooms text NOT NULL,
    updated_at bigint NOT NULL
);
