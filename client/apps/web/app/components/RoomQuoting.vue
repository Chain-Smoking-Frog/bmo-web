<template>
  <!-- Quoting passages of the room's messages (docs/web.md, the room screen's section on quoting passages). Words
       chosen in a bubble raise an icon-only menu beside them with copy and quote; quoting opens a box that takes words
       to put on the passage and adds it to the next message, or sends it at once as a reply. Ctrl (Meta) drags add
       more passages to the waiting selection. Every passage waiting in the box, and every passage of the reader's own
       messages, stays marked where it stands in its bubble; pointing at a mark, or pressing it on a touch screen, shows
       the words put on it with a way to change or delete them. Both boxes take presses of their own: the box is raised
       from a message's menu, whose closing keeps the page's pointer lock for a moment, and it stands as the layer the
       reader is on. -->
  <Teleport to="body">
    <div
      v-if="open === null && pending.length > 0 && menuPlace !== null"
      ref="quoteMenu"
      data-quote-menu
      class="pointer-events-auto fixed z-(--bmo-layer-popper) flex items-center gap-1 rounded-md border border-default bg-elevated p-1 shadow-md"
      :style="{ top: `${menuPlace.top}px`, left: `${menuPlace.left}px` }"
      @pointerdown.prevent
      @mousedown.prevent
    >
      <UTooltip :text="$t('common.action.copy')">
        <UButton icon="i-material-symbols-content-copy-outline" color="neutral" variant="ghost" square :aria-label="$t('common.action.copy')" @click="copyPending" />
      </UTooltip>
      <UTooltip :text="$t('room.action.quote')">
        <UButton icon="i-material-symbols-format-quote-outline" color="neutral" variant="ghost" square :aria-label="$t('room.action.quote')" @click="startQuote" />
      </UTooltip>
    </div>

    <div
      v-if="open !== null && place !== null"
      ref="panel"
      data-quote-panel
      role="dialog"
      :aria-label="$t('room.aria.quote_panel')"
      class="pointer-events-auto fixed z-(--bmo-layer-popper) flex w-[min(22rem,calc(100vw-1rem))] flex-col gap-2 overflow-y-auto rounded-md border border-default bg-elevated p-2 shadow-md"
      :style="{ top: `${place.top}px`, left: `${place.left}px`, maxHeight: `${panelMax}px` }"
      @keydown.esc.stop="guard.leave"
    >
      <UTextarea
        ref="noteBox"
        v-model="note"
        :rows="1"
        autoresize
        :maxrows="6"
        :placeholder="$t('room.placeholder.quote_note')"
        :aria-label="$t('room.aria.quote_note')"
        class="w-full"
        @keydown.enter="onEnter"
      />
      <div class="flex flex-wrap justify-end gap-2">
        <template v-if="open.mode === 'new'">
          <UTooltip :text="$t('room.label.quote_send_hint')">
            <UButton color="neutral" variant="soft" size="sm" icon="i-material-symbols-reply" :label="$t('room.action.quote_send')" @click="sendNow" />
          </UTooltip>
          <UButton color="primary" size="sm" icon="i-material-symbols-add" :label="$t('room.action.quote_add')" @click="addToMessage" />
        </template>
        <template v-else>
          <UButton color="neutral" variant="ghost" size="sm" :label="$t('common.action.cancel')" @click="guard.leave" />
          <UButton color="primary" size="sm" :label="$t('common.action.save')" @click="saveNote" />
        </template>
      </div>
    </div>

    <div
      v-else-if="hovered !== null && hoverPlace !== null"
      ref="popover"
      data-quote-note
      class="pointer-events-auto fixed z-(--bmo-layer-popper) flex max-h-[min(50dvh,20rem)] max-w-[min(22rem,calc(100vw-1rem))] items-start gap-1 overflow-y-auto rounded-md border border-default bg-elevated py-1 ps-3 pe-1 shadow-md"
      :style="{ top: `${hoverPlace.top}px`, left: `${hoverPlace.left}px` }"
      @pointerenter="overPopover = true"
      @pointerleave="leavePopover"
    >
      <p class="min-w-0 flex-1 py-1 text-sm whitespace-pre-wrap" :class="hovered.mark.quote.note === '' ? 'text-muted' : 'text-default'">
        {{ hovered.mark.quote.note === "" ? $t("room.status.quote_no_note") : hovered.mark.quote.note }}
      </p>
      <UTooltip :text="$t('room.action.quote_edit')">
        <UButton icon="i-material-symbols-edit-outline" color="neutral" variant="ghost" size="xs" :aria-label="$t('room.action.quote_edit')" @click="editMark(hovered)" />
      </UTooltip>
      <UTooltip :text="$t('room.action.quote_delete')">
        <UButton icon="i-material-symbols-delete-outline" color="neutral" variant="ghost" size="xs" :aria-label="$t('room.action.quote_delete')" @click="deleteMark(hovered)" />
      </UTooltip>
    </div>
  </Teleport>
