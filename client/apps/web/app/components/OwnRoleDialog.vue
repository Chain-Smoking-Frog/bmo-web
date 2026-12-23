<template>
  <!-- A role of the reader's own, added or changed, or what they write over a supplied one (docs/web.md, 「Settings」,
       the own-roles section). A supplied role's field shows the value above until the reader takes it as their own. -->
  <SettingsDialog v-model:open="open" wide :title="role?.label ?? $t('own_roles.title.add')" :dirty="changes">
    <form :id="formId" class="flex flex-col gap-4" @submit.prevent="void save()">
      <p v-if="closedLine !== null" class="text-sm text-muted" data-own-role-closed>{{ closedLine }}</p>

      <DialogTabs v-model="tab" :tabs="tabs" :refused="refused" :aria-label="$t('common.aria.dialog_tabs')">
        <template v-for="group in FIELD_TABS" :key="group.value" #[group.value]>
          <div class="flex min-w-0 flex-col gap-4" :data-dialog-tab="group.value">
            <template v-if="group.value === 'basic' && supplied === null">
              <UFormField required v-if="role === null" :label="$t('common.label.name')" name="name" :description="$t('own_roles.label.name_shape', { most: view.nameMost })" :error="errorAt('name')">
                <UInput v-model="form.name" class="w-full font-mono sm:w-64" :maxlength="view.nameMost" :disabled="busy" :aria-label="$t('common.label.name')" data-own-role-name />
              </UFormField>

              <UFormField required :label="$t('agents.label.run_line')" name="line" :error="errorAt('line')">
                <ChoiceSelect v-model="form.line" :items="lineItems" value-key="value" class="w-full sm:w-64" :disabled="closed" :aria-label="$t('agents.label.run_line')" />
              </UFormField>

              <UFormField name="followsAsker" :error="errorAt('followsAsker')">
                <SettingsRow class="py-0!" :label="$t('agents.label.agent_follows')">
                  <USwitch :aria-label="$t('agents.label.agent_follows')" v-model="form.followsAsker" :disabled="closed" />
                </SettingsRow>
              </UFormField>
            </template>

            <UFormField v-for="field in group.fields" :key="field" :label="$t(LAID_FIELD_WORDS[field])" :name="field" :error="errorAt(field)" :data-own-role-field="field">
              <div class="flex flex-col gap-2">
                <SettingsRow v-if="supplied !== null" class="py-0!" :label="$t('own_roles.label.written')">
                  <USwitch :aria-label="$t('own_roles.label.written')" v-model="form.over[field]" :disabled="closed || held(field)" data-own-role-written />
                </SettingsRow>
                <p v-if="held(field)" class="text-sm text-muted">{{ $t("own_roles.label.fixed") }}</p>

                <UInput v-if="field === 'description'" :model-value="shown.description" class="w-full" :disabled="locks(field)" :aria-label="$t(LAID_FIELD_WORDS[field])" @update:model-value="(text: string | number) => (form.description = String(text))" />
                <GrowingTextarea v-else-if="field === 'prompt'" :model-value="shown.prompt" :rows="6" class="font-mono" :ui="{ base: 'text-sm' }" :disabled="locks(field)" :aria-label="$t(LAID_FIELD_WORDS[field])" @update:model-value="(text: string | undefined) => (form.prompt = text ?? '')" />
                <PickList v-else-if="field === 'bundles'" :model-value="shown.bundles" :items="bundleChoices" :label="$t(LAID_FIELD_WORDS[field])" :disabled="locks(field)" @update:model-value="(chosen) => (form.bundles = chosen)" />
                <template v-else>
                  <SettingsRow v-if="supplied === null" class="py-0!" :label="$t('agents.label.role_skills_own')" :description="$t('agents.label.role_skills_hint')">
                    <USwitch :aria-label="$t('agents.label.role_skills_own')" :model-value="form.skills !== null" :disabled="closed" @update:model-value="(on: boolean) => (form.skills = on ? [] : null)" />
                  </SettingsRow>
                  <p v-if="supplied !== null && shown.skills === null" class="text-sm text-muted">{{ $t("agents.message.role_skills_default") }}</p>
                  <PickList :model-value="shown.skills ?? []" :items="skillItems" :label="$t(LAID_FIELD_WORDS[field])" :disabled="locks(field) || shown.skills === null" @update:model-value="(chosen) => (form.skills = chosen)" />
                </template>
              </div>
            </UFormField>
          </div>
        </template>
      </DialogTabs>

      <p v-if="errorAt('form') !== undefined" role="alert" class="break-words text-sm text-error">{{ errorAt("form") }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton type="submit" :form="formId" :label="role === null ? $t('common.action.add') : $t('common.action.save')" :loading="busy" :disabled="closed || !changes.dirty.value || !complete" data-own-role-save />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { refusalOf } from "~/domain/axes";
import { sameValue } from "~/domain/form-values";
import { LAID_FIELDS, LAID_FIELD_WORDS } from "#shared/own-roles";

import type { DeclarationGroup } from "#shared/organisation-supply";
import type { LaidField, MadeRoleView, OwnRoleChange, OwnRolesView, SuppliedRoleView } from "#shared/own-roles";

// `role` is one of the reader's own or a supplied one; none adds a role. `closedLine` says why nothing may be changed.
const props = defineProps<{ view: OwnRolesView; role: SuppliedRoleView | MadeRoleView | null; closedLine: string | null }>();
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ saved: [] }>();

