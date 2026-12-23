<template>
  <!-- One node's mail servers (docs/web.md, 「System and organisation」, the mail servers tab): the platform's or a company's or a
       unit's, bmo-mail's records, the incoming and the outgoing in one list told apart by their kind, each changed in the
       server form or removed, asked first; over it what the units below may do with them, saved as it is chosen; and the
       tab row's add opening the form on a new server. Where bmo-mail is not installed, one muted line and nothing else. -->
  <div class="flex flex-col gap-4" :data-mail-servers="props.link">
    <p v-if="view?.installed === false" class="text-sm text-muted" data-mail-not-installed>{{ $t("org_mail.message.not_installed") }}</p>

    <template v-else>
      <SettingsGroup>
        <SettingsRow :label="$t('org_agents.label.below')" :description="lockLine" data-mail-below>
          <ContentSkeleton v-if="loaded === null" :rows="1" :label="$t('org_mail.status.loading')">
            <SkeletonBar class="h-8 w-40 rounded-md" />
          </ContentSkeleton>
          <DelegationSelect :top="props.link === 'platform'"
            v-else
            :model-value="loaded.delegation"
            :loading="delegating"
            :disabled="busy || delegating || !loaded.writable"
            :aria-label="$t('org_agents.aria.delegation', { name: $t('org_mail.label.tab') })"
            data-mail-delegation
            @update:model-value="(value: unknown) => void delegate(value)"
          />
        </SettingsRow>
      </SettingsGroup>

      <SettingsList
        :rows="rows"
        :columns="columns"
        :row-key="(row: ServerRow) => String(row.server.id)"
        :fields="fields"
        :empty="$t('org_mail.label.none')"
        :loading-label="$t('org_mail.status.loading')"
        :failure="view === null ? failure : ''"
        :reading="reading"
        data-mail-list
        @retry="read"
      >
        <template #title="{ row }"><span :data-mail-server="row.server.name">{{ row.server.name }}</span></template>
        <template #sub="{ row }"><span class="[overflow-wrap:anywhere]">{{ row.kind }} · {{ serverLine($t, row.server, countText) }}</span></template>
        <template #kind-cell="{ row }">{{ row.original.kind }}</template>
        <template #name-cell="{ row, query }"><SearchText :data-mail-server="row.original.server.name" :text="row.original.server.name" :query="query" /></template>
        <template #protocol-cell="{ row }">{{ protocolWord($t, row.original.server.protocol) }}</template>
        <template #address-cell="{ row, query }"><SearchText class="[overflow-wrap:anywhere]" :text="addressOf(row.original.server)" :query="query" /></template>
        <template #security-cell="{ row }">{{ securityWord($t, row.original.server.security) }}</template>
        <template #accounts-cell="{ row }"><span class="tabular-nums">{{ countText(row.original.server.accountCount) }}</span></template>
        <template #actions="{ row }">
          <IconButton icon="i-material-symbols-edit-outline" :label="$t('org_mail.action.edit')" :disabled="busy || !changeable(row.server)" data-mail-edit @click="openForm(row.server)" />
          <IconButton color="error" icon="i-material-symbols-delete-outline" :label="$t('common.action.delete')" :disabled="busy || !changeable(row.server)" data-mail-delete @click="remove(row.server)" />
        </template>
      </SettingsList>

      <p v-if="view !== null && failure !== ''" role="alert" class="break-words text-sm text-error" data-mail-failure>{{ failure }}</p>
    </template>

    <MailServerDialog v-model:open="editing" :link="props.link" :server="chosen" @saved="read()" />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { decidedLine } from "~/domain/chain-decided";
import { useConfirm } from "~/domain/confirm";
import { protocolWord, securityWord, serverLine } from "~/domain/mail-servers";
import { countText } from "~/domain/numbers";

import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { MailLink, MailServerView, MailServersView } from "#shared/mail-servers";

interface Props {
  // The link of the chain whose servers are shown: the platform's, or a company's or a unit's.
  link: MailLink;
}

const props = defineProps<Props>();

const { t } = useI18n();
const confirm = useConfirm();

