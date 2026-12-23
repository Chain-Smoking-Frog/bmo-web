import { useBackClose } from "bmo-ui/app/domain/layers";
import { clearFound, markFound, steppedHit } from "~/domain/room-find";
import type { ExactMessageId, RoomHits } from "#shared/types";
import type { Island } from "bmo-ui/app/domain/island";
import type { FeedItem, RoomFeed } from "~/domain/room";
import type { Ref } from "vue";

// Finding a phrase in the room (docs/web.md, the room screen's find).
export function useRoomFindBar(outer: {
  chatId: number;
  island: Island;
  roomFeed: RoomFeed;
  items: Readonly<Ref<FeedItem[]>>;
  scroller: () => HTMLElement | null;
  selecting: Ref<boolean>;
  stopSelecting: () => void;
  jumpTo: (messageId: string) => Promise<void>;
  rowLine: (messageId: string) => string;
}) {
  const { chatId, island, roomFeed, items, scroller, selecting, stopSelecting, jumpTo, rowLine } = outer;
  const { t } = useI18n();

  // Finding a phrase in the room (docs/web.md, the room screen's find): the numbers of the messages of the whole room
  // that hold it, oldest first, as the receiver answers them, the one shown among them, and the marks on what stands on
  // the screen. A hit not loaded is read with the stretch around it when it is stepped to. The bar grows by the find row
  // as it does for choosing, and the two never stand at once.
  const finding = ref(false);
  const findQuery = ref("");
  const found = ref<ExactMessageId[]>([]);
  const findShown = ref<ExactMessageId | null>(null);
  const findBox = useTemplateRef<{ inputRef?: HTMLInputElement }>("findBox");
  const barGrown = computed(() => selecting.value || finding.value);
  const foundAt = computed(() => {
    const at = findShown.value === null ? -1 : found.value.indexOf(findShown.value);

    return at === -1 ? null : at;
  });
  const findCount = computed(() =>
    findQuery.value.trim() === "" ? "" : t("room.status.find_count", { at: foundAt.value === null ? 0 : foundAt.value + 1, n: found.value.length })
  );

  useBackClose(finding, () => closeFind());

  function openFind(): void {
    if (selecting.value) stopSelecting();

    finding.value = true;
    void nextTick(() => findBox.value?.inputRef?.focus());
  }

  function closeFind(): void {
    finding.value = false;
    findQuery.value = "";
    findShown.value = null;
    found.value = [];
    findAsked += 1;
    clearFound();
  }

  // The room's hits of the phrase now typed. An answer that arrives after a later question was put is dropped.
  let findAsked = 0;

  async function askHits(): Promise<void> {
    const asked = (findAsked += 1);
    const phrase = findQuery.value.trim();

    if (!finding.value || phrase === "") {
      found.value = [];

      return;
    }

    try {
      const answer = await $fetch<RoomHits>(`/api/rooms/${chatId}/hits`, { query: { q: phrase } });

      if (asked === findAsked) found.value = answer.messageIds;
    } catch (error) {
      if (asked !== findAsked) return;

      found.value = [];
      island.fail(error, t("room.error.find_failed"));
    }
  }

  // A step to the hit before or after the one shown, which is brought into view and marked for a moment. A step pressed
  // while the phrase is still being typed asks for the room's hits first and shows the newest, as the typing would have.
  async function stepFound(by: -1 | 1): Promise<void> {
    if (typed !== null) {
      clearTimeout(typed);
      typed = null;
      findShown.value = null;
      await askHits();
    }

    const at = steppedHit(found.value.length, foundAt.value, by);

    if (at === null) return;

    findShown.value = found.value[at]!;
    await jumpTo(findShown.value);
  }

  // A phrase typed asks for its hits and shows the newest, a moment after the typing stops.
  let typed: ReturnType<typeof setTimeout> | null = null;

  watch(findQuery, () => {
    if (typed !== null) clearTimeout(typed);

    typed = setTimeout(async () => {
      typed = null;
      findShown.value = null;
      await askHits();
      if (found.value.length > 0) void stepFound(-1);
    }, 300);
  });

  // A message that comes in at the room's end while the find is open is asked for again; the hit shown stays the one shown
  // where the new list still holds it.
  watch(
    () => (roomFeed.newer.value ? null : (roomFeed.messages.value[roomFeed.messages.value.length - 1]?.messageId ?? null)),
    (end, before) => {
      if (finding.value && typed === null && end !== null && before !== undefined && end !== before) void askHits();
    }
  );

  // The marks follow the phrase, the hit shown and every row that comes or goes.
  watch(
    () => [finding.value, findQuery.value, findShown.value, items.value.length] as const,
    async () => {
      await nextTick();
      await nextTick();

      if (!finding.value) {
        clearFound();

        return;
      }

      const shown = findShown.value === null ? null : `m${rowLine(findShown.value)}`;

      markFound(scroller(), findQuery.value, (row) => row.getAttribute("data-message") === shown);
    },
    { flush: "post" }
  );

  onBeforeUnmount(clearFound);

  return { finding, findQuery, found, findBox, barGrown, foundAt, findCount, openFind, closeFind, stepFound };
}
