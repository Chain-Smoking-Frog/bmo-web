import { scrollWithin } from "bmo-ui/app/domain/scroll-within";
import { SCROLL_BOTTOM_THRESHOLD_PX, SCROLL_TOP_THRESHOLD_PX } from "~/domain/polling";
import { followBottom } from "~/domain/bottom";
import type { ExactMessageId, RoomDayStart } from "#shared/types";
import type { Island } from "bmo-ui/app/domain/island";
import type { FeedItem, RoomFeed } from "~/domain/room";
import type { Ref } from "vue";

// Where the reader stands in the feed: the room's end and what holds them there, jumping to a message or a day, and
// the scroll itself (docs/web.md, 「Room screen」).
export function useRoomScroll(outer: {
  chatId: number;
  island: Island;
  roomFeed: RoomFeed;
  items: Readonly<Ref<FeedItem[]>>;
  scroller: () => HTMLElement | null;
  firstUnreadOutOfView: () => string | null;
  flashKey: Ref<string | null>;
  FLASH_MS: number;
  scrolledUp: Ref<boolean>;
  selecting: Ref<boolean>;
  selected: Ref<Set<string>>;
  anchor: Ref<string | null>;
  stopQuote: () => void;
}) {
  const { chatId, island, roomFeed, items, scroller, firstUnreadOutOfView, flashKey, FLASH_MS, scrolledUp, selecting, selected, anchor, stopQuote } = outer;
  const { t } = useI18n();

  // What keeps the reader at the end of the feed when the feed's end moves under them.
  let bottom: ReturnType<typeof followBottom> | null = null;

  // Holds the reader at the end of the feed from here on, until it is let go.
  function holdEnd(...asked: Parameters<typeof followBottom>): void {
    bottom = followBottom(...asked);
  }

  function letEndGo(): void {
    bottom?.stop();
    bottom = null;
  }

  // The row an address names, brought into view. A row the feed holds is scrolled to; any other is
  // read with the stretch of the room around it, which takes the feed away from the room's end until
  // it is read back down to it — so a message from months ago costs three reads, not every page
  // between it and today.
  async function scrollToMessage(messageId: ExactMessageId): Promise<boolean> {
    await nextTick();

    if (rowOf(rowLine(messageId)) === null) {
      if (!(await roomFeed.loadAround(messageId))) {
        return false;
      }

      bottom?.release();
      await nextTick();
    }

    const row = rowOf(rowLine(messageId));

    if (row === null) {
      return false;
    }

    scrollWithin(row, "center");
    bottom?.release();

    return true;
  }

  // The room's opening at a message: the stretch around it read as the first read, and the rows
  // scrolled in the same moment they are laid out, so the first frame drawn already stands there. The
  // first unread message opens the room there only where it would stand out of view at the room's end
  // (docs/web.md, 「Room screen」); a message the address names is always gone to.
  async function openAt(messageId: ExactMessageId, asked: boolean): Promise<boolean> {
    if (!(await roomFeed.loadAround(messageId))) {
      return false;
    }

    await nextTick();

    if (!asked && !roomFeed.newer.value) {
      bottom?.jump();

      if (firstUnreadOutOfView() === null) {
        return true;
      }
    }

    const row = rowOf(rowLine(messageId));

    if (row === null) {
      return false;
    }

    scrollWithin(row, "center");
    bottom?.release();

    return true;
  }

  // The row a message stands in, which is where a jump to it lands. A voice briefing of a line stands
  // on that line rather than as a row — the island's own press is a jump to one — and a picture of an
  // album stands in the album's row.
  function rowLine(messageId: ExactMessageId): ExactMessageId {
    const briefs = roomFeed.messages.value.find((message) => message.messageId === messageId)?.briefs;

    if (briefs != null) {
      return briefs;
    }

    return items.value.find((item) => item.album?.some((picture) => picture.messageId === messageId))?.messageId ?? messageId;
  }

  function rowOf(messageId: ExactMessageId): HTMLElement | null {
    return scroller()?.querySelector<HTMLElement>(`[data-message="m${messageId}"]`) ?? null;
  }

  // A day chosen from a day heading's calendar: the first thing said that day or after it, and a day
  // with nothing after it says so.
  async function jumpToDay(day: string): Promise<void> {
    try {
      const found = await $fetch<RoomDayStart>(`/api/rooms/${chatId}/day`, { query: { date: day } });

      if (found.start === null) {
        island.say({ title: t("room.status.nothing_after") });

        return;
      }

      await jumpTo(found.start.messageId);
    } catch (error) {
      island.fail(error, t("room.error.jump_failed"));
    }
  }

  // A pressed quote: the message it answers, brought into view and marked for a moment.
  async function jumpTo(messageId: ExactMessageId): Promise<void> {
    if (!(await scrollToMessage(messageId))) {
      island.say({ title: t("room.error.message_not_found"), tone: "warning" });

      return;
    }

    const key = `m${rowLine(messageId)}`;

    flashKey.value = key;
    setTimeout(() => {
      if (flashKey.value === key) {
        flashKey.value = null;
      }
    }, FLASH_MS);
  }

  // The room's end. A feed standing back in the room reads its end first.
  async function scrollToBottom(): Promise<void> {
    if (roomFeed.newer.value) {
      await roomFeed.load();
    }

    await nextTick();

    bottom?.jump();
  }

  // Render first, then follow only if the reader still stands at the end. The resize observer
  // covers later image loads and streaming growth as well as changes to the viewport itself.
  async function followAfterRender(): Promise<void> {
    await nextTick();
    bottom?.follow();
  }

  // Reading upward: the older page is prepended, so the row the reader sees is put back where it
  // stood. That row is read as the page lands rather than when it was asked for, since a jump — a
  // quote, a picture's show-in-message — may have taken the feed elsewhere in the meantime; and the
  // row is put back by where it now stands rather than by what grew, since the browser has already
  // held it in place itself wherever the feed was not at its very top. Reading downward in a feed
  // standing back in the room: the newer page is appended under the reader, who stays where they are.
  // How far the feed must move before its direction is read, and where it stood when it was last read.
  const SCROLL_TURN_PX = 4;
  let lastScrollTop = 0;

  async function onScroll(): Promise<void> {
    const element = scroller();

    if (element === null) {
      return;
    }

    // The way the reader is going, read off a move of more than a few pixels so a pixel's settling
    // does not turn it about.
    const moved = element.scrollTop - lastScrollTop;

    if (Math.abs(moved) > SCROLL_TURN_PX) {
      scrolledUp.value = moved < 0;
      lastScrollTop = element.scrollTop;
    }

    if (roomFeed.newer.value && element.scrollHeight - element.scrollTop - element.clientHeight < SCROLL_BOTTOM_THRESHOLD_PX) {
      await roomFeed.loadNewer();

      return;
    }

    if (element.scrollTop > SCROLL_TOP_THRESHOLD_PX) {
      return;
    }

    const held: { place: { putBack: () => void } | null } = { place: null };
    // Runs before the page is drawn, while the rows standing are still the ones the reader sees.
    const stop = watch(
      () => roomFeed.messages.value,
      () => {
        held.place ??= feedPlace(element, firstMessageInView(element));
      },
      { flush: "pre" }
    );
    const added = await roomFeed.loadOlder();

    stop();

    if (added === 0) {
      return;
    }

    await nextTick();
    held.place?.putBack();
  }

  // The menu's select starts choosing, with the message it was opened on already picked.
  function startAt(key: string): Promise<void> {
    stopQuote();

    return keepFeedStill(() => {
      selecting.value = true;
      selected.value = new Set([key]);
      anchor.value = key;
    }, key);
  }

  // Entering choosing and leaving it are meant to move no row: the bar grows over the feed rather than
  // taking its room, and the messages only slide aside. The feed is held through the change all the
  // same, so nothing the change draws can carry the reader off: the message named — the one a finger
  // holds — or else the first one in view stays where it stood, and a reader at the room's end stays at
  // the end.
  async function keepFeedStill(change: () => void, key: string | null = null): Promise<void> {
    const element = scroller();

    if (element === null) {
      change();

      return;
    }

    const place = feedPlace(element, key);

    change();
    await nextTick();
    place.putBack();
  }

  // Where the reader stands in the feed, and what puts them back there once the rows around them
  // have moved: at the room's end, or the message named — else the first one in view — at the height
  // it stood. Putting back lands in the same place however often it runs.
  function feedPlace(element: HTMLElement, key: string | null = null): { atEnd: boolean; putBack: () => void } {
    const atEnd = key === null && !roomFeed.newer.value && element.scrollHeight - element.scrollTop - element.clientHeight <= 1;
    const held = key ?? firstMessageInView(element);
    const rowTop = (): number | null => (held === null ? null : (element.querySelector(`[data-message="${held}"]`)?.getBoundingClientRect().top ?? null));
    const was = rowTop();

    return {
      atEnd,
      putBack() {
        if (atEnd) {
          bottom?.jump();

          return;
        }

        const now = rowTop();

        if (was !== null && now !== null) {
          element.scrollTop += now - was;
        }
      },
    };
  }

  // A video taken full screen takes the feed's end with it, and the bottom test reads a reader in the
  // middle as standing at the end; one who was not there is let go of following once put back.
  function fullscreenPlace(element: HTMLElement): () => void {
    const place = feedPlace(element);

    return () => {
      place.putBack();

      if (!place.atEnd) {
        bottom?.release();
      }
    };
  }

  function firstMessageInView(element: HTMLElement): string | null {
    const top = element.getBoundingClientRect().top;

    for (const row of element.querySelectorAll<HTMLElement>("[data-message]")) {
      if (row.getBoundingClientRect().bottom > top) {
        return row.getAttribute("data-message");
      }
    }

    return null;
  }

  return { openAt, rowLine, rowOf, jumpToDay, jumpTo, scrollToBottom, followAfterRender, onScroll, startAt, keepFeedStill, fullscreenPlace, bottom: () => bottom, holdEnd, letEndGo };
}
