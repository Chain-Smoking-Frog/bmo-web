<template>
  <!-- The reader's own supply (docs/web.md, 「System and organisation」, the supply tab with the reader's own node chosen): their
       own local AIs, each with its switch, then the order a run of theirs falls through every source, the
       organisation's own among them, this month's spend and what their supply has left. Their logins and keys stand on
       the credentials page (SettingsSupplyLogins). -->
  <div class="flex flex-col gap-6">
    <div v-if="me === null && failure === ''" class="flex flex-col gap-6" aria-busy="true">
      <ContentSkeleton v-for="group in 2" :key="group" :rows="2" list-class="flex flex-col divide-y divide-default" :label="$t('supply.status.loading')">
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
      <ContentSkeleton v-if="localReading && localView === null" :rows="1" list-class="flex flex-col divide-y divide-default" :label="$t('supply.status.loading')">
        <div class="flex items-center gap-4 py-3">
          <SkeletonLine width="w-1/3" />
          <SkeletonBar class="ms-auto h-5 w-9 shrink-0 rounded-full" />
        </div>
      </ContentSkeleton>
      <div v-else-if="localView !== null" class="flex flex-col" data-supply-local-ai>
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
      <SettingsGroup v-else-if="localReadFailure !== ''" :title="$t('supply.title.local_ai')" data-supply-local-ai-read-failure>
        <div class="flex flex-col items-end gap-3 py-3">
          <UAlert class="w-full" color="error" variant="subtle" :description="localReadFailure" />
          <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="localReading" @click="loadLocal" />
        </div>
      </SettingsGroup>

      <!-- The order, or the sources where the chain has settled their order: each source the reader may shape stands
           behind the handle that carries it and its switch, one the platform locks with its switch disabled and the
           words saying so, the end of the fall last, and the sources a later layer closed greyed under them all with
           their reason. The rows stand in the layer's sortable list: a source the reader shapes is carried by its
           handle, lifted and following the pointer while the others slide to make room, or with the handle focused
           Space or Enter picks it up and sets it down, the arrows move it a place and Escape puts it back, and where
           it lands is written at once. The personal credits' monthly cap stands under their row inside the same item,
           so it travels with them. Where the order is the reader's, every row that moves nothing keeps the room a
           handle would take; where it is not, no row stands a handle or its room. -->
      <SettingsGroup :title="$t(orderOverridable ? 'supply.title.order' : 'supply.title.sources')">
        <SortableList
          :items="shownRows"
          :item-key="(row: OrderRow) => row.source"
          :item-label="(row: OrderRow) => sourceLabel(t, row.source)"
          :movable="carried"
          :disabled="busy !== ''"
          tag="div"
          item-tag="div"
          list-class="flex flex-col divide-y divide-default"
          @move="(from: number, to: number) => moveSource(from, to)"
        >
          <template #row="{ item: row, index }">
            <div class="flex min-w-0 flex-col divide-y divide-default">
              <div class="flex min-w-0 items-center gap-x-2">
                <SortableHandle v-if="orderOverridable" :index="index" />
                <SettingsRow class="min-w-0 flex-1" :label="sourceLabel(t, row.source)" :class="row.kind === 'closed' ? 'opacity-60' : ''" :data-supply-source="row.source" :data-supply-locked="row.locked ? '' : undefined">
                  <template #description>
                    <span v-if="row.reason !== null" class="text-sm text-muted">{{ sourceReasonText(t, row.reason) }}</span>
                    <span v-else-if="row.kind === 'live' && row.kept" class="text-sm text-muted" data-supply-kept>{{ $t("supply.label.kept_open") }}</span>
                    <span v-else-if="row.kind === 'live' && row.locked" class="text-sm text-muted">{{ $t("supply.label.locked") }}</span>
                  </template>
                  <USwitch v-if="row.kind === 'live'" :model-value="row.on" :loading="busy === `source:${row.source}`" :disabled="busy !== '' || row.locked" :aria-label="$t('supply.aria.source_switch', { name: sourceLabel(t, row.source) })" @update:model-value="(on: boolean) => void setSource(row.source, on)" />
                </SettingsRow>
              </div>
              <div v-if="row.source === 'personal_credits' && row.kind === 'live'" class="flex min-w-0 items-center gap-x-2">
                <SortableHandle v-if="orderOverridable" />
                <SettingsRow class="min-w-0 flex-1" :label="$t('supply.label.monthly_cap')" data-supply-cap>
                  <UInput v-model="capWords" class="w-32 text-end tabular-nums" inputmode="numeric" :placeholder="$t('supply.label.cap_none')" :aria-label="$t('supply.label.personal_credit_cap')" :disabled="busy !== ''" @keyup.enter="saveCap" @blur="saveCap" />
                </SettingsRow>
              </div>
            </div>
          </template>
        </SortableList>
      </SettingsGroup>

      <SettingsGroup :title="$t('supply.title.usage')">
        <EmptyState v-if="me.usage.length === 0" :text="$t('supply.label.usage_none')" />
        <template v-else>
          <SettingsRow v-for="one in me.usage" :key="one.source" :label="sourceLabel(t, one.source)">
            <span class="text-sm tabular-nums text-highlighted" data-supply-usage>{{ creditsText(t, one.credits) }} · {{ costText(one.costMicros) }}</span>
          </SettingsRow>
        </template>
        <SettingsRow :label="$t('supply.label.global_remaining')">
          <span class="text-sm tabular-nums text-highlighted">{{ me.globalRemaining === null ? $t('supply.label.plan_none') : creditsText(t, me.globalRemaining) }}</span>
        </SettingsRow>
        <SettingsRow :label="$t('supply.label.personal_balance')">
          <span class="text-sm tabular-nums text-highlighted">{{ me.personalCredits === null ? '—' : creditsText(t, me.personalCredits) }}</span>
        </SettingsRow>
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
import { costText, creditsText, meSetting, movedSourceOrder, orderIsOverridable, orderRows, sourceLabel, sourceReasonText } from "~/domain/supply";

