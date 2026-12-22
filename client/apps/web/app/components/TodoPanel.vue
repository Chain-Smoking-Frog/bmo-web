<template>
  <!-- Folded away: a strip of its own width, and the one button that brings it back. It draws the
       boundary to the page as its own leading edge, as the open panel below does. -->
  <aside
    v-if="props.place === 'aside' && collapsed && !props.inTab && !lent"
    class="hidden w-10 shrink-0 flex-col items-center gap-2 border-s border-default bg-default py-3 xl:flex"
  >
    <UTooltip :text="$t('todo.action.panel_expand')">
      <UButton
        icon="i-material-symbols-right-panel-open-outline"
        color="neutral"
        variant="ghost"
        size="sm"
        :aria-label="$t('todo.action.panel_expand')"
        @click="setCollapsed(false)"
      />
    </UTooltip>
    <span class="text-sm [writing-mode:vertical-rl]" :class="questionCount === null ? 'text-muted' : 'text-warning'">
      TODO {{ loaded ? summary : $t("common.status.loading") }}<template v-if="questionCount !== null"> · {{ questionCount }}</template><template v-if="board.paused"> · {{ $t("todo.status.paused_suffix") }}</template><template v-if="board.deployHold !== null"> · {{ $t("todo.status.deploy_hold_suffix") }}</template>
    </span>
  </aside>

  <aside
    v-else
    class="relative flex flex-col bg-default"
    :class="lent ? '' : props.inTab ? 'h-full min-h-0 flex-1' : props.place === 'aside' ? 'hidden shrink-0 border-s border-default xl:flex' : 'h-full min-h-0'"
    :style="props.place === 'aside' && !props.inTab && !lent ? { width: `${width}px` } : undefined"
  >
    <!-- A list lent to a unit's screen is its rows alone: what heads the queue stays with the panel. -->
    <template v-if="!lent">
    <!-- The edge is the handle: the shared splitter (bmo-ui's `docs/components.md`, "Parting two regions"),
         dragged or stepped by the arrow keys, and the width it settles at is kept.

         The boundary to the page is this panel's own leading border. The page stands in a box of
         its own beside this panel, where its last panel is the last of that box and draws no
         trailing edge, so this line is the only one down the boundary. The handle is laid exactly
         over that border, so its line is the border itself, lit while it is dragged, and never a
         stripe of its own beside it. -->
    <div v-if="props.place === 'aside' && !props.inTab" class="absolute inset-y-0 -start-px z-10 flex">
      <SplitHandle
        :label="$t('todo.aria.panel_width')"
        :size="width"
        :min="PANEL_MIN_WIDTH"
        :max="PANEL_MAX_WIDTH"
        sized="after"
        @update:size="width = $event"
        @dragging="(on) => on || setWidth(width)"
        @nudge="setWidth(width)"
      />
    </div>

    <!-- The head stands at the height the page's own top bar stands at, from the same token, so
         the two bottom edges are one line across the window. -->
    <div
      class="flex shrink-0 items-center justify-between gap-2 border-b border-default"
      :class="props.inTab ? 'h-12 px-3' : 'h-(--ui-header-height) px-4'"
      :data-search-row="props.inTab ? '' : undefined"
    >
      <div class="flex min-w-0 items-center gap-2">
        <h2 v-if="!props.inTab" class="shrink-0 text-base font-semibold text-highlighted">TODO</h2>
        <!-- The questions waiting on him, pressed to stand every item they wait on in one list. Its words say more
             than the count does, so a finger reads them by resting on it. -->
        <HintTip v-if="questionCount !== null" :text="$t('todo.action.show_awaiting')" press>
          <UButton
            class="min-w-0"
            color="warning"
            variant="ghost"
            size="sm"
            :aria-label="`${questionCount} · ${$t('todo.action.show_awaiting')}`"
            data-awaiting-count
            @click="setView(AWAITING_VIEW)"
          >
            <span class="truncate tabular-nums">{{ questionCount }}</span>
          </UButton>
        </HintTip>
      </div>

      <!-- In the side panel's tab the search stands in this row, between the count and the buttons. -->
      <TodoSearchBox v-if="props.inTab" inline :reading="pending" :tally="searchTallyLine" @search="onSearch" />

      <div class="flex items-center gap-1">
        <!-- Re-reading an already loaded board is said once, in the one place it is not already
             said: the spinner on the button below is the whole of what a reader needs, but it is
             a disabled control with an aria-hidden icon, so assistive technology would hear
             nothing at all. This carries that and takes no room on the screen. -->
        <span v-if="pending && loaded" role="status" class="sr-only">{{ $t("todo.status.list_refreshing") }}</span>
        <UTooltip :text="board.paused ? $t('todo.action.auto_resume') : $t('todo.action.auto_pause')">
          <UButton
            :icon="board.paused ? 'i-material-symbols-play-arrow' : 'i-material-symbols-pause'"
            :color="board.paused ? 'warning' : 'neutral'"
            variant="ghost"
            size="sm"
            :aria-label="board.paused ? $t('todo.action.auto_resume') : $t('todo.action.auto_pause')"
            :loading="switching"
            @click="switchPause(!board.paused)"
          />
        </UTooltip>
        <UTooltip :text="$t('common.action.refresh')">
          <UButton
            icon="i-material-symbols-refresh"
            color="neutral"
            variant="ghost"
            size="sm"
            :aria-label="$t('common.action.refresh')"
            :loading="pending"
            @click="reload"
          />
        </UTooltip>
        <UTooltip v-if="props.place === 'aside' && !props.inTab" :text="$t('todo.action.panel_collapse')">
          <UButton
            icon="i-material-symbols-right-panel-close-outline"
            color="neutral"
            variant="ghost"
            size="sm"
            :aria-label="$t('todo.action.panel_collapse')"
            @click="setCollapsed(true)"
          />
        </UTooltip>
        <UTooltip v-else-if="props.place === 'drawer' && !props.inTab" :text="$t('todo.action.panel_close')">
          <UButton
            icon="i-material-symbols-close"
            color="neutral"
            variant="ghost"
            size="sm"
            :aria-label="$t('todo.action.panel_close')"
            @click="emit('close')"
          />
        </UTooltip>
      </div>
    </div>

    <!-- Stopped, and saying so where the panel cannot be read without seeing it. What is held is
         the calling of the next item: the rows below stand exactly as they are, and whatever was
         already under way runs to its end. -->
    <div
      v-if="board.paused"
      class="flex items-center justify-between gap-2 border-b border-default bg-warning/10 px-3 py-2"
    >
      <p class="text-sm text-warning">{{ $t("todo.action.auto_pause") }}</p>
      <UButton color="warning" variant="soft" size="sm" class="shrink-0" :loading="switching" @click="switchPause(false)">{{ $t("todo.action.resume") }}</UButton>
    </div>

    <!-- A deployment holding the queue until the Jobs it waits for end. It is a state of its own
         beside his pause, never let go by a resume, and the band says which Jobs' end it goes up
         after. Pressed, it opens the title bar's deployment popover, the one place the hold is shown
         whole and let go. -->
    <div v-if="board.deployHold !== null" class="flex items-center border-b border-default bg-warning/10 px-3 py-2">
      <UButton color="warning" variant="ghost" size="sm" class="min-w-0" @click="openDeploy">
        <span class="truncate tabular-nums">{{ holdSummary }}</span>
      </UButton>
    </div>

    <TodoSearchBox v-if="!props.inTab" :reading="pending" :tally="searchTallyLine" @search="onSearch" />

    <!-- What is shown and in what order; both are kept in this browser. -->
    <div :class="['flex h-10 shrink-0 items-center gap-1 px-3', TAB_ROW_LINE]">
      <UTabs
        :model-value="view.filter"
        :items="filterTabs"
        :content="false"
        color="neutral"
        variant="link"
        size="sm"
        class="min-w-0 flex-1 self-stretch"
        :ui="{ ...TAB_ROW_UI, trigger: `${TAB_ROW_UI.trigger} px-2` }"
        :aria-label="$t('todo.aria.filter')"
        @update:model-value="(choice: string | number) => setView({ ...view, filter: choice as TodoFilter })"
      >
        <!-- Each tab's count turns as its state fills and empties, on the tabs' own badge. -->
        <template #trailing="{ item, ui }">
          <UBadge v-if="item.badge !== undefined" v-bind="item.badge" data-slot="trailingBadge" :class="ui.trailingBadge({ class: item.badge.class })">
            <RollingNumber :value="item.count" />
          </UBadge>
        </template>
      </UTabs>

      <!-- The conditions beyond the state, folded behind one button at every width: the panel is a
           narrow column wherever it stands. The button says how many are set, and the one beside
           it lets them all go at once. -->
      <UPopover
        v-model:open="conditionsOpen"
        :content="{ align: 'end' }"
        :ui="{ content: 'flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-3 p-3' }"
      >
        <UTooltip :text="conditionsSet > 0 ? $t('todo.aria.filters_set', { n: conditionsSet }) : $t('todo.label.filter')">
          <UButton
            class="shrink-0"
            size="sm"
            :color="conditionsSet > 0 ? 'primary' : 'neutral'"
            :variant="conditionsSet > 0 ? 'soft' : 'ghost'"
            icon="i-material-symbols-filter-list"
            :label="conditionsSet > 0 ? String(conditionsSet) : undefined"
            :aria-label="conditionsSet > 0 ? $t('todo.aria.filters_set', { n: conditionsSet }) : $t('todo.label.filter')"
          />
        </UTooltip>

        <template #content>
          <div class="flex items-center justify-between gap-2">
            <p class="text-sm font-semibold text-highlighted">{{ $t("todo.label.filter") }}</p>
            <UButton
              size="sm"
              color="neutral"
              variant="ghost"
              :label="$t('todo.action.clear_all')"
              :disabled="conditionsSet === 0"
              @click="setConditions(NO_CONDITIONS)"
            />
          </div>

          <UFormField v-for="field in conditionFields" :key="field.key" :label="field.label" size="sm">
            <ChoiceSelect :content="{ align: 'start' }"
              :model-value="view.conditions[field.key] ?? ANY"
              :items="field.items"
              value-key="value"
              class="w-full"
              size="sm"
              :aria-label="$t('todo.aria.filter_of', { name: field.label })"
              @update:model-value="(choice: string) => setCondition(field.key, choice)"
            />
          </UFormField>
        </template>
      </UPopover>

      <UTooltip v-if="conditionsSet > 0" :text="$t('todo.action.clear_filters')">
        <UButton
          class="shrink-0"
          size="sm"
          color="neutral"
          variant="ghost"
          icon="i-material-symbols-filter-list-off"
          :aria-label="$t('todo.action.clear_filters')"
          @click="setConditions(NO_CONDITIONS)"
        />
      </UTooltip>

    </div>
    </template>

    <!-- The list as one panel under the tabs: a change of tab slides it in from the side its tab
         stands on, and the list read for another room replaces it at once (docs/web.md, 「Motion」).
         A panel the tab brings opens at its own top. -->
    <TabSlide :at="filterIndex" :class="lent ? '' : 'min-h-0 flex-1'">
      <div :key="listKey" ref="listRoot" :aria-busy="pending || loadingMore" :class="['px-3 py-3', lent ? '' : 'h-full overflow-y-auto']">
        <ReadFailure :failure="boardRead" :message="boardFailure" :reading="pending" class="mb-3" @retry="reload()" />

        <!-- The board before it has arrived. A section's title and the frame of a row say nothing
             that had to be fetched, so they stand at once and only the words inside a row are kept
             waiting: the placeholder is the row the filter is about to fill, at its own height, with
             its own handle column, its own number and title line and its own run of marks under
             them. -->
        <ContentSkeleton v-if="!loaded && boardFailure === ''" :label="$t('todo.status.loading')">
          <section v-for="section in waitingSections" :key="section.key" class="mb-4 last:mb-0">
            <p v-if="section.label !== null" class="px-1 pb-1 text-sm font-medium text-muted">{{ section.label }}</p>

            <div class="flex flex-col gap-1">
              <ItemRowSkeleton v-for="n in section.rows" :key="n" :narrow="narrow" />
            </div>
          </section>
        </ContentSkeleton>

        <!-- A right press or a held finger on a row stands that row's own menu: the acts its state allows,
             without opening it (docs/web.md, the TODO panel's section). One menu serves every row, drawn apart
             from the list; which row it was asked over is read off the press, which hands it that row's acts. -->
        <PointMenu ref="rowMenu" @update:open="onRowMenu" />
        <div ref="menuSurface" @pointerdown.capture="notePointer" @contextmenu="askRowMenu" @click.capture="swallowLift">
        <section v-for="section in (loaded ? sections : [])" :key="section.key" class="mb-4 last:mb-0">
          <p class="px-1 pb-1 text-sm font-medium text-muted">{{ section.label }}</p>

          <EmptyState v-if="section.items.length === 0" class="px-1 pb-1" :text="section.empty" />


          <!-- Every section is the layer's sortable list, and in the waiting queue a line that waits is carried by its
               handle: lifted where it stands, following the pointer while the lines it passes slide to make room, the
               panel creeping at its edges, a finger by the console's one long press, and Space or Enter, the arrows and
               Escape from the keyboard (docs/web.md, 「Changing an order」). A line a job goes on for, one waiting
               for its seat among them, is pinned whoever is carried where, so it holds no handle and nothing lands on
               it, and no line of another section moves. The row is a part of its own inside the list's item, drawn again only when what it is
               handed changed, so it is handed values and no slot (docs/web.md, the TODO panel's section). -->
          <SortableList
            :items="section.items"
            :item-key="(one: TodoItem) => one.id"
            :item-label="(one: TodoItem) => `#${one.id}`"
            :movable="(one: TodoItem) => section.key === 'waiting' && carriedLines.has(one.id)"
            :disabled="saving"
            list-class="flex flex-col gap-1"
            @carry="(on: boolean) => (carrying = on)"
            @move="(from: number, to: number) => moveLine(from, to)"
          >
            <template #row="{ item, index }">
              <TodoRow
                :data-todo-id="item.id"
                :item="item"
                :query="marked"
                :narrow="narrow"
                :place="index"
                :carried="carriedLines.has(item.id) && section.key === 'waiting'"
                :ways-live="itemWaysLive(deployView, item)"
                :testbed-turn="testbedTurns.get(item.id) ?? null"
                :questions="askedOf.get(item.id) ?? null"
                :match="rowMatches.get(item.id) ?? null"
                :rooms="roomNames"
                :overlap="overlapsOf.get(item.id) ?? null"
                @open="toggle"
                @question="openQuestion"
              />
            </template>
          </SortableList>

          <!-- The foot of the finished list. Reaching it is what asks for the next page, so the
               list carries on for as long as he keeps scrolling; when there is no more, it says
               how many there were rather than leaving him wondering whether it stopped early. -->
          <template v-if="section.key === 'done'">
            <div ref="listFoot" class="h-px" />

            <!-- The next page of finished rows, in the shape of the rows already above it. -->
            <ContentSkeleton v-if="loadingMore" :rows="2" listClass="flex flex-col gap-1 pt-1" :label="$t('todo.status.more_done_loading')">
              <ItemRowSkeleton :narrow="narrow" />
            </ContentSkeleton>
            <p v-else-if="doneTailLine !== null" class="px-1 pt-2 text-sm text-muted">{{ doneTailLine }}</p>
          </template>
        </section>
        </div>
      </div>
    </TabSlide>
  </aside>

  <!-- The log of the job running a row, opened from the row's menu at its run and following it.
       Drawn only by the panel a person is looking at, as the item dialog is; the state is shared, so the
       press answers in that panel whichever one took it. -->
  <AgentLogDialog
    v-if="showsDetail && logAgent !== null"
    :key="logOpenings"
    v-model:open="logOpen"
    :name="logAgent"
    :place="logPlace"
    :run="logRun"
    :rooms="rooms ?? []"
    end
    :stage-head="false"
  />

  <!-- Words added to a row from its menu: the same added instructions the opened row adds. -->
  <UModal v-if="showsDetail" v-model:open="appendOpen" :title="appendItem === null ? '' : `#${appendItem.id} ${$t('todo.title.notes')}`">
    <template #body>
      <ChatInput v-model="appendText" :placeholder="$t('todo.placeholder.note')" :maxlength="APPEND_LIMIT" :busy="appending" @submit="sendAppend" />
      <p v-if="appendFailure !== null" class="mt-2 text-sm text-error">{{ appendFailure }}</p>
    </template>
  </UModal>

  <!-- A row set aside from its menu, with the reason it is kept with: its hold button waits for one, and the dialog asks before
       it throws away words written in it (docs/web.md, the TODO panel's section). -->
  <SettingsDialog
    v-if="showsDetail"
    v-model:open="rowHoldOpen"
    :title="rowHoldRow === null ? '' : `#${rowHoldRow.id} ${$t('todo.action.hold')}`"
    :description="rowHoldRow?.title"
    :dirty="rowHoldText.trim() !== ''"
  >
    <form id="todo-row-hold-form" class="flex min-w-0 flex-col" data-row-hold @submit.prevent="void sendRowHold()">
      <UInput
        v-model="rowHoldText"
        class="w-full"
        :maxlength="HOLD_REASON_LIMIT"
        :placeholder="$t('todo.label.hold_reason')"
        :aria-label="$t('todo.label.hold_reason')"
        autofocus
        @keydown.enter="(event: KeyboardEvent) => (rowHoldEnter.submitOnEnter.value ? undefined : event.preventDefault())"
      />
      <p v-if="rowHoldFailure !== null" role="alert" class="mt-2 text-sm whitespace-pre-line text-error">{{ rowHoldFailure }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" @click="close()" />
      <UButton
        type="submit"
        form="todo-row-hold-form"
        icon="i-material-symbols-pause"
        :label="$t('todo.action.hold')"
        :disabled="rowHoldText.trim() === ''"
        :loading="rowHoldRow !== null && busy.has(busyKey(rowHoldRow.id, 'hold'))"
      />
    </template>
  </SettingsDialog>

  <!-- One row's detail, over the list rather than inside it. Every panel holds one, so what is
       typed into it lives as long as the panel does; only the panel a person is reading draws it. -->
  <TodoItemDetail ref="detail" :shows="showsDetail" :item="readingItem" :panel="shared" @close="dismiss" @chat="leaveForChat" @log="(item) => void openJobLog(item)" @job-log="openItemJobLog" />

</template>

<script setup lang="ts">
import { useChoiceLooks } from "~/domain/room-choices";
import { APPEND_LIMIT, DONE_PAGE_SIZE, HOLD_REASON_LIMIT, WORKSPACE_OVERLAP_POLL_MS } from "#shared/config";
import { todoOfQuery } from "#shared/paths";
import { todoClosed, useAskedTodo } from "~/domain/todo-address";
import { useAgentCatalogue } from "~/domain/catalogue";
import { failureText } from "bmo-ui/app/domain/errors";
import { useHoldMenu } from "bmo-ui/app/domain/holdmenu";
import { useOpenings } from "bmo-ui/app/domain/openings";
import { usePromptEnter } from "bmo-ui/app/domain/prompt";
import { usePolling } from "~/domain/polling";
import { useTodoModelPlan } from "~/domain/todo-models";
import { useBotEvents, useLiveRefresh, useReadFailure, useTestbedEvents } from "~/domain/events";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";
import { COUNT_BADGE } from "~/domain/numbers";
import { questionSummary, useOpenQuestions } from "~/domain/questions";
import { useRoomSummaries } from "~/domain/room-list";
import { provideTodoClock } from "~/domain/todo-clock";
import { useTodoPanelLayout, useTodoView } from "~/domain/todo-settings";
import { toUnixSeconds } from "bmo-ui/app/domain/time";
import { holdWaits, itemWaysLive } from "~/domain/deploy";
import { useIsland } from "bmo-ui/app/domain/island";
import { useConfirm } from "~/domain/confirm";
import { matchFields } from "bmo-ui/shared/search";
import {
  boardInOrder,
  doneTail,
  keptDoneLimit,
  nextDoneLimit,
  searchTally,
  busyKey,
  canDrag,
  filterCount,
  filterLabel,
  PANEL_MAX_WIDTH,
  PANEL_MIN_WIDTH,
  queueOrder,
  queueSection,
  reorderedQueue,
  rowVerbs,
  todoFilters,
  todoSearchFields,
  todoSections,
  todoWaitingSections,
  todoSummary,
  AWAITING_VIEW,
  DEFAULT_VIEW,
  conditionCount,
  conditionQuery,
  NO_CONDITIONS,
  NO_ROOM,
  patchedBoard,
  sameItemsKept
} from "~/domain/todos";

import type {
  DeployView,
  JobQuestion,
  ItemTestbedTurn,
  QueuePauseChanged,
  RoomSummary,
  ItemJob,
  ItemRuns,
  StatusView,
  TodoAction,
  TodoBoard,
  TodoBoardRow,
  TodoItem
} from "#shared/types";
import type { SearchMatch } from "bmo-ui/shared/search";
import type { RowOverlap, WorkspaceOverlaps } from "#shared/workspace";
import type { RowVerb, TodoActFields, TodoConditions, TodoFilter } from "~/domain/todos";
import { jobRunNameOf } from "#shared/run-name";
import type { RunIdentity } from "#shared/run-name";
import type { LogPlace } from "~/domain/log";
import type { ContextMenuItem } from "@nuxt/ui";

interface Props {
  // Where this panel is standing: the column beside the room, or the drawer a narrow screen
  // opens over it. The drawer has no width of its own and nothing to fold away, so it closes
  // rather than collapses and the page it belongs to is the one that closes it.
  place: "aside" | "drawer";
  // Whether it stands as a tab of the side panel, which holds the frame, the width and the closing itself.
  inTab?: boolean;
  // The items of a list lent to a unit's screen: the panel then draws those alone, with no head of its own.
  items?: readonly number[];
  // The phrase whose matches the rows of a lent list mark.
  query?: string;
}

const props = defineProps<Props>();
const { t } = useI18n();
const lent = computed(() => props.items !== undefined);
// Each agent drawn as every picker of agents draws it (`~/domain/room-choices`).
const { agentLook } = useChoiceLooks();
// The model each row names as the one its work will go out on, read while the panel stands (docs/web.md, the TODO
// panel's section).
useTodoModelPlan();

const emit = defineEmits<{
  close: [];
}>();

const EMPTY: TodoBoard = {
  queue: [],
  pending: [],
  held: [],
  merged: [],
  done: [],
  doneTotal: 0,
  dropped: [],
  droppedTotal: 0,
  choices: { workers: [], chats: [], requesters: [] },
  standing: { queue: 0, running: 0, deploy: 0, deploying: 0, pending: 0, held: 0, merged: 0 },
  paused: false,
  deployHold: null
};

// How often the countdown on an open question is redrawn. It is a clock and nothing else: what
// the questions say is read when the bot says one was asked or settled.
const TICK_MS = 1_000;

// How long typing settles before the archive is asked. Long enough that a word typed straight
// through is one read rather than one per letter, short enough that it answers as he stops.
const SEARCH_SETTLE_MS = 250;

const { rooms } = useRoomSummaries();
// The rooms a line names its request's room by, kept the same while no room's number or name moved: the room list is
// read again on every room's message, and a line handed it anew would be drawn again for a count it does not show.
const roomNames = computed<RoomSummary[]>((before) => {
  const now = rooms.value;
  const same = before !== undefined && before.length === now.length && before.every((room, at) => room.chatId === now[at]!.chatId && room.title === now[at]!.title);

  return same ? before : now;
});

// The repositories an item may go to, out of the one catalogue read every screen shares: the list is the agency's,
// so this panel holds none of its own and a repository the owner adds stands here without a change.
const { agents } = useAgentCatalogue();

const workers = computed(() => agents.value.agents.filter((agent) => agent.kind === "repository"));

// The deployment the title bar reads, which says on a row whose item it carries whether it is being tested or put
// live (docs/web.md, the TODO panel's section).
const { data: deployView } = useNuxtData<DeployView>("deploy");

// Each running item's turn in the testbed's queue, read again on the stream's `testbed` word and whenever the stream
// opens (docs/web.md, the TODO panel's section).
const { data: testbedRead, refresh: readTestbed } = useFetch<{ items: ItemTestbedTurn[] }>("/api/todos/testbed", { key: "todo-testbed", lazy: true, server: false });

useTestbedEvents(() => {
  void readTestbed();
});

const testbedTurns = computed(() => new Map((testbedRead.value?.items ?? []).map((turn) => [turn.itemId, turn])));

// Which items at work change the same files as another, read off the agency for the whole board on a slow clock of its
// own (docs/web.md, 「An item's workspace」): each row is handed the items it shares files with and whether git could
// not merge them.
const { data: overlapRead, refresh: readOverlaps } = useFetch<WorkspaceOverlaps>("/api/workspace-overlaps", { key: "todo-workspace-overlaps", lazy: true, server: false });

usePolling(() => {
  void readOverlaps();
}, WORKSPACE_OVERLAP_POLL_MS);

const overlapsOf = computed(() => {
  const found = new Map<number, RowOverlap>();

  for (const overlap of overlapRead.value?.overlaps ?? []) {
    for (const item of overlap.items) {
      const known = found.get(item) ?? { items: [], clash: false };
      const others = overlap.items.filter((other) => other !== item && !known.items.includes(other));

      found.set(item, { items: [...known.items, ...others], clash: known.clash || overlap.clash.length > 0 });
    }
  }

  return found;
});

const board = ref<TodoBoard>(EMPTY);
// The board as the console's server read it is what the sections, the chips' counts and the strip read: where each
// row stands, a deployment carrying its change among the rest, is in the place the agency answered for it.
// What the jobs have stopped to ask him, and the clock the countdown on an open one is read
// against. The questions are the console's own one reading of them — the strip that stands over
// every screen is looking at the same list, so the panel and the strip cannot disagree about
// whether a job is still waiting. The clock moves on its own second.
const { all: questions } = useOpenQuestions(t);
// The second the lines' times, waits and countdowns are read against. Only the panel being looked at moves it; a hidden
// one's stands still until it is shown. It is handed to the parts of a line that show a time, which read it on their
// own, so nothing the list itself is drawn from reads it and a tick redraws those parts alone (docs/web.md, the TODO
// panel's section).
const now = ref(toUnixSeconds(Date.now()));
usePolling(() => {
  if (showsDetail.value) now.value = toUnixSeconds(Date.now());
}, TICK_MS);
provideTodoClock(now);
// Which question is being answered, what is typed into each one's own box, and what came back
// when an answer arrived too late.
const pending = ref(false);
const loaded = ref(false);
let boardGeneration = 0;
onScopeDispose(() => { boardGeneration++; });
// A read for the next page of finished items, which is its own wait: the list stays on the
// screen and only its foot says that more is coming.
const loadingMore = ref(false);
// What he is looking for, as the search box hands it over, and the wait that keeps a read off every keystroke. What
// the list is drawn from reads only whether there is a phrase at all, so a keystroke draws no row.
const search = ref("");
const hasPhrase = computed(() => search.value.trim() !== "");
// The phrase the rows on the screen were found with, which is what their marks are drawn from.
const searched = ref("");
let searching: ReturnType<typeof setTimeout> | null = null;
// The foot of the list. Coming into view is what asks for the next page — the browser's own
// observer says so without a scroll handler counting pixels on every frame.
const listFoot = ref<HTMLElement | null>(null);
let watcher: IntersectionObserver | null = null;
// Why the board itself could not be read, apart from what a change or one row's read refused.
const boardFailure = ref("");
// Which item is open, and which buttons are waiting on the bot. A press waits under its own
// button's name — the item, the verb and the direction — so the one that was pressed is the one
// that spins, and two that are allowed to run at once each spin on their own.
const route = useRoute();
const router = useRouter();

const opened = ref<number | null>(null);

// The width the aside itself appears at. The dialog is drawn by one panel at a time and this is
// how that one is known: below it the aside is on the screen only as a hidden element and the
// drawer is what a person is reading, above it there is no drawer to read. It is the breakpoint
// the aside's own class uses, said here because a media query is what a script can ask.
const PANEL_QUERY = "(min-width: 1280px)";
const wideEnoughForAside = useNarrow(PANEL_QUERY);
const showsDetail = computed(() => (props.place === "aside" ? wideEnoughForAside.value : !wideEnoughForAside.value));

// A panel coming into view reads its lines against the present at once, not a second later.
watch(showsDetail, (shown) => {
  if (shown) now.value = toUnixSeconds(Date.now());
});

// Whether a row stands its lines under its title, on the same width every dialog in this console
// changes shape at.
const narrow = useNarrow();

// The row the dialog is reading. It is looked up rather than held, so a row that has just been
// re-read from the bot is the one on the screen and not the copy that was opened.
const readingItem = computed<TodoItem | null>(() => (opened.value === null ? null : itemOf(opened.value) ?? null));

const busy = ref(new Set<string>());

const { width, collapsed, setWidth, setCollapsed } = useTodoPanelLayout();
const { view, setView } = useTodoView();

// Whether a line is being carried by its handle, and whether an order is on its way to the bot.
// The panel does not re-read while either is going on: a re-read in the middle of it would put the
// rows back in the order the table still has, taking the carry or the half-saved order with it.
const carrying = ref(false);
const saving = ref(false);
// A press on the auto-progression switch that has not come back yet.
const switching = ref(false);

// The scrolling part of the panel, which is where its rows are and nobody else's.
const listRoot = ref<HTMLElement | null>(null);

// The conditions: how many are set, whether their popover stands, and what each one is picked
// out of. A select cannot carry an empty value, so "any" has a name of its own here and is
// written back as no condition. Every list is the table's own columns — the workers the catalogue
// knows and any other a row still names, the rooms and names requests were filed from — so a
// worker, a room or a person added later stands here without a change.
const ANY = "*";
const conditionsOpen = ref(false);
// A lent list shows every state of its items, whatever the panel was last set to show.
const shownView = computed(() => (lent.value ? DEFAULT_VIEW : view.value));
const conditionsSet = computed(() => conditionCount(view.value.conditions));

const conditionFields = computed<{ key: keyof TodoConditions; label: string; items: { label: string; value: string }[] }[]>(() => {
  const choices = board.value.choices;
  const known = new Set(workers.value.map((agent) => agent.name));
  const any = { label: t("common.label.all"), value: ANY };

  return [
    {
      key: "worker",
      label: t("todo.label.field_worker"),
      items: [
        any,
        ...workers.value.map((agent) => ({ label: agent.label ?? agent.name, value: agent.name, ...agentLook(agent.name, agent.label ?? agent.name) })),
        ...choices.workers.filter((name) => !known.has(name)).map((name) => ({ label: name, value: name, ...agentLook(name) }))
      ]
    },
    {
      key: "unfinished",
      label: t("todo.label.field_unfinished"),
      items: [any, { label: t("todo.label.unfinished_remaining"), value: "open" }, { label: t("todo.label.unfinished_resolved"), value: "resolved" }]
    },
    {
      key: "chat",
      label: t("todo.label.requested_room"),
      items: [
        any,
        ...choices.chats.map((chat) =>
          chat === null
            ? { label: t("todo.label.no_room"), value: NO_ROOM }
            : { label: (rooms.value ?? []).find((room) => room.chatId === chat)?.title ?? String(chat), value: String(chat) }
        )
      ]
    },
    {
      key: "requester",
      label: t("todo.label.requested_by"),
      items: [any, ...choices.requesters.map((name) => ({ label: name, value: name }))]
    },
    {
      key: "question",
      label: t("todo.label.field_question"),
      items: [any, { label: t("todo.label.awaiting_question"), value: "awaiting" }]
    }
  ];
});

function setConditions(next: TodoConditions): void {
  setView({ ...view.value, conditions: next });
}

function setCondition(key: keyof TodoConditions, choice: string): void {
  setConditions({ ...view.value.conditions, [key]: choice === ANY ? null : choice });
}

// The state tabs, each carrying how many rows its state holds in the whole table. A tab whose state
// holds none carries nothing, so a badge is always news.
const filterTabs = computed(() =>
  todoFilters().map((choice) => {
    const count = loaded.value ? filterCount(board.value, choice) : null;

    return {
      value: choice,
      label: filterLabel(t, choice),
      count: count ?? 0,
      badge: count === null || count === 0 ? undefined : { ...COUNT_BADGE, color: "neutral" as const }
    };
  })
);
const questionCount = computed(() => questionSummary(t, questions.value, now.value));
// The questions not yet settled, by the item whose job asked them: what a row's badge reads, against the clock, to say
// whether its job stands still behind one.
const askedOf = computed(() => {
  const asked = new Map<number, JobQuestion[]>();

  for (const question of questions.value) {
    if (question.settledAt === null) asked.set(question.todoId, [...(asked.get(question.todoId) ?? []), question]);
  }

  return asked;
});
const sections = computed(() => todoSections(t, board.value, shownView.value, hasPhrase.value).filter((section) => !lent.value || section.items.length > 0));
const marked = computed(() => (lent.value ? (props.query?.trim() ?? "") : searched.value));

// Where each row on the screen matched the phrase it was found with, read once as the answer arrives: a wait line is
// matched as it read in that second, so the clock redraws no row for it. An item a re-read kept as it was, found by the
// same phrase against the same rooms, keeps where it was found, so its row is handed nothing new.
let matchesBefore: { query: string; rooms: RoomSummary[] | null | undefined; found: WeakMap<TodoItem, SearchMatch | null> } = {
  query: "",
  rooms: null,
  found: new WeakMap()
};
const rowMatches = computed(() => {
  const matches = new Map<number, SearchMatch | null>();

  if (marked.value === "") {
    return matches;
  }

  const at = toUnixSeconds(Date.now());
  const same = matchesBefore.query === marked.value && matchesBefore.rooms === rooms.value;
  const kept = same ? matchesBefore.found : new WeakMap<TodoItem, SearchMatch | null>();

  for (const item of sections.value.flatMap((section) => section.items)) {
    const match = kept.has(item) ? kept.get(item)! : matchFields(todoSearchFields(t, item, rooms.value ?? [], at), marked.value);

    kept.set(item, match);
    matches.set(item.id, match);
  }

  matchesBefore = { query: marked.value, rooms: rooms.value, found: kept };

  return matches;
});

// The tab is what the list is: a search or a condition narrows the same list, and its rows move within it, while
// another tab is another list.
const listKey = computed(() => shownView.value.filter);
const filterIndex = computed(() => todoFilters().indexOf(shownView.value.filter));

// The titles that stand while the board is still being read, with how many placeholder rows go
// under each.
const waitingSections = computed(() =>
  props.items === undefined ? todoWaitingSections(t, view.value, hasPhrase.value) : [{ key: "waiting", label: null, rows: Math.min(props.items.length, 4) }]
);
const doneTailLine = computed(() =>
  doneTail(t, { shown: board.value.done.length, total: board.value.doneTotal, searching: hasPhrase.value })
);
// How many rows the search and the conditions found, once the answer stands.
const searchTallyLine = computed(() =>
  (hasPhrase.value || conditionsSet.value > 0) && loaded.value && !pending.value ? searchTally(board.value) : null
);
const queueRows = computed(() => sections.value.find((section) => section.key === "waiting")?.items ?? []);
const summary = computed(() => todoSummary(t, board.value));

// The queue lines a carry moves: a waiting line, where the view shows every line an order could move. A line a job
// goes on for, one waiting for its seat among them, is pinned whoever is carried where, so it holds no handle and
// nothing lands on it.
const carriedLines = computed(() => new Set(queueRows.value.filter((one) => canDrag(one, shownView.value, searched.value !== "")).map((one) => one.id)));

// A line set down at another place in the queue, by where it stood and where it landed among the queue's lines.
function moveLine(from: number, to: number): Promise<void> | undefined {
  const moved = queueRows.value[from];
  const onto = queueRows.value[to];

  return moved === undefined || onto === undefined ? undefined : saveOrder(moved.id, onto.id);
}

// One read of the whole board. The finished list comes as far back as it is asked for, and what
// is being searched for goes with it: the search reaches the archive, not the rows in hand, so
// a row still in the queue is found as readily as one finished months ago.
async function read(limit: number, more = false): Promise<void> {
  const generation = ++boardGeneration;
  const query = search.value.trim();
  const conditions = shownView.value.conditions;
  const ids = props.items;
  pending.value = !more;
  loadingMore.value = more;
  boardFailure.value = "";
  try {
    // A list of no items is empty without asking.
    const answer = ids?.length === 0 ? EMPTY : await $fetch<TodoBoard>("/api/todos", {
      query: { done: limit, ...(ids === undefined ? {} : { ids: ids.join(",") }), ...(query === "" ? {} : { q: query }), ...conditionQuery(conditions) }
    });
    if (generation !== boardGeneration || query !== search.value.trim() || conditions !== shownView.value.conditions) return;
    // Every item that came back as it was stays the one its row was drawn from.
    board.value = sameItemsKept(board.value, answer);
    searched.value = query;
    loaded.value = true;
  } catch (error) {
    if (generation === boardGeneration && query === search.value.trim() && conditions === shownView.value.conditions) boardFailure.value = failureText(error, t("todo.error.load_failed"));
  } finally {
    if (generation === boardGeneration) {
      pending.value = false;
      loadingMore.value = false;
    }
  }
}

async function reload(): Promise<void> {
  await read(keptDoneLimit(board.value.done.length));
}

// The lines of the items a word named, put in where they stand. A search or a condition narrows the board by what a
// line holds, and a line that left its list or was never on the page changes which lines the board holds, so either
// reads the whole board instead. A whole read begun meanwhile is newer than this one, which then puts nothing in.
async function readRows(ids: number[]): Promise<void> {
  if (searched.value !== "" || conditionsSet.value > 0) return await reload();

  const generation = boardGeneration;

  try {
    const rows = await $fetch<TodoBoardRow[]>("/api/todos/rows", { query: { ids: ids.join(",") } });

    if (generation !== boardGeneration) return;

    const next = rows.length === ids.length ? patchedBoard(board.value, rows) : null;

    if (next === null) return await reload();

    board.value = next;
  } catch {
    await reload();
  }
}

const boardRead = useReadFailure({ failed: () => boardFailure.value !== "", reading: () => pending.value, reread: () => void reload() });

// The next page of finished items, asked for as he reaches the end of the ones he has. One read
// at a time: the sentinel at the foot of the list can come into view again while a read for it
// is still going, and asking twice for the same page would only answer the same thing twice.
async function loadMore(): Promise<void> {
  // The finished and the discarded lists are paged together, by the one limit the board is read with.
  const next = nextDoneLimit(
    Math.max(board.value.done.length, board.value.dropped.length),
    Math.max(board.value.doneTotal, board.value.droppedTotal)
  );

  // Nothing is fetched while a row is in the air or an order is on its way: rows arriving below
  // would move the ground under a drag, and the read would race the order being saved.
  if (next === null || loadingMore.value || pending.value || carrying.value || saving.value) {
    return;
  }

  const held = heldRow();

  await read(next, true);
  await nextTick();
  holdRow(held);
}

// The row at the top of the view and how far below the top it stands. The discarded tab and the finished section both grow
// with a page, so rows arriving above the reader would move what he is reading.
function heldRow(): { id: string; offset: number } | null {
  const root = listRoot.value;

  if (root === null) return null;

  const top = root.getBoundingClientRect().top;

  for (const row of root.querySelectorAll<HTMLElement>("[data-todo-id]")) {
    const box = row.getBoundingClientRect();

    if (box.bottom > top + 1) return { id: row.dataset.todoId ?? "", offset: box.top - top };
  }

  return null;
}

// The held row stood where it was taken.
function holdRow(held: { id: string; offset: number } | null): void {
  const root = listRoot.value;

  if (root === null || held === null) return;

  const row = [...root.querySelectorAll<HTMLElement>("[data-todo-id]")].find((one) => one.dataset.todoId === held.id);

  if (row === undefined) return;

  root.scrollTop += row.getBoundingClientRect().top - root.getBoundingClientRect().top - held.offset;
}

// What he is looking for. Every keystroke would be a read of the archive, so it waits for him to
// stop typing; the list goes back to the first page each time, since the run he had scrolled
// through belongs to what he was looking at before.
function onSearch(phrase: string): void {
  search.value = phrase;
  boardGeneration++;
  pending.value = true;
  loadingMore.value = false;
  if (searching !== null) {
    clearTimeout(searching);
  }

  searching = setTimeout(() => {
    searching = null;
    void reloadFromTop();
  }, SEARCH_SETTLE_MS);
}

async function reloadFromTop(): Promise<void> {
  await read(DONE_PAGE_SIZE);
}

// A change of conditions is a different list, so it is read from the first page like a new search.
watch(
  () => shownView.value.conditions,
  () => {
    boardGeneration++;
    void reloadFromTop();
  }
);

watch(
  () => props.items?.join(","),
  () => void reload()
);

// Opening an item brings up whatever word is already on it, so saving does not wipe it by
// accident and closing it leaves nothing behind.
function toggle(id: number): void {
  const open = opened.value === id;

  opened.value = open ? null : id;

  // A row the reader closed is not opened again by going back onto an address that names it.
  if (open) todoClosed(id);

  // Closing the row it was sent to takes the address back to the room, so a reload does not open
  // it again after he has done with it.
  if (open && todoOfQuery(route.query.todo) === id) {
    void router.replace({ query: { ...route.query, todo: undefined } });
  }

  detail.value?.toggled(id, open, itemOf(id)?.note ?? "");
}

// A row's question chip opens its item at the card its question is answered on, leaving it open where it already is.
function openQuestion(id: number): void {
  if (opened.value !== id) toggle(id);

  detail.value?.showQuestion();
}

// However the dialog was dismissed — the close button, the backdrop, the escape key or the back
// gesture — it lets go of the row through the same toggle the row's own press uses.
function dismiss(): void {
  if (opened.value !== null) {
    toggle(opened.value);
  }
}

// A question taken to the owner's room leaves the dialog and, on a phone, the drawer the panel stands in.
function leaveForChat(): void {
  dismiss();
  emit("close");
}

function itemOf(id: number): TodoItem | undefined {
  return boardItem(id) ?? (stray.value?.id === id ? stray.value : undefined);
}

function boardItem(id: number): TodoItem | undefined {
  return [...board.value.queue, ...board.value.pending, ...board.value.held, ...board.value.merged, ...board.value.done].find(
    (item) => item.id === id
  );
}

// A row opened by a link that the board in hand does not carry — a finished item further back
// than the page — read on its own, so the link opens it all the same.
const stray = ref<TodoItem | null>(null);

async function fetchStray(id: number): Promise<void> {
  if (itemOf(id) !== undefined) {
    return;
  }

  await readStray(id);
}

async function readStray(id: number): Promise<void> {
  try {
    stray.value = await $fetch<TodoItem>(`/api/todos/${id}`);
  } catch (error) {
    island.fail(error, t("todo.error.item_read_failed", { id }));
  }
}

// The dialog the open row is read in, and what it acts through: which row is open, the buttons
// waiting on the bot, the line under the list, the board and the clock, and the panel's one road
// to the bot, so a change made in the dialog is the one the row beside it shows.
const detail = useTemplateRef<{
  toggled: (id: number, closed: boolean, word: string) => void;
  asked: (id: number, word: string) => Promise<void>;
  reread: (id: number) => void;
  showQuestion: () => void;
}>("detail");
const shared = { opened, busy, board, questions, now, rooms, act, reload, fetchStray };

// What the open item shows that the board does not bring back: the words added to it, and the
// item itself where a link opened one further back than the page. Either can be what the bot's
// word that the queue moved was about.
function rereadOpened(): void {
  if (opened.value !== null) {
    detail.value?.reread(opened.value);
  }

  if (stray.value !== null && boardItem(stray.value.id) === undefined) {
    void readStray(stray.value.id);
  }
}

// What the panel does goes through the bot, and the bot's own event brings the new list back.
// The reload here is what makes it immediate for the one who pressed the button, and the row's own state mark is
// what says it went through: nothing restates it (docs/web.md, 「Messages」). A press that fails says so in the
// message pill, in the words of what was pressed where it names them and in the general line otherwise. The answer
// is whether it went through. A press made from a form of its own, a reason written beside its button, hands where its
// refusal is said instead, so it stays in the form beside the field (docs/web.md, 「Messages」).
async function act(
  id: number,
  action: TodoAction,
  fields: TodoActFields = {},
  failureKey = "todo.error.change_failed",
  refused?: (said: string) => void
): Promise<boolean> {
  const key = busyKey(id, action, fields.direction);

  busy.value.add(key);

  try {
    await $fetch("/api/todos", { method: "POST", body: { action, id, ...fields } });
    await reload();

    return true;
  } catch (error) {
    if (refused === undefined) island.fail(error, t(failureKey));
    else refused(failureText(error, t(failureKey)));

    return false;
  } finally {
    busy.value.delete(key);
  }
}

// The model an item's jobs go out on, written to its labels; nothing else about the row moves, and a job already
// running keeps its road.


// The auto-progression stopped or started again. The press goes to the bot, which writes the
// switch and — on a resume — looks at the queue in the same breath; the board is read again after
// it, so the strip and the button say what is now true. Every other screen hears the same news
// through the queue event the bot raises, which this panel already re-reads on.
async function switchPause(paused: boolean): Promise<void> {
  switching.value = true;

  try {
    await $fetch<QueuePauseChanged>("/api/queue-pause", { method: "POST", body: { paused } });
    await reload();
  } catch (error) {
    island.fail(error, t("todo.error.auto_change_failed"));
  } finally {
    switching.value = false;
  }
}

// The deployment's hold, apart from his pause: the band says which Jobs' end the batch goes up
// after, and pressing it opens the title bar's deployment popover, which shows the hold whole and
// lets it go. A panel that stands as a drawer over the screen steps aside for the popover.
const island = useIsland(t);
const askFirst = useConfirm();
const deployOpen = useState<boolean>("deploy-open", () => false);
const todoOpen = useState<boolean>("todo-open", () => false);
const holdSummary = computed(() => {
  const hold = board.value.deployHold;

  return hold === null ? "" : `${t("deploy.status.hold")} · ${holdWaits(t, hold)}`;
});

function openDeploy(): void {
  if (props.place === "drawer") {
    todoOpen.value = false;
  }

  deployOpen.value = true;
}

// ---- A row's own menu ---------------------------------------------------------------------------

// What each act of the menu is called and wears.
const ROW_VERBS: Record<RowVerb, { label: string; icon: string }> = {
  log: { label: "todo.action.job_log", icon: "i-material-symbols-engineering-outline" },
  approve: { label: "todo.action.approve", icon: "i-material-symbols-check" },
  hold: { label: "todo.action.hold", icon: "i-material-symbols-pause" },
  release: { label: "todo.action.unhold", icon: "i-material-symbols-play-arrow" },
  top: { label: "todo.action.move_top", icon: "i-material-symbols-keyboard-double-arrow-up" },
  append: { label: "todo.title.notes", icon: "i-material-symbols-add-comment-outline" },
  drop: { label: "todo.action.discard", icon: "i-material-symbols-delete-outline" }
};

// The list's one menu, drawn apart from the list: a press on a row hands it that row's acts and the point pressed,
// so nothing the list draws reads the menu, and opening it, closing it or asking it over another row draws no row
// again (docs/web.md, 「Floating things」).
const menuSurface = useTemplateRef<HTMLElement>("menuSurface");
const rowMenu = useTemplateRef<{ openAt: (acts: ContextMenuItem[][], at: { x: number; y: number }) => void }>("rowMenu");

// A right press over the list, or the held finger's: never the browser's own menu, and the row's menu where the
// press landed on a row something can be done to. A press over no row opens none, nor does a finger resting on a
// row's handle, which is carrying the row rather than asking about it. A press already turned away, the browser's
// own long press under a finger, is left alone.
function askRowMenu(event: MouseEvent): void {
  if (event.defaultPrevented) return;

  event.preventDefault();

  const target = event.target as Element | null;
  const id = Number(target?.closest("[data-todo-id]")?.getAttribute("data-todo-id") ?? Number.NaN);
  const item = Number.isInteger(id) ? itemOf(id) : undefined;

  if (item === undefined || target?.closest("[data-drag-handle]") != null) return;

  const acts = rowActs(item);

  if (acts.length > 0) rowMenu.value?.openAt(acts, { x: event.clientX, y: event.clientY });
}

// The acts of one row's menu, in their groups.
function rowActs(item: TodoItem): ContextMenuItem[][] {
  const verbs = rowVerbs(item, board.value.queue);
  const entry = (verb: RowVerb): ContextMenuItem => ({
    label: t(ROW_VERBS[verb].label),
    icon: ROW_VERBS[verb].icon,
    ...(verb === "drop" ? { color: "error" as const } : {}),
    onSelect: () => void runRowVerb(item, verb)
  });
  // What takes something away stands apart at the end, never next to an act that only reads.
  const takesAway = (verb: RowVerb): boolean => verb === "drop";

  return [
    verbs.filter((verb) => verb === "log"),
    verbs.filter((verb) => verb !== "log" && !takesAway(verb)),
    verbs.filter(takesAway)
  ]
    .filter((group) => group.length > 0)
    .map((group) => group.map(entry));
}

// A held finger opens the menu through the console's one long press; the finger's lift that follows
// is not also a press on the row under it.
useHoldMenu({ surface: () => menuSurface.value });

const AFTER_MENU_MS = 1500;
let menuHeldAt = 0;
let pressedBy = "mouse";

function notePointer(event: PointerEvent): void {
  pressedBy = event.pointerType;
}

function onRowMenu(open: boolean): void {
  if (open && pressedBy === "touch") menuHeldAt = Date.now();
}

function swallowLift(event: MouseEvent): void {
  if (Date.now() - menuHeldAt < AFTER_MENU_MS) {
    event.preventDefault();
    event.stopPropagation();
    menuHeldAt = 0;
  }
}

// The log of the job running a row, the agent it is the log of and the run to open at. The state is the tab's,
// so the panel a person is reading draws the dialog whichever panel took the press; only that one has its dialog
// mounted.
const logOpen = useState<boolean>("todo-job-log-open", () => false);
const logAgent = useState<string | null>("todo-job-log-agent", () => null);
const logPlace = useState<LogPlace | null>("todo-job-log-place", () => null);
const logRun = useState<RunIdentity | null>("todo-job-log-run", () => null);
// Mounted afresh at each opening, so it stands over the item's detail it is opened from, which is set up after it
// (docs/web.md, 「Floating things」).
const logOpenings = useOpenings(() => logOpen.value);

// The row says a job runs it, or ran it: which job that is, the live picture of runs says, and where no run of the
// item is live, the item's runs name its latest job. Its log is then opened at the job, which is what its lines
// carry: the agent that did the work, the checkout it was done in and the ledger's row for one send each name the
// same work differently, and a send that published no row leaves a screen with nothing to open by. A job that cannot
// be found has no log to open, so the press answers with the message pill rather than leaving only a line under
// the list.
async function openJobLog(item: TodoItem): Promise<void> {
  try {
    const { live } = await $fetch<StatusView>("/api/status");
    const run = live.find((one) => one.kind === "worker" && one.todoId === item.id);
    const found =
      run === undefined
        ? (await $fetch<ItemRuns>(`/api/todos/${item.id}/runs`)).latest
        : { job: run.id, run: run.unit ?? jobRunNameOf(run.id), agent: run.agent, todoId: run.todoId };

    if (found === null) {
      island.say({ tone: "warning", title: t("todo.error.job_ended", { id: item.id }) });

      return;
    }

    logAgent.value = found.agent;
    logRun.value = { run: found.run, item: found.todoId ?? item.id, agent: found.agent };
    logPlace.value = { job: found.job };
    logOpen.value = true;
  } catch (error) {
    island.fail(error, t("todo.error.job_read_failed", { id: item.id }));
  }
}

// One job that carried the item the detail reads, opened at its own log whatever state the item stands in: the job
// is what its lines carry, so nothing live need be looked up (docs/web.md, the TODO modal's job record).
function openItemJobLog(job: ItemJob, stage?: number): void {
  logAgent.value = job.agent;
  logRun.value = { run: job.run, item: readingItem.value?.id ?? null, agent: job.agent };
  logPlace.value = stage === undefined ? { job: job.job } : { job: job.job, stage };
  logOpen.value = true;
}

// Words added from the menu.
const appendOpen = ref(false);
const appendItem = ref<TodoItem | null>(null);
const appendText = ref("");
const appendFailure = ref<string | null>(null);
const appending = ref(false);

async function runRowVerb(item: TodoItem, verb: RowVerb): Promise<void> {
  if (verb === "log") {
    await openJobLog(item);

    return;
  }

  // A hold carries its reason, so it is asked for first.
  if (verb === "hold") {
    rowHoldRow.value = item;
    rowHoldText.value = "";
    rowHoldFailure.value = null;
    rowHoldOpen.value = true;

    return;
  }

  if (verb === "append") {
    appendItem.value = item;
    appendText.value = "";
    appendFailure.value = null;
    appendOpen.value = true;

    return;
  }

  // Throwing a row out is the one act here that cannot be taken back, so it is asked once more.
  if (verb === "drop") {
    const sure = await askFirst({
      title: t("todo.message.discard_confirm", { id: item.id }),
      item: item.title,
      effect: t("todo.message.discard_effect"),
      confirm: t("todo.action.discard")
    });

    if (!sure) return;
  }

  await act(item.id, verb);
}

// The row the hold dialog sets aside, and the reason written for it.
const rowHoldOpen = ref(false);
const rowHoldRow = ref<TodoItem | null>(null);
const rowHoldText = ref("");
// Why the last hold sent from the dialog was refused, said under its box until the next send.
const rowHoldFailure = ref<string | null>(null);
// Enter sends the hold where the console's prompts send on Enter, and on a touch screen only the button does.
const rowHoldEnter = usePromptEnter(() => void sendRowHold());

async function sendRowHold(): Promise<void> {
  const item = rowHoldRow.value;
  const reason = rowHoldText.value.trim();

  if (item === null || reason === "") return;

  rowHoldFailure.value = null;

  if (await act(item.id, "hold", { why: reason }, undefined, (said) => (rowHoldFailure.value = said))) {
    rowHoldText.value = "";
    rowHoldOpen.value = false;
  }
}

async function sendAppend(): Promise<void> {
  const item = appendItem.value;
  const said = appendText.value.trim();

  if (item === null || said === "") return;

  appending.value = true;

  try {
    await $fetch("/api/todos", { method: "POST", body: { action: "append", id: item.id, text: said } });
    appendOpen.value = false;
    await reload();
  } catch (error) {
    // Nothing was written, so what he typed stays in the box to send again.
    appendFailure.value = failureText(error, t("todo.error.note_send_failed"));
  } finally {
    appending.value = false;
  }
}

// Dropping on a row puts the dragged one ahead of it coming up and behind it going down. The
// whole new order is what the bot is asked for, the rows stand in it at once, and a refusal —
// the queue having moved under the drag — puts them back exactly where they were. A drop that
// leaves the rows standing as they already stood saves nothing, so a stored priority only ever
// moves when the owner has actually moved a row.
async function saveOrder(dragged: number, onto: number): Promise<void> {
  // The whole queue, whatever the tab hides of it: the order the bot is asked to write is the
  // whole of its queue, and the waiting tab leaves out rows that are still part of it.
  const rows = queueSection(board.value);
  const order = reorderedQueue(rows, dragged, onto);
  const before = board.value;

  if (sameOrder(order, queueOrder(rows))) {
    return;
  }

  board.value = boardInOrder(before, order);
  saving.value = true;

  try {
    await $fetch("/api/todos", { method: "POST", body: { action: "reorder", id: dragged, order, ...(lent.value ? { among: true } : {}) } });
    await reload();
  } catch (error) {
    board.value = before;
    island.fail(error, t("todo.error.order_save_failed"));
  } finally {
    saving.value = false;
  }
}

function sameOrder(left: number[], right: number[]): boolean {
  return left.length === right.length && left.every((id, at) => id === right[at]);
}

// The queue and the questions are read together, because the bot announces both as one piece of
// news: a row approved, moved or dropped, a request filed from another room, a job marking its
// item done, a question asked and a question settled. A work order moving a step on is news for
// the same rows, since a running row says how far its order has come. A re-read that nobody asked
// for waits while a row is in the air or an order is on its way; the button and the change that
// has just been made read whenever they like.
// A word naming the one item it moved reads that item's line alone and puts it in where it stands; a word naming none,
// a burst one of whose words named none, and a stream that came back read the whole board (docs/web.md, the TODO panel's
// section).
let namedItems = new Set<number>();
let namedAll = false;

useBotEvents((event) => {
  if (event.type !== "todo" && event.type !== "worker-run") return;

  if (event.todoId === undefined) {
    namedAll = true;
  } else {
    namedItems.add(event.todoId);
  }
});

useLiveRefresh(
  (cause) => {
    const named = namedItems;
    const whole = namedAll || cause !== "event" || named.size === 0;

    namedItems = new Set();
    namedAll = false;

    if (whole) {
      void reload();
      rereadOpened();

      return;
    }

    // A lent list is read whole, and only where the word names one of its items.
    if (props.items === undefined) void readRows([...named]);
    else if (props.items.some((id) => named.has(id))) void reload();

    if (opened.value !== null && named.has(opened.value)) detail.value?.reread(opened.value);
    if (stray.value !== null && named.has(stray.value.id) && boardItem(stray.value.id) === undefined) void readStray(stray.value.id);
  },
  {
    // A job the agency ends takes a reporting row to the finished ones, so its end is news for the rows too.
    on: ["todo", "worker-run"],
    busy: () => carrying.value || saving.value
  }
);

// A deployment starting or ending moves its items between the waiting and deploying tabs before any word of theirs
// says so, so the board is read again when the set of running deployments changes: not at each of their stages, and
// after a row in the air or an order on its way lets go.
const runningDeploys = computed(() => {
  const view = deployView.value;
  const running = [...(view?.runs ?? []), ...(view?.run != null ? [view.run] : [])].filter((one) => one.phase === "running");

  return [...new Set(running.map((one) => `${one.unitName ?? ""}@${one.startedAt}`))].sort().join("|");
});
let deployReadOwed = false;

watch(runningDeploys, () => {
  if (carrying.value || saving.value) {
    deployReadOwed = true;

    return;
  }

  void reload();
});

watch(() => carrying.value || saving.value, (held) => {
  if (held || !deployReadOwed) return;

  deployReadOwed = false;
  void reload();
});

// A notification about one item opens that item. The number rides in the address, so the press
// lands on the row itself rather than on a list to search through, and it stays there for as
// long as the row is open: the panel stands twice on this page — beside the room on a wide
// screen and in a drawer on a narrow one — and both read the same address, so taking it off
// would leave whichever of them read it second with nothing to open.
const askedTodo = useAskedTodo();

async function openAsked(): Promise<void> {
  const asked = askedTodo();

  if (asked === null || opened.value === asked) {
    return;
  }

  await fetchStray(asked);

  // An item that cannot be read opens no dialog, and the address lets go of it.
  if (itemOf(asked) === undefined) {
    if (todoOfQuery(route.query.todo) === asked) void router.replace({ query: { ...route.query, todo: undefined } });

    return;
  }

  opened.value = asked;
  await detail.value?.asked(asked, itemOf(asked)?.note ?? "");
}

// The address is read again whenever it moves, not only when the page is first drawn. A press on
// a notification lands here while the console is already open, and so does a press on the line
// that says which row was just raised: both change the address and nothing else, and this is
// what turns that into the row opening.
watch(() => route.query.todo, () => void openAsked());

// The foot of the list coming into view is what asks for the next page. It is watched rather
// than measured on every scroll, and it is watched inside the list's own box, so a panel that
// scrolls its rows without the page moving still reaches its end.
function watchFoot(): void {
  const foot = footOf();

  watcher?.disconnect();

  if (foot === null || listRoot.value === null) {
    return;
  }

  watcher = new IntersectionObserver(
    (entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        void loadMore();
      }
    },
    // A page ahead of the end, so the next one is already coming as he reaches the last rows.
    { root: listRoot.value, rootMargin: "200px" }
  );
  watcher.observe(foot);
}

// The foot is rendered inside a list the sections loop over, so what the template hands back is
// whatever that loop made of it.
function footOf(): HTMLElement | null {
  const held = listFoot.value as HTMLElement | HTMLElement[] | null;

  return Array.isArray(held) ? (held[0] ?? null) : held;
}

onMounted(() => {
  void reload().then(openAsked);

  // The foot appears with the finished section and goes when a filter hides it, so the watch is
  // set again whenever the list is redrawn around it.
  watch(
    () => [footOf(), listRoot.value] as const,
    () => watchFoot(),
    { flush: "post" }
  );
  void nextTick(watchFoot);

  onScopeDispose(() => {
    watcher?.disconnect();

    if (searching !== null) {
      clearTimeout(searching);
    }
  });
});
</script>
