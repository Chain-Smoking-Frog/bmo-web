<template>
  <!-- A provider's key typed once into the platform's secret vault under the file the provider reads, never read back:
       whether the file stands now, the box and its save, and the line saying it was saved (docs/web.md, 「System and
       organisation」, the providers tab). -->
  <div class="flex w-full min-w-0 flex-col gap-2 pt-2" :data-provider-key-of="props.provider.name">
    <form class="min-w-0" data-provider-key @submit.prevent="void saveKey()">
      <UFormField :label="$t('agents.label.provider_key')" :help="$t('agents.message.provider_key_hint')" name="key">
        <template #hint>
          <span v-if="held !== null" class="break-words text-sm tabular-nums text-muted" data-provider-key-status="held">{{ $t("agents.label.key_held", { time: formatStamp(Math.floor(held.changedAt / 1000)) }) }}</span>
          <span v-else-if="secrets !== undefined" class="break-words text-sm text-warning" data-provider-key-status="missing">{{ $t("agents.label.key_missing") }}</span>
        </template>
        <div class="flex min-w-0 gap-2">
          <UInput v-model="key" class="min-w-0 flex-1 font-mono" type="password" autocomplete="off" spellcheck="false" :disabled="busy" data-provider-key-input />
          <UButton type="submit" color="neutral" variant="soft" :label="$t('common.action.save')" :loading="busy" :disabled="busy || key.trim() === ''" data-provider-key-save />
        </div>
      </UFormField>
    </form>
    <p v-if="saved" role="status" class="text-sm text-success" data-provider-key-saved>{{ $t("agents.message.provider_key_saved") }}</p>
    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error" data-provider-key-failed>{{ failed }}</p>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp } from "bmo-ui/app/domain/time";

import { useProviderKeys } from "~/domain/provider-keys";

interface Props {
  // A provider naming the plain key file it reads.
  provider: { name: string; keyFile: string | null };
}

const props = defineProps<Props>();

// The key was written to the file the provider reads.
const emit = defineEmits<{ saved: [] }>();

const { t } = useI18n();
const { secrets, keyOf } = useProviderKeys();

const busy = ref(false);
const failed = ref("");
const key = ref("");
const saved = ref(false);

const held = computed(() => (props.provider.keyFile === null ? null : keyOf(props.provider.keyFile)));

async function saveKey(): Promise<void> {
  const value = key.value.trim();
  const file = props.provider.keyFile;

  if (value === "" || file === null) return;
  busy.value = true;
  failed.value = "";
  saved.value = false;
  try {
    await $fetch("/api/secrets", { method: "POST", body: { name: file, value, replace: true } });
    key.value = "";
    saved.value = true;
    emit("saved");
  } catch (error) {
    failed.value = failureText(error, t("agents.error.provider_key_failed"));
  } finally {
    busy.value = false;
  }
}
</script>
