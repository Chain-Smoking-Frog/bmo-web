<template>
  <!-- The supply tab's organisation supply (docs/web.md, 「System and organisation」, the supply tab): the unit chosen in the tree,
       the company where none is — whether the platform offers it to the company, whether it and a person's own local
       AI stand open under the unit, closed here or following above with what the links below may do, whether its people
       may run on their own AI accounts beside the shared ones, which providers
       and models its people may use, and the unit's own keys. A key's value
       is typed once into the form and goes to the unit's secret store; a row says of a key its name alone. -->
  <div v-if="!withheld" class="flex flex-col gap-4" data-agent-supply>
    <ContentSkeleton v-if="view === null && failure === ''" :rows="3" list-class="flex flex-col divide-y divide-default" :label="$t('supply.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <SkeletonLine width="w-1/3" />
        <SkeletonBar class="ms-auto h-5 w-9 shrink-0 rounded-full" />
      </div>
    </ContentSkeleton>

    <div v-else-if="view === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" :loading="reading" @click="read" />
    </div>

    <template v-else>
      <SettingsGroup :title="$t('org_agents.label.source_organisation')" data-agent-supply-organisation>
        <SettingsRow v-if="view.companyOpened !== null" :label="$t('org_agents.label.company_provided')" data-agent-supply-company>
          <USwitch :model-value="view.companyOpened" :loading="busy === 'company'" :disabled="busy !== ''" :aria-label="$t('org_agents.label.company_provided')" @update:model-value="(on: boolean) => void openCompany(on)" />
        </SettingsRow>
        <SettingsRow v-for="row in view.sources" :key="row.source" :label="sourceName(row.source)" :description="flagLine(row)" :data-agent-source="row.source">
          <div class="flex flex-wrap items-center justify-end gap-2">
            <ChoiceSelect
              v-if="row.delegation !== null"
              :model-value="row.delegation"
              :items="delegations"
              value-key="value"
              class="w-40"
              :disabled="busy !== '' || !row.writable"
              :aria-label="$t('org_agents.aria.delegation', { name: sourceName(row.source) })"
              @update:model-value="(value: unknown) => void delegate(row, value)"
            />
            <USwitch
              :model-value="row.stands"
              :loading="busy === row.source"
              :disabled="busy !== '' || !row.writable || (!row.stands && !row.closedHere)"
              :aria-label="$t('org_agents.aria.source_switch', { name: sourceName(row.source) })"
              @update:model-value="(on: boolean) => void close(row, !on)"
            />
          </div>
        </SettingsRow>
      </SettingsGroup>

      <SupplyAccountsRule :path="`/api/organization/units/${unit}/supply/accounts`" />

      <!-- Which providers and which of their models the people under the unit may use: each provider's flag as a source's
           row stands, and under it the unit's own list of its withheld models, a model a link above withholds standing
           chosen and disabled with who withholds it. A list is written as it closes changed. -->
      <SettingsGroup v-if="view.providers.length > 0" :title="$t('org_agents.title.providers')" data-agent-supply-providers>
        <!-- A provider's two rows are one group: the hairline parts providers, and the list row stands under its
             switch's row at the gap a row keeps between its name and its control. -->
        <div v-for="one in view.providers" :key="one.provider" class="flex flex-col" :data-agent-provider-group="one.provider">
          <SettingsRow
            v-if="one.offered !== null"
            :class="one.withheld !== null && one.models.length > 0 ? '!pb-2' : undefined"
            :label="one.label"
            :description="flagLine(one.offered)"
            :data-agent-provider="one.provider"
          >
            <div class="flex flex-wrap items-center justify-end gap-2">
              <ChoiceSelect
                v-if="one.offered.delegation !== null"
                :model-value="one.offered.delegation"
                :items="delegations"
                value-key="value"
                class="w-40"
                :disabled="busy !== '' || !one.offered.writable"
                :aria-label="$t('org_agents.aria.delegation', { name: one.label })"
                @update:model-value="(value: unknown) => void delegateProvider(one, value)"
              />
              <USwitch
                :model-value="one.offered.stands"
                :loading="busy === providerBusy(one)"
                :disabled="busy !== '' || !one.offered.writable || (!one.offered.stands && !one.offered.closedHere)"
                :aria-label="$t('org_agents.aria.source_switch', { name: one.label })"
                @update:model-value="(on: boolean) => void closeProvider(one, !on)"
              />
            </div>
          </SettingsRow>
          <SettingsRow
            v-if="one.withheld !== null && one.models.length > 0"
            :class="one.offered === null ? undefined : '!pt-0'"
            :label="one.offered === null ? `${one.label} · ${$t('org_agents.label.withheld_models')}` : $t('org_agents.label.withheld_models')"
            :description="one.withheld.lockedBy === null ? undefined : (decidedLine(t, one.withheld.locker) ?? t('org_agents.label.decided_unit'))"
            :data-agent-withheld="one.provider"
          >
            <ChoiceSelect
              :model-value="chosenModels(one)"
              :items="modelChoices(one)"
              value-key="value"
              multiple
              class="w-64 max-w-full"
              :placeholder="$t('org_agents.label.withheld_none')"
              :ui="{ placeholder: 'text-muted' }"
              :loading="busy === withheldBusy(one)"
              :disabled="(busy !== '' && busy !== withheldBusy(one)) || !one.withheld.writable"
              :aria-label="$t('org_agents.aria.withheld_models', { name: one.label })"
              @update:model-value="(value: unknown) => takeModels(one, value)"
              @update:open="(open: boolean) => { if (!open) void writeModels(one); }"
            />
          </SettingsRow>
        </div>
      </SettingsGroup>

      <SettingsGroup v-if="view.items !== null" :title="$t('org_agents.title.keys')">
        <template #aside>
          <UTooltip :text="$t('org_agents.title.key_add')">
            <UButton size="sm" color="neutral" variant="ghost" icon="i-material-symbols-add" :aria-label="$t('org_agents.title.key_add')" :disabled="busy !== '' || !organisationOpen" data-agent-key-add @click="openAdd" />
          </UTooltip>
        </template>
        <SettingsRow v-if="!organisationOpen && view.items.length === 0" :label="$t('org_agents.label.keys_closed')" />
        <EmptyState v-else-if="view.items.length === 0" :text="$t('org_agents.label.keys_none')" />
        <SettingsRow v-for="one in view.items" :key="one.id" :label="one.secret" :data-agent-key="one.secret">
          <template #description>
            <span class="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
              <span class="text-muted">{{ roadName(one.road) }}</span>
              <span :class="keyTone(one)">{{ keyStatus(one) }}</span>
            </span>
          </template>
          <IconButton size="xs" color="error" icon="i-material-symbols-delete-outline" :label="$t('org_agents.aria.key_remove', { name: one.secret })" :disabled="busy !== ''" @click="void remove(one)" />
          <USwitch :model-value="one.enabled" :loading="busy === one.id" :disabled="busy !== ''" :aria-label="$t('org_agents.aria.key_switch', { name: one.secret })" @update:model-value="(on: boolean) => void switchKey(one, on)" />
        </SettingsRow>
      </SettingsGroup>

      <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-agent-supply-failure>{{ failure }}</p>
    </template>

    <!-- A key of the unit's added: the provider, the name it is kept under in the unit's secret store, and the key once. -->
    <SettingsDialog v-model:open="adding" :title="$t('org_agents.title.key_add')" :dirty="addChanges">
      <form id="agent-key-form" class="flex flex-col gap-4" @submit.prevent="void add()">
        <UFormField :label="$t('org_agents.label.road')" name="road">
          <ChoiceSelect v-model="road" :items="roads" value-key="value" class="w-full" :aria-label="$t('org_agents.label.road')" />
        </UFormField>
        <UFormField :label="$t('org_agents.label.name')" name="name" :help="$t('org_agents.label.name_note')">
          <UInput v-model="name" class="w-full" autocomplete="off" data-agent-key-name />
        </UFormField>
        <UFormField :label="$t('org_agents.label.value')" name="value">
          <UInput v-model="value" class="w-full" type="password" autocomplete="off" data-agent-key-value />
        </UFormField>
        <p v-if="addFailure !== ''" role="alert" class="break-words text-sm text-error">{{ addFailure }}</p>
      </form>
      <template #footer="{ close: shut }">
        <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy !== ''" @click="shut()" />
        <UButton type="submit" form="agent-key-form" :label="$t('common.action.add')" :loading="busy === 'add'" :disabled="busy !== '' || !namePlain || value.trim() === ''" />
      </template>
    </SettingsDialog>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { decidedLine } from "~/domain/chain-decided";
