<template>
  <!-- A right press or a held finger on a room of a room list stands that room's own menu (docs/web.md, 「A room's menu
       in a room list」): its information, its pins, its supervisor's session handed over or reset in its default room, the clearing of its record in any other, and leaving it or removing its
       registration, each only where the reader may. One menu serves every row the surface holds, drawn apart from the
       list; which room it was asked over is read off the press, from the row's `data-room-row`. -->
  <PointMenu ref="menu" @update:open="onMenu" />
  <div ref="surface" @pointerdown.capture="notePointer" @contextmenu="ask" @click.capture="swallowLift">
    <slot />
  </div>
  <AgentSessionDialog v-model:open="sessionOpen" :ask="sessionAsk" />
  <RoomRemovalDialog v-if="removing !== null" v-model:open="removalOpen" :chat-id="removing.chatId" :title="removing.title" />
</template>

<script setup lang="ts">
import { useHoldMenu } from "bmo-ui/app/domain/holdmenu";
import { useIsland } from "bmo-ui/app/domain/island";
import { roomMayWrite, useAdministrator, useSignedUser } from "~/domain/access";
import { roomSessionItems } from "~/domain/agent-session";
import { useConfirm } from "~/domain/confirm";
import { pinOffers, useOwnPinnedRooms } from "~/domain/pinned-rooms";
import { useRoomClear } from "~/domain/room-clear";
import { useHeldRoomList } from "~/domain/room-list";
import { removalOffered } from "~/domain/room-removal";
import { useSectionAccess, useSectionAccessReady } from "~/domain/section-access";

import type { ContextMenuItem } from "@nuxt/ui";
import type { RoomEntry, RoomGovernance, RoomSessionActs } from "#shared/types";
import type { AgentSessionAsk } from "~/domain/agent-session";

const { t } = useI18n();
const route = useRoute();
const island = useIsland(t);
const askFirst = useConfirm();
const clearRecord = useRoomClear();
const administrator = useAdministrator();
const signedUser = useSignedUser();
const access = useSectionAccess();
const accessReady = useSectionAccessReady();
const { data: listedRooms } = useHeldRoomList();
// The rooms the reader pinned for themselves, which the menu both reads and writes.
const ownPins = useOwnPinnedRooms();

const surface = useTemplateRef<HTMLElement>("surface");
const menu = useTemplateRef<{ openAt: (acts: ContextMenuItem[][], at: { x: number; y: number }) => void; refill: (acts: ContextMenuItem[][]) => void }>("menu");

const sessionAsk = ref<AgentSessionAsk | null>(null);
const sessionOpen = ref(false);
const removalOpen = ref(false);
// The room whose registration the removal dialog removes, kept while it stands open.
const removing = ref<{ chatId: number; title: string } | null>(null);

// What the reader may do to one room, read for the pressed room alone while its menu stands: a read that fails offers
// nothing it would have opened, so no act stands that the routes would refuse.
interface RoomActs {
  entry: RoomEntry;
  governs: boolean;
  session: RoomSessionActs;
}

const NO_ENTRY: RoomEntry = { letIn: false, takeOut: false, messenger: false, leaves: false };

async function readActs(chatId: number): Promise<RoomActs> {
  const [entry, governance, agents] = await Promise.all([
    $fetch<RoomEntry>(`/api/rooms/${chatId}/entry`).catch(() => NO_ENTRY),
    $fetch<RoomGovernance>(`/api/rooms/${chatId}/governance`).catch(() => ({ governs: false })),
    $fetch<RoomSessionActs>(`/api/rooms/${chatId}/session-agents`).catch((): RoomSessionActs => ({ ownRoom: false, agents: [], live: false }))
  ]);

  return { entry, governs: governance.governs, session: agents };
}

// The menu's height with every entry the reads can add, seven in three groups.
const FILLED_MENU_PX = 280;

// Only the latest press fills the menu: one asked over another room while the first's reads were out wins.
let asked = 0;
let menuOpen = false;

// A right press over the list, or the held finger's: never the browser's own menu, and the room's menu where the press
// landed on a room's row. A press already turned away is left alone.
async function ask(event: MouseEvent): Promise<void> {
  if (event.defaultPrevented) return;

  const row = (event.target as Element | null)?.closest("[data-room-row]");
  const chatId = Number(row?.getAttribute("data-room-row") ?? Number.NaN);

  if (!Number.isSafeInteger(chatId)) return;

  event.preventDefault();

  const mine = ++asked;
  // Too low to grow downwards, the menu stands above the press: grown past the edge it would move up under the pointer.
  const y = event.clientY + FILLED_MENU_PX > window.innerHeight ? Math.max(0, event.clientY - FILLED_MENU_PX) : event.clientY;

  menu.value?.openAt(roomActs(chatId, null), { x: event.clientX, y });

  const acts = await readActs(chatId);

  if (mine !== asked || !menuOpen) return;

  menu.value?.refill(roomActs(chatId, acts));
}

