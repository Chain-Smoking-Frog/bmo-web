<template>
  <!-- The reader's own usage sources in the usage popover (docs/web.md, 「Usage in the title bar」): each a group of
       its own in the order they were added, the way to add one beside the heading, and each one's edit and delete in
       its menu. Whoever reads sees their own alone. -->
  <div class="flex flex-col gap-2" data-usage-sources>
    <div class="flex items-center justify-between gap-2">
      <p class="text-sm font-medium text-muted">{{ $t("usage.title.sources") }}</p>
      <UTooltip :text="$t('usage.title.source_add')">
        <UButton size="sm" color="neutral" variant="ghost" square icon="i-material-symbols-add" :aria-label="$t('usage.title.source_add')" data-usage-source-add @click="openDialog(null)" />
      </UTooltip>
    </div>

    <ContentSkeleton v-if="initial" :rows="1" listClass="flex flex-col gap-3" :label="$t('usage.status.loading')">
      <div class="flex flex-col gap-1">
        <SkeletonLine width="w-24" />
        <SkeletonLine width="w-full" />
      </div>
    </ContentSkeleton>
    <template v-else>
      <div v-if="failed" class="flex flex-col items-end gap-2">
        <UAlert class="w-full" color="error" variant="subtle" :description="$t('usage.error.sources_read_failed')" />
        <UButton size="sm" color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="status === 'pending'" @click="refresh()" />
      </div>
      <UsageSourceFigures v-for="source in sources" :key="source.id" :source="source" :now="now" @edit="openDialog(source)" @remove="remove(source)" />
      <EmptyState v-if="!failed && sources.length === 0" :text="$t('usage.status.no_sources')" />
      <UAlert v-if="removeFailure !== ''" color="error" variant="subtle" :description="removeFailure" />
    </template>

    <UsageSourceDialog v-model:open="dialogOpen" :saved="editing" @saved="saved()" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";
import { useUsageSourcesRead } from "~/domain/usage-sources-read";

import type { UsageSource } from "#shared/types";

// How long after a source is added or changed it is read again, by when the agency has read it once.
const READ_AGAIN_MS = 3000;

const { t } = useI18n();
const confirm = useConfirm();
const { sources, now, status, error, refresh } = useUsageSourcesRead();

const loaded = ref(false);

watch(status, (value) => {
  if (value === "success") loaded.value = true;
}, { immediate: true });

const initial = computed(() => !loaded.value && status.value !== "error");
const failed = computed(() => error.value !== undefined && error.value !== null && sources.value.length === 0);

// Why the last delete did not go through, said under the list until the next one.
const removeFailure = ref("");
const dialogOpen = ref(false);
const editing = ref<UsageSource | null>(null);

function openDialog(source: UsageSource | null): void {
  editing.value = source;
  dialogOpen.value = true;
}

// The list read now, and again once the agency has read the source just saved.
function saved(): void {
  void refresh();
  setTimeout(() => void refresh(), READ_AGAIN_MS);
}

async function remove(source: UsageSource): Promise<void> {
  const taken = await confirm({
    title: t("usage.title.source_remove"),
    item: source.name,
    effect: t("usage.message.source_remove_effect"),
    confirm: t("common.action.delete")
  });

  if (!taken) return;

  removeFailure.value = "";
  try {
    await $fetch(`/api/usage-sources/${source.id}`, { method: "DELETE" });
    await refresh();
  } catch (failure) {
    removeFailure.value = failureText(failure, t("usage.error.source_delete_failed"));
  }
}
</script>