import { useConfirm } from "~/domain/confirm";
import { UNIT_KEY } from "~/domain/organization";

import type { Organization } from "~/domain/organization";
import type { ChainDelegation, SourceKind, UnitFlagView, UnitProviderView, UnitSourceView, UnitSupplyItem, UnitSupplyView } from "#shared/organisation-supply";

interface Props {
  // The organisation chosen; the unit read is the one the tree chooses under it, the company itself where none is.
  company: Organization;
}

const props = defineProps<Props>();

const { t } = useI18n();
const route = useRoute();
const confirm = useConfirm();

const unit = computed(() => {
  const chosen = Number(route.query[UNIT_KEY]);

  return Number.isInteger(chosen) && chosen > 0 ? chosen : props.company.id;
});
const isCompany = computed(() => unit.value === props.company.id);
const view = ref<UnitSupplyView | null>(null);
// Whether the reader holds no link of the unit's sources, a credit manager who heads nothing among them: the groups
// stand for nobody else, so none is drawn.
const withheld = ref(false);
const failure = ref("");
const reading = ref(false);
const busy = ref("");
const adding = ref(false);
const road = ref("claude-code");
const name = ref("");
const value = ref("");
const addFailure = ref("");
const addChanges = useOpenedWith(() => ({ road: road.value, name: name.value, value: value.value }), { open: adding });

