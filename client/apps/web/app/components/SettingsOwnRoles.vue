<template>
  <!-- The reader's own roles (docs/web.md, 「Settings」, the own-roles section): the roles supplied to them, each as it
       stands, written over or off for them, with the way back to it; then the roles they made. -->
  <div class="flex min-w-0 flex-col gap-6" data-own-roles>
    <ContentSkeleton v-if="view === null && failure === ''" :rows="3" list-class="flex flex-col divide-y divide-default" :label="$t('own_roles.status.loading')">
      <div class="flex items-center gap-4 py-3">
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonLine width="w-1/3" />
          <SkeletonLine width="w-1/2" />
        </div>
        <SkeletonBar class="h-8 w-20 shrink-0 rounded-md" />
      </div>
    </ContentSkeleton>

    <div v-else-if="view === null" class="flex flex-col items-end gap-3">
      <UAlert class="w-full" color="error" variant="subtle" :description="failure" />
      <UButton color="neutral" variant="subtle" icon="i-material-symbols-refresh" :label="$t('common.action.refresh')" @click="void read()" />
    </div>

    <template v-else>
      <p v-if="withheldLine !== null" class="text-sm text-muted" data-own-roles-withheld>{{ withheldLine }}</p>
      <p v-if="actionFailure !== ''" role="alert" class="break-words text-sm text-error" data-own-roles-failure>{{ actionFailure }}</p>

      <SettingsGroup v-if="part === 'supplied'" :title="$t('own_roles.title.supplied')" data-own-supplied-roles>
        <EmptyState v-if="view.roles.length === 0" :text="$t('own_roles.label.no_supplied')" />
        <SettingsRow v-for="role in view.roles" :key="role.name" :label="role.label" :data-own-supplied-role="role.name">
          <template #description>
            <span class="line-clamp-2 text-sm text-muted wrap-anywhere">{{ role.layer?.description ?? role.description }}</span>
            <span v-if="standing(role) !== ''" class="text-sm text-toned" data-own-role-standing>{{ standing(role) }}</span>
          </template>
          <USwitch :model-value="role.off" :label="$t('own_roles.label.off')" :disabled="busy !== '' || offClosed(role)" :loading="busy === role.name" data-own-role-off @update:model-value="(off: boolean) => void change(role.name, { off })" />
          <IconButton v-if="role.offOwn || laidFields(role.layer).length > 0" size="sm" icon="i-material-symbols-restart-alt" :label="$t('own_roles.aria.back', { name: role.label })" :disabled="busy !== ''" data-own-role-back @click="void back(role)" />
          <IconButton size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: role.label })" :disabled="busy !== ''" data-row-settings @click="edit(role)" />
        </SettingsRow>
      </SettingsGroup>

      <SettingsGroup v-else :title="$t('own_roles.title.own')" data-own-made-roles>
        <p v-if="full" class="py-2 text-sm text-muted">{{ $t("own_roles.error.too_many") }}</p>
        <EmptyState v-if="view.own.length === 0" :text="$t('own_roles.label.no_own')" />
        <SettingsRow v-for="role in view.own" :key="role.name" :label="role.label" :data-own-made-role="role.name">
          <template #description>
            <span v-if="role.description !== null" class="line-clamp-2 text-sm text-muted wrap-anywhere">{{ role.description }}</span>
          </template>
          <IconButton size="sm" icon="i-material-symbols-settings-outline" :label="$t('agents.aria.settings_of', { name: role.label })" :disabled="busy !== ''" data-row-settings @click="edit(role)" />
          <IconButton size="sm" color="error" icon="i-material-symbols-delete-outline" :label="$t('own_roles.aria.remove', { name: role.label })" :disabled="busy !== ''" data-own-role-remove @click="void remove(role)" />
        </SettingsRow>
      </SettingsGroup>

      <OwnRoleDialog v-model:open="editing" :view="view" :role="chosen" :closed-line="closedLine" @saved="void read()" />
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { failureText } from "bmo-ui/app/domain/errors";

import { decidedLine } from "~/domain/chain-decided";
import { useConfirm } from "~/domain/confirm";
import { laidFields, LAID_FIELD_WORDS } from "#shared/own-roles";

