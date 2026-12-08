-- A company's default picture goes (docs/accounts.md, 「A person's BMO profile」): no BMO wears it. The pictures kept
-- move to `lent_pictures` only so the console can tell a picture it once lent a person's BMO from one set on the BMO
-- itself, and takes them away once it has; the chain's `agent-profile.picture` goes with its values.
CREATE TABLE public.lent_pictures (
    company_id bigint PRIMARY KEY REFERENCES public.organizations(id) ON DELETE CASCADE,
    picture bytea NOT NULL,
    picture_type text NOT NULL
);

INSERT INTO public.lent_pictures ("company_id", "picture", "picture_type")
SELECT a."company_id", a."picture", a."picture_type"
FROM public.company_agents a
JOIN public.organizations o ON o."id" = a."company_id"
WHERE a."picture" IS NOT NULL AND a."picture_type" IS NOT NULL;

DROP TABLE public.company_agents;

DELETE FROM public.chain_rules WHERE "kind" = 'agent-profile.picture';
DELETE FROM public.chain_links WHERE "kind" = 'agent-profile.picture';
DELETE FROM public.chain_kinds WHERE "key" = 'agent-profile.picture';
