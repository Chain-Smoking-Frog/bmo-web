-- An account's binding alone stays in `user_nodes`: which machine its invitation bound it to, under the name the hub
-- knows it by, when, and its proof. Which node an account stands on, co-owned or its own, and its default are
-- agency's records alone, so every row as it stood is kept in `user_nodes_retired` first, there to be folded into
-- agency's records once, and the designations and marks are taken off the binding.
CREATE TABLE public.user_nodes_retired (
    id bigserial PRIMARY KEY,
    user_id bigint NOT NULL,
    agent text NOT NULL,
    bound boolean NOT NULL,
    co_owned boolean NOT NULL,
    is_default boolean NOT NULL,
    proven_at bigint,
    bound_at bigint,
    retired_at bigint NOT NULL,
    folded_at bigint,
    outcome text
);
INSERT INTO public.user_nodes_retired
    (user_id, agent, bound, co_owned, is_default, proven_at, bound_at, retired_at)
    SELECT user_id, agent, bound, co_owned, is_default, proven_at, bound_at,
           (EXTRACT(EPOCH FROM now()) * 1000)::bigint
    FROM public.user_nodes ORDER BY user_id, agent;
DELETE FROM public.user_nodes WHERE NOT bound;
DROP INDEX public.user_nodes_default;
DROP INDEX public.user_nodes_bound;
DROP INDEX public.user_nodes_sole_agent;
ALTER TABLE ONLY public.user_nodes DROP CONSTRAINT user_nodes_pkey;
ALTER TABLE public.user_nodes DROP COLUMN is_default;
ALTER TABLE public.user_nodes DROP COLUMN co_owned;
ALTER TABLE public.user_nodes DROP COLUMN bound;
ALTER TABLE ONLY public.user_nodes ADD CONSTRAINT user_nodes_pkey PRIMARY KEY (user_id);
CREATE INDEX user_nodes_agent ON public.user_nodes USING btree (agent);