import type { MadeRoleView, OwnRoleChange, OwnRolesView, SuppliedRoleView } from "#shared/own-roles";

interface Props {
  // Which of the reader's role tabs is open: those supplied to them, or those they made.
  part: "supplied" | "made";
}

const props = defineProps<Props>();

const { t } = useI18n();
const askFirst = useConfirm();

const view = ref<OwnRolesView | null>(null);
const failure = ref("");
const actionFailure = ref("");
const busy = ref("");
const editing = ref(false);
const chosen = ref<SuppliedRoleView | MadeRoleView | null>(null);

async function read(): Promise<void> {
  failure.value = "";
  try {
    view.value = await $fetch<OwnRolesView>("/api/account/own-roles");
  } catch (error) {
    view.value = null;
    failure.value = failureText(error, t("own_roles.error.read_failed"));
  }
}

const withheldLine = computed(() => {
  const change = view.value?.change;

  if (change === undefined || change.allowed) return null;

  return t("own_roles.label.withheld", { decided: decidedLine(t, change.decided) ?? t("org_agents.label.decided_unit") });
});

const lockedLine = (role: SuppliedRoleView): string | null => (role.locked === null ? null : t("own_roles.label.locked", { decided: decidedLine(t, role.locked) }));

const closedLine = computed(() => {
  const role = chosen.value;

  return withheldLine.value ?? (role !== null && "layer" in role ? lockedLine(role) : null);
});

// What stands over a supplied role for the reader, said in one line.
function standing(role: SuppliedRoleView): string {
  const written = laidFields(role.layer);

  return [
    ...(written.length === 0 ? [] : [t("own_roles.label.overwritten", { fields: written.map((field) => t(LAID_FIELD_WORDS[field])).join(", ") })]),
    ...(role.offBy === null ? [] : [`${t("own_agents.label.role_off")} · ${decidedLine(t, role.offBy)}`]),
    ...(role.locked === null ? [] : [lockedLine(role)!]),
    ...(role.needed ? [t("own_roles.label.needed")] : [])
  ].join(" · ");
}

// Its switch is the reader's to press only where nothing above decided it and their jobs can do without the role.
const offClosed = (role: SuppliedRoleView): boolean => withheldLine.value !== null || role.locked !== null || role.offBy !== null || (role.needed && !role.off);

async function act(name: string, request: () => Promise<unknown>): Promise<void> {
  busy.value = name;
  actionFailure.value = "";
  try {
    await request();
  } catch (error) {
    actionFailure.value = failureText(error, t("common.error.save_failed"));
  }
  await read();
  busy.value = "";
}

const at = (name: string): string => `/api/account/own-roles/${encodeURIComponent(name)}`;

const change = (name: string, body: OwnRoleChange) => act(name, () => $fetch(at(name), { method: "PATCH", body }));

async function back(role: SuppliedRoleView): Promise<void> {
  if (!(await askFirst({ title: t("own_roles.message.back_confirm"), item: role.label, effect: t("own_roles.message.back_effect"), confirm: t("own_roles.action.back") }))) return;

  await act(role.name, () => $fetch(at(role.name), { method: "DELETE" }));
}

async function remove(role: MadeRoleView): Promise<void> {
  if (!(await askFirst({ title: t("own_roles.message.remove_confirm"), item: role.label, effect: t("own_roles.message.remove_effect"), confirm: t("common.action.delete") }))) return;

  await act(role.name, () => $fetch(at(role.name), { method: "DELETE" }));
}

function edit(role: SuppliedRoleView | MadeRoleView | null): void {
  chosen.value = role;
  editing.value = true;
}

const full = computed(() => view.value !== null && view.value.own.length >= view.value.most);

onMounted(read);

// The tab row's add names this section's add by its word and opens it.
defineExpose({
  addLabel: computed(() => (props.part !== "made" || view.value === null ? null : t("agents.title.role_add"))),
  addDisabled: computed(() => view.value === null || !view.value.change.allowed || full.value),
  openAdd: () => edit(null)
});
</script>
