<template>
  <!-- The reader's own supply (docs/web.md, 「System and organisation」, the supply page with the reader's own node chosen),
       a tab each and one read: their own local AIs, each with its switch; the sources a run of theirs goes out on, in
       the order it walks them; and this month's spend. -->
  <div class="flex flex-col gap-6">
    <div v-if="me === null && failure === ''" class="flex flex-col gap-6" aria-busy="true">
      <ContentSkeleton :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('supply.status.loading')">
        <div class="flex items-center gap-4 py-3">
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <SkeletonLine width="w-1/3" />
            <SkeletonLine width="w-1/2" />
          </div>
          <SkeletonBar class="h-5 w-9 shrink-0 rounded-full" />
        </div>
      </ContentSkeleton>
    </div>

    <div v-else-if="me === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="load" />
    </div>

    <template v-else>
      <!-- The reader's own local AIs: servers their own PC reaches, each tried from that PC before it is kept. -->
      <ContentSkeleton v-if="part === 'local-ai' && localReading && localView === null" :rows="1" list-class="flex flex-col divide-y divide-default" :label="$t('supply.status.loading')">
        <div class="flex items-center gap-4 py-3">
          <SkeletonLine width="w-1/3" />
          <SkeletonBar class="ms-auto h-5 w-9 shrink-0 rounded-full" />
        </div>
      </ContentSkeleton>
      <div v-else-if="part === 'local-ai' && localView !== null" class="flex flex-col" data-supply-local-ai>
        <SettingsGroup :title="$t('supply.title.local_ai')">
          <template #aside>
            <UTooltip :text="$t('supply.action.local_ai_add')">
              <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-add" :aria-label="$t('supply.action.local_ai_add')" :disabled="busy !== '' || !localView.allowed" data-supply-local-ai-add @click="openLocalAdd" />
            </UTooltip>
          </template>

          <EmptyState v-if="localView.items.length === 0" :text="$t('supply.label.local_ai_none')" />
          <SettingsRow v-for="one in localView.items" v-else :key="one.name" :label="one.name" :data-supply-local-ai-row="one.name">
            <template #description>
              <span class="flex min-w-0 flex-col text-sm">
                <span class="truncate font-mono text-muted">{{ one.url }}</span>
                <span class="truncate text-muted">{{ one.modelName }}</span>
              </span>
            </template>
            <IconButton size="xs" color="error" icon="i-material-symbols-delete-outline" :label="$t('supply.aria.local_ai_remove', { name: one.name })" :disabled="busy !== ''" @click="removeLocal(one)" />
            <USwitch :model-value="one.enabled" :loading="busy === `local:${one.name}`" :disabled="busy !== '' || (!one.enabled && !localView.allowed)" :aria-label="$t('supply.aria.local_ai_switch', { name: one.name })" @update:model-value="(on: boolean) => void setLocal(one, on)" />
          </SettingsRow>
        </SettingsGroup>
        <p v-if="!localView.allowed" class="text-sm text-muted" data-supply-local-ai-withheld>{{ $t("supply.label.local_ai_withheld") }}</p>
      </div>
      <!-- A read the agency refused or could not answer says why under the group's title, with a way to read again. -->
      <SettingsGroup v-else-if="part === 'local-ai' && localReadFailure !== ''" :title="$t('supply.title.local_ai')" data-supply-local-ai-read-failure>
        <div class="flex flex-col items-end gap-3 py-3">
          <UAlert class="w-full" color="error" variant="subtle" :description="localReadFailure" />
          <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="localReading" @click="loadLocal" />
        </div>
      </SettingsGroup>

      <!-- The sources a run of the reader's goes out on, in the order it walks them: their own first, then their
           organisation's where it stands open for them, and under them, greyed, the ones a layer closed with its
           reason. Nothing here is the reader's to switch or move: the personal-account rule and the organisation's
           supply stand on the delegation chain. -->
      <SettingsGroup v-if="part === 'sources'" :title="$t('supply.title.sources')">
        <EmptyState v-if="rows.length === 0" :text="$t('supply.label.sources_none')" />
        <SettingsRow v-for="row in rows" v-else :key="row.source" :label="sourceLabel(t, row.source)" :class="row.open ? '' : 'opacity-60'" :data-supply-source="row.source">
          <template #description>
            <span v-if="row.reason !== null" class="text-sm text-muted">{{ sourceReasonText(t, row.reason) }}</span>
          </template>
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup v-if="part === 'usage'" :title="$t('supply.title.usage')">
        <EmptyState v-if="me.usage.length === 0" :text="$t('supply.label.usage_none')" />
        <template v-else>
          <SettingsRow v-for="one in me.usage" :key="one.source" :label="sourceLabel(t, one.source)">
            <span class="text-sm tabular-nums text-highlighted" data-supply-usage>{{ creditsText(t, one.credits) }} · {{ costText(one.costMicros) }}</span>
          </SettingsRow>
        </template>
      </SettingsGroup>

      <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-supply-failure>{{ failure }}</p>
    </template>

    <!-- A local AI added: its name, the address as the reader's own PC reaches it, its model and one of the reader's own
         secrets by name where it asks a key; tried from their PC, and kept only once it answers. -->
    <SettingsDialog v-model:open="addingLocal" :title="$t('supply.title.local_ai_add')" :dirty="localChanges">
      <form id="supply-local-ai-form" class="flex flex-col gap-4" @submit.prevent="void addLocal()">
        <UFormField :label="$t('guide.label.name')" name="name" :error="localField === 'name' ? localFailed : undefined">
          <UInput v-model="localForm.name" class="w-full font-mono" autocomplete="off" spellcheck="false" placeholder="ollama" data-supply-local-ai-name />
        </UFormField>
        <UFormField :label="$t('guide.label.address')" name="url" :help="$t('supply.label.local_ai_address_note')" :error="localField === 'url' ? localFailed : undefined">
          <UInput v-model="localForm.url" class="w-full font-mono" type="url" autocomplete="off" spellcheck="false" placeholder="http://localhost:11434/v1" data-supply-local-ai-url />
        </UFormField>
        <UFormField :label="$t('guide.label.model')" name="modelName" :error="localField === 'modelName' ? localFailed : undefined">
          <UInput v-model="localForm.modelName" class="w-full font-mono" autocomplete="off" spellcheck="false" placeholder="qwen3" data-supply-local-ai-model />
        </UFormField>
        <UFormField :label="$t('guide.label.key')" :hint="$t('common.label.optional')" name="keyName">
          <ChoiceSelect v-model="localForm.keyName" :items="localKeyChoices" value-key="value" class="w-full" :aria-label="$t('guide.label.key')" data-supply-local-ai-key />
          <SecretListFailure v-if="secretsFailure !== ''" class="mt-2" :reason="secretsFailure" :reading="secretsReading" @retry="void loadSecrets()" />
        </UFormField>
        <p v-if="localFailed !== '' && localField === null" role="alert" class="break-words text-sm text-error" data-supply-local-ai-failure>{{ localFailed }}</p>
      </form>

      <template #footer="{ close }">
        <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" @click="close()" />
        <UButton type="submit" form="supply-local-ai-form" :label="$t('supply.action.local_ai_save')" :loading="busy === 'local-add'" :disabled="busy !== '' || !localReady" data-supply-local-ai-save />
      </template>
    </SettingsDialog>

  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { useConfirm } from "~/domain/confirm";
