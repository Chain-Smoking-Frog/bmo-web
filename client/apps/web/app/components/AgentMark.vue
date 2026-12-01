<template>
  <!-- An agent's mark wherever a row names one (docs/web.md, 「Profile photos」): a chat agent as its face, drawn by the
       one profile-photo component so its picture opens whole from wherever the mark stands alone or in a row that keeps
       its name to open it; any other agent as its group's mark. -->
  <ProfilePhoto
    v-if="face !== undefined"
    :face="face"
    :name="props.agent.label"
    :enlarge="props.enlarge"
    :size="props.size"
    class="shrink-0"
    data-agent-face
  />
  <UIcon v-else :name="props.agent.icon" class="shrink-0" :class="props.iconClass" />
</template>

<script setup lang="ts">
import { useAgentFace } from "~/domain/agent-face";

import type { AgentMarkSubject } from "~/domain/agent-face";

interface Props {
  agent: AgentMarkSubject;
  size?: "3xs" | "2xs" | "xs" | "sm" | "md";
  // The mark's size where the agent stands as its group's mark.
  iconClass?: string;
  // Whether a chat agent's face here opens whole when pressed. It does where the agent's own face stands for it; a
  // mark that only decorates a row, or a row folded to it, keeps no press of its own.
  enlarge?: boolean;
}

const props = withDefaults(defineProps<Props>(), { size: "xs", iconClass: "size-5", enlarge: false });
const faceOf = useAgentFace();
const face = computed(() => faceOf.value(props.agent));
</script>
