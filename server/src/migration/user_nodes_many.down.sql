-- Each account's binding alone, the table keyed by account again.
DELETE FROM public.user_nodes WHERE NOT bound;
DROP INDEX public.user_nodes_bound;
ALTER TABLE ONLY public.user_nodes DROP CONSTRAINT user_nodes_pkey;
ALTER TABLE ONLY public.user_nodes ADD CONSTRAINT user_nodes_pkey PRIMARY KEY (user_id);
ALTER TABLE public.user_nodes DROP COLUMN bound;
