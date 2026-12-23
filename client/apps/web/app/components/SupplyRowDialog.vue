<template>
  <!-- One row's settings in the logins-and-keys table (docs/web.md, the supply sections): the fields its `edits` take
       and one save, and under them signing in again and removing it. No credential and no secret value is read here:
       a secret is named, and a key's new value is typed once. -->
  <SettingsDialog v-model:open="open" :title="$t('supply.title.credential_settings', { name: label })" :dirty="changes">
    <form v-if="row !== null && opened !== null" id="supply-row-form" class="flex flex-col gap-4" data-supply-row-form @submit.prevent="void save()">
      <DialogTabs v-model="tab" :tabs="tabs">
        <template #general>
          <div class="flex flex-col gap-4" :class="tabs.length > 1 && 'pt-4'">
            <UFormField v-if="can('name')" :label="$t('common.label.name')" name="name" :error="taken ? $t('supply.error.login_name_taken') : undefined">
              <UInput v-model="form.name" class="w-full" autocomplete="off" :maxlength="NAME_LIMIT" :aria-label="$t('common.label.name')" data-supply-row-name />
            </UFormField>

            <template v-if="can('secret')">
              <UFormField :label="$t('supply.label.secret')" name="secret" :help="$t('supply.label.secret_note')">
                <ChoiceSelect v-model="form.secret" :items="secretChoices" value-key="value" class="w-full" :aria-label="$t('supply.label.secret')" />
              </UFormField>
              <SecretListFailure v-if="secretsFailure !== ''" :reason="secretsFailure" :reading="secretsReading" @retry="void loadSecrets()" />
            </template>

            <UFormField v-if="can('value')" :label="$t('supply.label.new_value')" name="value" :help="$t('supply.label.new_value_note')">
              <UInput v-model="form.value" class="w-full font-mono" type="password" autocomplete="off" spellcheck="false" data-supply-row-value />
            </UFormField>

            <UFormField v-if="form.kind === 'api-key' && (can('workspace') || can('credential'))" :label="$t('agents.label.account_workspace')" name="workspace" :help="$t('agents.message.account_workspace_hint')">
              <UInput v-model="form.workspace" class="w-full font-mono" placeholder="wrkspc_…" :aria-label="$t('agents.label.account_workspace')" data-account-workspace-field />
            </UFormField>

            <UFormField v-if="can('unit')" :label="$t('supply.label.unit')" name="unit" :help="$t('agents.message.account_owner_hint')">
              <ChoiceSelect v-model="form.unit" :items="unitItems" v-bind="chosenLead(unitItems, form.unit)" value-key="value" class="w-full" :aria-label="$t('supply.label.unit')" data-account-unit />
            </UFormField>

            <div v-if="can('sign-in') || can('remove')" class="flex flex-col divide-y divide-default">
              <SettingsRow v-if="can('sign-in')" :label="$t('supply.label.sign_in_again')" :description="changes.dirty.value ? $t('supply.label.sign_in_save_first') : undefined">
                <UButton color="neutral" variant="subtle" icon="i-material-symbols-login" :label="$t('supply.action.login_again')" :disabled="busy !== '' || changes.dirty.value" data-supply-row-sign-in @click="signIn" />
              </SettingsRow>
              <SettingsRow v-if="can('remove')" :label="$t('common.action.delete')">
                <UButton color="error" variant="subtle" icon="i-material-symbols-delete-outline" :label="$t('common.action.delete')" :loading="busy === 'remove'" :disabled="busy !== ''" data-supply-row-remove @click="void remove()" />
              </SettingsRow>
            </div>
          </div>
        </template>

        <template #connection>
          <div class="flex flex-col gap-4 pt-4">
            <UFormField :label="$t('agents.label.credential')" name="kind">
              <ChoiceSelect :model-value="form.kind ?? undefined" :items="KIND_ITEMS" value-key="value" class="w-full" :aria-label="$t('agents.label.credential')" @update:model-value="(to: unknown) => (form.kind = to as SupplyForm['kind'])" />
            </UFormField>
            <UFormField :label="$t('common.label.path')" name="path" :help="form.kind === 'token' ? $t('agents.placeholder.token_path') : $t('agents.placeholder.directory_path')">
              <UInput v-model="form.path" class="w-full font-mono" :aria-label="$t('common.label.path')" />
            </UFormField>
            <UFormField v-if="form.kind === 'api-key'" :label="$t('agents.label.account_secret')" name="keyFile" :help="$t('agents.message.account_secret_hint')">
              <UInput v-model="form.keyFile" class="w-full font-mono" placeholder="anthropic-api-key" :aria-label="$t('agents.label.account_secret')" data-account-secret />
            </UFormField>
          </div>
        </template>

        <template #order>
          <SortableList
            :items="ordered"
            :item-key="(one: SupplyRow) => one.reference"
            :item-label="(one: SupplyRow) => one.secret ?? one.reference"
            :disabled="busy !== ''"
            tag="div"
            item-tag="div"
            list-class="flex flex-col divide-y divide-default pt-2"
            @move="moveKey"
          >
            <template #row="{ item: one, index }">
              <div class="flex min-w-0 items-center gap-x-2 py-2" :data-supply-order-key="one.secret">
                <SortableHandle :index="index" />
                <span class="min-w-0 truncate text-sm" :class="one.reference === row.reference && 'font-medium'">{{ one.secret }}</span>
              </div>
            </template>
          </SortableList>
        </template>
      </DialogTabs>

      <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error" data-supply-row-failure>{{ failed }}</p>
    </form>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy !== ''" @click="close()" />
      <UButton type="submit" form="supply-row-form" :label="$t('common.action.save')" :loading="busy === 'save'" :disabled="busy !== '' || taken || nameEmptied || !changes.dirty.value" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { ACCOUNT_KINDS } from "~/domain/accounts";