// The room's acts in their groups: what only reads first, the session's two acts apart, and what takes the room away
// from the reader last, in the error colour. While the reads are out, a loading entry stands last in place of the two
// groups they decide, so nothing above it moves as they arrive.
function roomActs(chatId: number, acts: RoomActs | null): ContextMenuItem[][] {
  const room = listedRooms.value?.find((one) => one.chatId === chatId);
  const title = room?.title ?? String(chatId);
  // As the room's own screen judges it (docs/web.md, 「Access」): the room changeable at all, and the reader's rooms
  // section writing.
  const roomWritable = room?.writable !== false;

  const pinning: ContextMenuItem[] = room === undefined
    ? []
    : pinOffers(
        { everyone: room.pinned, mine: ownPins.rooms.value.includes(chatId) },
        { manages: administrator.value && roomWritable, ownRead: !ownPins.reading.value }
      ).map(({ whose, on }) => ({
        label: whose === "mine"
          ? t(on ? "room.action.pin_mine" : "room.action.unpin_mine")
          : t(on ? "room.action.pin_everyone" : "room.action.unpin_everyone"),
        icon: on ? "i-material-symbols-keep-outline" : "i-material-symbols-keep-off-outline",
        onSelect: () => void (whose === "mine" ? pinMine(chatId, on) : pin(chatId, on))
      }));

  const reading: ContextMenuItem[] = [{ label: t("room.action.info"), icon: "i-material-symbols-info-outline", onSelect: () => void openInfo(chatId) }, ...pinning];

  if (acts === null) return [reading, [{ label: t("common.status.loading"), loading: true, disabled: true }]];

  const writable = roomWritable && roomMayWrite(access.value, administrator.value, accessReady.value);
  const removable = removalOffered(administrator.value && roomWritable && acts.governs && writable, room);
  const leaves = writable && acts.entry.leaves && signedUser.value !== null;
  const takesAway: ContextMenuItem[] = [
    ...(leaves ? [{ label: t("members.action.leave"), icon: "i-material-symbols-logout", color: "error" as const, onSelect: () => void leave(chatId, title) }] : []),
    ...(removable
      ? [{ label: t("room.action.remove_registration"), icon: "i-material-symbols-delete-outline", color: "error" as const, onSelect: () => openRemoval(chatId, title) }]
      : [])
  ];
  const session = roomSessionItems(t, acts.session, chatId, acts.governs && writable, (one) => {
    sessionAsk.value = one;
    sessionOpen.value = true;
  }, () => void clearRecord(chatId, title));

  return [reading, session, takesAway].filter((group) => group.length > 0);
}

// The reader's own pin set or let go: the room joins the end of their own order, or leaves it.
async function pinMine(chatId: number, on: boolean): Promise<void> {
  const order = ownPins.rooms.value.filter((one) => one !== chatId);

  await ownPins.keep(on ? [...order, chatId] : order);
}

// The room information opens on the room's own screen, which holds what the sheet reads.
async function openInfo(chatId: number): Promise<void> {
  await navigateTo({ path: `/rooms/${chatId}`, query: { info: "members" } });
}

// The room pinned or let go; the receiver writes the order, and every room list reads it again from there.
async function pin(chatId: number, on: boolean): Promise<void> {
  try {
    await $fetch(`/api/rooms/${chatId}/pin`, { method: "POST", body: { pinned: on } });
    await refreshNuxtData("rooms");
  } catch (error) {
    island.fail(error, t(on ? "room.error.pin_failed" : "room.error.unpin_failed"));
  }
}

function openRemoval(chatId: number, title: string): void {
  removing.value = { chatId, title };
  removalOpen.value = true;
}

// Leaving is asked first, as every act that takes something away is; once left, the room drops from every list, and a
// screen standing in it goes home.
async function leave(chatId: number, title: string): Promise<void> {
  const me = signedUser.value;

  if (me === null) return;

  const going = await askFirst({
    title: t("room.message.leave_ask"),
    item: title,
    effect: t("room.message.leave_note"),
    confirm: t("members.action.leave")
  });

  if (!going) return;

  try {
    await $fetch(`/api/rooms/${chatId}/accounts/${me}`, { method: "DELETE" });
  } catch (error) {
    island.fail(error, t("room.error.leave_failed"));
    return;
  }

  island.say({ title: t("room.message.left"), description: title, tone: "success" });

  if (route.path === `/rooms/${chatId}`) await navigateTo("/");

  await refreshNuxtData("rooms");
}

// A held finger opens the menu through the console's one long press; the finger's lift that follows is not also a
// press on the row under it, which would open the room.
useHoldMenu({ surface: () => surface.value });

const AFTER_MENU_MS = 1500;
let menuHeldAt = 0;
let pressedBy = "mouse";

function notePointer(event: PointerEvent): void {
  pressedBy = event.pointerType;
}

function onMenu(open: boolean): void {
  menuOpen = open;

  if (open && pressedBy === "touch") menuHeldAt = Date.now();
}

function swallowLift(event: MouseEvent): void {
  if (Date.now() - menuHeldAt < AFTER_MENU_MS) {
    event.preventDefault();
    event.stopPropagation();
    menuHeldAt = 0;
  }
}
</script>