const { t } = useI18n();
const formId = useId();

const supplied = computed<SuppliedRoleView | null>(() => (props.role !== null && "layer" in props.role ? props.role : null));
const made = computed<MadeRoleView | null>(() => (props.role !== null && !("layer" in props.role) ? props.role : null));

interface RoleForm {
  name: string;
  line: string;
  followsAsker: boolean;
  description: string;
  prompt: string;
  bundles: string[];
  skills: string[] | null;
  // Which fields of a supplied role the reader writes themselves.
  over: Record<LaidField, boolean>;
}

function formOf(): RoleForm {
  const role = props.role;
  const layer = supplied.value?.layer ?? null;
  const skills = layer?.skills ?? role?.skills ?? null;

  return {
    name: "",
    line: role?.line ?? props.view.lines[0] ?? "",
    followsAsker: made.value?.followsAsker ?? true,
    description: layer?.description ?? role?.description ?? "",
    prompt: layer?.prompt ?? role?.prompt ?? "",
    bundles: [...(layer?.bundles ?? role?.bundles ?? [])],
    skills: skills === null ? (supplied.value === null ? null : []) : [...skills],
    over: { description: layer?.description != null, prompt: layer?.prompt != null, bundles: layer?.bundles != null, skills: layer?.skills != null }
  };
}

const form = ref<RoleForm>(formOf());
const busy = ref(false);
const refusal = ref<{ field: string | null; text: string } | null>(null);
const changes = useOpenedWith(() => form.value, { open });

watch(
  open,
  (now) => {
    if (!now) return;

    form.value = formOf();
    refusal.value = null;
    tab.value = "basic";
  },
  { immediate: true }
);

// The tabs the fields stand in; a role's name, line and following are set on a role of the reader's own alone.
const FIELD_TABS = [
  { value: "basic", fields: ["description"] },
  { value: "abilities", fields: ["bundles", "skills"] },
  { value: "prompt", fields: ["prompt"] }
] as const satisfies readonly { value: string; fields: readonly LaidField[] }[];
const tab = ref("basic");
const tabs = computed(() => [
  { value: "basic", label: t("common.label.tab_basic"), fields: ["name", "line", "followsAsker", "description"] },
  { value: "abilities", label: t("common.label.tab_abilities"), fields: ["bundles", "skills"] },
  { value: "prompt", label: t("common.label.tab_prompt"), fields: ["prompt"] }
]);
const refused = computed(() => (typeof refusal.value?.field === "string" ? [refusal.value.field] : []));

