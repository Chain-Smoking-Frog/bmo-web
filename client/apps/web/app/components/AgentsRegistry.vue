<template>
  <!-- The registered models (docs/web.md, 「Agent management screen」, the registered models tab; the agency's
       docs/api.md, 「providers, models and model files」): one row each, its name, the model behind it, its state — a mark
       and a word saying whether its engine answers — the addresses the custom providers listing it lay on it, each with
       the most requests it is sent at once, what names it and its card service. The row's settings button opens its
       dialog, where it is changed; its more-menu removes it. -->
  <section class="flex min-h-0 min-w-0 flex-1 flex-col" :aria-label="$t('agents.label.tab_models')">
    <DataTableSkeleton v-if="models === undefined && !error" layout="fill" :headers="tableHeaders(columns)" :rows="3" :label="$t('agents.status.registry_loading')" />
    <ReadFailure
      v-else-if="error && models === undefined"
      class="mx-4 my-4 w-auto"
      :failure="readFailure"
      :message="$t('agents.error.registry_read_failed')"
      :reading="status === 'pending'"
      @retry="refresh()"
    />
    <EmptyState v-else-if="models !== undefined && rows.length === 0" class="px-4 py-3" :text="$t('agents.status.no_registrations')" />

    <SettingsTable v-if="models !== undefined && rows.length > 0" layout="fill" :data="rows" fit :columns="columns" :row-key="(row: RegistryRow) => row.name">
      <template #name-cell="{ row }">
        <span :id="settingsAnchor(`registry-${row.original.name}`)" :class="CELL_TEXT" class="ps-4" :data-registration="row.original.name">
          <!-- Its label, its name where it keeps none, with the name beside a label in muted type, on one line. -->
          <span class="flex min-w-0 items-baseline gap-2">
            <SearchText class="truncate text-sm font-medium text-highlighted" :text="row.original.shown" :query="props.query" />
            <SearchText v-if="row.original.shown !== row.original.name" class="shrink-0 font-mono text-sm text-muted" :text="row.original.name" :query="props.query" data-registration-key />
          </span>
        </span>
      </template>

      <template #model-cell="{ row }">
        <span :class="CELL_TEXT">
          <SearchText class="whitespace-nowrap font-mono text-sm text-toned" :text="row.original.model.model" :query="props.query" />
        </span>
      </template>

      <template #health-cell="{ row }">
        <span :class="CELL_TEXT" class="text-sm" data-registration-health>
          <span v-if="row.original.health === null" class="text-muted">{{ $t("common.label.not_applicable") }}</span>
          <span v-else class="flex min-w-0 items-center gap-1 whitespace-nowrap text-toned">
            <UIcon :name="row.original.health.icon" class="size-4 shrink-0" :class="row.original.health.tone" aria-hidden="true" />
            {{ row.original.health.text }}
          </span>
        </span>
      </template>

      <template #addresses-cell="{ row }">
        <span :class="CELL_TEXT" class="w-full text-sm" data-registration-addresses>
          <span v-if="row.original.addresses.length === 0" class="text-muted">{{ $t("common.label.none") }}</span>
          <span v-else class="truncate text-toned">
            <template v-for="(one, at) in row.original.addresses" :key="one.node">
              <!-- The spaces stand as text of their own, since the template's compiler drops one opening a tag. -->
              <span v-if="at > 0" class="text-muted">{{ " · " }}</span>
              <span class="font-mono">{{ one.node }}</span>{{ " " }}<span class="text-muted">{{ mostRunsText($t, one.mostRuns) }}</span>
            </template>
          </span>
        </span>
      </template>

      <template #usedBy-cell="{ row }">
        <span :class="CELL_TEXT" class="w-full text-sm">
          <span v-if="row.original.usedBy.length === 0" class="text-muted">{{ $t("common.label.none") }}</span>
          <span v-else class="truncate text-toned">
            <template v-for="(one, at) in row.original.usedBy" :key="one">
              <span v-if="at > 0" class="text-muted">{{ " · " }}</span>
              <SearchText :text="one" :query="props.query" />
            </template>
          </span>
        </span>
      </template>

      <template #cardService-cell="{ row }">
        <span :class="CELL_TEXT" class="text-sm">
          <span class="whitespace-nowrap font-mono" :class="row.original.model.cardService ? 'text-toned' : 'text-muted'">{{ row.original.model.cardService ?? $t("common.label.none") }}</span>
        </span>
      </template>

      <template v-if="!props.readonly" #actions-cell="{ row }">
        <span class="flex h-full min-h-12 items-center justify-end gap-1 pe-2">
          <IconButton size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: row.original.shown })" data-row-settings @click="openEdit(row.original.model)" />
          <UDropdownMenu :items="menuOf(row.original)" :content="{ align: 'end' }">
            <UTooltip :text="$t('common.aria.menu_of', { name: row.original.shown })">
              <UButton color="neutral" variant="ghost" size="sm" icon="i-material-symbols-more-vert" :aria-label="$t('common.aria.menu_of', { name: row.original.shown })" />
            </UTooltip>
          </UDropdownMenu>
        </span>
      </template>
    </SettingsTable>

    <p v-if="removeFailed !== ''" role="alert" class="px-4 py-2 break-words text-sm text-error">{{ removeFailed }}</p>

    <SettingsDialog v-model:open="editing" :title="adding ? $t('agents.title.registry_add') : shownName({ name: opened.name, label: opened.label })" :description="adding || opened.label === '' ? undefined : opened.name" :dirty="changes">
      <form id="registry-form" class="flex flex-col gap-4" @submit.prevent="save">
        <UFormField :label="$t('common.label.name')" name="name" :error="errorAt('name')">
          <UInput v-model="form.name" class="w-full font-mono" :disabled="!adding" :placeholder="$t('agents.placeholder.registry_name')" :aria-label="$t('common.label.name')" />
        </UFormField>

        <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.display_name')" name="label" :error="errorAt('label')">
          <UInput v-model="form.label" class="w-full" :placeholder="form.name.trim() === '' ? undefined : form.name.trim()" :aria-label="$t('agents.label.display_name')" data-registration-label />
        </UFormField>

        <UFormField :label="$t('common.label.model')" name="model" :error="errorAt('model')">
          <UInput v-model="form.model" class="w-full font-mono" :aria-label="$t('common.label.model')" />
        </UFormField>

        <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.card_service')" :help="$t('agents.label.card_service_help')" name="cardService" :error="errorAt('cardService')">
          <UInput v-model="form.cardService" class="w-full font-mono" :aria-label="$t('agents.label.card_service')" />
        </UFormField>

        <UFormField name="roleFiles" :error="errorAt('roleFiles')">
          <SettingsRow class="py-0!" :label="$t('agents.label.role_files')" :description="$t('agents.label.role_files_help')">
            <USwitch :aria-label="$t('agents.label.role_files')" v-model="form.roleFiles" :disabled="form.cardService.trim() === ''" />
          </SettingsRow>
        </UFormField>

        <p v-if="errorAt('form') !== undefined" role="alert" class="break-words text-sm text-error">{{ errorAt("form") }}</p>
      </form>

      <template #footer="{ close }">
        <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
        <UButton type="submit" form="registry-form" :label="adding ? $t('common.action.add') : $t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value" />
      </template>
    </SettingsDialog>
  </section>
