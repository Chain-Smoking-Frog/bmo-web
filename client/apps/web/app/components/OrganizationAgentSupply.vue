<template>
  <!-- A unit's organisation supply rules (docs/web.md, 「System and organisation」, the policies page): the unit chosen in the tree,
       the company where none is — whether the platform offers it to the company, whether it and a person's own local
       AI stand open under the unit, closed here or following above with what the links below may do, whether its people
       may run on their own AI accounts beside the shared ones, and which providers and models its people may use. The
       unit's own keys stand on the credentials page (OrganizationUnitSupplyKeys). -->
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

      <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error" data-agent-supply-failure>{{ failure }}</p>
    </template>

  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { decidedLine } from "~/domain/chain-decided";
import { UNIT_KEY } from "~/domain/organization";
import { CELL_TEXT } from "~/domain/settings-cells";

import type { Organization } from "~/domain/organization";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { ChainDelegation, SourceKind, UnitFlagView, UnitProviderView, UnitSourceView, UnitSupplyView } from "#shared/organisation-supply";

interface Props {
  // The organisation chosen; the unit read is the one the tree chooses under it, the company itself where none is.
  company: Organization;
}

const props = defineProps<Props>();

const { t } = useI18n();
const route = useRoute();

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

watch(unit, () => {
  providerOpen.value = false;
  void read();
});
onMounted(() => void read());
</script>