</template>

<script setup lang="ts">
import { copyText } from "~/domain/copy";
import { messageQuotes, passageQuote } from "~/domain/passage-quotes";
import { QUOTE_SELECTING } from "~/domain/quote-selecting";
import { useQuoteSources } from "~/domain/quote-sources";
import { passageRange } from "~/domain/passage-range";
import { quoteText } from "~/domain/room";
import { useCloseGuard } from "bmo-ui/app/domain/form-save";
import { useIsland } from "bmo-ui/app/domain/island";
import { useBackClose } from "bmo-ui/app/domain/layers";
import { TOUCH_QUERY } from "bmo-ui/app/domain/prompt";
import { useNarrow } from "bmo-ui/app/domain/screen";

import type { MessageQuote, PassageQuote } from "~/domain/passage-quotes";
import type { FeedItem } from "~/domain/room";

const props = defineProps<{ root: HTMLElement | null | undefined; items: readonly FeedItem[] }>();

const quotes = defineModel<PassageQuote[]>("quotes", { required: true });

// `send` is one or several passages sent at once as a reply; `rewrite` a passage of the reader's own sent message
// given new words, or taken out where they are null.
// `close` is the box given up with no passage added, which ends the asking that opened it.
const emit = defineEmits<{
  send: [quotes: PassageQuote[]];
  rewrite: [rowKey: string, at: number, note: string | null];
  close: [];
}>();

const { t } = useI18n();
const island = useIsland(t);
const quoteSelecting = inject(QUOTE_SELECTING, null);

// A passage marked in its bubble: one waiting in the box, or one a message of the reader's own carries.
type Mark = { kind: "waiting"; quote: PassageQuote } | { kind: "sent"; rowKey: string; at: number; quote: MessageQuote };

interface Drawn {
  mark: Mark;
  range: Range;
}

// A run of words chosen in one message's bubble: the message whose words they came from, the range and its words.
interface Segment {
  item: FeedItem;
  range: Range;
  text: string;
}

// What the box beside the words is open on: words just chosen, or a marked passage whose words are being changed.
type Open = { mode: "new"; chosen: Segment[] } | { mode: "edit"; drawn: Drawn };

interface Place {
  top: number;
  left: number;
}

const MARKS = "bmo-quote";
const CHOSEN = "bmo-quote-chosen";
const GAP = 8;

