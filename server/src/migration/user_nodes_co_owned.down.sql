-- The default mark dropped and the co-owned mark named `shared` again.
DROP INDEX public.user_nodes_default;
ALTER TABLE public.user_nodes DROP COLUMN is_default;
ALTER INDEX public.user_nodes_sole_agent RENAME TO user_nodes_unshared_agent;
ALTER TABLE public.user_nodes RENAME COLUMN co_owned TO shared;
