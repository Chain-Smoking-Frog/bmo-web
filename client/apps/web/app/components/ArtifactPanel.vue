<template>
  <!-- A share page a link opened, read beside the conversation it came from; the page is the unit's own. -->
  <div class="flex min-h-0 flex-1 flex-col">
    <p v-if="share === null" class="p-4 text-sm text-muted">{{ $t("side.status.no_artifact") }}</p>
    <template v-else>
      <div class="flex h-10 shrink-0 items-center gap-1 border-b border-default pe-2" :class="props.back ? 'ps-1' : 'ps-4'">
        <UTooltip v-if="props.back" :text="$t('side.action.back')">
          <UButton icon="i-material-symbols-arrow-back" color="neutral" variant="ghost" size="sm" :aria-label="$t('side.action.back')" @click="emit('back')" />
        </UTooltip>
        <span class="min-w-0 flex-1 truncate text-sm text-highlighted">{{ share.title }}</span>
        <UTooltip :text="$t('side.action.open_new')">
          <UButton
            icon="i-material-symbols-open-in-new"
            color="neutral"
            variant="ghost"
            size="sm"
            :to="share.href"
            target="_blank"
            :aria-label="$t('side.action.open_new')"
          />
        </UTooltip>
      </div>
      <iframe :key="share.href" :src="share.href" :title="share.title" class="min-h-0 w-full flex-1 border-0" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { useSideShare } from "~/domain/side-panel";

// `back` gives the head a way back, for a share read over the list of the lent tab it was opened from.
const props = defineProps<{ back?: boolean }>();
const emit = defineEmits<{ back: [] }>();

const share = useSideShare();
</script>