</template>

<script setup lang="ts">
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { tableHeaders } from "bmo-ui/app/domain/column-widths";
import { failureText } from "bmo-ui/app/domain/errors";

import { settingsAnchor } from "~/domain/agent-settings";
import { useAgentScope } from "~/domain/agent-scope";
import { shownName } from "~/domain/axes";
import { useConfirm } from "~/domain/confirm";
import { useReadFailure } from "~/domain/events";
import { emptyModelForm, healthMark, healthText, modelChange, modelCreate, modelForm, modelRefusalPlace, registrationName, usedByText } from "~/domain/registry";
import { CELL_TEXT } from "~/domain/settings-cells";
import { isAdministrator } from "~/domain/access";
import { laidAddresses, mostRunsText } from "~/domain/provider-forms";

import type { ModelPage, ModelView } from "#shared/agency";
import type { ProviderAddressView, ProviderFormView } from "#shared/axes";
import type { DropdownMenuItem } from "@nuxt/ui";
import type { ModelForm } from "~/domain/registry";
import type { SettingsColumn } from "~/domain/settings-columns";

// `company` is the node the organisation screen passes to a tab of a company or a unit; the address is what
// decides the scope, so the prop stands only to take it out of the way.
const props = withDefaults(defineProps<{ query?: string; readonly?: boolean; company?: unknown }>(), { query: "", readonly: false });
const { t } = useI18n();
const askFirst = useConfirm();

// The page's search reads the same answer under the same key.
// The node chosen on the organisation screen scopes these rows by the agency's owner parameters, and the answer is
// held per node, so a node's list never shows what another node read (the agency's `docs/api.md`,
// 「Who a caller acts for」; docs/web.md, 「Agent management screen」, the agent tabs).
const scope = useAgentScope();
const { data: models, error, refresh, status } = useFetch<ModelPage>("/api/models", {
  key: computed(() => `models:${scope.value?.key ?? "all"}`),
  query: computed(() => scope.value?.params ?? {}),
  lazy: true,
  server: false
});
const readFailure = useReadFailure({ failed: () => !!error.value && models.value === undefined, reading: () => status.value === "pending", reread: () => void refresh() });

// The addresses custom providers lay on the registrations they list, read in the providers' one form, which is the
// administrator's alone; the agency's model list answers no address of a registration's own (docs/boundary.md, 「Gaps
// the console meets」).
const { session } = useUserSession();
const { data: providerForms } = useFetch<ProviderFormView[]>("/api/provider-forms", { key: "agency-provider-forms", lazy: true, server: false, immediate: isAdministrator(session.value) });

