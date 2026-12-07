<template>
  <!-- What is under way for a room, one line each, oldest first (docs/web.md, the room screen's list of what is under
       way): what it is, the agent it wakes or runs on, its note or its job's item, how it stands and for how long, and
       at its right end what may be done to it. -->
  <!-- A line that comes or goes while the list is open, as background work begins or ends, unfolds or folds where it
       stands, the others closing up (docs/web.md, 「Motion」). -->
  <MovingList tag="ol" class="flex max-w-96 flex-col gap-2 p-3" data-room-background-list>
    <li v-for="call in props.calls" :key="call.id" class="flex min-w-0 items-start gap-2" :data-background-kind="call.kind">
      <div class="flex min-w-0 flex-1 flex-col gap-1" data-background-body>
        <!-- Its state's mark, turning while it runs; what it is and whose; and at the line's right end, after the free
             room, its state with how long it has stood, in tabular figures. A job that waits on something stands the
             still pending mark where the working mark would turn, how long the wait has stood at the right end, and
             the wait's own words under its head, in the words an agent's row says them: it is told from a job at work
             by its mark, not by colour alone. -->
        <div class="flex min-w-0 items-center gap-2">
          <UIcon v-if="waitWords(call, t) !== null" name="i-material-symbols-pending-outline" class="size-4 shrink-0 text-muted" aria-hidden="true" data-background-wait-mark />
          <UIcon v-else-if="call.status === 'reviewing'" name="i-material-symbols-rate-review-outline" class="size-4 shrink-0 text-muted" aria-hidden="true" />
          <UIcon v-else name="i-material-symbols-progress-activity" class="size-4 shrink-0 animate-spin text-muted" aria-hidden="true" />
          <span class="flex min-w-0 flex-1 items-center gap-x-2 text-sm" data-background-head>
            <span class="min-w-0 truncate text-highlighted">{{ kindWord(call, t) }}</span>
            <span v-if="call.agent !== null && agentWords(call.agent) !== null" class="min-w-0 truncate text-muted">{{ agentWords(call.agent) }}</span>
          </span>
          <span class="shrink-0 text-sm whitespace-nowrap text-muted tabular-nums" data-background-state>
            <RollingSentence :keypath="stateKey(call)" :figures="{ time: { value: elapsed(call), text: elapsedText($t, elapsed(call)) } }" />
          </span>
        </div>
        <span v-if="waitWords(call, t) !== null" class="text-sm [word-break:keep-all] break-words text-muted" data-background-wait>{{ waitWords(call, t) }}</span>
        <span v-if="call.item !== null" class="text-sm wrap-anywhere text-toned" data-background-item>
          <span class="tabular-nums">#{{ call.item.id }}</span>{{ call.item.title === null ? "" : ` ${call.item.title}` }}
        </span>
        <!-- The note is the agent's own words, so it stands in its original with its translation in its place
             (docs/web.md, 「The original, and its translation in its place」). -->
        <TranslatedText v-else-if="call.note !== null" :text="call.note">
          <template #default="{ text }">
            <span class="text-sm whitespace-pre-wrap wrap-anywhere text-toned" data-background-note>{{ text }}</span>
          </template>
        </TranslatedText>
        <span v-if="detail(call) !== null" class="text-sm text-muted tabular-nums" data-background-detail>{{ detail(call) }}</span>
      </div>

      <!-- What may be done to the line, each named in its tooltip; the times beside them tick without moving them. -->
      <div class="flex shrink-0 items-center gap-1" data-background-acts>
        <IconButton
          v-if="call.output"
          size="sm"
          icon="i-material-symbols-terminal"
          :label="$t('room.action.background_output')"
          data-background-output
          @click="emit('output', call)"
        />
        <IconButton
          v-if="call.item !== null"
          size="sm"
          icon="i-material-symbols-assignment-outline"
          :label="$t('room.action.background_item')"
          :to="{ query: { ...route.query, todo: String(call.item.id) } }"
          data-background-open-item
          @click="emit('leave')"
        />
        <IconButton
          v-if="call.stop !== null"
          size="sm"
          icon="i-material-symbols-stop-circle-outline"
          :label="$t(stopWords(call).action)"
          :loading="props.stopping === call.id"
          :disabled="props.stopping !== null"
          data-background-stop
          @click="emit('stop', call)"
        />
      </div>
    </li>
  </MovingList>
</template>

<script setup lang="ts">
import { elapsedText, formatClock } from "bmo-ui/app/domain/time";

import { useAdministrator } from "~/domain/access";
import { readerAgentLabel } from "~/domain/agents";
import { countText } from "~/domain/numbers";
import { elapsedSeconds, kindWord, stateKey, stopWords, useBackgroundClock, waitWords } from "~/domain/room-background";

import type { BackgroundCall } from "#shared/types";

const props = defineProps<{
  calls: readonly BackgroundCall[];
  // The line whose stop is under way, its button spinning and the others held until it lands.
  stopping: string | null;
}>();
const emit = defineEmits<{ stop: [call: BackgroundCall]; output: [call: BackgroundCall]; leave: [] }>();
const { t } = useI18n();
const administrator = useAdministrator();

// The agent a call is of by its name on every screen, and for a member none where it has only its registration.
function agentWords(agent: string): string | null {
  return readerAgentLabel(t, agent, administrator.value);
}
const route = useRoute();
const now = useBackgroundClock();

function elapsed(call: BackgroundCall): number {
  return elapsedSeconds(call, now.value);
}

// A moment the list carries, in epoch milliseconds, as the clock reads it, which counts in seconds.
function clock(at: number): string {
  return formatClock(Math.floor(at / 1000));
}

// What stands before the state: how often a watch checks or when a reminder comes; none for anything else.
function detail(call: BackgroundCall): string | null {
  if (call.everySeconds !== null) {
    return call.everySeconds >= 60 && call.everySeconds % 60 === 0
      ? t("room.message.background_every_minutes", { n: countText(call.everySeconds / 60) })
      : t("room.message.background_every_seconds", { n: countText(call.everySeconds) });
  }

  if (call.until !== null) return t("room.message.background_until", { time: clock(call.until) });

  return null;
}
</script>
