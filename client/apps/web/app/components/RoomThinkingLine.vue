<template>
  <!-- The one line a room stands at the conversation's foot while a supervisor who answers it works (docs/web.md,
       「What it is doing right now」): every such supervisor's face as one series, their names, what they are doing, a
       turning mark, the time since the earliest began and their tokens. A press opens what each is doing now. It is no
       message, and it takes the slide a row takes while messages are chosen. -->
  <div class="my-[calc(var(--chat-message-gap)/4)] flex max-w-[calc(100%-var(--chat-choose-room))] flex-col items-start gap-2" :class="asideSlide(props.selecting)" data-thinking-line>
    <button
      type="button"
      class="flex min-h-7 max-w-full min-w-0 cursor-pointer items-center rounded-sm text-start text-sm transition-colors"
      :class="chipLook(props.open)"
      :aria-expanded="props.open"
      :aria-label="saidAria"
      data-thinking-toggle
      @click="emit('toggle')"
    >
      <span class="flex max-w-full min-w-0 items-center gap-2">
        <AvatarGroup :faces="faces" :max="TYPING_FACES_MOST" size="2xs" data-thinking-faces />
        <span class="min-w-0 truncate" data-thinking-names>{{ names }}</span>
        <span class="shrink-0">{{ word }}</span>
        <UIcon name="i-material-symbols-progress-activity" class="size-4 shrink-0 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        <span class="shrink-0 tabular-nums" data-thinking-time>{{ loopFigures(t, now - since / 1000, tokens) }}</span>
        <UIcon
          name="i-material-symbols-expand-more-rounded"
          class="size-4 shrink-0 transition-transform duration-(--bmo-motion-quick) ease-(--bmo-ease-move) motion-reduce:transition-none"
          :class="props.open ? 'rotate-180' : ''"
          aria-hidden="true"
        />
      </span>
    </button>

    <!-- What each is doing now, the new word taking the old one's place; a long one scrolls inside its own height. -->
    <MovingList tag="div" filling="unfolds" class="flex w-full min-w-0 flex-col">
      <div v-if="props.open" key="agents" class="flex min-w-0 flex-col gap-2" data-thinking-agents>
        <div v-for="agent in props.agents" :key="agent.key" class="flex min-w-0 flex-col gap-1" data-thinking-agent>
          <span class="flex min-w-0 items-center gap-2 text-sm">
            <UAvatar v-bind="agent.face" size="2xs" aria-hidden="true" />
            <span class="min-w-0 truncate font-medium text-highlighted">{{ agent.name }}</span>
            <span class="shrink-0 text-muted tabular-nums">{{ timerClock(now - agent.since / 1000) }}</span>
          </span>
          <p v-if="agent.said !== null" class="max-h-40 overflow-y-auto text-sm break-keep whitespace-pre-wrap wrap-anywhere" data-thinking-said>{{ agent.said }}</p>
          <p v-for="(tool, at) in agent.tools" :key="at" class="truncate text-sm text-muted">{{ tool.text }} {{ tool.suffix }}</p>
        </div>
      </div>
    </MovingList>
  </div>
</template>

<script setup lang="ts">
import { timerClock, useNowSeconds } from "bmo-ui/app/domain/time";
import { chipLook } from "~/domain/chips";
import { TYPING_FACES_MOST } from "~/domain/presence";
import { asideSlide } from "~/domain/room";
import { loopFigures } from "~/domain/working";

import type { AvatarFace } from "bmo-ui/app/domain/avatar-group";
import type { ThinkingAgent } from "~/domain/working";

const props = defineProps<{ agents: readonly ThinkingAgent[]; open: boolean; selecting: boolean }>();
const emit = defineEmits<{ toggle: [] }>();

const { t } = useI18n();
const { now } = useNowSeconds(1_000);

const names = computed<string>(() => props.agents.map((agent) => agent.name).join(", "));
const faces = computed<readonly AvatarFace[]>(() => props.agents.map((agent) => ({ id: agent.key, avatar: agent.face })));
const since = computed<number>(() => Math.min(...props.agents.map((agent) => agent.since)));
const tokens = computed<number>(() => props.agents.reduce((sum, agent) => sum + agent.tokens, 0));
// Supervisors doing different things read as working.
const word = computed<string>(() => (props.agents.every((agent) => agent.word === props.agents[0]?.word) ? (props.agents[0]?.word ?? "") : t("room.label.loop_working")));
// The ticking times stay out of the name, so a screen reader is not told them each second.
const saidAria = computed<string>(() => `${names.value} ${word.value} ${t(props.open ? "common.action.collapse" : "common.action.expand")}`);
</script>
