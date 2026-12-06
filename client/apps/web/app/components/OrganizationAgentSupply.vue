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

      <!-- Which providers and which of their models the people under the unit may use, one row a provider of one table:
           whether it stands open, what the links below may do with it, and the unit's own list of its withheld models,
           each a cell that shows it. The row's settings button opens one form of the three, saved at its foot; a model a
           link above withholds stands chosen and disabled there with who withholds it. -->
      <section v-if="view.providers.length > 0" class="flex min-w-0 flex-col" :aria-label="$t('org_agents.title.providers')" data-agent-supply-providers>
        <h3 class="flex h-12 items-center px-4 text-sm font-medium text-highlighted">{{ $t("org_agents.title.providers") }}</h3>
        <SettingsTable :data="view.providers" :columns="providerColumns" :row-key="(row: UnitProviderView) => row.provider" data-agent-providers-table>
          <template #provider-cell="{ row }">
            <span :class="CELL_TEXT" class="ps-4" :data-agent-provider="row.original.provider">
              <span class="truncate text-sm font-medium text-highlighted">{{ row.original.label }}</span>
              <span v-if="row.original.offered !== null && flagLine(row.original.offered) !== ''" class="truncate text-sm text-muted">{{ flagLine(row.original.offered) }}</span>
            </span>
          </template>
          <template #enabled-cell="{ row }">
            <span :class="CELL_TEXT">
              <span v-if="row.original.offered === null" class="text-sm text-muted">—</span>
              <span v-else class="whitespace-nowrap text-sm" :class="row.original.offered.stands ? 'text-highlighted' : 'text-muted'" data-agent-provider-enabled>{{ row.original.offered.stands ? $t("agents.label.switch_on") : $t("agents.label.switch_off") }}</span>
            </span>
          </template>
          <template #below-cell="{ row }">
            <span :class="CELL_TEXT">
              <span v-if="row.original.offered === null || row.original.offered.delegation === null" class="text-sm text-muted">—</span>
              <span v-else class="whitespace-nowrap text-sm text-highlighted" data-agent-provider-below>{{ delegationWord(row.original.offered.delegation) }}</span>
            </span>
          </template>
          <template #withheld-cell="{ row }">
            <span :class="CELL_TEXT" class="w-full" :data-agent-withheld="row.original.provider">
              <span v-if="row.original.withheld === null || row.original.models.length === 0" class="text-sm text-muted">—</span>
              <span v-else-if="heldModels(row.original).length === 0" class="text-sm text-muted">{{ $t("org_agents.label.withheld_none") }}</span>
              <span v-else class="truncate text-sm text-highlighted">{{ heldModels(row.original).join(", ") }}</span>
            </span>
          </template>
          <template #actions-cell="{ row }">
            <span class="flex h-full min-h-12 items-center justify-end gap-1 pe-2">
              <IconButton v-if="providerSettable(row.original)" size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: row.original.label })" :disabled="busy !== ''" data-row-settings @click="openProvider(row.original)" />
            </span>
          </template>
        </SettingsTable>
      </section>

      <SettingsDialog v-if="providerFor !== null" v-model:open="providerOpen" :title="providerFor.label" :dirty="providerChanges" data-agent-provider-settings>
        <form :id="providerFormId" class="flex flex-col gap-4" @submit.prevent="void saveProvider()">
          <USwitch
            v-if="providerFor.offered !== null"
            v-model="providerDraft.on"
            :label="$t('agents.label.column_enabled')"
            :description="flagLine(providerFor.offered) || undefined"
            :disabled="!providerFor.offered.writable || (!providerFor.offered.stands && !providerFor.offered.closedHere)"
            data-agent-provider-switch
          />
          <UFormField v-if="providerFor.offered !== null && providerFor.offered.delegation !== null" :label="$t('org_agents.label.below')" name="delegation">
            <ChoiceSelect
              v-model="providerDraft.delegation"
              :items="delegations"
              value-key="value"
              class="w-full sm:w-48"
              :disabled="!providerFor.offered.writable"
              :aria-label="$t('org_agents.aria.delegation', { name: providerFor.label })"
              data-agent-provider-delegation
            />
          </UFormField>
          <UFormField
            v-if="providerFor.withheld !== null && providerFor.models.length > 0"
            :label="$t('org_agents.label.withheld_models')"
            :description="providerFor.withheld.lockedBy === null ? undefined : (decidedLine(t, providerFor.withheld.locker) ?? t('org_agents.label.decided_unit'))"
            name="withheld"
          >
            <ChoiceSelect
              v-model="providerDraft.models"
              :items="modelChoices(providerFor)"
              value-key="value"
              multiple
              class="w-full"
              :placeholder="$t('org_agents.label.withheld_none')"
              :ui="{ placeholder: 'text-muted' }"
              :disabled="!providerFor.withheld.writable"
              :aria-label="$t('org_agents.aria.withheld_models', { name: providerFor.label })"
              data-agent-provider-models
            />
          </UFormField>
          <p v-if="providerFailure !== ''" role="alert" class="break-words text-sm text-error">{{ providerFailure }}</p>
        </form>
        <template #footer="{ close: shut }">
          <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy !== ''" @click="shut()" />
          <UButton type="submit" :form="providerFormId" :label="$t('common.action.save')" :loading="busy !== ''" :disabled="busy !== '' || !providerChanges.dirty.value" data-agent-provider-save />
        </template>
      </SettingsDialog>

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
import { CELL_TEXT } from "~/domain/settings-cells";