import { PROVIDER_KEY_READS } from "~/domain/provider-keys";
import { movedOrder } from "~/domain/agents";
import { useConfirm } from "~/domain/confirm";
import { ORGANIZATION_UNITS_KEY, chosenLead, unitLead, unitPath } from "~/domain/organization";
import { useOwnSecretNames } from "~/domain/own-secret-names";
import { NO_UNIT, nameTaken, openedForm, removeRequest, saveRequests, supplyName, supplyNumbers } from "~/domain/supply-credentials";

import type { UnitChoiceItem } from "~/domain/organization";
import type { SupplyForm, SupplyRequest } from "~/domain/supply-credentials";
import type { SupplyEdit, SupplyRow } from "#shared/supply-credentials";
import type { UnitRow } from "@web/server-client";

interface Props {
  // The table's rows, which a name is checked against and a key is ordered among.
  rows: readonly SupplyRow[];
}

const props = defineProps<Props>();
const emit = defineEmits<{ saved: []; signIn: [row: SupplyRow] }>();

const { t } = useI18n();
const confirm = useConfirm();
const { names: secrets, reading: secretsReading, failure: secretsFailure, load: loadSecrets } = useOwnSecretNames("supply.error.secrets_read_failed");
// Every unit, as the organisation screen reads them for the administrator: what a platform account is given to.
const { data: units } = useNuxtData<UnitRow[]>(ORGANIZATION_UNITS_KEY);

const NAME_LIMIT = 40;
const KIND_ITEMS = ACCOUNT_KINDS.map((one) => ({ value: one.value as string, label: t(one.label) }));

const open = ref(false);
const busy = ref("");
const failed = ref("");
const tab = ref("general");
// The row and its form as the box opened on it: a reread of the table while the box stands changes neither.
const row = ref<SupplyRow | null>(null);
const opened = ref<SupplyForm | null>(null);
const form = reactive<SupplyForm>({ name: "", secret: "", value: "", workspace: "", unit: NO_UNIT, kind: null, path: "", keyFile: "", order: [] });
const label = ref("");

const changes = useOpenedWith(() => ({ ...form, order: [...form.order] }), { open });

