<template>
  <!-- A supervisor's bot accounts (docs/web.md, 「Agent management screen」, the supervisor's bot accounts; the agency's
       docs/supervisors.md, 「Its accounts on chat services」): one row to each chat service, laid out as a person's
       messenger accounts are, each holding the account's number and the secret value it signs in with, typed in place,
       kept as a saved secret and never shown again: a held row's value field stands empty and is typed only to change
       it. The rows wait for the dialog's one save; a refused field is said under that field of its row. -->
  <section class="flex min-w-0 flex-col gap-2" data-supervisor-accounts :aria-busy="busy">
    <h3 class="text-sm font-medium text-highlighted">{{ $t("agents.label.bot_accounts") }}</h3>

    <ContentSkeleton v-if="rows === null && failed === ''" :rows="2" :label="$t('agents.status.bot_accounts_loading')">
      <SkeletonLine width="w-1/2" />
    </ContentSkeleton>

    <template v-else-if="rows !== null">
      <ul v-if="rows.length > 0" class="flex min-w-0 flex-col divide-y divide-default rounded-md border border-default" data-supervisor-account-rows>
        <li v-for="row in rows" :key="row.service" class="flex min-w-0 flex-col gap-2 p-3" :data-supervisor-account="row.service">
          <div class="flex min-h-8 min-w-0 items-center gap-2">
            <span class="min-w-0 flex-1 truncate text-sm text-highlighted">{{ row.label }}</span>
            <IconButton
              v-if="filled(row.service)"
              size="sm"
              icon="i-material-symbols-close"
              :label="$t('agents.aria.bot_account_clear', { service: row.label })"
              :disabled="busy"
              data-supervisor-account-clear
              @click="clear(row.service)"
            />
          </div>
          <div class="grid min-w-0 gap-2 sm:grid-cols-2">
            <UFormField :label="$t('agents.label.bot_account_number')" :name="`${row.service}-number`" :help="$t('agents.message.bot_account_number_help')" :error="errorAt(row.service, 'number')">
              <UInput
                v-model="draftOf(row.service).number"
                class="w-full font-mono"
                :disabled="busy"
                :aria-label="$t('agents.aria.bot_account_number', { service: row.label })"
                data-supervisor-account-number
              />
            </UFormField>
            <UFormField :label="$t('agents.label.bot_account_value')" :name="`${row.service}-value`" :help="row.account === null ? undefined : $t('agents.message.bot_account_value_kept')" :error="errorAt(row.service, 'value')">
              <UInput
                v-model="draftOf(row.service).value"
                type="password"
                autocomplete="new-password"
                class="w-full font-mono"
                :disabled="busy"
                :aria-label="$t('agents.aria.bot_account_value', { service: row.label })"
                data-supervisor-account-value
              />
            </UFormField>
          </div>
          <p v-if="errorAt(row.service, null) !== undefined" role="alert" class="break-words text-sm text-error">{{ errorAt(row.service, null) }}</p>
        </li>
      </ul>
      <EmptyState v-else data-supervisor-accounts-none :text="$t('agents.message.bot_accounts_none')" />
    </template>

    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useFormPart } from "bmo-ui/app/domain/form-save";

import { refusalOf } from "~/domain/axes";

import type { SupervisorAccountsView, SupervisorAccountWrite, SupervisorAccountRow } from "#shared/axes";

const props = defineProps<{ name: string }>();

const { t } = useI18n();

type Field = keyof SupervisorAccountWrite;

// The rows as the agency last answered them, null until read; the drafts as written, one to each row's service, a
// draft's value empty where the one kept stays.
const rows = ref<SupervisorAccountRow[] | null>(null);
const drafts = reactive<Record<string, SupervisorAccountWrite>>({});
const busy = ref(false);
const failed = ref("");
// The one refusal standing: the row's service and the field it names, none where it names no field of the row.
const refusal = ref<{ service: string; field: Field | null; text: string } | null>(null);

const address = computed(() => `/api/supervisors/${encodeURIComponent(props.name)}/accounts`);