const open = shallowRef<Open | null>(null);
// The passages chosen and waiting for the selection menu's copy or quote act.
const pending = shallowRef<Segment[]>([]);
const menuPlace = ref<Place | null>(null);
const note = ref("");
// The words the box opened with, so a box whose words were changed asks before they are thrown away.
const opened = ref("");
const place = ref<Place | null>(null);
// How tall the box may stand: the visible screen's height less a gap at either end, so it fits above a phone's
// keyboard and scrolls inside itself where its words run long.
const panelMax = ref(720);
const hovered = shallowRef<Drawn | null>(null);
const hoverPlace = ref<Place | null>(null);
const overPopover = ref(false);
const panel = useTemplateRef<HTMLElement>("panel");
const popover = useTemplateRef<HTMLElement>("popover");
const quoteMenu = useTemplateRef<HTMLElement>("quoteMenu");
const noteBox = useTemplateRef<{ textareaRef?: HTMLTextAreaElement }>("noteBox");
let drawn: Drawn[] = [];

let multiDrag = false;

function syncSelecting(): void {
  if (quoteSelecting !== null) quoteSelecting.value = multiDrag || pending.value.length > 1;
}
// On a touch screen Enter breaks the line and the buttons act.
const touch = useNarrow(TOUCH_QUERY);

// Esc, Back and the cancel close the box, asking first where its words were changed; a press elsewhere, or other
// words chosen, leave a changed box standing rather than throw its words away.
const typed = computed(() => note.value.trim() !== opened.value.trim());
const guard = useCloseGuard(
  computed({
    get: () => open.value !== null,
    set: (value) => {
      if (value) return;

      const asking = open.value?.mode === "new";

      close();
      if (asking) emit("close");
    }
  }),
  () => typed.value,
  t
);

// Back closes the box, the waiting selection menu, or the words shown over a mark, before anything under them.
useBackClose(computed(() => open.value !== null), () => void guard.leave());
useBackClose(computed(() => open.value === null && pending.value.length > 0), () => clearPending());
useBackClose(computed(() => open.value === null && hovered.value !== null), () => {
  hovered.value = null;
});

// The passages of the reader's own messages, read once for each words and read again once the source lines of every
// language are known.
const quoteSource = useQuoteSources();
const readCache = new Map<string, ReturnType<typeof messageQuotes>>();
let readBy: unknown = null;

function quotesOf(text: string): ReturnType<typeof messageQuotes> {
  if (readBy !== quoteSource.value) {
    readCache.clear();
    readBy = quoteSource.value;
  }

  if (!readCache.has(text)) readCache.set(text, messageQuotes(text, quoteSource.value));

  return readCache.get(text) ?? null;
}

const marks = computed<Mark[]>(() => [
  ...quotes.value.map((quote): Mark => ({ kind: "waiting", quote })),
  ...props.items.flatMap((item) =>
    item.look.side !== "right" || item.messageId === null || item.deleted === true
      ? []
      : (quotesOf(item.text)?.quotes ?? []).map((quote, at): Mark => ({ kind: "sent", rowKey: item.key, at, quote }))
  )
]);

const keyOfMessage = computed(() => new Map(props.items.flatMap((item) => (item.messageId === null ? [] : [[item.messageId, item.key] as const]))));

// The words of a row the feed draws, the block a passage is chosen in and found again.
function wordsOf(rowKey: string): HTMLElement | null {
  return props.root?.querySelector<HTMLElement>(`[data-message="${CSS.escape(rowKey)}"] div[data-words]`) ?? null;
}

function highlights(): HighlightRegistry | null {
  return typeof CSS !== "undefined" && "highlights" in CSS ? CSS.highlights : null;
}

// Every mark stood again over the words as the feed draws them now.
function draw(): void {
  const registry = highlights();

  drawn = marks.value.flatMap((mark) => {
    const rowKey = keyOfMessage.value.get(mark.quote.messageId);
    const words = rowKey === undefined ? null : wordsOf(rowKey);
    const range = words === null ? null : passageRange(words, mark.quote.text);

    return range === null ? [] : [{ mark, range }];
  });

  if (registry === null) return;

  registry.set(MARKS, new Highlight(...drawn.map((one) => one.range)));

  const chosen = open.value?.mode === "new" ? open.value.chosen.map((segment) => segment.range) : pending.value.map((segment) => segment.range);

  if (chosen.length === 0) registry.delete(CHOSEN);
  else registry.set(CHOSEN, new Highlight(...chosen));
}

