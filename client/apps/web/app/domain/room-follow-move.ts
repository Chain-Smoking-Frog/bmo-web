import { carryBox, roomMovedTo } from "~/domain/room-move";
import { messageOfQuery, roomRoute } from "#shared/paths";
import { moveRoomDraft } from "~/domain/drafts";
import type { ExactMessageId, Quote } from "#shared/types";
import type { OutboxStore } from "~/domain/outbox-store";
import type { OutboxItem } from "~/domain/outbox";
import type { ComposerTray } from "~/domain/room-move";
import type { Ref } from "vue";

// Following a room that was given another number: what the screen holds is carried to the new one (docs/web.md, 「Room
// screen」).
export function useRoomFollowMove(outer: {
  chatId: number;
  leaving: Ref<boolean>;
  writable: Readonly<Ref<boolean>>;
  keptOutbox: OutboxStore;
  // Lets go of the saved copy under the number the room left.
  forgetKept: () => void;
  outbox: Ref<OutboxItem[]>;
  replyTarget: Ref<Quote | null>;
  composer: Readonly<Ref<{ handOver: () => ComposerTray } | null>>;
  pump: () => Promise<void>;
  route: ReturnType<typeof useRoute>;
  router: ReturnType<typeof useRouter>;
}) {
  const { chatId, leaving, writable, keptOutbox, forgetKept, outbox, replyTarget, composer, pump, route, router } = outer;

  // A room its chat service gave another number is the same room there (docs/web.md, 「A room given another number」), so
  // this screen goes to it in place, whether the stream says so or a read or a send of the old number is refused, and
  // takes with it what this browser keeps for the room and what the box holds. Asked while it is on its way, it answers
  // as that does: whether the screen goes.
  let following: Promise<boolean> | null = null;
  let screenGone = false;

  onScopeDispose(() => {
    screenGone = true;
  });

  function followMove(): Promise<boolean> {
    following ??= goWhereMoved()
      .catch(() => false)
      .then((goes) => {
        if (!goes) {
          following = null;

          // What could not be moved stands as it was, and the lines on their way go on, what they came to meanwhile kept.
          if (leaving.value) {
            leaving.value = false;

            if (writable.value) void keptOutbox.save(chatId, outbox.value);

            void pump();
          }
        }

        return goes;
      });

    return following;
  }

  async function goWhereMoved(): Promise<boolean> {
    const away = (): boolean => screenGone || Number(route.params.chatId) !== chatId;
    const moved = await roomMovedTo(chatId, messageOfQuery(route.query.at));

    if (moved === null || away()) return false;

    forgetKept();

    const numberThere = async (messageId: ExactMessageId): Promise<ExactMessageId> => {
      const there = await roomMovedTo(chatId, messageId);

      if (there === null || there.messageId === null || there.chatId !== moved.chatId) throw new Error("the room moved again");

      return there.messageId;
    };
    const answering = replyTarget.value;
    const reply = answering === null ? null : { ...answering, messageId: await numberThere(answering.messageId) };

    leaving.value = true;

    if (writable.value) await keptOutbox.save(chatId, outbox.value);

    await keptOutbox.move(chatId, moved.chatId, numberThere);
    moveRoomDraft(chatId, moved.chatId);

    if (away()) return true;

    carryBox(moved.chatId, { tray: composer.value?.handOver() ?? null, reply });
    void refreshNuxtData("rooms");
    await router.replace({ path: roomRoute(moved.chatId), query: { ...route.query, at: moved.messageId ?? undefined }, hash: route.hash });

    return true;
  }

  return { followMove, following: () => following };
}
