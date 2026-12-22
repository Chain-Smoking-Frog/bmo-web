<template>
  <UDashboardGroup :style="shell" v-bind="SIDEBAR_GROUP">
    <UDashboardSidebar
      id="member"
      v-model:open="open"
      v-model:collapsed="sidebarFolded"
      collapsible
      resizable
      v-bind="SIDEBAR_WIDTH"
      mode="drawer"
      :menu="{ direction: 'left', handle: false, handleOnly: true, portal: '#teleports', ...sidebarDrawer }"
      :ui="{ root: 'border-e-0', content: 'flex-col w-4/5 max-w-xs', header: sidebarFolded ? 'bmo-window-inset-folded' : 'bmo-window-inset' }"
    >
      <template #resize-handle="{ onMouseDown, onTouchStart, onDoubleClick }">
        <SidebarSplitHandle :on-mouse-down="onMouseDown" :on-touch-start="onTouchStart" :on-double-click="onDoubleClick" />
      </template>

      <template #header="{ collapsed }">
        <!-- In the desktop app's window the head is the window's drag region beside the title bar, and leaves the room
             of the system's own window buttons where they stand inset (docs/web.md, 「The desktop app's window」). -->
        <div class="flex min-w-0 flex-1 items-center self-stretch" :data-tauri-drag-region="desktopApp === null ? undefined : 'deep'">
          <NuxtLink
            v-if="!collapsed"
            :to="home"
            class="flex items-center gap-2 rounded-md px-2.5 py-1 transition-colors hover:bg-elevated active:bg-accented"
          >
            <BmoMark class="size-5 shrink-0" />
            <span class="font-bold text-highlighted">{{ consoleName($t) }}</span>
          </NuxtLink>

          <UTooltip :text="collapsed ? $t('common.action.expand') : $t('common.action.collapse')" :content="{ side: 'right' }">
            <UDashboardSidebarCollapse class="ms-auto hidden lg:flex" />
          </UTooltip>
        </div>
      </template>

      <template #default="{ collapsed }">
        <!-- Built a frame after the drawer starts to slide on a phone (docs/web.md, 「The side panel」). -->
        <AfterFirstFrame>
          <!-- The screens' sections they may open, each a menu of its own under its heading (docs/web.md,
               「Sidebar」). -->
          <UNavigationMenu
            v-for="section in screenSections"
            :key="section.name"
            :aria-label="section.name"
            :items="namedWhenFolded(section.items, collapsed)"
            :collapsed="collapsed"
            tooltip
            orientation="vertical"
          >
            <!-- A reader's own screen named in a reading keeps the maker's name in its tooltip. -->
            <template #read-name-label="{ item }">
              <SidebarReadName :name="String(item.label)" :original="item.original" />
            </template>
          </UNavigationMenu>

          <ContentSkeleton v-if="roomsInitial && roomsRead" :rows="3" listClass="flex flex-col" :label="$t('screens.status.rooms_loading')">
            <div class="flex h-8 items-center gap-1.5 px-2.5">
              <SkeletonBar class="size-5 shrink-0 rounded-sm" />
              <SkeletonBar v-if="!collapsed" class="h-4 w-28" />
            </div>
          </ContentSkeleton>
          <p v-if="roomsError && roomsRead" class="text-sm text-error">{{ $t("screens.error.rooms_failed") }}</p>
          <SidebarRooms v-if="roomsRead" :rooms="namedWhenFolded(roomEntries, collapsed)" :collapsed="collapsed" :openable="roomsWritten" @open="roomOpening = true" @share="sharing = 'share'" @join="sharing = 'join'" />
        </AfterFirstFrame>
      </template>

      <template #footer="{ collapsed }">
        <UserMenu :collapsed="collapsed" :screens="screens" :counts="unread" :read-names="readNames" />
      </template>
    </UDashboardSidebar>

    <!-- The page beside the side panel, as the full console stands it (docs/web.md, 「The side panel」): its notices,
         the TODO of the reader's own items and its artifacts; the panel's own leading edge is the boundary, and on a
         narrow screen it is the drawer. -->
    <div class="flex min-h-0 min-w-0 flex-1">
      <BundleScreenFrame>
        <slot />
      </BundleScreenFrame>
      <SidePanel place="aside" />
    </div>

    <UDrawer
      v-model:open="todoOpen"
      v-bind="keptDrawer"
      portal="#teleports"
      direction="right"
      :title="$t('side.title.panel')"
      :description="$t('screens.label.todo_description')"
      :handle="false"
      :handle-only="true"
      :ui="{ content: 'side-drawer flex-col w-4/5 max-w-sm xl:hidden' }"
    >
      <template #content>
        <SidePanel place="drawer" @close="todoOpen = false" />
      </template>
    </UDrawer>

    <RoomOpenDialog v-model:open="roomOpening" @added="roomOpened" />
    <SharedRoomDialog v-model:way="sharing" @added="roomOpened" />

    <!-- The title bar's one set of buttons, held here and laid into the standing screen's bar, so a page change moves
         them rather than standing them up again (docs/web.md, 「The title bar」). -->
    <Teleport v-if="titleBarTarget !== null" :to="titleBarTarget">
      <ConsoleTitleBarActions />
    </Teleport>
  </UDashboardGroup>
