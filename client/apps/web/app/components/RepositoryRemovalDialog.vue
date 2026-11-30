<template>
  <!-- A repository removed, the platform administrator's alone (docs/web.md, 「Agent management screen」, the
       repositories tab, and 「System and organisation」, the agents tab; the agency's `docs/repositories.md`, 「Removing a
       repository」). It opens by reading what the removal would take, which takes nothing away: the registration's row
       and every checkout of it, each by its kind, its place, the node it stands on and the Job holding it. Its delete
       button then calls again naming the confirmation that read answered. Each refusal says its own sentence here, and
       a confirmation that no longer stands for this removal leaves the list read again, since one confirmation stands
       for one list once. -->
  <SettingsDialog v-model:open="open" :title="$t('agents.message.repository_delete_confirm')" :description="props.label">
    <p v-if="reading || removal !== null" class="text-sm text-toned">{{ $t("agents.label.repository_removal_checkouts") }}</p>

    <ContentSkeleton v-if="removal === null && reading" :rows="3" list-class="flex flex-col gap-1" :label="$t('agents.status.repository_removal_reading')">
      <div class="flex min-h-5 items-center"><SkeletonBar class="h-4 w-64 max-w-full" /></div>
    </ContentSkeleton>

    <template v-else-if="removal !== null">
      <ul class="flex min-w-0 flex-col gap-1 text-sm">
        <li v-for="one in removal.checkouts" :key="one.name" class="flex min-w-0 flex-wrap items-baseline gap-x-2">
          <span class="shrink-0 text-muted">{{ kindWord(one.kind) }}</span>
          <span class="min-w-0 break-all font-mono text-toned">{{ one.path }}</span>
          <span v-if="one.nodeName !== null" class="shrink-0 font-mono text-muted">{{ nodeWord(one.nodeName) }}</span>
          <span v-if="one.job !== null" class="shrink-0 text-primary">{{ checkoutJobText(one.job) }}</span>
        </li>
      </ul>

      <p class="text-sm text-muted">{{ $t("agents.label.repository_removal_expires", { time: untilText(t, secondsLeft) }) }}</p>
    </template>

    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton color="error" :label="$t('common.action.delete')" :loading="busy" :disabled="busy || removal === null" data-repository-removal-confirm @click="void remove()" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { untilText } from "~/domain/usage";
import { checkoutJobText } from "~/domain/status";

import type { RepositoryRemovalView } from "#shared/axes";
import type { MonitorNode } from "#shared/types";

const KIND_WORDS: Readonly<Record<string, string>> = {
  base: "agents.label.checkout_kind_base",
  support: "agents.label.checkout_kind_support",
  node: "agents.label.checkout_kind_node"
};

interface Props {
  // The repository removed, by the name its row shows it under.
  name: string;
  label: string;
  // The organisation unit whose routes remove it; left out for the repository tab's rows, which the tab's own routes
  // take in the reader's name.
  unit?: number | null;
  // The nodes the screen has read, so a node checkout names its node by its label rather than its key; none where the
  // screen stands on no node list.
  nodes?: MonitorNode[] | null;
}

const props = withDefaults(defineProps<Props>(), { unit: null, nodes: null });
const emit = defineEmits<{ removed: [] }>();
const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();

// Where the removal is read and carried out: the tab's own routes, or the unit's.
const base = computed(() => (props.unit === null ? `/api/repositories/${encodeURIComponent(props.name)}` : `/api/organization/units/${props.unit}/repositories/${encodeURIComponent(props.name)}`));

const removal = ref<RepositoryRemovalView | null>(null);
const reading = ref(false);
const busy = ref(false);
const failed = ref("");

// How long the confirmation the read answered still stands, in seconds.
const secondsLeft = computed(() => Math.max(0, Math.round((removal.value?.expiresAt ?? 0) / 1000 - Date.now() / 1000)));

function kindWord(kind: string): string {
  const key = Object.hasOwn(KIND_WORDS, kind) ? KIND_WORDS[kind] : undefined;

  return key === undefined ? t("agents.label.unknown_code", { code: kind }) : t(key);
}

function nodeWord(name: string): string {
  return props.nodes?.find((one) => one.name === name)?.label ?? name;
}

// What the removal begins with: the repository as it stands now, and the confirmation its second call names for it.
async function read(): Promise<void> {
  reading.value = true;

  try {
    removal.value = await $fetch<RepositoryRemovalView>(`${base.value}/removal`);
  } catch (error) {
    failed.value = failureText(error, t("agents.error.repository_removal_read_failed"));
  } finally {
    reading.value = false;
  }
}

// It is opened and built in one go, so it already stands when this runs: the read starts on the moment it is built too.
watch(
  open,
  (standing) => {
    if (!standing) return;

    removal.value = null;
    failed.value = "";
    void read();
  },
  { immediate: true }
);

async function remove(): Promise<void> {
  const confirmed = removal.value;

  if (confirmed === null) return;

  busy.value = true;
  failed.value = "";

  try {
    await $fetch(base.value, { method: "DELETE", query: { confirmation: confirmed.confirmation } });
    open.value = false;
    emit("removed");
  } catch (error) {
    failed.value = failureText(error, t("agents.error.repository_removal_failed"));
    // The confirmation the refusal turned down is spent, so the list and a fresh one are read for the next ask.
    removal.value = null;
    await read();
  } finally {
    busy.value = false;
  }
}
</script>
