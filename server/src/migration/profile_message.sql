-- A person's profile may carry one line they say of themselves (docs/accounts.md, 「Users and senders」), shown to
-- whoever reads their page.
ALTER TABLE public.user_profiles ADD COLUMN message text DEFAULT ''::text NOT NULL;
