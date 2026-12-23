-- What a service asks on another's objects (docs/accounts.md, 「Relations」): when each request first came, and what
-- an administrator decided on it. Both outlive the request's line, so a right taken back stays off when the
-- service states it again.
CREATE TABLE public.designed_requests (
    service text NOT NULL,
    relation text NOT NULL,
    object text NOT NULL,
    first_at bigint NOT NULL,
    PRIMARY KEY (service, relation, object)
);

CREATE TABLE public.designed_decisions (
    service text NOT NULL,
    relation text NOT NULL,
    object text NOT NULL,
    allowed boolean NOT NULL,
    decided_by text NOT NULL,
    decided_at bigint NOT NULL,
    PRIMARY KEY (service, relation, object)
);