import { useOwnSecretNames } from "~/domain/own-secret-names";
import { costText, creditsText, sourceLabel, sourceReasonText, sourceRows } from "~/domain/supply";

import { localAiNamed } from "#shared/local-ai";

import type { SupplyMe } from "#shared/supply";
import type { LocalAi, LocalAiView } from "#shared/local-ai";

// The reader's own supply, read as the tab opens and written one setting at a time (docs/web.md,
// 「System and organisation」, the supply tab with the reader's own node chosen): the supply's own read goes
// first, while the secret names and the local AIs are read apart, each showing its failure in its own
// place alone. Every refusal is the agency's or the account service's, said by the pack's sentence for its
// code; nothing is decided here.

interface Props {
  // Which of the reader's supply tabs is open.
  part: "local-ai" | "sources" | "usage";
}

defineProps<Props>();

const { t } = useI18n();
const confirm = useConfirm();

const me = ref<SupplyMe | null>(null);
// The reader's own secret names, which a local AI's key is picked from.
const { names: secrets, failure: secretsFailure, reading: secretsReading, load: loadSecrets } = useOwnSecretNames("supply.error.secrets_read_failed");
const failure = ref("");
const reading = ref(false);
const busy = ref("");

async function load(): Promise<void> {
  reading.value = true;
  failure.value = "";

  try {
    const ownView = await $fetch<SupplyMe>("/api/supply/me");

    me.value = ownView;
    void loadSecrets();
    void loadLocal();
  } catch (error) {
    failure.value = failureText(error, t("supply.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

// --- The reader's own local AIs, at the agency ---

// Read on their own after the section: an agency that keeps none yet leaves the group out rather than the section.
const localView = ref<LocalAiView | null>(null);
const localReading = ref(true);
const localReadFailure = ref("");
// A choice holds no empty value, so no key stands as a word no secret's name can be: one never begins with a dot.
const NO_KEY = ".";
const addingLocal = ref(false);
const localForm = reactive({ name: "", url: "", modelName: "", keyName: NO_KEY });
const localFailed = ref("");
const localField = ref<string | null>(null);
const localChanges = useOpenedWith(() => ({ ...localForm }), { open: addingLocal });
const localReady = computed(() => localAiNamed(localForm.name) && localForm.url.trim() !== "" && localForm.modelName.trim() !== "");
// No key first, then each of the reader's own secrets by name.
const localKeyChoices = computed(() => [{ value: NO_KEY, label: t("supply.label.local_ai_no_key") }, ...secrets.value.map((one) => ({ value: one, label: one }))]);

async function loadLocal(): Promise<void> {
  localReading.value = true;
  localReadFailure.value = "";

  try {
    localView.value = await $fetch<LocalAiView>("/api/supply/local-ai");
  } catch (error) {
    localView.value = null;
    localReadFailure.value = failureText(error, t("supply.error.local_ai_read_failed"));
  } finally {
    localReading.value = false;
  }
}

function openLocalAdd(): void {
  Object.assign(localForm, { name: "", url: "", modelName: "", keyName: NO_KEY });
  localFailed.value = "";
  localField.value = null;
  addingLocal.value = true;
}

async function addLocal(): Promise<void> {
  if (!localReady.value || busy.value !== "") return;

  busy.value = "local-add";
  localFailed.value = "";
  localField.value = null;
  try {
    const name = localForm.name.trim();

    await $fetch(`/api/supply/local-ai/${encodeURIComponent(name)}`, {
      method: "PUT",
      body: { url: localForm.url.trim(), modelName: localForm.modelName.trim(), keyName: localForm.keyName === NO_KEY ? null : localForm.keyName }
    });
    addingLocal.value = false;
    await loadLocal();
  } catch (error) {
    localFailed.value = failureText(error, t("supply.error.local_ai_failed"));
    localField.value = (error as { data?: { data?: { field?: string } } }).data?.data?.field ?? null;
  } finally {
    busy.value = "";
  }
}

async function setLocal(one: LocalAi, on: boolean): Promise<void> {
  busy.value = `local:${one.name}`;
  try {
    await $fetch(`/api/supply/local-ai/${encodeURIComponent(one.name)}`, { method: "PATCH", body: { enabled: on } });
    await loadLocal();
  } catch (error) {
    failure.value = failureText(error, t("supply.error.local_ai_failed"));
  } finally {
    busy.value = "";
  }
}

async function removeLocal(one: LocalAi): Promise<void> {
  const taken = await confirm({ title: t("supply.message.local_ai_delete", { name: one.name }), effect: t("supply.message.local_ai_delete_effect"), confirm: t("common.action.delete") });

  if (!taken) return;

  busy.value = `local:${one.name}`;
  try {
    await $fetch(`/api/supply/local-ai/${encodeURIComponent(one.name)}`, { method: "DELETE" });
    await loadLocal();
  } catch (error) {
    failure.value = failureText(error, t("supply.error.local_ai_failed"));
  } finally {
    busy.value = "";
  }
}

// --- The reader's own sources, at the account service ---

// The sources as their rows stand (docs/web.md, 「Settings」, the supply section): the open ones in the order a run walks
// them, then what a layer closed.
const rows = computed(() => (me.value === null ? [] : sourceRows(me.value)));

onMounted(() => void load());
</script>
