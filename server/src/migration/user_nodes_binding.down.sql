-- The marks and the designations put back on `user_nodes` as the kept rows hold them, each binding its own and its
-- default where no kept row says otherwise, every kept row back in the table it came from.
DROP INDEX public.user_nodes_agent;
ALTER TABLE ONLY public.user_nodes DROP CONSTRAINT user_nodes_pkey;
ALTER TABLE public.user_nodes ADD COLUMN bound boolean DEFAULT true NOT NULL;
ALTER TABLE public.user_nodes ADD COLUMN co_owned boolean DEFAULT false NOT NULL;
ALTER TABLE public.user_nodes ADD COLUMN is_default boolean DEFAULT false NOT NULL;
UPDATE public.user_nodes n SET co_owned = r.co_owned, is_default = r.is_default
    FROM public.user_nodes_retired r WHERE r.user_id = n.user_id AND r.agent = n.agent AND r.bound;
UPDATE public.user_nodes n SET is_default = true
    WHERE NOT EXISTS (SELECT 1 FROM public.user_nodes_retired r WHERE r.user_id = n.user_id AND r.is_default);
ALTER TABLE public.user_nodes ALTER COLUMN bound SET DEFAULT false;
INSERT INTO public.user_nodes (user_id, agent, bound, co_owned, is_default, bound_at)
    SELECT user_id, agent, false, true, is_default, bound_at FROM public.user_nodes_retired r
    WHERE NOT r.bound AND NOT EXISTS (SELECT 1 FROM public.user_nodes n WHERE n.user_id = r.user_id AND n.agent = r.agent);
ALTER TABLE ONLY public.user_nodes ADD CONSTRAINT user_nodes_pkey PRIMARY KEY (user_id, agent);
CREATE UNIQUE INDEX user_nodes_bound ON public.user_nodes USING btree (user_id) WHERE bound;
CREATE UNIQUE INDEX user_nodes_sole_agent ON public.user_nodes USING btree (agent) WHERE (NOT co_owned);
CREATE UNIQUE INDEX user_nodes_default ON public.user_nodes USING btree (user_id) WHERE is_default;
DROP TABLE public.user_nodes_retired;
