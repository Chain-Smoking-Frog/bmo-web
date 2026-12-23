<template>
  <!-- A personal app's name with its kind's mark, read in the reader's language where the line under it is. -->
  <span class="flex min-w-0 items-center gap-2" data-personal-app-name :data-personal-app="props.app.name" :data-personal-app-kind="props.app.kind">
    <UIcon :name="KIND_ICONS[props.app.kind]" class="size-5 shrink-0 text-muted" />
    <TranslatedInline v-slot="{ text }" :text="props.app.entries[0]?.title ?? props.app.name" :follow="props.follow">
      <span class="min-w-0 break-words">{{ text }}</span>
    </TranslatedInline>
  </span>
</template>

<script setup lang="ts">
import { KIND_ICONS } from "~/domain/app-catalogue";

import type { PersonalApp } from "#shared/personal-apps";

const props = defineProps<{ app: PersonalApp; follow: boolean }>();
</script>