function draftOf(service: string): SupervisorAccountWrite {
  drafts[service] ??= { number: "", value: "" };

  return drafts[service];
}

function written(service: string): SupervisorAccountWrite {
  const draft = draftOf(service);

  return { number: draft.number.trim(), value: draft.value.trim() };
}

function filled(service: string): boolean {
  const draft = written(service);

  return draft.number !== "" || draft.value !== "";
}

function clear(service: string): void {
  drafts[service] = { number: "", value: "" };
}

function errorAt(service: string, field: Field | null): string | undefined {
  const standing = refusal.value;

  return standing !== null && standing.service === service && standing.field === field ? standing.text : undefined;
}

// The drafts set again from the rows as they are saved, every value field empty.
function settle(view: SupervisorAccountsView): void {
  rows.value = view.items;
  for (const row of view.items) drafts[row.service] = { number: row.account?.number ?? "", value: "" };
}

async function read(): Promise<void> {
  try {
    settle(await $fetch<SupervisorAccountsView>(address.value));
    failed.value = "";
  } catch (error) {
    failed.value = failureText(error, t("agents.error.bot_accounts_read_failed"));
  }
}

// What one row asks of the agency: nothing, its account removed, stood whole or changed by the number that differs
// and the value typed anew.
type Ask = { service: string; method: "PUT" | "PATCH" | "DELETE"; body?: Partial<SupervisorAccountWrite> };

function askOf(row: SupervisorAccountRow): Ask | null {
  const draft = written(row.service);
  const saved = row.account;

  if (draft.number === "" && draft.value === "") return saved === null ? null : { service: row.service, method: "DELETE" };
  if (saved === null) return { service: row.service, method: "PUT", body: draft };

  const change: Partial<SupervisorAccountWrite> = {};

  if (draft.number !== saved.number) change.number = draft.number;
  if (draft.value !== "") change.value = draft.value;

  return Object.keys(change).length === 0 ? null : { service: row.service, method: "PATCH", body: change };
}

// A row with one of its two fields left empty, refused under that field before anything is sent: a held row's value
// left empty keeps the one kept.
function halfWritten(): { service: string; field: Field } | null {
  for (const row of rows.value ?? []) {
    const draft = written(row.service);

    if (draft.number === "" && draft.value !== "") return { service: row.service, field: "number" };
    if (row.account === null && draft.value === "" && draft.number !== "") return { service: row.service, field: "value" };
  }

  return null;
}

async function save(): Promise<boolean> {
  refusal.value = null;

  const half = halfWritten();

  if (half !== null) {
    refusal.value = { ...half, text: t("agents.error.bot_account_incomplete") };

    return false;
  }

  const asks = (rows.value ?? []).map(askOf).filter((ask): ask is Ask => ask !== null);

  busy.value = true;

  try {
    for (const ask of asks) {
      try {
        const answered = await $fetch<SupervisorAccountsView>(`${address.value}/${encodeURIComponent(ask.service)}`, { method: ask.method, ...(ask.body === undefined ? {} : { body: ask.body }) });

        // The rows that went through stand saved; a draft still to be sent is kept as written.
        const pending = new Map(Object.entries(drafts).map(([service, draft]) => [service, { ...draft }]));

        settle(answered);
        for (const later of asks.slice(asks.indexOf(ask) + 1)) {
          const kept = pending.get(later.service);

          if (kept !== undefined) drafts[later.service] = kept;
        }
      } catch (failure) {
        const said = refusalOf(t, failure);

        refusal.value = { service: ask.service, field: said.field === "number" || said.field === "value" ? said.field : null, text: said.text };

        return false;
      }
    }

    return true;
  } finally {
    busy.value = false;
  }
}

useFormPart({
  dirty: () => (rows.value ?? []).some((row) => askOf(row) !== null),
  save,
  discard: () => {
    if (rows.value !== null) settle({ items: rows.value });
    refusal.value = null;
  }
});

onMounted(() => {
  void read();
});
</script>