</template>

<script setup lang="ts">
import { provideConsolePeople } from "~/domain/people-offer";
import { provideConsoleRoomUnread } from "~/domain/room-unread-offer";
import { provideConsoleTitleBar, useTitleBarTarget } from "~/domain/title-bar";
import { useDesktopApp } from "~/domain/desktop-app";
import { useShareLinksInSide, useSideTab } from "~/domain/side-panel";
import { useKeptDrawer } from "~/domain/kept-drawer";
import { provideConsoleSidePanel } from "~/domain/side-lend";
import { provideConsoleEditors } from "~/domain/editor-lend";
import { provideConsolePanels } from "~/domain/panel-lend";
import { loadBundle } from "~/domain/bundle-loader";
import { provideConsoleTodoRows } from "~/domain/todo-lend";
import { useTodoPanelLayout } from "~/domain/todo-settings";
import { useAskedTodo, useFramedTodos } from "~/domain/todo-address";
import { MEMBER_HOME, useSignedUser } from "~/domain/access";
import { consoleName } from "#shared/agent-names";
import { useInitialRead } from "bmo-ui/app/domain/loading";
import { SCREEN_FRAME, useNarrow } from "bmo-ui/app/domain/screen";
import { useVisibleShell } from "~/domain/overlay";
import { useRoomList, useRoomReading } from "~/domain/room-list";
import { useRoomsPresent } from "~/domain/presence";
import { screenAt, useConsoleScreens } from "~/domain/console-screens";
import { useSectionAccess, useSectionAccessReady } from "~/domain/section-access";
import { featuredScreens, memberListsScreen, namedWhenFolded, roomItems, screensWithBundles, sectionItems } from "~/domain/screens";
import { namedBy, withReadNames } from "~/domain/own-screen-names";
import { useReadScreenNames } from "~/domain/own-screen-readings";
import { useConsoleFeatures } from "~/domain/console-features";
import { SIDEBAR_GROUP, SIDEBAR_WIDTH } from "~/domain/sidebar-width";
import { useSidebarUnread } from "~/domain/sidebar-unread";
import { useAgentAvatars } from "~/domain/agent-face";
import { accessOf, homeFor } from "#shared/sections";

import type { NavigationMenuItem } from "@nuxt/ui";
import type { ReadNameSection } from "~/domain/own-screen-names";
import type { RoomAdded } from "#shared/types";

// A member's shell (docs/web.md, 「Access」): the screens units bring that they may open, the rooms they
// may read and their own menu, and nothing that reads a route opened to the administrator alone. It
// frames the screen as the administrator's shell does, so a member's page stands the same way.
// Where the title bar's one set of buttons stands: the standing screen's bar.
const titleBarTarget = useTitleBarTarget();
// The side panel's drawer on a narrow screen, opened by each page's top-bar button.
const todoOpen = useState<boolean>("todo-open", () => false);
const keptDrawer = useKeptDrawer(todoOpen);
// Whether the side panel stands beside the page; below that width it is the drawer.
const asideShown = useNarrow("(min-width: 1280px)");

// A link to a share page opens in the side panel's artifacts tab, the drawer opened for it on a narrow screen.
useShareLinksInSide(() => {
  if (!asideShown.value) todoOpen.value = true;
});

