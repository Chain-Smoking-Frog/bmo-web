<template>
  <!-- One space of the secret store (docs/web.md, 「System and organisation」, the secrets tab): the reader's own
       or an organisation unit's. Its names, narrowed by a search of the names (the matched part marked), each with its size and its time and never its value,
       each replaced through the secret form or deleted, asked first; the tab row's add opens the form on no name. A
       space the account service does not let the reader hold says so in one line. -->
  <div class="flex flex-col gap-4" :data-secret-space="props.unit ?? 'own'">
    <p class="whitespace-pre-line text-sm text-muted" data-secret-space-note>{{ props.note }}</p>

    <p v-if="forbidden" class="text-sm text-muted" data-secret-space-forbidden>{{ $t("secrets.label.unit_forbidden") }}</p>

    <template v-else>
      <SettingsList
        ref="listing"
        :rows="list === null ? null : sorted"
        :columns="columns"
        :row-key="(secret: KeptSecret) => secret.name"
        :fields="fields"
        :empty="$t('secrets.label.none')"
        :loading-label="$t('secrets.status.loading')"
        :failure="list === null ? failure : ''"
        :reading="reading"
        data-secrets
        @retry="load"
      >
        <template #title="{ row, query }"><SearchText class="break-words" :data-secret="row.name" :text="row.name" :query="query" /></template>
        <template #sub="{ row }">{{ sizeOf(row) }} · {{ timeOf(row) }}</template>
        <template #name-cell="{ row, query }"><SearchText class="break-words" :data-secret="row.original.name" :text="row.original.name" :query="query" /></template>
        <template #size-cell="{ row }"><span class="tabular-nums">{{ sizeOf(row.original) }}</span></template>
        <template #changed-cell="{ row }"><span class="tabular-nums">{{ timeOf(row.original) }}</span></template>
        <template #actions="{ row }">
          <IconButton icon="i-material-symbols-published-with-changes" :label="$t('secrets.action.replace')" :disabled="busy" data-secret-replace @click="openForm(row.name)" />
          <IconButton color="error" icon="i-material-symbols-delete-outline" :label="$t('common.action.delete')" :disabled="busy" data-secret-delete @click="remove(row.name)" />
        </template>
      </SettingsList>

      <p v-if="list !== null && failure !== ''" role="alert" class="break-words text-sm text-error">{{ failure }}</p>
    </template>

    <SecretForm v-model:open="editing" :ask="ask" :kinds="kinds ?? []" :secrets="list ?? []" :target="base" @saved="onSaved" @kind-added="onKindAdded" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { formatStamp } from "bmo-ui/app/domain/time";

import { useConfirm } from "~/domain/confirm";
import { countText } from "~/domain/numbers";
import { emptyAsk, useSecretLists } from "~/domain/secret-form";

import type { SearchField } from "bmo-ui/shared/search";
import type { SecretAsk } from "~/domain/secret-form";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { SecretKind, SecretKindList } from "#shared/secret-kinds";
import type { KeptSecret, SecretList } from "#shared/types";

interface Props {
  // The unit whose space is shown, or null for the reader's own.
  unit: number | null;
  // The line saying whose space it is.
  note: string;
}

const props = defineProps<Props>();

const { t } = useI18n();
const confirm = useConfirm();

// The reader's own list is the one the whole console shares, so a request's card and the composer see a save made
// here; a unit's is this view's alone, its kinds narrowed to what the chain leaves the unit offered.
const own = useSecretLists();
const unitList = ref<KeptSecret[] | null>(null);
const unitKinds = ref<SecretKind[] | null>(null);
const list = computed<KeptSecret[] | null>({
  get: () => (props.unit === null ? own.secrets.value : unitList.value),
  set: (value) => {
    if (props.unit === null) own.secrets.value = value;
    else unitList.value = value;
  }
});
const kinds = computed<SecretKind[] | null>({
  get: () => (props.unit === null ? own.kinds.value : unitKinds.value),
  set: (value) => {
    if (props.unit === null) own.kinds.value = value;
    else unitKinds.value = value;
  }
});
const base = computed(() => (props.unit === null ? "/api/secrets" : `/api/organization/units/${props.unit}/secrets`));

const failure = ref("");
const reading = ref(false);
const busy = ref(false);
const forbidden = ref(false);

const sorted = computed(() => [...(list.value ?? [])].sort((one, other) => (one.name < other.name ? -1 : one.name > other.name ? 1 : 0)));
const listing = useTemplateRef<{ reveal: (row: KeptSecret) => void }>("listing");

const sizeOf = (secret: KeptSecret): string => t("secrets.label.size", { bytes: countText(secret.bytes) });
const timeOf = (secret: KeptSecret): string => formatStamp(Math.floor(secret.changedAt / 1000));
const columns = computed<SettingsColumn<KeptSecret>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 320 },
  { id: "size", header: t("common.label.size") },
  { id: "changed", header: t("common.label.changed") }
]);
const fields = (secret: KeptSecret): SearchField[] => [{ label: "", text: secret.name, shown: true }];

async function load(): Promise<void> {
  reading.value = true;
  failure.value = "";
  forbidden.value = false;

  try {
    if (props.unit === null) {
      await own.read();
    } else {
      const [kindList, secretList] = await Promise.all([
        $fetch<SecretKindList>(`/api/organization/units/${props.unit}/secret-kinds`),
        $fetch<SecretList>(base.value)
      ]);

      unitKinds.value = kindList.kinds;
      unitList.value = secretList.secrets;
    }
  } catch (error) {
    if ((error as { statusCode?: number } | null)?.statusCode === 403) forbidden.value = true;
    else failure.value = failureText(error, t("secrets.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

// The form, on a name to replace or on none; the value only ever stands in the form's own boxes.
const editing = ref(false);
const ask = ref<SecretAsk>(emptyAsk());

function openForm(name: string | null): void {
  ask.value = { ...emptyAsk(), name: name ?? "", replace: name !== null };
  editing.value = true;
}

function onSaved(kept: KeptSecret): void {
  listing.value?.reveal(kept);
  list.value = [...(list.value ?? []).filter((secret) => secret.name !== kept.name), kept];
}

function onKindAdded(kind: SecretKind): void {
  kinds.value = [...(kinds.value ?? []), kind];
}

async function remove(name: string): Promise<void> {
  const taken = await confirm({
    title: t("secrets.message.delete_confirm"),
    item: name,
    effect: t("secrets.message.delete_effect", { name }),
    confirm: t("common.action.delete")
  });

  if (!taken) return;

  busy.value = true;
  failure.value = "";

  try {
    await $fetch(`${base.value}/${encodeURIComponent(name)}`, { method: "DELETE" });
    list.value = (list.value ?? []).filter((secret) => secret.name !== name);
  } catch (error) {
    failure.value = failureText(error, t("secrets.error.delete_failed"));
  } finally {
    busy.value = false;
  }
}

// Read once the page stands in the browser, and again for another unit.
onMounted(() => watch(() => props.unit, () => void load(), { immediate: true }));

// The tab row's add: a new secret, while the space is read and the reader holds it.
defineExpose({
  addLabel: computed(() => t("secrets.action.add")),
  addDisabled: computed(() => busy.value || forbidden.value || list.value === null),
  openAdd: () => openForm(null)
});
</script>