interface RegistryRow {
  model: ModelView;
  addresses: ProviderAddressView[];
  name: string;
  // Its label where the agency answers one, its name otherwise.
  shown: string;
  usedBy: string[];
  health: { icon: string; tone: string; text: string } | null;
}

const columns = computed<SettingsColumn<RegistryRow>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 240 },
  { id: "model", header: t("common.label.model"), ceiling: 240, fold: 4 },
  { id: "health", header: t("agents.label.registry_state") },
  { id: "addresses", header: t("agents.label.provider_addresses"), ceiling: 288, fold: 2 },
  { id: "usedBy", header: t("agents.label.used_by"), ceiling: 288, fold: 3 },
  { id: "cardService", header: t("agents.label.card_service"), fold: 1 },
  ...(props.readonly ? [] : [{ id: "actions", header: "" }])
]);

const rows = computed<RegistryRow[]>(() => (models.value?.items ?? []).map((one) => {
  const mark = healthMark(one.healthy);

  const name = registrationName(one.key);

  return {
    model: one,
    addresses: laidAddresses(providerForms.value ?? [], name),
    name,
    shown: shownName({ name, label: one.label }),
    usedBy: (one.usedBy ?? []).map((used) => usedByText(t, used)),
    health: mark === null ? null : { ...mark, text: healthText(t, one.healthy, one.lastAnsweredAt ?? null) }
  };
}));

const busy = ref(false);
const editing = ref(false);
const adding = ref(false);
const form = ref<ModelForm>(emptyModelForm());
// The box as the registration stood when it opened, which a change's label is read against.
const opened = ref<ModelForm>(emptyModelForm());
// The box as it opened; its Save button is on only while it differs (docs/web.md, 「Forms」).
const changes = useOpenedWith(() => form.value, { open: editing });
// The registration an edit changes, whose name is fixed once made.
const editedName = ref("");
// The refusal the bot gave the last save, and where in the box it stands.
const removeFailed = ref("");
const refusal = ref<{ place: string; text: string } | null>(null);

function errorAt(place: string): string | undefined {
  return refusal.value?.place === place ? refusal.value.text : undefined;
}

// A registration anything names is not removed, which its menu item says by naming what does.
function menuOf(row: RegistryRow): DropdownMenuItem[] {
  const named = row.usedBy.length > 0;

  return [
    {
      label: t("common.action.delete"),
      icon: "i-material-symbols-delete-outline",
      color: "error" as const,
      disabled: named,
      ...(named ? { description: t("agents.status.registration_in_use", { names: row.usedBy.join(", ") }) } : {}),
      onSelect: () => void remove(row.model)
    }
  ];
}

function openAdd(): void {
  adding.value = true;
  editedName.value = "";
  form.value = emptyModelForm();
  opened.value = emptyModelForm();
  refusal.value = null;
  editing.value = true;
}

function openEdit(model: ModelView): void {
  adding.value = false;
  editedName.value = registrationName(model.key);
  form.value = modelForm(model);
  opened.value = modelForm(model);
  refusal.value = null;
  editing.value = true;
}

function refusalOf(error: unknown): { field: string | null; text: string } {
  const data = (error as { data?: { data?: { field?: unknown } } } | null)?.data?.data;

  return { field: typeof data?.field === "string" ? data.field : null, text: failureText(error, t("common.error.save_failed")) };
}

async function save(): Promise<void> {
  busy.value = true;
  refusal.value = null;

  try {
    if (adding.value) {
      await $fetch<ModelView>("/api/models", {
        method: "POST",
        body: { ...modelCreate(form.value), ...(scope.value?.ownerUnit === undefined ? {} : { unit: scope.value.ownerUnit }) }
      });
    } else {
      await $fetch<ModelView>(`/api/models/${encodeURIComponent(editedName.value)}`, { method: "PATCH", body: modelChange(form.value, opened.value) });
    }

    // What was saved is the box's saved value from here on, so nothing while the list is read again asks to throw it
    // away (docs/web.md, 「Forms」).
    await changes.take();
    await refresh();
    editing.value = false;
  } catch (error) {
    const { field, text } = refusalOf(error);

    refusal.value = { place: modelRefusalPlace(field), text };
  } finally {
    busy.value = false;
  }
}

// A removal is asked first in a dialog; what the agency refuses it for stands under the table.
async function remove(model: ModelView): Promise<void> {
  const name = registrationName(model.key);
  const taken = await askFirst({
    title: t("agents.message.registry_delete_confirm"),
    item: shownName({ name, label: model.label }),
    confirm: t("common.action.delete")
  });

  if (!taken) return;

  removeFailed.value = "";

  try {
    await $fetch(`/api/models/${encodeURIComponent(name)}`, { method: "DELETE" });
    await refresh();
  } catch (error) {
    removeFailed.value = failureText(error, t("common.error.save_failed"));
  }
}

// The tab row's add names this section's add by its word and opens it.
defineExpose({ addLabel: computed(() => t("agents.title.registry_add")), openAdd, refresh });
</script>
