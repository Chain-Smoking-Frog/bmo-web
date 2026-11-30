<template>
  <!-- The supervisors a person under the node is given as they sign up (docs/web.md, 「System and organisation」, the
       agents tab): one settings table, a row a supervisor, each value a cell — its picture and name, its call names,
       whether it keeps its persona and what the units below may do with that — the name and call names changed in
       one form, the picture in its own dialog. A node that sets none of a row's values shows it as it stands above. -->
  <section class="flex min-w-0 flex-col" :aria-label="$t('bmo_profile.title.signup_supervisors')" data-signup-supervisors>
    <div class="flex h-12 shrink-0 items-center justify-between gap-2 px-4">
      <h2 class="text-sm font-medium text-highlighted">{{ $t("bmo_profile.title.signup_supervisors") }}</h2>
      <!-- A table that stands empty takes its supervisor back: a person here is given one as they sign up again. -->
      <UButton
        v-if="props.given !== null && !given"
        size="sm"
        color="neutral"
        variant="ghost"
        icon="i-material-symbols-add"
        :label="$t('bmo_profile.action.signup_supervisor_add')"
        :disabled="props.busy || !props.given.writable"
        data-signup-supervisor-add
        @click="emit('given', true)"
      />
    </div>

    <!-- A default that could not be read is said above the row, which still stands with what it holds: the persona's
         choice is the node's own whatever the default's read answered. -->
    <p v-if="props.failure !== ''" role="alert" class="px-4 py-2 text-sm text-error">{{ props.failure }}</p>
    <DataTableSkeleton v-if="props.failure === '' && props.editable && props.defaults === null" :headers="tableHeaders(columns)" :rows="1" :label="$t('bmo_profile.status.loading')" />

    <p v-else-if="!given" class="px-4 py-3 text-sm text-muted" data-signup-supervisors-empty>{{ $t("bmo_profile.status.signup_supervisors_none") }}</p>

    <SettingsTable v-else :data="rows" :columns="columns" :row-key="() => 'default'" data-signup-supervisors-table>
      <template #supervisor-cell>
        <button
          type="button"
          :class="CELL_BUTTON"
          class="ps-4"
          :disabled="!props.editable"
          :aria-label="$t('bmo_profile.aria.signup_supervisor_edit')"
          data-signup-supervisor-name
          @click="emit('edit')"
        >
          <span class="flex min-w-0 items-center gap-2">
            <UAvatar v-bind="props.picture?.avatar ?? { alt: shownName }" size="sm" class="shrink-0" />
            <span class="truncate text-sm font-medium" :class="props.defaults === null ? 'text-muted' : 'text-highlighted'">{{ shownName }}</span>
          </span>
        </button>
      </template>

      <template #call-names-cell>
        <span :class="CELL_TEXT">
          <span class="truncate text-sm" :class="callNames === '' ? 'text-muted' : 'text-default'" data-signup-supervisor-call-names>{{ callNames === "" ? "—" : callNames }}</span>
        </span>
      </template>

      <template #persona-cell>
        <span :class="CELL_TEXT" class="flex-col items-start justify-center gap-0.5 py-1">
          <ChoiceSelect
            v-if="props.persona !== null"
            :model-value="props.persona.own ?? 'inherit'"
            :items="props.personaItems"
            value-key="value"
            size="sm"
            class="w-36"
            :loading="props.busy"
            :disabled="props.busy || !props.persona.writable"
            :aria-label="$t('org_agents.title.persona')"
            data-org-persona-choice
            @update:model-value="(value: unknown) => emit('persona', value)"
          />
          <span v-else class="text-sm text-muted">—</span>
          <span v-if="props.personaLine !== ''" class="text-xs text-muted">{{ props.personaLine }}</span>
        </span>
      </template>

      <template #below-cell>
        <span :class="CELL_TEXT">
          <ChoiceSelect
            v-if="props.persona !== null"
            :model-value="props.persona.delegation"
            :items="props.delegationItems"
            value-key="value"
            size="sm"
            class="w-36"
            :disabled="props.busy || !props.persona.writable"
            :aria-label="$t('org_agents.aria.delegation', { name: $t('org_agents.title.persona') })"
            data-org-delegation="persona"
            @update:model-value="(value: unknown) => emit('personaBelow', value)"
          />
          <span v-else class="text-sm text-muted">—</span>
        </span>
      </template>

      <template #actions-cell>
        <span :class="CELL_TEXT" class="flex-row items-center justify-end pe-2">
          <UButton
            v-if="props.picture !== null"
            size="sm"
            color="neutral"
            variant="ghost"
            icon="i-material-symbols-image-outline"
            :label="$t('bmo_profile.label.picture')"
            data-signup-supervisor-picture
            @click="picturing = true"
          />
          <!-- The row taken out: a person here is given no supervisor as they sign up, the table standing empty. -->
          <IconButton
            v-if="props.given !== null"
            size="sm"
            color="error"
            icon="i-material-symbols-delete-outline"
            :label="$t('bmo_profile.action.signup_supervisor_remove')"
            :disabled="props.busy || !props.given.writable"
            data-signup-supervisor-remove
            @click="emit('given', false)"
          />
        </span>
      </template>
    </SettingsTable>

    <SettingsDialog v-if="props.picture !== null" v-model:open="picturing" :title="$t('bmo_profile.label.picture')" :description="shownName">
      <PictureSetting :key="props.picture.subject" :kind="props.picture.kind" :subject="props.picture.subject" :avatar="props.picture.avatar" />
    </SettingsDialog>
  </section>