// The side panel lent to a screen a unit brings: a tab it chooses is shown unfolded beside the page or in the drawer.
// A member answers no questions here, so the offer carries no way to them.
const sideLayout = useTodoPanelLayout();
const route = useRoute();
const router = useRouter();
// The screens units bring, read for the panel's per-screen choice and the sidebar.
const bundles = useConsoleScreens();

provideConsoleSidePanel(
  () => {
    sideLayout.setCollapsed(false);
    if (!asideShown.value) todoOpen.value = true;
  },
  undefined,
  () => {
    const path = router.currentRoute.value.path;

    return screenAt(bundles.value, path)?.name ?? path;
  }
);

const shell = SCREEN_FRAME;

useVisibleShell();

// An address naming a TODO item opens that item here as in the administrator's shell, in the drawer on a narrow screen.
const askedTodo = useAskedTodo();
const sideTab = useSideTab();

function openAskedTodo(): void {
  if (askedTodo() === null) return;

  sideTab.value = "todo";
  if (!asideShown.value) todoOpen.value = true;
}

useFramedTodos();
watch(() => route.query.todo, openAskedTodo);
onMounted(() => nextTick(openAskedTodo));

// The console's bar, offered to every screen a unit brings.
provideConsoleTitleBar();
provideConsolePeople();
provideConsoleRoomUnread();
provideConsoleTodoRows();
provideConsoleEditors();
provideConsolePanels(bundles, loadBundle);
const { t } = useI18n();
const open = ref(false);
const sidebarDrawer = useKeptDrawer(open);
// The desktop app the console runs in, where it does (docs/web.md, 「The desktop app's window」).
const desktopApp = useDesktopApp();
const sidebarFolded = ref(false);

// Their rooms, each with how many of its messages they have not read, read again whenever a message lands in one
// of them: the one news of the stream this shell hears (docs/web.md, 「Sidebar」).
const { data: rooms, status: roomsStatus, error: roomsError } = useRoomList();
const roomsInitial = useInitialRead(roomsStatus);
const reading = useRoomReading();
// Who is here and who writes in each room, as the stream tells it (docs/web.md, 「Presence and typing」).
const present = useRoomsPresent();

// The pictures the reader sees, every chat agent's face laid in, so an agent's private room wears its agent's face
// (docs/web.md, 「Profile photos」).
const pictures = useAgentAvatars();

const roomEntries = computed<NavigationMenuItem[]>(() => roomItems(t, rooms.value, pictures.value, route.path, sidebarFolded.value, reading.value, present.value));

// The screens this reader may open: the console's own whose section their permission reads, and the screens units
// bring whose manifest opens to them (docs/web.md, 「Access」). A screen unit-brought and not one of the console's
// own list stands by its manifest's role alone.
const features = useConsoleFeatures();
const access = useSectionAccess();
const accessReady = useSectionAccessReady();
const home = computed(() => (accessReady.value ? homeFor(access.value, screensWithBundles(bundles.value, featuredScreens(features.value)).map((one) => one.to)) : MEMBER_HOME));
// The rooms list is the section's own; a reader whose rooms section is closed sees none of it.
const roomsRead = computed(() => !accessReady.value || accessOf(access.value, "rooms").read);
// A reader whose rooms section writes opens a group room, which stands in the list at once, and the console goes to it.
const roomsWritten = computed(() => accessReady.value && accessOf(access.value, "rooms").write);
const roomOpening = ref(false);

const sharing = ref<"share" | "join" | null>(null);
async function roomOpened(room: RoomAdded): Promise<void> {
  await refreshNuxtData("rooms");
  await navigateTo(`/rooms/${room.chatId}`);
}
const signedUser = useSignedUser();
const screens = computed(() =>
  screensWithBundles(bundles.value, featuredScreens(features.value)).filter((screen) => memberListsScreen(screen, access.value, accessReady.value, signedUser.value !== null))
);
// The counts the bundles declare, read for this reader while the sidebar stands (docs/web.md, 「Sidebar」).
const unread = useSidebarUnread(rooms);
// The reader's own screens whose words carry no name in their language, named by its reading (docs/web.md, 「Sidebar」).
const readNames = useReadScreenNames(() => bundles.value);
const screenSections = computed<ReadNameSection[]>(() =>
  withReadNames(sectionItems(namedBy(t, readNames.value), route.path, undefined, sidebarFolded.value, screens.value, unread.value), readNames.value)
);
</script>
