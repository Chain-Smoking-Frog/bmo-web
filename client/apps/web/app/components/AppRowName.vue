<!-- The head of an app's row: its icon, its name, and under the name the lines on how it stands. -->
<template>
  <div class="flex min-w-0 grow basis-40 items-center gap-3">
    <UIcon :name="props.icon" class="size-5 shrink-0 text-muted" />
    <div class="flex min-w-0 flex-col">
      <HintTip :text="appTitle(props.row)" cut press data-app-title :class="['block min-w-0 truncate text-sm text-highlighted', props.row.title === null ? 'font-mono' : '']">{{ appTitle(props.row) }}</HintTip>
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { appTitle } from "~/domain/apps";

import type { AppName } from "#shared/apps";

const props = defineProps<{ icon: string; row: AppName }>();
</script>
