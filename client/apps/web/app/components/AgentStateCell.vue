<template>
  <!-- What an agent is doing now (docs/web.md, 「What each agent is doing now」): the idle word under a resting mark, or
       the spinning mark, the one line of what it works on and how long it has been at it; a stop under way reads
       stopping at the line's end. Its tooltip says what the cell cannot hold — the whole line, where the run works and
       its road — a finger reading it by resting on the cell since a tap opens the live log; a job's run is named by its
       item's own tooltip, the run's place and road under it. A cell with nothing more to say than its line carries no
       tooltip of its own, the shared one of a cut line standing in where the line is cut. An agent carrying several
       runs stands the earliest on its line with how many it carries beside it; its tooltip lists them all, and a press
       offers each run's log. Where what it is doing could not be read, or has not been told yet, the cell holds a
       dash. An agent with nothing going whose road the deployment's rest closes reads the rest's mark, until when,
       in place of the idle word or the dash, since the rest is known whether or not what it does has been told. An
       agent resting for its provider's peak hours reads that mark the same way, with the press that works it now where
       the table offers one. -->
  <component
    :is="single.item === null ? HintTip : ItemTip"
    v-if="single !== null"
    v-bind="single.item === null ? { label: ariaLines.join(', '), disabled: single.detail.length === 0 } : { id: single.item }"
    as="button"
    type="button"
    press
    :class="[CELL_BUTTON_LINE, 'flex-wrap']"
    :aria-label="ariaLines.join(', ')"
    :data-agent-state="stateOf(single)"
    @click="emit('open', 0)"
  >
    <AgentStateLine :doing="single" :elapsed="elapsedOf(single)" :count="0" :stopping="props.stopping" />

    <template v-if="single.item === null" #content>
      <span class="flex min-w-0 flex-col gap-1 py-1 text-sm">
        <span class="break-words font-medium text-highlighted">{{ single.line }}</span>
        <span v-for="(line, at) in single.detail" :key="at" class="break-words text-toned">{{ line }}</span>
      </span>
    </template>
    <template v-else #more>
      <span v-for="(line, at) in single.detail" :key="at" class="break-words text-toned">{{ line }}</span>
    </template>
  </component>

  <!-- Several runs: a press offers the log of each, every one named whole with what it works on and how long. -->
  <UDropdownMenu v-else-if="props.doings.length > 1" :items="runItems" :content="{ align: 'start' }">
    <HintTip as="button" type="button" press :label="ariaLines.join(', ')" :class="[CELL_BUTTON_LINE, 'flex-wrap']" :aria-label="ariaLines.join(', ')" :data-agent-state="stateOf(props.doings[0]!)">
      <AgentStateLine :doing="props.doings[0]!" :elapsed="elapsedOf(props.doings[0]!)" :count="props.doings.length" :stopping="props.stopping" />

      <template #content>
        <span class="flex min-w-0 flex-col gap-2 py-1 text-sm">
          <span v-for="(doing, at) in props.doings" :key="at" class="flex min-w-0 flex-col gap-1">
            <span class="line-clamp-3 break-words font-medium text-highlighted">{{ runLabel(doing) }}</span>
            <span v-for="(line, index) in [...(doing.note === null ? [] : [doing.note]), ...doing.detail]" :key="index" class="break-words text-toned">{{ line }}</span>
          </span>
        </span>
      </template>
    </HintTip>
  </UDropdownMenu>

  <!-- Resting: the deployment's rest closes this agent's road, or its provider is at peak hours, so it takes nothing
       until the rest ends or is ended; its own mark in the warning tone, apart from the idle one. -->
  <span v-else-if="props.rest !== null" :class="CELL_TEXT_LINE" data-agent-state="resting">
    <UIcon name="i-material-symbols-battery-charging-20-outline" class="size-4 shrink-0 text-warning" />
    <span class="min-w-0 whitespace-normal text-sm text-toned" data-rest-words>{{ props.rest }}</span>
    <IconButton v-if="props.workable" class="ms-auto shrink-0" size="sm" icon="i-material-symbols-play-arrow-outline" :label="$t('own_agents.action.work_now')" :loading="props.working" :disabled="props.working" data-work-now @click="emit('work')" />
  </span>

  <span v-else-if="!props.known" :class="CELL_TEXT" class="text-sm text-muted" data-agent-state="unknown">—</span>

  <span v-else :class="CELL_TEXT_LINE" data-agent-state="idle">
    <UIcon name="i-material-symbols-bedtime-outline" class="size-4 shrink-0 text-muted" />
    <span class="text-sm text-muted">{{ $t("live.label.agent_idle") }}</span>
  </span>
</template>

<script setup lang="ts">
import { HintTip, ItemTip } from "#components";

import { doingFor } from "~/domain/agent-state";
import { CELL_BUTTON_LINE, CELL_TEXT, CELL_TEXT_LINE } from "~/domain/settings-cells";

import type { DropdownMenuItem } from "@nuxt/ui";
import type { AgentDoing } from "~/domain/agent-state";

// `rest` is the mark of the rest the agent stands, none where it rests for none; `workable` offers to work it now, and
// `working` says that is on its way.
const props = withDefaults(defineProps<{ doings: readonly AgentDoing[]; now: number; stopping?: boolean; known?: boolean; rest?: string | null; workable?: boolean; working?: boolean }>(), {
  stopping: false,
  known: true,
  rest: null,
  workable: false,
  working: false
});

const emit = defineEmits<{ open: [at: number]; work: [] }>();

const { t } = useI18n();
const single = computed(() => (props.doings.length === 1 ? props.doings[0]! : null));

function elapsedOf(doing: AgentDoing): string | null {
  return doing.since === null ? null : doingFor(t, doing.since, props.now);
}

// The state the cell stands is that of the run it shows — its only one, or the earliest of several — so a run waiting
// on something is told from one at work, and never read as an agent with nothing going (docs/web.md, 「What each agent
// is doing now」).
function stateOf(doing: AgentDoing): "working" | "waiting" {
  return doing.waiting === null ? "working" : "waiting";
}

// One run as a line of its own: what it works on, what it waits on where it waits, and how long.
function runLabel(doing: AgentDoing): string {
  const parts = [doing.line, ...(doing.waiting === null ? [] : [doing.waiting])];
  const elapsed = elapsedOf(doing);

  return `${parts.join(" · ")}${elapsed === null ? "" : ` · ${elapsed}`}`;
}

// What a screen reader is told of the cell: each run's line, how long, the work it names, where it works and its road.
const ariaLines = computed(() =>
  props.doings.flatMap((doing) => [runLabel(doing), ...(doing.note === null ? [] : [doing.note]), ...doing.detail])
);

const runItems = computed<DropdownMenuItem[]>(() =>
  props.doings.map((doing, at) => ({
    label: doing.line,
    description: [doing.waiting, doing.note, elapsedOf(doing)].filter((part): part is string => part !== null).join(" · "),
    icon: doing.waiting === null ? "i-material-symbols-progress-activity" : "i-material-symbols-pending-outline",
    ui: { itemLeadingIcon: doing.waiting === null ? "animate-spin motion-reduce:animate-none" : "" },
    onSelect: () => emit("open", at)
  }))
);
</script>
