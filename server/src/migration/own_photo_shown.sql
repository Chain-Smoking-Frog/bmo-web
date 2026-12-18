-- An account that turned its own photo on (docs/accounts.md, 「Showing one's own photo」), by its console
-- login, with the user where the sign-in has one; an account that never did has no row and reads as off.
CREATE TABLE public.web_own_photo_shown (
    user_name text PRIMARY KEY,
    user_id bigint,
    shown_at bigint NOT NULL
);

DROP TABLE public.web_own_photo_hidden;
