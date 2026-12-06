<template>
  <!-- The supervisors a person under the node is given as they sign up (docs/web.md, 「System and organisation」, the
       agents tab): one settings table, a row a supervisor, each value a cell that shows it — its picture and name, its
       call names, whether it keeps its persona and what the units below may do with that. The row's settings button
       opens one form of them, saved at its foot, the picture set in place in it. A node that sets none of a row's
       values shows it as it stands above. -->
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
        <span :class="CELL_TEXT" class="ps-4" data-signup-supervisor-name>
          <span class="flex min-w-0 items-center gap-2">
            <UAvatar v-bind="props.picture?.avatar ?? { alt: shownName }" size="sm" class="shrink-0" />
            <span class="truncate text-sm font-medium" :class="props.defaults === null ? 'text-muted' : 'text-highlighted'">{{ shownName }}</span>
          </span>
        </span>
      </template>

      <template #call-names-cell>
        <span :class="CELL_TEXT">
          <span class="truncate text-sm" :class="callNames === '' ? 'text-muted' : 'text-default'" data-signup-supervisor-call-names>{{ callNames === "" ? "—" : callNames }}</span>
        </span>
      </template>

      <template #persona-cell>
        <span :class="CELL_TEXT" class="flex-col items-start justify-center gap-0.5 py-1">
          <span v-if="props.persona !== null" class="truncate text-sm text-highlighted" data-org-persona-choice>{{ wordOf(props.personaItems, props.persona.own ?? "inherit") }}</span>
          <span v-else class="text-sm text-muted">—</span>
          <span v-if="props.personaLine !== ''" class="text-xs text-muted">{{ props.personaLine }}</span>
        </span>
      </template>

      <template #below-cell>
        <span :class="CELL_TEXT">
          <span v-if="props.persona !== null" class="truncate text-sm text-highlighted" data-org-delegation="persona">{{ wordOf(props.delegationItems, props.persona.delegation) }}</span>
          <span v-else class="text-sm text-muted">—</span>
        </span>
      </template>

      <!-- The row's settings button, then the row taken out. -->
      <template #actions-cell>
        <span :class="CELL_TEXT" class="flex-row items-center justify-end gap-1 pe-2">
          <IconButton v-if="settable" size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: shownName })" :disabled="props.busy" data-row-settings @click="openSettings()" />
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

    <!-- The row's settings in one form: the name and the call names where the node keeps its own, the persona's choice and
         what the units below may do with it, saved at the foot; the picture is set in place. -->
    <SettingsDialog v-model:open="settingsOpen" :title="shownName" :description="props.whose" :dirty="changes" data-signup-supervisor-settings>
      <form :id="formId" class="flex flex-col gap-4" @submit.prevent="void save()">
        <template v-if="profileSettable">
          <UFormField :label="$t('bmo_profile.label.name')" name="name">
            <UInput v-model="draft.name" class="w-full" :placeholder="nameShown(t, null)" :maxlength="PROFILE_LIMITS.name" autocomplete="off" data-bmo-name />
          </UFormField>
          <UFormField :label="$t('bmo_profile.label.call_names')" name="callNames">
            <CallNamesField v-model="draft.callNames" />
          </UFormField>
        </template>
        <div v-if="props.picture !== null" class="flex flex-col gap-1" data-signup-supervisor-picture>
          <span class="text-sm font-medium text-highlighted">{{ $t("bmo_profile.label.picture") }}</span>
          <PictureSetting :key="props.picture.subject" :kind="props.picture.kind" :subject="props.picture.subject" :avatar="props.picture.avatar" />
        </div>
        <div v-if="personaSettable" class="grid gap-4 sm:grid-cols-2">
          <UFormField :label="$t('org_agents.title.persona')" name="persona" :description="props.personaLine === '' ? undefined : props.personaLine">
            <ChoiceSelect v-model="draft.persona" :items="props.personaItems" value-key="value" class="w-full" :aria-label="$t('org_agents.title.persona')" data-org-persona-field />
          </UFormField>
          <UFormField :label="$t('org_agents.label.below')" name="below">
            <ChoiceSelect v-model="draft.below" :items="props.delegationItems" value-key="value" class="w-full" :aria-label="$t('org_agents.aria.delegation', { name: $t('org_agents.title.persona') })" data-org-delegation-field />
          </UFormField>
        </div>
        <p v-if="failure !== ''" role="alert" class="break-words text-sm text-error">{{ failure }}</p>
      </form>
      <template #footer="{ close }">
        <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="saving" @click="close()" />
        <UButton type="submit" :form="formId" :label="$t('common.action.save')" :loading="saving" :disabled="saving || !changes.dirty.value" data-signup-supervisor-save />
      </template>
    </SettingsDialog>
  </section>
