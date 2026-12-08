CREATE FUNCTION public.bmo_administrator() RETURNS bigint
    LANGUAGE sql STABLE
    AS $$ SELECT CAST("value" AS bigint) FROM "settings" WHERE "key" = 'users_administrator' $$;
ALTER TABLE public.web_push_devices ALTER COLUMN user_id SET DEFAULT public.bmo_administrator();
ALTER TABLE public.web_tab_states ALTER COLUMN user_id SET DEFAULT public.bmo_administrator();
