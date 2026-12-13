<template>
  <!-- The important mark of one row of the notices tab, pressed to put it on or take it off. -->
  <UButton
    class="shrink-0"
    size="sm"
    color="neutral"
    variant="ghost"
    :icon="notices.important(noticeKey) ? 'i-material-symbols-star' : 'i-material-symbols-star-outline'"
    :ui="{ leadingIcon: notices.important(noticeKey) ? 'text-warning' : '' }"
    :aria-label="$t('side.aria.important')"
    :aria-pressed="notices.important(noticeKey)"
    :disabled="!notices.markable.value"
    :loading="saving"
    data-notice-star
    @click="press"
  />
</template>

<script setup lang="ts">
import { useIsland } from "bmo-ui/app/domain/island";

import type { OwnerNotices } from "~/domain/side-panel";

const props = defineProps<{
  notices: OwnerNotices;
  noticeKey: string;
}>();

const { t } = useI18n();
const island = useIsland(t);
const saving = ref(false);

async function press(): Promise<void> {
  if (saving.value) return;

  saving.value = true;

  try {
    await props.notices.mark(props.noticeKey);
  } catch (error) {
    island.fail(error, t("side.error.mark_failed"));
  } finally {
    saving.value = false;
  }
}
</script>