const closed = computed(() => busy.value || props.closedLine !== null);
// The group of a declaration's settings each field stands in; the description stands in none.
const FIELD_GROUPS: Readonly<Partial<Record<LaidField, DeclarationGroup>>> = { prompt: "instructions", bundles: "extensions", skills: "extensions" };
const held = (field: LaidField): boolean => supplied.value?.fixed.some((group) => group === FIELD_GROUPS[field]) ?? false;
const locks = (field: LaidField): boolean => closed.value || held(field) || (supplied.value !== null && !form.value.over[field]);

// What each field shows: the value above where the reader writes none of their own over a supplied role.
const shown = computed(() => {
  const above = supplied.value;
  const pick = <K extends LaidField>(field: K) => (above !== null && !form.value.over[field] ? above[field] : form.value[field]);

  return { description: pick("description") ?? "", prompt: pick("prompt") ?? "", bundles: pick("bundles") as string[], skills: pick("skills") };
});

const lineItems = computed(() => props.view.lines.map((line) => ({ label: line, value: line })));
const bundleChoices = computed(() => props.view.bundles.map((bundle) => ({ value: bundle.name, label: bundle.label })));
const skillItems = computed(() => [...props.view.skills, ...(shown.value.skills ?? []).filter((one) => !props.view.skills.includes(one))].map((skill) => ({ value: skill, label: skill })));
const complete = computed(() => props.role !== null || (form.value.name.trim() !== "" && form.value.line !== ""));

function errorAt(place: string): string | undefined {
  if (refusal.value === null) return undefined;

  const field = refusal.value.field;
  const at = field !== null && ["name", "line", "followsAsker", ...LAID_FIELDS].includes(field) ? field : "form";

  return at === place ? refusal.value.text : undefined;
}

const written = (text: string): string | null => (text.trim() === "" ? null : text);

// A supplied role sends the fields that differ, one given up as null; the reader's own what differs from what it holds;
// a new one everything written.
function body(): OwnRoleChange {
  const now = form.value;
  const sent: Record<string, unknown> = {};
  const values = { description: written(now.description), prompt: written(now.prompt), bundles: now.bundles, skills: now.skills };
  const above = supplied.value;

  if (above !== null) {
    for (const field of LAID_FIELDS) {
      const after = now.over[field] ? values[field] : null;

      if (!sameValue(after, above.layer?.[field] ?? null)) sent[field] = after;
    }

    return sent;
  }

  const own = made.value;

  if (own === null) {
    for (const field of LAID_FIELDS) if (values[field] !== null) sent[field] = values[field];

    return { label: now.name.trim(), line: now.line, followsAsker: now.followsAsker, ...sent };
  }

  for (const field of LAID_FIELDS) if (!sameValue(values[field], own[field])) sent[field] = values[field];
  if (now.line !== own.line) sent.line = now.line;
  if (now.followsAsker !== own.followsAsker) sent.followsAsker = now.followsAsker;

  return sent;
}

async function save(): Promise<void> {
  busy.value = true;
  refusal.value = null;

  try {
    if (props.role === null) await $fetch("/api/account/own-roles", { method: "POST", body: { name: form.value.name.trim(), ...body() } });
    else {
      const change = body();

      if (Object.keys(change).length > 0) await $fetch(`/api/account/own-roles/${encodeURIComponent(props.role.name)}`, { method: "PATCH", body: change });
    }

    open.value = false;
    emit("saved");
  } catch (failure) {
    const refused = refusalOf(t, failure);

    // The name's one refusal is its shape or another role of the reader's holding it.
    refusal.value = refused.field === "name" ? { field: "name", text: t("own_roles.error.bad_name") } : refused;
  } finally {
    busy.value = false;
  }
}
</script>
