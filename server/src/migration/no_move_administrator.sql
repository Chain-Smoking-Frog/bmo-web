-- No account is the deployment's own (docs/accounts.md, 「The platform administrators」): the console's tables
-- default a row to nobody, the function naming the data move's user goes, and so does the setting it read.
ALTER TABLE public.web_push_devices ALTER COLUMN user_id DROP DEFAULT;
ALTER TABLE public.web_tab_states ALTER COLUMN user_id DROP DEFAULT;
DROP FUNCTION IF EXISTS public.bmo_administrator();
DELETE FROM public.settings WHERE "key" = 'users_administrator';
