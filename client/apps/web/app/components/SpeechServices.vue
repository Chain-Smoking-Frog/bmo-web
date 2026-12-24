<template>
  <!-- The supply page's listening-and-voice section (docs/web.md, 「Live talk」): the speech services registered at the
       node chosen, the platform's or the reader's own, the platform's they may use standing read-only among the
       reader's; each changed in the dialog or deleted, asked first, and the tab row's add opening the dialog on a new
       one. -->
  <div class="flex min-h-0 min-w-0 flex-1 flex-col gap-2 overflow-y-auto p-4">
    <SettingsList
      :rows="rows"
      :columns="columns"
      :row-key="(row: SpeechService) => String(row.id)"
      :fields="fields"
      :empty="$t('speech.label.none')"
      :loading-label="$t('speech.status.loading')"
      :failure="rows === null ? failure : ''"
      :reading="reading"
      @retry="void read()"
    >
      <template #title="{ row }"><span class="break-words">{{ row.label }}</span></template>
      <template #sub="{ row }">
        <span class="[overflow-wrap:anywhere]">{{ [$t(SPEECH_KIND_WORDS[row.kind]), providerName(row), row.model, keyState(row), use(row)].join(" · ") }}</span>
      </template>
      <template #kind-cell="{ row }">{{ $t(SPEECH_KIND_WORDS[row.original.kind]) }}</template>
      <template #provider-cell="{ row }">{{ providerName(row.original) }}</template>
      <template #key-cell="{ row }">{{ keyState(row.original) }}</template>
      <template #use-cell="{ row }">{{ use(row.original) }}</template>
      <template #actions="{ row }">
        <template v-if="scope === 'platform' || row.mine">
          <IconButton icon="i-material-symbols-edit-outline" :label="$t('speech.action.edit')" :disabled="busy" @click="openForm(row)" />
          <IconButton color="error" icon="i-material-symbols-delete-outline" :label="$t('common.action.delete')" :disabled="busy" @click="void remove(row)" />
        </template>
      </template>
    </SettingsList>

    <p v-if="rows !== null && failure !== ''" role="alert" class="break-words text-sm text-error">{{ failure }}</p>

    <SpeechServiceDialog v-model:open="editing" :scope="scope" :saved="chosen" :providers="providers" @saved="void read()" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";
import { ORGANIZATION_KEY } from "~/domain/organization";
import { SPEECH_KIND_WORDS } from "~/domain/speech-services";

import { PLATFORM_NODE } from "#shared/paths";

import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { SpeechProvider, SpeechService } from "#shared/speech-services";

const { t } = useI18n();
const confirm = useConfirm();
const route = useRoute();

const scope = computed<"me" | "platform">(() => (route.query[ORGANIZATION_KEY] === PLATFORM_NODE ? "platform" : "me"));

const rows = ref<SpeechService[] | null>(null);
const providers = ref<SpeechProvider[]>([]);
const failure = ref("");
const reading = ref(false);
const busy = ref(false);
const editing = ref(false);
// The registration the dialog is open on, null for a new one.
const chosen = ref<SpeechService | null>(null);

const providerName = (row: SpeechService): string => providers.value.find((one) => one.key === row.provider)?.name ?? row.provider;
const keyState = (row: SpeechService): string => t(row.keyHeld ? "speech.label.key_held" : "speech.label.key_none");

// Who a registration is for: a platform one's members, or whose it is among the reader's.
function use(row: SpeechService): string {
  if (scope.value === "me") return t(row.mine ? "speech.label.mine" : "speech.label.shared");
  if (row.everyone === true) return t("speech.label.everyone");

  return t("speech.label.chosen_count", { n: row.people?.length ?? 0 });
}

const columns = computed<SettingsColumn<SpeechService>[]>(() => [
  { id: "kind", header: t("common.label.kind") },
  { accessorKey: "label", header: t("common.label.name"), ceiling: 240 },
  { id: "provider", header: t("speech.label.provider") },
  { accessorKey: "model", header: t("speech.label.model"), ceiling: 240 },
  { id: "key", header: t("speech.label.key") },
  { id: "use", header: t("speech.label.use") }
]);

const fields = (row: SpeechService): SearchField[] => [
  { label: "", text: row.label, shown: true },
  { label: "", text: providerName(row), shown: true },
  { label: "", text: row.model, shown: true }
];

async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";

  try {
    const [forms, services] = await Promise.all([
      $fetch<SpeechProvider[]>("/api/speech-services/providers"),
      $fetch<SpeechService[]>("/api/speech-services", { query: { scope: scope.value } })
    ]);

    providers.value = forms;
    rows.value = services;
  } catch (error) {
    rows.value = null;
    failure.value = failureText(error, t("speech.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

function openForm(row: SpeechService | null): void {
  chosen.value = row;
  editing.value = true;
}

async function remove(row: SpeechService): Promise<void> {
  if (!(await confirm({ title: t("speech.message.delete_confirm"), item: row.label, confirm: t("common.action.delete") }))) return;

  busy.value = true;
  failure.value = "";
  let refused = "";

  try {
    await $fetch(`/api/speech-services/${row.id}`, { method: "DELETE", query: { scope: scope.value } });
  } catch (error) {
    refused = failureText(error, t("speech.error.delete_failed"));
  }

  await read();
  if (refused !== "") failure.value = refused;
  busy.value = false;
}

// Read once the page stands in the browser, and again for the other node.
onMounted(() => watch(scope, () => {
  rows.value = null;
  void read();
}, { immediate: true }));

defineExpose({
  addLabel: computed(() => t("speech.action.add")),
  addDisabled: computed(() => busy.value || providers.value.length === 0),
  openAdd: () => openForm(null)
});
</script>