import { localAiNamed } from "#shared/local-ai";

import type { OrderRow } from "~/domain/supply";
import type { SupplyMe, SupplyMeSetting, SpentSource } from "#shared/supply";
import type { LocalAi, LocalAiView } from "#shared/local-ai";

// The reader's own supply, read as the tab opens and written one setting at a time (docs/web.md,
// 「System and organisation」, the supply tab with the reader's own node chosen): the supply's own read goes
// first, while the secret names and the local AIs are read apart, each showing its failure in its own
// place alone. Every refusal is the agency's or the account service's, said by the pack's sentence for its
// code; nothing is decided here.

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
    capWords.value = ownView.personalCreditCredits === null ? "" : String(ownView.personalCreditCredits);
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

// --- The reader's own order, its switches and the personal-credit cap, at the account service ---

// The order as its rows stand (docs/web.md, 「Settings」, the supply section): what the reader shapes, on and off, the
// sources the platform locks among them, the end of the fall, and what a later layer closed.
const rows = computed(() => (me.value === null ? [] : orderRows(me.value)));

// Whether the order is the reader's to change: the chain leaves it to them and at least two sources stand open for
// them to place. Where it isn't, the group stands as their sources and the end of the fall — which nothing moves —
// stands with the order alone.
const orderOverridable = computed(() => (me.value === null ? false : orderIsOverridable(me.value)));
const shownRows = computed(() => (orderOverridable.value ? rows.value : rows.value.filter((one) => one.kind !== "stop")));

// Which rows the reader carries: the sources they shape, which stand first and hold the places a carry moves among
// them. Everything else under them — the end of the fall, what a later layer closed — keeps its place, and the cap
// moves with the personal credits' row it stands in.
function carried(row: OrderRow): boolean {
  return orderOverridable.value && row.kind === "live";
}

// Every write carries the section's whole setting, and the view the service answers with stands in its place; a
// refusal says its own sentence under the groups and nothing moved.
async function saveSetting(setting: SupplyMeSetting, mark = "setting"): Promise<void> {
  if (me.value === null || busy.value !== "") return;

  busy.value = mark;
  try {
    me.value = await $fetch<SupplyMe>("/api/supply/me", { method: "PUT", body: setting });
  } catch (error) {
    failure.value = failureText(error, t("supply.error.order_failed"));
  } finally {
    busy.value = "";
  }
}

// The order's rows are carried one at a time and the whole order is written where one lands. A move's places are in
// the rows as they stand, which are the order's own: the sources the reader shapes stand first.
async function moveSource(from: number, to: number): Promise<void> {
  await saveSetting(meSetting(rows.value, me.value?.personalCreditCredits ?? null, { order: movedSourceOrder(rows.value, from, to) }));
}

async function setSource(source: SpentSource, on: boolean): Promise<void> {
  await saveSetting(meSetting(rows.value, me.value?.personalCreditCredits ?? null, { source, on }), `source:${source}`);
}

const capWords = ref("");

// The cap is a field of the section, and the section takes effect as it is changed: an unchanged or empty box
// stands the cap off, a whole number writes it, and a refusal puts the number back as it stood.
async function saveCap(): Promise<void> {
  const written = capWords.value.trim();
  const standing = me.value?.personalCreditCredits ?? null;
  const kept = standing === null ? "" : String(standing);

  if (written === kept || !/^[1-9][0-9]*$/.test(written)) {
    capWords.value = kept;
    return;
  }

  await saveSetting(meSetting(rows.value, standing, { cap: Number(written) }));
  capWords.value = me.value?.personalCreditCredits === null ? "" : String(me.value?.personalCreditCredits ?? "");
}

onMounted(() => void load());
</script>