let drawFrame = 0;

function drawSoon(): void {
  if (drawFrame !== 0) return;

  drawFrame = requestAnimationFrame(() => {
    drawFrame = 0;
    draw();
  });
}

let watcher: MutationObserver | null = null;

watch(
  () => props.root,
  (root) => {
    watcher?.disconnect();
    watcher = null;

    if (!root) return;

    watcher = new MutationObserver(drawSoon);
    watcher.observe(root, { childList: true, subtree: true, characterData: true });
    drawSoon();
  },
  { immediate: true, flush: "post" }
);

watch([marks, open, pending], drawSoon, { flush: "post" });
watch([pending, open], () => syncSelecting());

// The screen a finger reaches, which a phone's keyboard and its address bar shrink without changing the layout
// viewport a fixed box would otherwise be measured against.
function viewport(): { top: number; left: number; width: number; height: number } {
  const view = window.visualViewport;

  return view === null ? { top: 0, left: 0, width: innerWidth, height: innerHeight } : { top: view.offsetTop, left: view.offsetLeft, width: view.width, height: view.height };
}

// The place a box of the given size stands beside a rectangle: under it where the visible screen has room, over it
// otherwise, and always inside the visible screen.
function placeBy(anchor: DOMRect, size: { width: number; height: number }, above = false): Place {
  const view = viewport();
  const bottom = view.top + view.height;
  const right = view.left + view.width;
  const roomBelow = bottom - anchor.bottom - GAP;
  const over = above ? anchor.top - GAP >= size.height : roomBelow < size.height;
  const top = over ? anchor.top - GAP - size.height : anchor.bottom + GAP;
  const left = Math.min(Math.max(anchor.left, view.left + GAP), right - size.width - GAP);

  return { top: Math.max(view.top + GAP, Math.min(top, bottom - size.height - GAP)), left: Math.max(view.left + GAP, left) };
}

async function placePanel(): Promise<void> {
  const current = open.value;

  if (current === null) return;

  const anchor = current.mode === "new" ? current.chosen.at(-1)!.range.getBoundingClientRect() : current.drawn.range.getBoundingClientRect();

  panelMax.value = Math.max(120, viewport().height - GAP * 2);
  place.value ??= { top: -9999, left: -9999 };
  await nextTick();

  const box = panel.value?.getBoundingClientRect();

  place.value = placeBy(anchor, { width: box?.width ?? 352, height: box?.height ?? 100 });
}

// The selection menu stands beside the last passage chosen, inside the visible screen.
async function placeMenu(): Promise<void> {
  const last = pending.value.at(-1);

  if (last === undefined) {
    menuPlace.value = null;

    return;
  }

  const anchor = last.range.getBoundingClientRect();

  menuPlace.value ??= { top: -9999, left: -9999 };
  await nextTick();

  const box = quoteMenu.value?.getBoundingClientRect();

  menuPlace.value = placeBy(anchor, { width: box?.width ?? 80, height: box?.height ?? 36 });
}

async function placePopover(): Promise<void> {
  const current = hovered.value;

  if (current === null) return;

  const rects = [...current.range.getClientRects()];
  const anchor = rects[0] ?? current.range.getBoundingClientRect();

  hoverPlace.value ??= { top: -9999, left: -9999 };
  await nextTick();

  const box = popover.value?.getBoundingClientRect();

  hoverPlace.value = placeBy(anchor, { width: box?.width ?? 240, height: box?.height ?? 40 }, true);
}

function close(): void {
  open.value = null;
  place.value = null;
  note.value = "";
  opened.value = "";
}

function clearPending(): void {
  pending.value = [];
  menuPlace.value = null;
  getSelection()?.removeAllRanges();
  syncSelecting();
}

