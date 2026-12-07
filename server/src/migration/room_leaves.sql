-- A room an account left or was taken out of on the console (docs/web.md, 「Access」): the room no longer reaches
-- the account through the messages its linked identities left there, nor as one of the deployment's rooms, until
-- the account is let in again.
CREATE TABLE public.web_room_leaves (
    user_id bigint NOT NULL,
    chat_id bigint NOT NULL,
    left_at bigint NOT NULL,
    PRIMARY KEY (user_id, chat_id)
);
