<!-- The sidebar's rooms under their heading (docs/web.md, 「Sidebar」): moving lists keyed by each room's own
     address, so a room a message lifts up the list slides there from where it stood and the rooms it passes slide
     down. The menu keys its rows by their position, which would hand one room's row to the next as the order changes,
     so each room is a menu of its own one entry in a row of a moving list, and the rooms stand together under one
     navigation landmark. A room's row is a part of its own, drawn again only when its entry changed.

     The rooms stand in three runs. First the rooms the administrator pinned for everyone, in the order the receiver
     keeps for the whole deployment. Then the rooms the reader pinned for themselves, under the pinned heading and in
     the reader's own order, and every other room beneath them in the order the room list stands them in. Those last
     two are one sortable list, so a row carried by its handle from the rest into the reader's run is pinned where it
     lands, one carried out of the run is let go, and one carried within the run is reordered (「Changing an
     order」). Where nothing is pinned the run is one line saying so, which is where the first pin lands. The runs part
     at one line, drawn by the first row of the rest wherever a row of the reader's run stands above it, which the
     rows the two runs stand as say (`#shared/pinned-rooms`'s `roomRuns`). -->
<template>
  <nav :aria-label="heading" class="flex flex-col">
    <div class="flex items-center">
      <UNavigationMenu as="div" class="min-w-0 flex-1" :items="[{ label: heading, type: 'label' }]" :collapsed="collapsed" orientation="vertical" />
      <!-- Beside the heading, the heading's grey icon at every width: the new chat button, a chooser between the
           ways the reader may bring a room in where they have more than one, and the one way itself where they have
           one. -->
      <div v-if="!collapsed && ways.length > 0" class="me-1 flex">
        <UDropdownMenu v-if="ways.length > 1" :items="chooser" :content="chooserMenu">
          <IconButton size="xs" icon="i-material-symbols-add-comment-outline" :label="newChat" />
        </UDropdownMenu>
        <IconButton v-else size="xs" icon="i-material-symbols-add-comment-outline" :label="newChat" @click="ways[0]!.act()" />
      </div>
    </div>
    <!-- Each row carries its room's number, which a right press or a held finger on it asks the room's menu for. -->
    <RoomRowMenu v-if="stood.rooms.length > 0">
      <!-- The rooms the administrator pinned for everyone stand first, in the receiver's own order; no reader carries
           them, so they are a moving list of their own above the reader's runs. -->
      <MovingList v-if="shared.length > 0" tag="div" class="flex flex-col">
        <div v-for="room in shared" :key="String(room.to)" class="flex min-w-0 items-center">
          <span v-if="carriable" class="size-6 shrink-0" aria-hidden="true" />
          <SidebarRoom class="min-w-0 flex-1" :room="room" :collapsed="collapsed" />
        </div>
      </MovingList>
      <div v-if="headed">
        <UNavigationMenu as="div" :items="[{ label: pinnedHeading, type: 'label' }]" :collapsed="collapsed" orientation="vertical" />
      </div>
      <!-- A read of the reader's pins that failed says so under their heading, the pins last read standing beneath it.
           Folded to pictures there is no room for its words, so the refresh stands alone and names them. Where no read
           ever answered no pinned row stands, so the line that parts the runs stands under what is said. -->
      <div v-if="failing" :class="pinned.known.value ? 'pb-1' : ['mb-2 border-b-2 border-default', CLOSING_ROW]">
        <IconButton
          v-if="collapsed && standingFailure.shown.value"
          size="sm"
          color="error"
          icon="i-material-symbols-refresh"
          :label="pinsFailed"
          :loading="pinned.reading.value"
          @click="pinned.read()"
        />
        <ReadFailure v-else-if="!collapsed" :failure="standingFailure" :message="pinsFailed" :reading="pinned.reading.value" @retry="pinned.read()" />
      </div>
      <!-- One sortable list over both of the reader's runs and the lines that say a run is empty, so a room carried
           across the boundary keeps its own key and slides to its new place rather than folding away and unfolding
           there (「Motion」, 「Changing an order」). A line that says a run is empty is a place a carry lands on and
           no room to carry, so it stands no handle. -->
      <SortableList
        :items="listRows"
        :item-key="(row: ListRow) => row.key"
        :item-label="(row: ListRow) => row.label"
        :movable="() => carriable"
        tag="div"
        item-tag="div"
        filling="unfolds"
        list-class="flex flex-col"
        @carry="hold"
        @move="carried"
      >
        <template #row="{ item: row, index }">
          <div
            v-if="row.kind === 'none'"
            class="flex min-w-0 items-center"
            :class="[row.parts ? PARTING_LINE : '', row.closes ? CLOSING_ROW : '']"
          >
            <SortableHandle />
            <!-- The line stands as a room's row does, with the room a picture would take left empty, so its words
                 begin in the same column as the room names above and below it. -->
            <p class="flex min-w-0 flex-1 items-center gap-1.5 px-2.5 py-1.5 text-sm text-muted">
              <span class="size-5 shrink-0" aria-hidden="true" />
              <span class="truncate">{{ row.label }}</span>
            </p>
          </div>
          <div
            v-else
            class="flex min-w-0 items-center"
            :class="[row.parts ? PARTING_LINE : '', row.closes ? CLOSING_ROW : '']"
          >
            <SortableHandle v-if="carriable" :index="index" />
            <SidebarRoom class="min-w-0 flex-1" :room="row.room" :collapsed="collapsed" />
          </div>
        </template>
      </SortableList>
      <!-- A carry that pins a room or lets one go changes nothing a reader of the screen hears otherwise, so the
           list says which it was. -->
      <p class="sr-only" role="status" aria-live="polite">{{ said }}</p>
    </RoomRowMenu>
  </nav>
</template>

<script setup lang="ts">
import { carriedChange, pinnedRuns, roomOfAddress, roomRuns } from "#shared/pinned-rooms";

import { useCarryHold } from "~/domain/carry-hold";
import { useReadFailure } from "~/domain/events";
import { useLivePinnedRooms, useOwnPinnedRooms } from "~/domain/pinned-rooms";
import { useHeldRoomList } from "~/domain/room-list";

import type { DropdownMenuItem, NavigationMenuItem } from "@nuxt/ui";
import type { ReadFailure } from "~/domain/events";

// The line that parts the two runs, in the theme's border colour and twice the hairline's width so the runs read
// apart. It is the first rest row's own top line, with room under it inside that row, and the last pinned row keeps
// the room above it inside its own box, so the rows stay edge to edge and no point between the runs is a strip a
// carry lands nowhere on (docs/web.md, 「Sidebar」).
const PARTING_LINE = "border-t-2 border-default pt-2";
const CLOSING_ROW = "pb-2";

const props = withDefaults(
  defineProps<{
    // One entry per room, each with its own address, in the order the room list stands them in.
    rooms: NavigationMenuItem[];
    collapsed: boolean;
    // Whether the reader may add a room from a chat service, one of the new chat button's ways.
    addable?: boolean;
    // Whether the reader may open a group room in the console, a shared one among them, or come into a shared one,
    // ways of the new chat button.
    openable?: boolean;
  }>(),
  { addable: false, openable: false }
);

const emit = defineEmits<{ add: []; open: []; share: []; join: [] }>();

const { t } = useI18n();
const heading = computed(() => t("common.label.room"));
const newChat = computed(() => t("room.title.new_chat"));
const pinnedHeading = computed(() => t("screens.label.pinned_rooms"));
const pinnedNone = computed(() => t("screens.label.pinned_rooms_none"));
const pinsFailed = computed(() => t("screens.error.pinned_rooms_failed"));
const restNone = computed(() => t("screens.label.unpinned_rooms_none"));

// The menu hands the focus back to its button as it closes, which the dialog a choice opens would read as a press
// outside itself; so a menu closing on a choice leaves the focus where the dialog put it.
let chosen = false;

// Each way the reader may bring a room in, in the order they are reached for.
const ways = computed(() => [
  ...(props.addable ? [{ label: t("room.action.new_chat_add"), icon: "i-material-symbols-add-link", act: () => emit("add") }] : []),
  ...(props.openable
    ? [
        { label: t("room.action.new_chat_open"), icon: "i-material-symbols-group-add-outline", act: () => emit("open") },
        { label: t("room.action.new_chat_share"), icon: "i-material-symbols-hub-outline", act: () => emit("share") },
        { label: t("room.action.new_chat_join"), icon: "i-material-symbols-key-outline", act: () => emit("join") }
      ]
    : [])
]);

const chooser = computed<DropdownMenuItem[]>(() =>
  ways.value.map(({ label, icon, act }) => ({
    label,
    icon,
    onSelect: () => {
      chosen = true;
      act();
    }
  }))
);

const chooserMenu = {
  align: "end" as const,
  onCloseAutoFocus: (event: Event) => {
    if (chosen) event.preventDefault();

    chosen = false;
  }
};

// The rooms the administrator pinned for everyone, as the receiver's room list marks them.
const { data: listed } = useHeldRoomList();
const sharedNumbers = computed(() => new Set((listed.value ?? []).filter((room) => room.pinned).map((room) => room.chatId)));

// The reader's own pinned rooms, which this group both stands and writes.
const pinned = useOwnPinnedRooms();

useLivePinnedRooms(pinned);

const pinsFailure = useReadFailure({
  failed: () => pinned.failure.value !== null,
  reading: () => pinned.reading.value,
  reread: () => void pinned.read()
});

// The rooms, those pinned for everyone and the reader's own pins, which every row below is drawn from, and what is
// said above them of a read that failed: all of it stands still while a row is in the reader's hand, whatever is read
// or removed meanwhile.
const { value: stood, hold } = useCarryHold(() => ({
  rooms: props.rooms,
  shared: sharedNumbers.value,
  pins: pinned.rooms.value,
  failed: pinsFailure.shown.value,
  reconnecting: pinsFailure.reconnecting.value && !pinsFailure.saidAround.value
}));
const standingFailure: ReadFailure = {
  shown: computed(() => stood.value.failed),
  reconnecting: computed(() => stood.value.reconnecting),
  saidAround: pinsFailure.saidAround
};
const failing = computed(() => stood.value.failed || (stood.value.reconnecting && !props.collapsed));

// Each room of the list by its own number, the shared pinned ones apart, and the numbers of the rest in the order
// the list stands them in.
const numbered = computed(() => {
  const held = new Map<number, NavigationMenuItem>();

  for (const room of stood.value.rooms) {
    const number = roomOfAddress(room.to);

    if (number !== null && !stood.value.shared.has(number)) held.set(number, room);
  }

  return held;
});
const shared = computed(() =>
  stood.value.rooms.filter((room) => {
    const number = roomOfAddress(room.to);

    return number !== null && stood.value.shared.has(number);
  })
);
const numbers = computed(() => [...numbered.value.keys()]);
// The reader's two runs as room numbers.
const cut = computed(() => pinnedRuns(numbers.value, stood.value.pins));
// A row is carried only while the sidebar stands open and the reader's own order is known: folded to icons a row is
// its picture alone, with no room for a handle beside it, and a carry before the order has answered would land a row
// in a list cut where it is not.
const carriable = computed(() => !props.collapsed && pinned.known.value);

const runs = computed(() => roomRuns(cut.value.pinned, cut.value.rest, { collapsed: props.collapsed, reading: !pinned.known.value }));
// Whether the reader's pinned run stands its heading, which what is said of a failed read stands under too.
const headed = computed(() => failing.value || runs.value.some((row) => row.kind === "head"));

// One row of the sortable list as the screen draws it: a room in one run or the other, or the line that says a run
// holds no room, each with its own words and its own key. A room's row is keyed by its own address whichever run it
// stands in, so crossing the boundary slides it. While the list can be carried, a row's index in it is the place
// `carriedPlaces` gives it.
type ListRow =
  | { kind: "none"; key: string; label: string; parts: boolean; closes: boolean }
  | { kind: "room"; key: string; label: string; parts: boolean; closes: boolean; room: NavigationMenuItem };

const listRows = computed<ListRow[]>(() =>
  runs.value.flatMap((row): ListRow[] => {
    if (row.kind === "head") return [];

    if (row.kind === "none") {
      const ofPinned = row.run === "pinned";

      return [{ kind: "none", key: ofPinned ? "pinned-none" : "rest-none", label: ofPinned ? pinnedNone.value : restNone.value, parts: row.parts, closes: row.closes }];
    }

    const room = numbered.value.get(row.room);

    return room === undefined
      ? []
      : [{ kind: "room", key: String(room.to), label: String(room.label), parts: row.parts, closes: row.closes, room }];
  })
);

const said = ref("");

// A row set down: the change the carry makes, where it makes one at all, and the word for a room pinned or let go,
// which a reader of the screen has nothing else to tell it by. The list keeps the order it was set down in until what
// is answered settles, by when the hold is let go and the pins stand with the change made.
function carried(from: number, to: number): Promise<void> | undefined {
  const change = carriedChange(cut.value.pinned, cut.value.rest, from, to);

  if (change === null) return undefined;

  if (change.pinned !== cut.value.pinned.includes(change.room)) {
    const name = String(numbered.value.get(change.room)?.label ?? "");

    said.value = t(change.pinned ? "screens.status.room_pinned" : "screens.status.room_unpinned", { name });
  }

  void pinned.change(change);

  return nextTick();
}
</script>