const delegations = computed(() => [
  { value: "inherit", label: t("org_agents.label.delegation_inherit") },
  { value: "allow", label: t("org_agents.label.delegation_allow") },
  { value: "lock", label: t("org_agents.label.delegation_lock") }
]);
// Each source's word, from the pack whole.
const SOURCE_WORDS: Readonly<Record<SourceKind, string>> = {
  organisation: "org_agents.label.source_organisation",
  "personal-local-ai": "org_agents.label.source_personal_local_ai"
};
// The roads a unit registers a key for: Claude Code on an Anthropic API key, and the gateway's roads.
const roads = computed(() => [
  { value: "claude-code", label: t("org_agents.label.road_claude") },
  { value: "codex", label: t("supply.label.road_codex") },
  { value: "deepseek", label: t("supply.label.road_deepseek") },
  { value: "openrouter", label: t("supply.label.road_openrouter") }
]);
const organisationOpen = computed(() => view.value?.sources.find((one) => one.source === "organisation")?.stands === true);
// A secret's name is one plain file name, as the secret store takes it.
const namePlain = computed(() => /^[A-Za-z0-9_-][A-Za-z0-9._-]{0,199}$/.test(name.value.trim()) && !name.value.trim().endsWith(".previous"));

function sourceName(source: SourceKind): string {
  return t(SOURCE_WORDS[source]);
}

// What a source's or a provider's row says under its name: why it stands closed where it does, or that a lock above
// holds it.
function flagLine(row: UnitFlagView): string {
  if (row.lockedBy !== null) return decidedLine(t, row.locker) ?? t("org_agents.label.decided_unit");
  if (row.stands || row.closedHere) return "";

  return t("org_agents.label.not_provided");
}

// The models a provider's list chooses: those a link above withholds, which stand chosen whatever the unit says,
// and the unit's own, as the head has chosen them while the list stands open.
const chosen = ref<Record<string, string[]>>({});

function chosenModels(one: UnitProviderView): string[] {
  const own = chosen.value[one.provider] ?? one.withheld?.own ?? [];

  return one.models.filter((model) => model.above !== null || own.includes(model.id)).map((model) => model.id);
}

// A model a link above withholds is chosen and disabled, its line naming who decided it. The library fades a disabled
// choice, which would sink that line below a readable contrast, so it stands at full strength: its check and its line
// say it cannot be let go.
function modelChoices(one: UnitProviderView): { value: string; label: string; description?: string; disabled?: boolean; class?: string }[] {
  return one.models.map((model) =>
    model.above === null
      ? { value: model.id, label: model.id }
      : { value: model.id, label: model.id, description: decidedLine(t, model.above) ?? undefined, disabled: true, class: "data-disabled:opacity-100" }
  );
}

function takeModels(one: UnitProviderView, value: unknown): void {
  if (Array.isArray(value)) chosen.value = { ...chosen.value, [one.provider]: value.filter((id): id is string => typeof id === "string") };
}

function providerBusy(one: UnitProviderView): string {
  return `provider:${one.provider}`;
}

function withheldBusy(one: UnitProviderView): string {
  return `withheld:${one.provider}`;
}

async function closeProvider(one: UnitProviderView, closed: boolean): Promise<void> {
  await act(providerBusy(one), () => $fetch(`/api/organization/units/${unit.value}/supply/providers/${one.provider}`, { method: "PUT", body: { closed } }));
}

async function delegateProvider(one: UnitProviderView, value: unknown): Promise<void> {
  if (typeof value !== "string" || value === one.offered?.delegation) return;

  await act(providerBusy(one), () => $fetch(`/api/organization/units/${unit.value}/supply/providers/${one.provider}`, { method: "PUT", body: { delegation: value as ChainDelegation } }));
}

