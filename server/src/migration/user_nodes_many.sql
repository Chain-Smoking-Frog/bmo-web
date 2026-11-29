-- Every machine an account stands on, one row a machine: the one it is bound to, marked bound and at most one an
-- account, and its designations onto further machines. Every row standing is its account's binding.
ALTER TABLE public.user_nodes ADD COLUMN bound boolean DEFAULT false NOT NULL;
UPDATE public.user_nodes SET bound = true;
ALTER TABLE ONLY public.user_nodes DROP CONSTRAINT user_nodes_pkey;
ALTER TABLE ONLY public.user_nodes ADD CONSTRAINT user_nodes_pkey PRIMARY KEY (user_id, agent);
CREATE UNIQUE INDEX user_nodes_bound ON public.user_nodes USING btree (user_id) WHERE bound;