</template>

<script setup lang="ts">
import { tableHeaders } from "bmo-ui/app/domain/column-widths";
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { nameShown } from "~/domain/bmo-profile";
import { CELL_TEXT } from "~/domain/settings-cells";
import { PROFILE_LIMITS } from "#shared/bmo-profile";

import type { AvatarProps } from "@nuxt/ui";
import type { CompanyBmoView, OwnBmoParts } from "#shared/bmo-profile";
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
  // The name and the call names written where the reader changes them, throwing the console route's refusal.
  saveProfile?: ((parts: OwnBmoParts) => Promise<void>) | null;
  // Whose default the row is — the platform's or the company's — said under the settings form's title.
  whose?: string;
}

const props = withDefaults(defineProps<Props>(), { given: null, saveProfile: null, whose: undefined });
const emit = defineEmits<{ persona: [value: unknown]; personaBelow: [value: unknown]; given: [value: boolean] }>();
const { t } = useI18n();
const formId = useId();
// Whether the table holds its row: given where nothing says otherwise.
const given = computed(() => props.given?.stands ?? true);
const shownName = computed(() => (props.defaults === null ? t("bmo_profile.label.from_above") : nameShown(t, props.defaults.name)));
const callNames = computed(() => (props.defaults?.callNames ?? []).join(", "));
const rows = computed(() => [{ key: "default" }]);

// A choice by the words its list gives it.
function wordOf(items: { value: string; label: string }[], value: string): string {
  return items.find((one) => one.value === value)?.label ?? value;
}

// What the row's settings form may change: the name and the call names where the node keeps its own, the picture, and
// the persona's choice where the reader may write it.
const profileSettable = computed(() => props.editable && props.defaults !== null && props.saveProfile !== null);
const personaSettable = computed(() => props.persona !== null && props.persona.writable);
const settable = computed(() => profileSettable.value || personaSettable.value || props.picture !== null);

const settingsOpen = ref(false);
const saving = ref(false);
const failure = ref("");
const draft = ref<{ name: string; callNames: string[]; persona: string; below: string }>({ name: "", callNames: [], persona: "inherit", below: "" });
const changes = useOpenedWith(() => draft.value, { open: settingsOpen });

function heldDraft(): { name: string; callNames: string[]; persona: string; below: string } {
  return {
    name: props.defaults?.name ?? "",
    callNames: [...(props.defaults?.callNames ?? [])],
    persona: props.persona?.own ?? "inherit",
    below: props.persona?.delegation ?? ""
  };
}

function openSettings(): void {
  draft.value = heldDraft();
  failure.value = "";
  settingsOpen.value = true;
}

// What changed, written: the name and the call names first, whose refusal stays in the form, then the persona's
// choice and what the units below may do with it, which the screen above saves and says a refusal of.
async function save(): Promise<void> {
  const held = heldDraft();

  saving.value = true;
  failure.value = "";

  try {
    const name = draft.value.name.trim();

    if (profileSettable.value && (name !== held.name.trim() || draft.value.callNames.join("\n") !== held.callNames.join("\n"))) {
      await props.saveProfile!({ name: name === "" ? null : name, callNames: draft.value.callNames });
    }
    if (personaSettable.value && draft.value.persona !== held.persona) emit("persona", draft.value.persona);
    if (personaSettable.value && draft.value.below !== held.below) emit("personaBelow", draft.value.below);

    await changes.take();
    settingsOpen.value = false;
  } catch (error) {
    failure.value = failureText(error, t("bmo_profile.error.failed"));
  } finally {
    saving.value = false;
  }
}

const columns = computed<SettingsColumn<{ key: string }>[]>(() => [
  { id: "supervisor", header: t("agents.label.column_supervisor") },
  { id: "call-names", header: t("bmo_profile.label.call_names") },
  { id: "persona", header: t("org_agents.title.persona") },
  { id: "below", header: t("org_agents.label.below") },
  { id: "actions", header: "" }
]);
</script>
