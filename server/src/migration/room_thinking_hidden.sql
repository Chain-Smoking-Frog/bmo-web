-- An account that hid the thinking line (docs/accounts.md, 「Showing the thinking line」), by its console
-- login, with the user where the sign-in has one; an account that never did has no row and sees the line.
CREATE TABLE public.web_room_thinking_hidden (
    user_name text PRIMARY KEY,
    user_id bigint,
    hidden_at bigint NOT NULL
);