</template>

<script setup lang="ts">
import { tableHeaders } from "bmo-ui/app/domain/column-widths";

import { nameShown } from "~/domain/bmo-profile";
import { CELL_BUTTON, CELL_TEXT } from "~/domain/settings-cells";

import type { AvatarProps } from "@nuxt/ui";
import type { CompanyBmoView } from "#shared/bmo-profile";
import type { PersonaChoice, UnitChainSetting } from "#shared/organisation-agents";
import type { SettingsColumn } from "~/domain/settings-columns";

interface Props {
  // The node's own default for the supervisor, null where the node sets none of it or it is still being read.
  defaults: CompanyBmoView | null;
  failure: string;
  // Whether the reader changes the name, the call names and the picture here.
  editable: boolean;
  // The picture's subject where the node keeps one of its own, with what it shows now.
  picture: { kind: "company-bmo"; subject: string; avatar: AvatarProps } | null;
  persona: UnitChainSetting<PersonaChoice> | null;
  personaItems: { value: string; label: string }[];
  delegationItems: { value: string; label: string }[];
  personaLine: string;
  busy: boolean;
  // Whether a person here is given the supervisor as they sign up; none where the reader reads no such setting.
  given?: UnitChainSetting<boolean> | null;
}

const props = withDefaults(defineProps<Props>(), { given: null });
const emit = defineEmits<{ edit: []; persona: [value: unknown]; personaBelow: [value: unknown]; given: [value: boolean] }>();
const { t } = useI18n();

const picturing = ref(false);
// Whether the table holds its row: given where nothing says otherwise.
const given = computed(() => props.given?.stands ?? true);
const shownName = computed(() => (props.defaults === null ? t("bmo_profile.label.from_above") : nameShown(t, props.defaults.name)));
const callNames = computed(() => (props.defaults?.callNames ?? []).join(", "));
const rows = computed(() => [{ key: "default" }]);

const columns = computed<SettingsColumn<{ key: string }>[]>(() => [
  { id: "supervisor", header: t("agents.label.column_supervisor") },
  { id: "call-names", header: t("bmo_profile.label.call_names") },
  { id: "persona", header: t("org_agents.title.persona") },
  { id: "below", header: t("org_agents.label.below") },
  { id: "actions", header: "" }
]);
</script>
