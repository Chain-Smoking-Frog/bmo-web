-- An account that turned its own photo off (docs/accounts.md, 「Showing one's own photo」), by its console
-- login, with the user where the sign-in has one; an account showing its photo has no row.
CREATE TABLE public.web_own_photo_hidden (
    user_name text PRIMARY KEY,
    user_id bigint,
    hidden_at bigint NOT NULL
);