const view = ref<MailServersView | null>(null);
const failure = ref("");
const reading = ref(false);
const busy = ref(false);
const delegating = ref(false);
const editing = ref(false);
// The server the form is open on, null for a new one.
const chosen = ref<MailServerView | null>(null);

// The view once bmo-mail answered it, none while it is first read or where bmo-mail is not installed.
const loaded = computed(() => (view.value?.installed === true ? view.value : null));

interface ServerRow {
  server: MailServerView;
  kind: string;
}

const rows = computed<ServerRow[] | null>(() => {
  if (loaded.value === null) return null;

  return [
    ...loaded.value.incoming.map((server) => ({ server, kind: t("org_mail.label.incoming") })),
    ...loaded.value.outgoing.map((server) => ({ server, kind: t("org_mail.label.outgoing") }))
  ];
});

const addressOf = (server: MailServerView): string => `${server.host}:${server.port}`;

const columns = computed<SettingsColumn<ServerRow>[]>(() => [
  { id: "kind", header: t("common.label.kind") },
  { id: "name", header: t("common.label.name"), ceiling: 240 },
  { id: "protocol", header: t("org_mail.label.protocol") },
  { id: "address", header: t("org_mail.label.address"), ceiling: 320 },
  { id: "security", header: t("org_mail.label.security") },
  { id: "accounts", header: t("org_mail.label.account_count") }
]);

const fields = (row: ServerRow): SearchField[] => [
  { label: "", text: row.server.name, shown: true },
  { label: "", text: addressOf(row.server), shown: true }
];

// Who locks the link above it, where a lock does.
const lockLine = computed(() => {
  if (loaded.value === null || loaded.value.lockedBy === null) return "";

  return decidedLine(t, loaded.value.locker) ?? t("org_agents.label.decided_unit");
});

function changeable(server: MailServerView): boolean {
  return loaded.value !== null && loaded.value.writable && server.mayChange;
}

async function read(): Promise<void> {
  reading.value = true;
  failure.value = "";
  try {
    view.value = await $fetch<MailServersView>("/api/organization/mail-servers", { query: { link: props.link } });
  } catch (error) {
    view.value = null;
    failure.value = failureText(error, t("org_mail.error.read_failed"));
  } finally {
    reading.value = false;
  }
}

function openForm(server: MailServerView | null): void {
  chosen.value = server;
  editing.value = true;
}

async function remove(server: MailServerView): Promise<void> {
  const taken = await confirm({ title: t("org_mail.message.delete_confirm"), item: server.name, confirm: t("common.action.delete") });

  if (!taken) return;

  busy.value = true;
  failure.value = "";
  try {
    await $fetch("/api/organization/mail-servers", { method: "DELETE", query: { id: server.id } });
  } catch (error) {
    failure.value = failureText(error, t("org_mail.error.failed"));
  } finally {
    busy.value = false;
  }

  await readKeeping();
}

async function delegate(value: unknown): Promise<void> {
  if (typeof value !== "string" || loaded.value === null || value === loaded.value.delegation) return;

  delegating.value = true;
  failure.value = "";
  try {
    await $fetch("/api/organization/mail-servers", { method: "PUT", body: { link: props.link, delegation: value } });
  } catch (error) {
    failure.value = failureText(error, t("org_mail.error.failed"));
  } finally {
    delegating.value = false;
  }

  await readKeeping();
}

// Reads the node again, keeping the refusal a change was answered with.
async function readKeeping(): Promise<void> {
  const kept = failure.value;

  await read();
  if (failure.value === "") failure.value = kept;
}

// Read once the page stands in the browser, and again for another link.
onMounted(() => watch(() => props.link, () => void read(), { immediate: true }));

// The tab row's add: a new server, while the node is read and the reader may change its servers; none where bmo-mail
// is not installed.
defineExpose({
  addLabel: computed(() => (view.value?.installed === false ? null : t("org_mail.action.add"))),
  addDisabled: computed(() => busy.value || loaded.value === null || !loaded.value.writable),
  openAdd: () => openForm(null)
});
</script>