const can = (edit: SupplyEdit): boolean => row.value?.edits.includes(edit) === true;

const tabs = computed(() => [
  { value: "general", label: t("supply.title.tab_general") },
  ...(can("credential") ? [{ value: "connection", label: t("supply.title.tab_connection") }] : []),
  ...(can("order") ? [{ value: "order", label: t("supply.title.tab_order") }] : [])
]);

const taken = computed(() => row.value !== null && can("name") && form.name.trim() !== opened.value?.name && nameTaken(props.rows, row.value, form.name));
const nameEmptied = computed(() => can("name") && form.name.trim() === "");
// The secret the key stands under is offered whether or not the list holds it.
const secretChoices = computed(() => [...new Set([opened.value?.secret ?? "", ...secrets.value])].filter((one) => one !== "").map((one) => ({ value: one, label: one })));
const ordered = computed(() => form.order.flatMap((reference) => props.rows.find((one) => one.reference === reference) ?? []));

function unitName(unit: number): string | null {
  const path = unitPath(units.value ?? [], unit);

  return path.length === 0 ? null : path.map((one) => one.name).join(" › ");
}

const unitItems = computed<UnitChoiceItem[]>(() => [
  { label: t("supply.label.unit_none"), value: NO_UNIT, icon: "i-material-symbols-person-outline" },
  ...(units.value ?? []).map((unit) => ({ label: unitName(unit.id) ?? unit.name, value: String(unit.id), ...unitLead(unit) }))
]);

function start(of: SupplyRow): void {
  label.value = supplyName(t, of, supplyNumbers(props.rows));
  row.value = of;
  opened.value = openedForm(of, label.value, props.rows);
  Object.assign(form, opened.value, { order: [...opened.value.order] });
  failed.value = "";
  tab.value = "general";
  open.value = true;
  if (of.edits.includes("secret")) void loadSecrets();
}

function moveKey(from: number, to: number): void {
  form.order = movedOrder(form.order, from, to);
}

// Each call in turn, stopping at the first refusal; what went through before it stands, and the table reads it.
async function send(asked: readonly SupplyRequest[], mark: string): Promise<boolean> {
  let done = 0;

  busy.value = mark;
  failed.value = "";
  try {
    for (const { url, method, body } of asked) {
      await $fetch(url, { method, body });
      done += 1;
    }

    return true;
  } catch (error) {
    failed.value = failureText(error, t(row.value?.kind === "login" ? "supply.error.logins_failed" : "supply.error.key_failed"));

    return false;
  } finally {
    busy.value = "";
    if (done > 0) emit("saved");
  }
}

async function save(): Promise<void> {
  if (row.value === null || opened.value === null || busy.value !== "" || taken.value || nameEmptied.value || !changes.dirty.value) return;

  const renamed = form.name.trim() !== opened.value.name;
  const providerKey = row.value.via === "provider";

  if (!(await send(saveRequests(row.value, opened.value, form), "save"))) return;

  form.value = "";
  open.value = false;
  if (renamed) await refreshNuxtData("usage");
  if (providerKey) await refreshNuxtData(PROVIDER_KEY_READS);
}

function removal(of: SupplyRow): { title: string; effect?: string } {
  const title = t(of.kind === "login" ? "supply.message.login_delete" : "supply.message.key_delete", { name: label.value });

  if (of.via === "platform") return { title };
  if (of.kind === "login") return { title, effect: t("supply.message.login_delete_effect") };

  return { title, effect: t(of.via === "unit" ? "org_agents.message.key_remove_effect" : "supply.message.key_delete_effect") };
}

async function remove(): Promise<void> {
  const of = row.value;

  if (of === null || !(await confirm({ ...removal(of), confirm: t("common.action.delete") }))) return;

  if (await send([removeRequest(of)], "remove")) open.value = false;
}

function signIn(): void {
  if (row.value === null) return;

  open.value = false;
  emit("signIn", row.value);
}

defineExpose({ start });
</script>