// The unit's own list written as its select closes, where it changed: what the head chose that no link above
// withholds, and what the unit's own list named of the models a link above withholds as well, which the head could not
// take out here.
async function writeModels(one: UnitProviderView): Promise<void> {
  const picked = chosen.value[one.provider];
  const own = one.withheld?.own ?? [];

  if (picked === undefined) return;

  const above = new Set(one.models.filter((model) => model.above !== null).map((model) => model.id));
  const withheld = one.models.map((model) => model.id).filter((id) => (above.has(id) ? own.includes(id) : picked.includes(id)));
  const same = withheld.length === own.length && withheld.every((id) => own.includes(id));

  if (same) {
    delete chosen.value[one.provider];
    return;
  }

  await act(withheldBusy(one), () => $fetch(`/api/organization/units/${unit.value}/supply/providers/${one.provider}`, { method: "PUT", body: { withheld } }));
  delete chosen.value[one.provider];
}

function roadName(key: string): string {
  return roads.value.find((one) => one.value === key)?.label ?? key;
}

function keyStatus(one: UnitSupplyItem): string {
  if (!one.enabled) return t("org_agents.label.status_off");

  return one.refused ? t("org_agents.label.status_refused") : t("org_agents.label.status_ready");
}

function keyTone(one: UnitSupplyItem): string {
  if (!one.enabled) return "text-muted";

  return one.refused ? "text-error" : "text-success";
}

async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";
  try {
    view.value = await $fetch<UnitSupplyView>(`/api/organization/units/${unit.value}/supply`, { query: { company: String(isCompany.value) } });
    withheld.value = false;
  } catch (error) {
    withheld.value = (error as { statusCode?: number }).statusCode === 403;
    failure.value = failureText(error, t("org_agents.error.forbidden"));
  } finally {
    reading.value = false;
  }
}

// One act of the tab's, the view read again after it; a refusal is said under the groups and the view read again,
// so a switch goes back to what stands.
async function act(key: string, work: () => Promise<unknown>): Promise<void> {
  busy.value = key;
  failure.value = "";
  try {
    await work();
  } catch (error) {
    failure.value = failureText(error, t("org_agents.error.forbidden"));
  } finally {
    busy.value = "";
  }
  await read();
}

async function close(row: UnitSourceView, closed: boolean): Promise<void> {
  await act(row.source, () => $fetch(`/api/organization/units/${unit.value}/supply/sources/${row.source}`, { method: "PUT", body: { closed } }));
}

async function delegate(row: UnitSourceView, chosen: unknown): Promise<void> {
  if (typeof chosen !== "string" || chosen === row.delegation) return;

  await act(row.source, () => $fetch(`/api/organization/units/${unit.value}/supply/sources/${row.source}`, { method: "PUT", body: { delegation: chosen as ChainDelegation } }));
}

async function openCompany(opened: boolean): Promise<void> {
  await act("company", () => $fetch(`/api/organization/units/${unit.value}/supply/company`, { method: "PUT", body: { opened } }));
}

async function switchKey(one: UnitSupplyItem, enabled: boolean): Promise<void> {
  await act(one.id, () => $fetch(`/api/organization/units/${unit.value}/supply/keys/${encodeURIComponent(one.id)}`, { method: "PATCH", body: { enabled } }));
}

async function remove(one: UnitSupplyItem): Promise<void> {
  if (!(await confirm({ title: t("org_agents.message.key_remove"), item: one.secret, effect: t("org_agents.message.key_remove_effect"), confirm: t("common.action.delete") }))) return;

  await act(one.id, () => $fetch(`/api/organization/units/${unit.value}/supply/keys/${encodeURIComponent(one.id)}`, { method: "DELETE" }));
}

function openAdd(): void {
  road.value = "claude-code";
  name.value = "";
  value.value = "";
  addFailure.value = "";
  adding.value = true;
}

async function add(): Promise<void> {
  busy.value = "add";
  addFailure.value = "";
  try {
    await $fetch(`/api/organization/units/${unit.value}/supply/keys`, { method: "POST", body: { road: road.value, name: name.value.trim(), value: value.value } });
    value.value = "";
    adding.value = false;
  } catch (error) {
    addFailure.value = failureText(error, t("org_agents.error.forbidden"));
  } finally {
    busy.value = "";
  }
  await read();
}

watch(unit, () => {
  chosen.value = {};
  void read();
});
onMounted(() => void read());
</script>
