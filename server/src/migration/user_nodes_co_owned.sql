-- A machine several accounts own together is co-owned, so the mark is named for it, every row keeping its value and a
-- machine one account holds alone taking no other account; and one machine an account stands on is its default
-- node, at most one an account, each account's binding marked so.
ALTER TABLE public.user_nodes RENAME COLUMN shared TO co_owned;
ALTER INDEX public.user_nodes_unshared_agent RENAME TO user_nodes_sole_agent;
ALTER TABLE public.user_nodes ADD COLUMN is_default boolean DEFAULT false NOT NULL;
UPDATE public.user_nodes SET is_default = true WHERE bound;
CREATE UNIQUE INDEX user_nodes_default ON public.user_nodes USING btree (user_id) WHERE is_default;
