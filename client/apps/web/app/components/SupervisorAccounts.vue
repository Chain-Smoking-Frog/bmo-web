<template>
  <!-- A supervisor's bot accounts (docs/web.md, 「Agent management screen」, the supervisor's bot accounts): a row to each
       chat service saying whether an account stands there, changed in a dialog of its own that saves by itself. -->
  <section class="flex min-w-0 flex-col gap-2" data-supervisor-accounts>
    <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.label.bot_accounts") }}</h3>

    <ContentSkeleton v-if="rows === null && failed === ''" :rows="2" :label="$t('agents.status.bot_accounts_loading')">
      <SkeletonLine width="w-1/2" />
    </ContentSkeleton>

    <template v-else-if="rows !== null">
      <SettingsGroup v-if="rows.length > 0" data-supervisor-account-rows>
        <SettingsRow
          v-for="row in rows"
          :key="row.service"
          :label="row.label"
          :description="row.account === null ? $t('agents.label.bot_account_unconnected') : $t('agents.label.bot_account_connected')"
          :data-supervisor-account="row.service"
        >
          <UTooltip :text="$t('agents.aria.bot_account_change', { service: row.label })">
            <UButton
              color="neutral"
              variant="ghost"
              icon="i-material-symbols-edit-outline"
              :aria-label="$t('agents.aria.bot_account_change', { service: row.label })"
              data-supervisor-account-edit
              @click="open(row)"
            />
          </UTooltip>
        </SettingsRow>
      </SettingsGroup>
      <EmptyState v-else data-supervisor-accounts-none :text="$t('agents.message.bot_accounts_none')" />
    </template>

    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>

    <SettingsDialog v-model:open="editing" :title="edited?.label ?? ''" :dirty="changes">
      <UForm id="supervisor-account-form" :state="draft" class="flex flex-col gap-4" data-supervisor-account-form @submit="save">
        <UFormField :label="$t('agents.label.bot_account_number')" name="number" :help="$t('agents.message.bot_account_number_help')" :error="errorAt('number')">
          <UInput
            v-model="draft.number"
            class="w-full font-mono"
            :disabled="busy"
            :aria-label="$t('agents.aria.bot_account_number', { service: edited?.label ?? '' })"
            data-supervisor-account-number
          />
        </UFormField>
        <UFormField :label="$t('agents.label.bot_account_value')" name="value" :error="errorAt('value')">
          <UInput
            v-model="draft.value"
            type="password"
            autocomplete="new-password"
            class="w-full font-mono"
            :placeholder="edited?.account ? $t('agents.label.bot_account_value_unchanged') : ''"
            :disabled="busy"
            :aria-label="$t('agents.aria.bot_account_value', { service: edited?.label ?? '' })"
            data-supervisor-account-value
          />
        </UFormField>

        <UAlert v-if="errorAt(null) !== undefined" color="error" variant="subtle" :description="errorAt(null)" />
      </UForm>

      <template #footer="{ close }">
        <UButton
          v-if="edited?.account"
          class="me-auto"
          color="error"
          variant="ghost"
          :label="$t('common.action.delete')"
          :disabled="busy"
          data-supervisor-account-delete
          @click="void remove()"
        />
        <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" data-supervisor-account-cancel @click="close()" />
        <UButton type="submit" form="supervisor-account-form" :label="$t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value" data-supervisor-account-save />
      </template>
    </SettingsDialog>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { refusalOf } from "~/domain/axes";
import { useConfirm } from "~/domain/confirm";

import type { SupervisorAccountsView, SupervisorAccountWrite, SupervisorAccountRow } from "#shared/axes";

const props = defineProps<{ name: string }>();

const { t } = useI18n();
const askFirst = useConfirm();

type Field = keyof SupervisorAccountWrite;

// The rows as the agency last answered them, null until read.
const rows = ref<SupervisorAccountRow[] | null>(null);
const failed = ref("");
const editing = ref(false);
const edited = ref<SupervisorAccountRow | null>(null);
// The value stays empty where the one kept stays.
const draft = reactive<SupervisorAccountWrite>({ number: "", value: "" });
const busy = ref(false);
// The one refusal standing, under the field it names, else under the form.
const refusal = ref<{ field: Field | null; text: string } | null>(null);

const changes = useOpenedWith(() => ({ number: draft.number, value: draft.value }), { open: editing });

const address = computed(() => `/api/supervisors/${encodeURIComponent(props.name)}/accounts`);

function errorAt(field: Field | null): string | undefined {
  return refusal.value !== null && refusal.value.field === field ? refusal.value.text : undefined;
}

function open(row: SupervisorAccountRow): void {
  edited.value = row;
  draft.number = row.account?.number ?? "";
  draft.value = "";
  refusal.value = null;
  editing.value = true;
}

async function read(): Promise<void> {
  try {
    rows.value = (await $fetch<SupervisorAccountsView>(address.value)).items;
    failed.value = "";
  } catch (error) {
    failed.value = failureText(error, t("agents.error.bot_accounts_read_failed"));
  }
}

// One call on the edited service's account; the dialog closes once it went through, and stays with the refusal else.
async function send(service: string, method: "PUT" | "PATCH" | "DELETE", body?: Partial<SupervisorAccountWrite>): Promise<void> {
  busy.value = true;
  refusal.value = null;

  try {
    const answered = await $fetch<SupervisorAccountsView>(`${address.value}/${encodeURIComponent(service)}`, { method, ...(body === undefined ? {} : { body }) });

    rows.value = answered.items;
    editing.value = false;
  } catch (failure) {
    const said = refusalOf(t, failure);

    refusal.value = { field: said.field === "number" || said.field === "value" ? said.field : null, text: said.text };
  } finally {
    busy.value = false;
  }
}

// A new account is stood whole, a held one changed by the number that differs and the value typed anew; a field left
// empty that the account needs is refused before anything is sent.
async function save(): Promise<void> {
  const row = edited.value;

  if (row === null || busy.value || !changes.dirty.value) return;

  const number = draft.number.trim();
  const value = draft.value.trim();
  const missing: Field | null = number === "" ? "number" : row.account === null && value === "" ? "value" : null;

  if (missing !== null) {
    refusal.value = { field: missing, text: t("agents.error.bot_account_incomplete") };

    return;
  }

  if (row.account === null) return await send(row.service, "PUT", { number, value });

  const change: Partial<SupervisorAccountWrite> = {};

  if (number !== row.account.number) change.number = number;
  if (value !== "") change.value = value;
  if (Object.keys(change).length === 0) {
    editing.value = false;

    return;
  }

  await send(row.service, "PATCH", change);
}

async function remove(): Promise<void> {
  const row = edited.value;

  if (row === null) return;
  if (!(await askFirst({ title: t("agents.message.bot_account_delete", { service: row.label }), confirm: t("common.action.delete") }))) return;

  await send(row.service, "DELETE");
}

onMounted(() => {
  void read();
});
</script>
