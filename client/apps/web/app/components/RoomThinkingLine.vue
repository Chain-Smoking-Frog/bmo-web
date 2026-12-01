<template>
  <!-- What the room's agents are thinking while more than one of them thinks at once, as the one line
       the conversation's foot stands under the running rows (docs/web.md, the room screen's thinking
       line): the thinking agents' faces as one overlapping series, the typing picture's way, then the
       thinking word, and the whole line is one press — it is the way to the thinking it names. It is
       its own display beside the typing picture and never merged into it: that says who writes over the
       input bar, this says what the agents think among the rows. -->
  <div class="flex min-w-0 flex-col items-start gap-2">
    <HintTip
      press
      as="button"
      type="button"
      :text="namesSaid"
      :label="namesSaid"
      :aria-expanded="props.open"
      :aria-label="saidAria"
      :aria-controls="props.open ? listId : undefined"
      class="flex h-7 max-w-full min-w-0 items-center gap-2 rounded-sm text-sm leading-(--chat-meta-line) transition-colors"
      :class="chipLook(props.open)"
      data-thinking-toggle
      @click="emit('toggle')"
    >
      <AvatarGroup :faces="faces" :max="TYPING_FACES_MOST" size="2xs" data-thinking-faces />
      <span class="shrink-0" data-thinking-said>{{ $t("room.label.thinking") }}</span>
      <UIcon
        name="i-material-symbols-expand-more-rounded"
        class="size-4 shrink-0 transition-transform duration-(--bmo-motion-quick) ease-(--bmo-ease-move) motion-reduce:transition-none"
        :class="props.open ? 'rotate-180' : ''"
        aria-hidden="true"
      />
    </HintTip>

    <!-- Each thinking agent's own thinking under the line, in the order the turns began: the face and
         name its running row wears, and under them the two-line preview that block would stand on its
         own row, streamed the same way. Agents join and leave while the line stands and the list moves
         them as a moving list does; what presses above keeps its place. -->
    <MovingList v-if="props.open" :id="listId" tag="div" filling="unfolds" class="flex min-w-0 flex-col gap-2" data-thinking-agents>
      <div v-for="agent in props.agents" :key="agent.key" data-thinking-agent class="flex min-w-0 flex-col gap-1">
        <span class="flex min-w-0 items-center gap-2 text-sm">
          <UAvatar v-bind="agent.face" size="2xs" aria-hidden="true" />
          <HintTip :text="agent.name" cut class="min-w-0 truncate font-medium text-highlighted" data-thinking-name>{{ agent.name }}</HintTip>
        </span>
        <ThinkingPreview :text="agent.text" />
      </div>
    </MovingList>
  </div>
</template>

<script setup lang="ts">
import { TYPING_FACES_MOST } from "~/domain/presence";
import { chipLook } from "~/domain/chips";

import type { AvatarFace } from "bmo-ui/app/domain/avatar-group";
import type { ThinkingAgent } from "~/domain/working";

const props = defineProps<{ agents: readonly ThinkingAgent[]; open: boolean }>();

const emit = defineEmits<{ toggle: [] }>();

const { t } = useI18n();
const listId = useId();

// Every agent named before the thinking word, as on the typing picture; the faces cap at the typing
// picture's number and count the rest, and neither the tooltip nor the name holds the count.
const namesSaid = computed<string>(() => t("room.label.thinking_names", { names: props.agents.map((agent) => agent.name).join(", ") }));
const saidAria = computed<string>(() => `${namesSaid.value} ${t(props.open ? "common.action.collapse" : "common.action.expand")}`);
const faces = computed<readonly AvatarFace[]>(() => props.agents.map((agent) => ({ id: agent.key, avatar: agent.face })));
</script>