async function copyPending(): Promise<void> {
  const text = pending.value.map((segment) => segment.text).join("\n\n");
  const copied = await copyText(text);

  island.say(copied ? { title: t("room.message.text_copied"), tone: "success" } : { title: t("common.error.copy_failed"), tone: "error" });
  clearPending();
}

function startQuote(): void {
  if (pending.value.length === 0) return;

  const chosen = pending.value.map((segment) => ({ ...segment, range: segment.range.cloneRange() }));

  pending.value = [];
  menuPlace.value = null;
  syncSelecting();
  hovered.value = null;
  note.value = "";
  opened.value = "";
  open.value = { mode: "new", chosen };
  getSelection()?.removeAllRanges();
  void placePanel();
}

function inside(element: HTMLElement | null, node: Node | null): boolean {
  return element !== null && node !== null && element.contains(node);
}

// Words the feed draws, or the words of a paste's dialog, which stands outside the feed but is stamped as its message's.
function quotable(words: HTMLElement): boolean {
  return inside(props.root ?? null, words) || words.closest("[data-paste-sheet]") !== null;
}

// The reader's selection, read where it has settled: words chosen inside the words of one message fill the waiting
// passages and raise the selection menu on them. A Ctrl drag adds another passage to those waiting; a plain drag
// replaces them with the one just chosen.
function readSelection(add: boolean): void {
  if (inside(panel.value, document.activeElement) || (open.value !== null && typed.value)) return;

  const selection = getSelection();
  const range = selection === null || selection.rangeCount === 0 || selection.isCollapsed ? null : selection.getRangeAt(0);
  const words = range === null ? null : closestWords(range.startContainer);
  const row = words?.closest<HTMLElement>("[data-message]") ?? null;
  const item = row === null ? undefined : props.items.find((one) => one.key === row.dataset.message);
  const text = selection?.toString().trim() ?? "";

  if (range === null || words === null || closestWords(range.endContainer) !== words || !quotable(words) || item === undefined || item.messageId === null || item.deleted === true || text === "") {
    return;
  }

  const segment: Segment = { item, range: range.cloneRange(), text };

  hovered.value = null;

  if (add) {
    if (!pending.value.some((one) => one.item.key === item.key && one.text === text)) pending.value = [...pending.value, segment];

    getSelection()?.removeAllRanges();
  } else {
    pending.value = [segment];
  }

  menuPlace.value = null;
  syncSelecting();
  void placeMenu();
}

function closestWords(node: Node): HTMLElement | null {
  const element = node instanceof HTMLElement ? node : node.parentElement;

  return element?.closest<HTMLElement>("div[data-words]") ?? null;
}

let pressing = false;
let pressingUi = false;
let settling = false;

function onPointerDown(event: PointerEvent): void {
  pressing = true;

  const target = event.target as Node | null;

  if (inside(panel.value, target) || inside(quoteMenu.value, target) || inside(popover.value, target)) {
    pressingUi = true;

    return;
  }

  // A right press leaves a waiting selection and its menu as they stand.
  if (event.pointerType === "mouse" && event.button !== 0) {
    pressingUi = true;

    return;
  }

  pressingUi = false;

  if (open.value?.mode === "edit" && !typed.value) close();
  if (open.value?.mode === "new" && !typed.value) close();
  if (hovered.value !== null && event.pointerType !== "mouse") hovered.value = null;

  const words = target === null ? null : closestWords(target);
  const modifier = event.ctrlKey || event.metaKey;

  if (modifier && words !== null && quotable(words)) {
    multiDrag = true;
    syncSelecting();
  } else if (pending.value.length > 0) {
    clearPending();
  }
}

