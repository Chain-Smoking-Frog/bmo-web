<template>
  <!-- One row of the TODO panel's list, in the kit's item row, which draws the frame, the number and title that open
       it, the list of lines and the search's mark; drawn from what it is handed alone, as a part of its own inside the
       moving list's item (docs/web.md, the TODO panel's section). -->
  <ItemRow :id="item.id" :title="title" :query="query" :narrow="narrow" :match="match" @open="emit('open', item.id)">
    <!-- The handle is the only thing that starts a carry: a press anywhere else on the row opens it, and a touch
         anywhere else on the panel scrolls it. -->
    <template #lead>
      <RowHandle />
    </template>

    <!-- The lines a row says in words, each holding the space above it as its own top padding so that space folds
         with it (docs/web.md, 「Motion」). -->
    <template #lines>
      <!-- Why the item itself waits where no job of it is under way: the note its orderer left, standing as it was
           written, or the reason the job service keeps on the item at the moment the event that put it in the queue
           happened, in the console's own words for the code (docs/web.md, the TODO panel's section). It is the first
           line under the title, and the row's reason for waiting wherever the item is at the queue's `waiting`. -->
      <p
        v-if="waitReasonLine($t, item) !== null"
        key="wait-reason"
        class="flex items-start gap-1 pt-1 text-sm break-words text-muted"
        data-item-wait-reason
      >
        <UIcon name="i-material-symbols-hourglass-top" class="mt-0.5 size-4 shrink-0" />
        <SearchText class="min-w-0" :text="waitReasonLine($t, item) ?? ''" :query="query" />
      </p>

      <!-- What the job under way waits for, as the agency answered it, which reads the panel's clock on its own. It
           stands before the wait the job marked for itself, whose words the job chose. -->
      <JobWaitLine v-if="jobWaits(item.place.jobWaiting)" key="job-wait" :item="item" :query="query" />

      <!-- A job whose send stands without progress, or keeps failing one check over a checkout that did not change. -->
      <JobStuckLine v-if="jobStuck(item.place)" key="job-stuck" :item="item" :query="query" />

      <!-- A long wait the running job marked for itself, which reads the panel's clock on its own. -->
      <TodoWaitLine v-if="item.waiting !== null" key="waiting" :item="item" :query="query" />

      <!-- The job's own command in the testbed's queue, holding a seat or waiting its place: one line of the row, cut
           with an ellipsis, the whole command in its tooltip where cut. The place turns as the line moves up, and the
           command is machine text. -->
      <p v-if="testbedTurn !== null" key="testbed" class="flex items-start gap-1 pt-1 text-sm text-muted tabular-nums" data-item-testbed>
        <UIcon name="i-material-symbols-science-outline" class="mt-0.5 size-4 shrink-0" />
        <HintTip :text="testbedTurn.command" cut tabindex="0" class="block min-w-0 truncate">
          <i18n-t :keypath="testbedLineKey(testbedTurn)" tag="span" scope="global">
            <template #command><span class="font-mono">{{ testbedTurn.command }}</span></template>
            <template #n><RollingNumber :value="testbedTurn.place ?? 0" /></template>
          </i18n-t>
        </HintTip>
      </p>

      <!-- A backlog deployment holding the queue until this job ends: a line of the row like the wait above, with
           no hover or press of its own. -->
      <p v-if="deployWaitsLine($t, item) !== null" key="deploy-waits" class="flex items-start gap-1 pt-1 text-sm break-words text-muted">
        <UIcon name="i-material-symbols-rocket-launch-outline" class="mt-0.5 size-4 shrink-0 text-info" />
        <SearchText class="min-w-0" :text="deployWaitsLine($t, item) ?? ''" :query="query" />
      </p>

      <!-- A stopped order at the head of its worker's queue says its place alone, one short line; what stopped it and
           why it waits stand whole in the item's detail, and how many times it failed is a badge below. -->
      <p v-if="stoppedLine($t, item) !== null" key="stopped" class="pt-1 text-sm break-words text-warning">
        <SearchText :text="stoppedLine($t, item) ?? ''" :query="query" />
      </p>

      <!-- A held row says since when, as which kind and why, the same line the opened item stands beside its release, so
           the reason stands beside the item wherever it is listed (docs/web.md, the TODO panel's section). A hold that
           kept no time would say its kind alone, which the state chip already says. -->
      <p v-if="droppedLine($t, item) !== null" key="dropped" class="pt-1 text-sm break-words text-muted" data-item-dropped>
        <SearchText :text="droppedLine($t, item) ?? ''" :query="query" />
      </p>
      <p v-if="item.heldAt !== null && heldLine($t, item, formatStamp) !== null" key="held" class="pt-1 text-sm break-words text-muted" data-item-held>
        <SearchText :text="heldLine($t, item, formatStamp) ?? ''" :query="query" />
      </p>

      <!-- A row whose job notices are switched off says so, with the reason they were switched off for. -->
      <p v-if="noticesOffLine($t, item) !== null" key="notices-off" class="flex items-start gap-1 pt-1 text-sm break-words text-muted" data-item-notices-off>
        <UIcon name="i-material-symbols-notifications-off-outline" class="mt-0.5 size-4 shrink-0" />
        <SearchText class="min-w-0" :text="noticesOffLine($t, item) ?? ''" :query="query" />
      </p>

      <!-- A finished row that was merged says where its work was done; an open one says it in its badge. -->
      <p v-if="item.done && item.mergedInto !== null" key="merged" class="pt-1 text-sm text-muted">
        <SearchText :text="$t('todo.label.field_merged_into', { id: item.mergedInto })" :query="query" />
      </p>

      <!-- An order holding its worker's checkout and unable to use it: what is in the way, in the runner's own
           words. The same line `bun scripts/running.ts` prints. -->
      <p v-if="item.holding !== null" key="holding" class="pt-1 text-sm break-words text-muted">
        <SearchText :text="$t('todo.label.field_checkout_reason', { reason: item.holding })" :query="query" />
      </p>
    </template>

    <template #chips>
      <!-- Where the item's work stands on its way live is what its state chips say while the item is awaiting its deployment or being put live, and stands beside the state chip elsewhere: a chip for each
           commit it waits on, waiting for its batch, waiting its turn in the deployment line, being put live, or its
           deployment failed, in the colour of that phase, with the unit whose deployment it stands in, as the title bar
           names it, else its repository, and the commit. -->
      <template v-if="waysLive.length > 0">
        <UBadge
          v-for="(way, index) in waysLive"
          :key="index"
          :color="ITEM_DEPLOY_COLOURS[way.phase]"
          variant="subtle"
          size="sm"
          icon="i-material-symbols-rocket-launch-outline"
          data-item-deploy
        ><SearchText :text="itemWayLiveLabel($t, way)" :query="query" /></UBadge>
      </template>
      <!-- The state chip: its word, and where the job works a plan of more than one stage, the stage it stands in, in
           figures of one width so a stage turning moves nothing beside it. -->
      <UBadge v-if="!deployStands" :color="stateColour(item)" variant="subtle" size="sm" :icon="stateIcon(item)" :ui="{ leadingIcon: stateIconClass(item) }" class="tabular-nums" data-item-state-chip><SearchText :text="stateLabel($t, item)" :query="query" /></UBadge>

      <!-- A job standing still behind a question put to the owner, pressed for the card it is answered on. -->
      <TodoQuestionBadge v-if="questions !== null" :questions="questions" @press="emit('question', item.id)" />

      <!-- Another item at work changing the same files: in error where git could not merge the branches, the items
           named on hover (docs/web.md, 「An item's workspace」). -->
      <HintTip v-if="overlap !== null" :text="$t('todo.label.workspace_overlap_tip', { items: overlap.items.map((other) => `#${other}`).join(', ') })" press>
        <UBadge :color="overlap.clash ? 'error' : 'warning'" variant="subtle" size="sm" icon="i-material-symbols-warning-outline" data-item-overlap>{{ $t("todo.label.workspace_overlap_badge") }}</UBadge>
      </HintTip>

      <!-- The chat agent's recommendation stands apart from approval: the row still waits on the owner. -->
      <UBadge v-if="item.recommended && item.awaitingApproval" color="info" variant="subtle" size="sm" icon="i-material-symbols-thumb-up-outline" data-recommended>{{ $t("todo.label.approval_recommended") }}</UBadge>

      <!-- The model this item's work will go out on, short, with its whole name on hover, and whom its work runs on:
           the running job's own agent while one is under way, else the agent the item names, else the role whose
           free agent on its model takes it at the launch (docs/web.md, the TODO panel's section). -->
      <ItemModelChip :item="item" :query="query" press />
      <UBadge v-if="itemAgent(item) !== null" color="neutral" variant="subtle" size="sm" icon="i-material-symbols-smart-toy-outline" data-item-agent-named>{{ itemAgent(item) }}</UBadge>
      <HintTip v-else-if="itemFreeAgent(item) !== null" :text="freeAgentWords($t, itemFreeAgent(item)!).tip" press>
        <UBadge color="neutral" variant="subtle" size="sm" icon="i-material-symbols-groups-outline" data-item-agent-free>{{ freeAgentWords($t, itemFreeAgent(item)!).label }}</UBadge>
      </HintTip>
      <!-- How many times the item's review sent its work back, while it was sent back at all. -->
      <UBadge v-if="item.rejections > 0" color="warning" variant="subtle" size="sm" icon="i-material-symbols-undo" data-item-rejections>{{ $t("todo.label.rejections", { n: countText(item.rejections) }) }}</UBadge>

      <UBadge v-if="(item.stopped?.failures ?? 0) > 0" color="warning" variant="subtle" size="sm">{{ $t("todo.label.stop_failures", { n: countText(item.stopped!.failures) }) }}</UBadge>

      <!-- Which worker is to do it. Only an assignment of his own stands here: a row that names none is host work in an
           empty work folder, and saying so on every row would be a badge on nearly all of them. -->
      <UBadge v-if="item.worker !== null" color="info" variant="outline" size="sm">
        <SearchText :text="item.worker" :query="query" />
      </UBadge>

      <UIcon v-if="item.note !== null" name="i-material-symbols-format-quote-outline" class="size-4 text-primary" />

      <!-- An item says at a glance that it left an account of itself — how many, where more than one — and that it
           left something undone; the accounts themselves are read by opening the row. -->
      <UTooltip v-if="item.reports.length > 0" :text="reportsTip($t, item.reports)">
        <span class="flex items-center gap-0.5 text-sm text-success tabular-nums" :aria-label="reportsTip($t, item.reports)" data-report-mark>
          <UIcon name="i-material-symbols-description-outline" class="size-4" />
          <template v-if="item.reports.length > 1">{{ countText(item.reports.length) }}</template>
        </span>
      </UTooltip>

      <!-- An outstanding note that has been resolved still stands on the row and still says what was left; it is no
           longer one of the leftovers, and the badge reads that way. -->
      <UBadge
        v-if="unfinishedLabel($t, item) !== null"
        :color="canResolve(item) ? 'warning' : 'neutral'"
        variant="subtle"
        size="sm"
      >
        <SearchText :text="unfinishedLabel($t, item) ?? ''" :query="query" />
      </UBadge>

      <SearchText
        v-if="item.place.state === 'awaiting-approval'"
        class="text-sm text-muted"
        :text="requesterLine(item, rooms ?? [])"
        :query="query"
      />
    </template>
  </ItemRow>
</template>

<script setup lang="ts">
// A panel drawn again draws again only the rows handed something new (docs/web.md, the TODO panel's section), so the
// panel hands this row values and no slot.
import { formatStamp } from "bmo-ui/app/domain/time";

import { jobStuck, jobWaits } from "#shared/job-wait";

import { countText } from "~/domain/numbers";
import { useOpenedReadings } from "~/domain/text-reading";
import { ITEM_DEPLOY_COLOURS, itemWayLiveLabel } from "~/domain/deploy";
import {
  canResolve,
  deployWaitsLine,
  droppedLine,
  freeAgentWords,
  heldLine,
  itemAgent,
  itemFreeAgent,
  noticesOffLine,
  reportsTip,
  requesterLine,
  stateColour,
  stateIcon,
  stateIconClass,
  stateLabel,
  stoppedLine,
  testbedLineKey,
  unfinishedLabel,
  waitReasonLine
} from "~/domain/todos";

import type { ItemTestbedTurn, JobQuestion, RoomSummary, TodoItem } from "#shared/types";
import type { ItemWayLive } from "~/domain/deploy";
import type { SearchMatch } from "bmo-ui/shared/search";
import type { RowOverlap } from "#shared/workspace";

const props = defineProps<{
  item: TodoItem;
  // The phrase the list was found with, which the row's marks are drawn from.
  query: string;
  // Whether the row stands its number on a line of its own above the title.
  narrow: boolean;
  // The line's place in its list, and whether it is carried by its handle there.
  place: number;
  carried: boolean;
  // Where each commit the item waits on stands on its way live; none where it stands on none.
  waysLive: readonly ItemWayLive[];
  testbedTurn: ItemTestbedTurn | null;
  // The questions its job asked and has not had settled.
  questions: JobQuestion[] | null;
  // Where the search found it, when it is in nothing the row shows.
  match: SearchMatch | null;
  // The rooms a request may have come from, by which its line names the room; none until they are read.
  rooms: RoomSummary[] | null | undefined;
  // The other items at work changing the same files, and whether git could not merge them; none where none does.
  overlap: RowOverlap | null;
}>();

// The handle reads the line's place in a draw of its own, so a line that moves draws its handle again and not the rest
// of the row.
const SortableHandle = resolveComponent("SortableHandle");
const RowHandle = () => h(SortableHandle, { index: props.place, "data-drag-handle": props.carried ? "" : undefined });

// Whether the way live replaces the state chip: the item is awaiting its deployment or being put live.
const deployStands = computed(() => props.waysLive.length > 0 && (props.item.place.state === "awaiting-deploy" || props.item.place.state === "deploying"));

// Every press is the panel's to act on, which knows the board and the menu.
const emit = defineEmits<{
  open: [id: number];
  // The item opened at the card its question waiting on the owner is answered on.
  question: [id: number];
}>();

// The title a job filed in a worker's language, read in the reader's own where the browser reads on opening, and
// standing as filed until then and otherwise (docs/web.md, 「The original, and its translation in its place」).
const titleReadings = useOpenedReadings(() => [props.item.title]);
const title = computed(() => titleReadings.value.get(props.item.title) ?? props.item.title);
</script>
