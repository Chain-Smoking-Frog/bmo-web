CREATE TABLE public.web_own_photo_hidden (
    user_name text PRIMARY KEY,
    user_id bigint,
    hidden_at bigint NOT NULL
);

DROP TABLE public.web_own_photo_shown;