function onPointerUp(event: PointerEvent): void {
  pressing = false;

  if (pressingUi) {
    pressingUi = false;
    multiDrag = false;
    syncSelecting();

    return;
  }

  // A press on a touch screen shows the words put on a mark it lands on.
  if (event.pointerType !== "mouse" && open.value === null && pending.value.length === 0 && getSelection()?.isCollapsed !== false) {
    const hit = markAt(event.clientX, event.clientY);

    if (hit !== null) {
      multiDrag = false;
      syncSelecting();
      hovered.value = hit;
      void placePopover();

      return;
    }
  }

  const add = multiDrag || event.ctrlKey || event.metaKey;

  settling = true;
  setTimeout(() => {
    settling = false;
    multiDrag = false;
    readSelection(add);
    syncSelecting();
  }, 0);
}

// The browser takes the pointer stream away from the page the moment it claims the gesture for itself — a scroll,
// or the selection a held finger makes on the words of a quoting row — and ends it with a cancel and no up. The
// press is released all the same, so the words the browser went on to choose still raise the menu.
function onPointerCancel(): void {
  pressing = false;
  multiDrag = false;
  settling = true;
  setTimeout(() => {
    settling = false;
    readSelection(false);
    syncSelecting();
  }, 0);
}

function onSelectionChange(): void {
  if (!pressing && !settling) readSelection(false);
}

function markAt(x: number, y: number): Drawn | null {
  return drawn.find((one) => [...one.range.getClientRects()].some((rect) => x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom)) ?? null;
}

let pointFrame = 0;

// Pointing at a mark shows the words put on it; the words stay while the pointer is on the mark or on them.
function onPointerMove(event: PointerEvent): void {
  if (event.pointerType !== "mouse" || pointFrame !== 0) return;

  const { clientX, clientY } = event;

  pointFrame = requestAnimationFrame(() => {
    pointFrame = 0;

    if (open.value !== null || pressing) return;

    const hit = markAt(clientX, clientY);

    if (hit !== null && hit.range !== hovered.value?.range) {
      hovered.value = hit;
      void placePopover();
    } else if (hit === null && !overPopover.value && !nearPopover(clientX, clientY)) {
      hovered.value = null;
    }
  });
}

// Whether the pointer is on its way between a mark and its words: inside the words' box or the gap beside it.
function nearPopover(x: number, y: number): boolean {
  const box = popover.value?.getBoundingClientRect();

  return box !== undefined && x >= box.left - GAP && x <= box.right + GAP && y >= box.top - GAP * 2 && y <= box.bottom + GAP * 2;
}

function leavePopover(): void {
  overPopover.value = false;
}

function onScroll(): void {
  if (open.value !== null) void placePanel();
  if (pending.value.length > 0) void placeMenu();
  if (hovered.value !== null) hovered.value = null;
}

// Esc closes the selection menu and its waiting passages; Ctrl+Enter, while words just chosen wait on the box,
// sends them at once; a key typed in a field stays the field's.
function onKeyDown(event: KeyboardEvent): void {
  if (event.key === "Escape" && open.value === null && pending.value.length > 0) {
    event.preventDefault();
    event.stopImmediatePropagation();
    clearPending();

    return;
  }

  const typing = event.target instanceof HTMLElement && event.target.closest("textarea, input, [contenteditable]") !== null;

  if (event.key === "Enter" && (event.ctrlKey || event.metaKey) && open.value?.mode === "new" && !typing) {
    event.preventDefault();
    sendNow();
  }
}

// Enter in the box adds the passage, or keeps the changed words; Ctrl+Enter sends it at once; Shift+Enter, and Enter
// on a touch screen, breaks the line.
function onEnter(event: KeyboardEvent): void {
  if (event.isComposing || event.shiftKey || (touch.value && !event.ctrlKey && !event.metaKey)) return;

  event.preventDefault();

  if ((event.ctrlKey || event.metaKey) && open.value?.mode === "new") sendNow();
  else if (open.value?.mode === "new") addToMessage();
  else saveNote();
}

