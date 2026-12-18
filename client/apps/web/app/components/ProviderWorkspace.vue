<template>
  <!-- A provider's workspace, in its settings for a provider that takes one (docs/web.md, 「System and organisation」, the
       providers tab; the agency's docs/provider-presence.md, 「A provider's workspace」): the workspace its requests are
       spent in — the key's default, or a workspace's id. -->
  <div class="flex w-full min-w-0 flex-col gap-3 pt-2" :data-provider-workspace="props.provider.name">
    <form class="flex min-w-0 flex-col gap-2" data-provider-workspace-form @submit.prevent="void saveWorkspace()">
      <UFormField :label="$t('agents.label.workspace')" :help="$t('agents.message.workspace_hint')" name="workspace">
        <URadioGroup v-model="choice" :items="choices" value-key="value" :disabled="busy" data-provider-workspace-choice />
      </UFormField>
      <div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
        <UFormField v-if="choice === 'id'" :label="$t('agents.label.workspace_id')" name="workspaceId" class="min-w-0 flex-1">
          <UInput v-model="id" class="w-full font-mono" autocomplete="off" spellcheck="false" placeholder="wrkspc_…" :disabled="busy" data-provider-workspace-id />
        </UFormField>
        <UButton
          type="submit"
          color="neutral"
          variant="soft"
          class="sm:ms-auto"
          :label="$t('common.action.save')"
          :loading="busy"
          :disabled="busy || !workspaceChanged || (choice === 'id' && id.trim() === '')"
          data-provider-workspace-save
        />
      </div>
    </form>

    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error" data-provider-workspace-failed>{{ failed }}</p>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import type { ProviderView } from "#shared/axes";

interface Props {
  provider: ProviderView;
}

const props = defineProps<Props>();

// The provider as the agency answers it once its workspace is set.
const emit = defineEmits<{ changed: [provider: ProviderView] }>();

const { t } = useI18n();

const busy = ref(false);
const failed = ref("");
const choice = ref<"default" | "id">(props.provider.workspace === null ? "default" : "id");
const id = ref(props.provider.workspace ?? "");

const choices = computed(() => [
  { label: t("agents.label.workspace_default"), value: "default" },
  { label: t("agents.label.workspace_id"), value: "id" }
]);

// What the form would set: null for the key's default, else the id typed.
const asked = computed(() => (choice.value === "default" ? null : id.value.trim()));
const workspaceChanged = computed(() => asked.value !== props.provider.workspace);

watch(
  () => props.provider.workspace,
  (now) => {
    choice.value = now === null ? "default" : "id";
    id.value = now ?? "";
  }
);

async function saveWorkspace(): Promise<void> {
  busy.value = true;
  failed.value = "";
  try {
    emit("changed", await $fetch<ProviderView>(`/api/providers/${encodeURIComponent(props.provider.name)}`, { method: "PATCH", body: { workspace: asked.value } }));
  } catch (error) {
    failed.value = failureText(error, t("agents.error.workspace_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