import type { Organization } from "~/domain/organization";
import type { SettingsColumn } from "~/domain/settings-columns";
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

// The models a provider's list withholds as it stands: those a link above withholds, which stand chosen whatever the
// unit says, and the unit's own.
function heldModels(one: UnitProviderView): string[] {
  const own = one.withheld?.own ?? [];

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

function delegationWord(value: string): string {
  return delegations.value.find((one) => one.value === value)?.label ?? value;
}

const providerColumns = computed<SettingsColumn<UnitProviderView>[]>(() => [
  { id: "provider", header: t("agents.label.agent_provider") },
  { id: "enabled", header: t("agents.label.column_enabled") },
  { id: "below", header: t("org_agents.label.below") },
  { id: "withheld", header: t("org_agents.label.withheld_models"), ceiling: 320 },
  { id: "actions", header: "" }
]);

// Whether the reader may change anything of a provider's row here.
function providerSettable(one: UnitProviderView): boolean {
  return one.offered?.writable === true || (one.withheld?.writable === true && one.models.length > 0);
}

// --- One provider's settings ---

const providerFormId = useId();
const providerFor = ref<UnitProviderView | null>(null);
const providerOpen = ref(false);
const providerFailure = ref("");
const providerDraft = ref<{ on: boolean; delegation: string; models: string[] }>({ on: false, delegation: "", models: [] });
const providerChanges = useOpenedWith(() => providerDraft.value, { open: providerOpen });

function openProvider(one: UnitProviderView): void {
  providerFor.value = one;
  providerDraft.value = { on: one.offered?.stands ?? false, delegation: one.offered?.delegation ?? "", models: heldModels(one) };
  providerFailure.value = "";
  providerOpen.value = true;
}

// The unit's own list as the form leaves it: what the head chose that no link above withholds, and what the unit's
// own list named of the models a link above withholds as well, which the head could not take out here.
function withheldOf(one: UnitProviderView, picked: string[]): string[] {
  const own = one.withheld?.own ?? [];
  const above = new Set(one.models.filter((model) => model.above !== null).map((model) => model.id));

  return one.models.map((model) => model.id).filter((id) => (above.has(id) ? own.includes(id) : picked.includes(id)));
}

// What the form changed, written one part after another — the switch, what the links below may do, the withheld
// models — stopping at a refusal, which stays in the form; the view is read again after.
async function saveProvider(): Promise<void> {
  const one = providerFor.value;

  if (one === null) return;

  const at = `/api/organization/units/${unit.value}/supply/providers/${one.provider}`;
  const draft = providerDraft.value;
  const own = one.withheld?.own ?? [];
  const withheld = withheldOf(one, draft.models);
  const writes: Record<string, unknown>[] = [];

  if (one.offered !== null && draft.on !== one.offered.stands) writes.push({ closed: !draft.on });
  if (one.offered !== null && one.offered.delegation !== null && draft.delegation !== one.offered.delegation) writes.push({ delegation: draft.delegation as ChainDelegation });
  if (one.withheld !== null && (withheld.length !== own.length || !withheld.every((id) => own.includes(id)))) writes.push({ withheld });

  busy.value = `provider:${one.provider}`;
  providerFailure.value = "";

  try {
    for (const body of writes) await $fetch(at, { method: "PUT", body });
    await providerChanges.take();
    providerOpen.value = false;
  } catch (error) {
    providerFailure.value = failureText(error, t("org_agents.error.forbidden"));
  } finally {
    busy.value = "";
  }

  await read();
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
  providerOpen.value = false;
  void read();
});
onMounted(() => void read());
</script>