function chosenQuotes(note: string): PassageQuote[] {
  const current = open.value;

  if (current?.mode !== "new") return [];

  const segments = current.chosen
    .filter((segment) => segment.item.messageId !== null)
    .sort((one, other) => one.range.compareBoundaryPoints(Range.START_TO_START, other.range));

  return segments.map((segment, at) => {
    const { item } = segment;
    const messageId = item.messageId!;

    // The words the source line names the message by are what a reply to it would show: its caption, or the word for
    // what it carried where it said nothing.
    const said = quoteText(t, {
      messageId,
      scope: "message",
      senderName: item.senderName,
      text: item.text,
      literal: item.literal,
      pictured: item.imageUrl !== null,
      ...(item.stickerPicture === true ? { sticker: true } : {}),
      attachment: item.attachments?.[0] ?? null
    }).words;

    return passageQuote(t, messageId, item.senderName, said, segment.text, at === segments.length - 1 ? note : "");
  });
}

function addToMessage(): void {
  const made = chosenQuotes(note.value);

  if (made.length === 0) return;

  quotes.value = [...quotes.value, ...made];
  close();
  getSelection()?.removeAllRanges();
}

function sendNow(): void {
  const made = chosenQuotes(note.value);

  if (made.length === 0) return;

  emit("send", made);
  close();
  getSelection()?.removeAllRanges();
}

function editMark(target: Drawn): void {
  hovered.value = null;
  overPopover.value = false;
  note.value = target.mark.quote.note;
  opened.value = target.mark.quote.note;
  open.value = { mode: "edit", drawn: target };
  void placePanel().then(() => noteBox.value?.textareaRef?.focus());
}

function saveNote(): void {
  const current = open.value;

  if (current?.mode !== "edit") return;

  const mark = current.drawn.mark;

  if (mark.kind === "waiting") {
    quotes.value = quotes.value.map((one) => (one.key === mark.quote.key ? { ...one, note: note.value.trim() } : one));
  } else if (note.value.trim() !== mark.quote.note) {
    emit("rewrite", mark.rowKey, mark.at, note.value);
  }

  close();
}

function deleteMark(target: Drawn): void {
  const mark = target.mark;

  hovered.value = null;
  overPopover.value = false;

  if (mark.kind === "waiting") quotes.value = quotes.value.filter((one) => one.key !== mark.quote.key);
  else emit("rewrite", mark.rowKey, mark.at, null);
}

onMounted(() => {
  document.addEventListener("selectionchange", onSelectionChange);
  document.addEventListener("pointerdown", onPointerDown, true);
  document.addEventListener("pointerup", onPointerUp, true);
  document.addEventListener("pointercancel", onPointerCancel, true);
  document.addEventListener("pointermove", onPointerMove, { passive: true });
  document.addEventListener("scroll", onScroll, true);
  // A phone's keyboard, or its address bar folding away, changes the visible screen without a scroll: the box is
  // placed again so it stays within what a finger can reach.
  window.visualViewport?.addEventListener("resize", onScroll);
  window.visualViewport?.addEventListener("scroll", onScroll);
  document.addEventListener("keydown", onKeyDown);
});

onBeforeUnmount(() => {
  document.removeEventListener("selectionchange", onSelectionChange);
  document.removeEventListener("pointerdown", onPointerDown, true);
  document.removeEventListener("pointerup", onPointerUp, true);
  document.removeEventListener("pointercancel", onPointerCancel, true);
  document.removeEventListener("pointermove", onPointerMove);
  document.removeEventListener("scroll", onScroll, true);
  window.visualViewport?.removeEventListener("resize", onScroll);
  window.visualViewport?.removeEventListener("scroll", onScroll);
  document.removeEventListener("keydown", onKeyDown);
  watcher?.disconnect();
  cancelAnimationFrame(drawFrame);
  cancelAnimationFrame(pointFrame);
  highlights()?.delete(MARKS);
  highlights()?.delete(CHOSEN);
  if (quoteSelecting !== null) quoteSelecting.value = false;
});
</script>

