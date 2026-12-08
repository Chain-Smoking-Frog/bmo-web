CREATE TABLE public.company_agents (
    company_id bigint NOT NULL,
    picture bytea,
    picture_type text,
    set_by bigint,
    set_at bigint NOT NULL
);

ALTER TABLE ONLY public.company_agents
    ADD CONSTRAINT company_agents_pkey PRIMARY KEY (company_id);

INSERT INTO public.company_agents ("company_id", "picture", "picture_type", "set_at")
SELECT "company_id", "picture", "picture_type", 0 FROM public.lent_pictures;

DROP TABLE public.lent_pictures;
