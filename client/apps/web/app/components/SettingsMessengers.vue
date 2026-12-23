<template>
  <!-- The messengers section (docs/web.md, 「Settings」, the messengers section): every chat service the receiver lists
       and every node service a unit declared, shown by the name it declares and read through a node alone, as a row,
       with the messenger account the reader uses there, their own login or the one signed in on a node they reach; a
       service their organisation does not let them use is marked so and takes no account. A service it does is changed
       in a dialog of its own, which asks before a change is thrown away: the way of the account, the name of their own
       login, the node it connects from, each by its label, chosen only by a reader who reaches several, the account's
       own node or else the one the service takes until they choose, their default for a chat service and their own
       machine for a node service, and named alone where they reach one; a node the account names that they no longer
       reach is kept and marked so, with the choice to take another, and nodes that could not be read are said so rather
       than taken for none; the guide a service declares, as Telegram's app registration, and the fields the service
       signs the reader's own account in with, each masked where its name says a credential and never read back. Under
       them, the reader is shown whether the rooms their own accounts read that were never added are kept. -->
  <div class="flex flex-col gap-4" data-settings-messengers :aria-busy="saving">
    <DialogTabs v-model="tab" :tabs="tabs" :aria-label="$t('common.aria.dialog_tabs')" reading flush>
      <template #accounts>
        <div class="flex flex-col gap-4">
          <p class="text-sm whitespace-pre-line text-toned">{{ $t("messengers.message.intro") }}</p>

          <ContentSkeleton v-if="items === null && failed === ''" :rows="2" :label="$t('messengers.status.loading')">
            <SkeletonLine width="w-1/2" />
          </ContentSkeleton>

          <SettingsGroup v-else-if="items !== null" data-messenger-rows>
            <SettingsRow v-for="item in items" :key="item.service" :label="nameOf(item)" :description="summary(item)" :data-messenger="item.service">
              <UTooltip v-if="item.offered" :text="$t('messengers.action.change')">
                <UButton color="neutral" variant="ghost" icon="i-material-symbols-edit-outline" :aria-label="$t('messengers.action.change')" data-messenger-edit @click="open(item)" />
              </UTooltip>
            </SettingsRow>
          </SettingsGroup>

          <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>
        </div>
      </template>
      <template #history>
        <SettingsMessengerKeeping ref="keeping" />
      </template>
    </DialogTabs>

    <SettingsDialog v-model:open="editing" :title="editingItem === null ? '' : nameOf(editingItem)" :dirty="changes">
      <UForm id="messenger-form" :state="draft" class="flex flex-col gap-4" data-messenger-form @submit="save">
        <UFormField :label="$t('messengers.label.way')" name="mode">
          <ChoiceSelect
            v-model="draft.mode"
            :items="modes"
            value-key="value"
            :aria-label="$t('messengers.label.mode', { service: editingItem === null ? '' : nameOf(editingItem) })"
            class="w-full"
            data-messenger-mode
          />
        </UFormField>

        <UFormField v-if="draft.mode === 'own'" :label="$t('messengers.label.handle_name')" name="handle" :hint="$t('common.label.optional')">
          <UInput v-model="draft.handle" class="w-full" data-messenger-handle />
        </UFormField>

        <!-- The node and what must stand on it are one group, held at the gap a field keeps to its help. -->
        <template v-if="draft.mode === 'node'">
          <div class="flex flex-col gap-2" data-messenger-node-group>
            <UAlert v-if="nodes === null" color="warning" variant="subtle" :description="$t('messengers.message.nodes_unread')" data-messenger-nodes-unread />
            <UAlert v-else-if="goneNode !== null" color="warning" variant="subtle" :description="$t('messengers.message.node_gone', { node: goneNode })" data-messenger-node-gone />
            <UFormField v-if="nodeChoices.length > 1" :label="$t('messengers.label.node_field')" name="node">
              <ChoiceSelect
                v-model="draft.node"
                :items="nodeChoices"
                value-key="value"
                :aria-label="$t('messengers.label.node', { service: editingItem === null ? '' : nameOf(editingItem) })"
                class="w-full"
                data-messenger-node
              />
            </UFormField>
            <p v-else-if="nodes?.length === 1" class="text-sm text-toned" data-messenger-one-node>{{ $t("messengers.message.node_only", { node: labelOf(draft.node) }) }}</p>
            <EmptyState v-else-if="nodes?.length === 0" data-messenger-no-node :text="$t('messengers.message.no_node')" />
            <p class="text-sm text-toned whitespace-pre-line" data-messenger-node-needs>{{ said("needs") }}</p>
          </div>
        </template>

        <template v-if="draft.mode !== 'none' && editingItem?.signIn">
          <p class="text-sm text-toned whitespace-pre-line" data-messenger-sign-in-note>{{ said(editingItem.signIn.kept ? "kept" : "ask") }}</p>
          <UFormField v-for="field in editingItem.signIn.fields" :key="field" :label="fieldLabel(field)" :name="`signIn.${field}`">
            <UInput
              v-model="draft.signIn[field]"
              :type="held(field) ? 'password' : 'text'"
              :autocomplete="held(field) ? 'new-password' : 'off'"
              :placeholder="editingItem.signIn.kept ? $t('messengers.label.sign_in_unchanged') : ''"
              class="w-full"
              :data-messenger-sign-in="field"
            />
          </UFormField>
        </template>

        <p v-if="editingItem?.registration" class="text-sm text-toned" data-messenger-registration>
          {{ $t("messengers.message.registration", { service: nameOf(editingItem), url: editingItem.registration.url, fields: editingItem.registration.fields.join(", ") }) }}
        </p>

        <UAlert v-if="refused !== ''" color="error" variant="subtle" :description="refused" />
      </UForm>

      <template #footer="{ close }">
        <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
        <UButton type="submit" form="messenger-form" :label="$t('messengers.action.save')" :loading="saving" :disabled="saving || !changes.dirty.value" data-messenger-save />
      </template>
    </SettingsDialog>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { roadName } from "#shared/roads";

interface Account {
  mode: "own" | "node";
  handle?: string | null;
  node?: string | null;
}

interface Node {
  node: string;
  label: string;
  // The host name its machine last read as, where it read one.
  host?: string | null;
}

interface Item {
  service: string;
  offered: boolean;
  account: Account | null;
  registration?: { url: string; fields: string[] } | null;
  // What the service signs the person's own account in with, and whether the person keeps it already.
  signIn?: { secret: string; fields: string[]; kept?: boolean } | null;
  // The ways the service reads an account, `own` and `node`; none named offers both.
  accountWays?: string[];
  // The name a node service a unit declared is shown by in every language; none for a chat service.
  label?: string | null;
  // The node an account naming none connects from: a chat service's their default node, else the first they reach;
  // a node service's their own machine alone, the one its unit reads on where they set nothing.
  startsOn?: string | null;
}

type Mode = "own" | "node" | "none";

const { t } = useI18n();

const items = ref<Item[] | null>(null);
// The nodes the reader reaches, or null where they could not be read, which says nothing of an account's node.
const nodes = ref<Node[] | null>([]);
const failed = ref("");
const editing = ref(false);
const editingItem = ref<Item | null>(null);
const draft = reactive<{ mode: Mode; handle: string; node: string; signIn: Record<string, string> }>({ mode: "none", handle: "", node: "", signIn: {} });
const saving = ref(false);
const refused = ref("");
// The conversation history group, whose rows are the services the reader set an account on, read again after a save.
const tab = ref("accounts");
const tabs = computed(() => [
  { value: "accounts", label: t("settings.label.tab_accounts") },
  { value: "history", label: t("settings.label.tab_history") }
]);

const keeping = useTemplateRef<{ read: () => Promise<void> }>("keeping");

// Closing the dialog with a change in it asks first (docs/web.md, 「Forms」).
const changes = useOpenedWith(
  () => ({ mode: draft.mode, handle: draft.mode === "own" ? draft.handle : "", node: draft.mode === "node" ? draft.node : "", signIn: JSON.stringify(draft.signIn) }),
  { open: editing }
);


// The pack's words for the sign-in fields a service may declare, by the field's name.
const FIELD_WORDS: Readonly<Record<string, string>> = {
  login: "messengers.label.field_login",
  password: "messengers.label.field_password",
  phone: "messengers.label.field_phone",
  code: "messengers.label.field_code",
  token: "messengers.label.field_token"
};

// A field whose value is a credential as much as a name is: shown as dots, and typed again to be changed.
function held(field: string): boolean {
  return field.includes("password") || field.includes("token");
}

// What the dialog may have words of its own for: the sign-in note before the fields, the same note once the
// values are kept, and what has to stand on the node for a node account to work.
type Said = "ask" | "kept" | "needs";

// The general sentence for each, which the pack's own for a service stands in front of where it holds one.
const GENERAL: Record<Said, string> = {
  ask: "messengers.message.sign_in_ask",
  kept: "messengers.message.sign_in_kept",
  needs: "messengers.message.node_needs"
};

// The sentences a service has words of its own for, by the service's key. A service opened by a value the reader
// supplies, rather than by a sign-in walked for them and an app installed where it connects, has its own to say
// so: Discord's asks for the account's login and password and says what automating one costs.
const SERVICE_WORDS: Readonly<Record<string, Record<Said, string>>> = {
  discord: {
    ask: "messengers.message.discord_ask",
    kept: "messengers.message.discord_kept",
    needs: "messengers.message.discord_needs"
  }
};

// One sentence of the dialog, in the pack's words for the service being changed where the pack holds any and the
// general ones else.
function said(kind: Said): string {
  const service = editingItem.value?.service;
  const words = service === undefined || !Object.hasOwn(SERVICE_WORDS, service) ? undefined : SERVICE_WORDS[service];
  const own = words === undefined ? undefined : words[kind];

  // A node service a unit declared is a program on the PC, never a messenger.
  if (own === undefined && kind === "needs" && editingItem.value?.label) return t("messengers.message.node_service_needs");

  return own === undefined ? t(GENERAL[kind]) : t(own);
}

// A sign-in field by the pack's word for it where the pack holds one, else by its name as the service declares it.
function fieldLabel(field: string): string {
  const key = Object.hasOwn(FIELD_WORDS, field) ? FIELD_WORDS[field] : undefined;

  return key === undefined ? field : t(key);
}

// The ways the service being changed reads an account, and none; a service naming no way offers both.
const modes = computed(() => {
  const ways = editingItem.value?.accountWays ?? [];
  const offers = (way: string) => ways.length === 0 || ways.includes(way);

  return [
    { label: t("messengers.label.mode_none"), value: "none" },
    ...(offers("own") ? [{ label: t("messengers.label.mode_own"), value: "own" }] : []),
    ...(offers("node") ? [{ label: t("messengers.label.mode_node"), value: "node" }] : [])
  ];
});

// A service by the name its declaration gives, else as the console names a chat road by its key.
function nameOf(item: Item): string {
  return item.label ?? roadName(t, item.service);
}

// A node's label with its host name after it in brackets, where the host says more than the label does.
function shownAs(one: Node): string {
  const host = one.host?.trim() ?? "";

  return host === "" || host.toLowerCase() === one.label.trim().toLowerCase() ? one.label : t("messengers.label.node_host", { node: one.label, host });
}

// A node by the label it is shown by, or its name where the reader reaches no node of that name.
function labelOf(node: string): string {
  const found = nodes.value?.find((one) => one.node === node);

  return found === undefined ? node : shownAs(found);
}

// A node an account names that the reader's nodes, read as they stand, no longer hold; never one where they could not
// be read.
function goneFrom(account: Account | null | undefined): string | null {
  const named = account?.mode === "node" ? account.node : null;

  if (named === null || named === undefined || named === "" || nodes.value === null) return null;

  return nodes.value.some((one) => one.node === named) ? null : named;
}

// The account being changed names a node the reader no longer reaches: kept in the choice, marked so, until they choose.
const goneNode = computed(() => goneFrom(editingItem.value?.account));

const nodeChoices = computed(() => [
  ...(goneNode.value === null ? [] : [{ label: t("messengers.label.node_gone", { node: goneNode.value }), value: goneNode.value }]),
  ...(nodes.value ?? []).map((one) => ({ label: one.node === editingItem.value?.startsOn ? t("messengers.label.node_default", { node: shownAs(one) }) : shownAs(one), value: one.node }))
]);

// What a row says of its service: that the organisation does not let the reader use it, or the account set there.
function summary(item: Item): string {
  if (!item.offered) return t("messengers.label.not_offered");
  // A node service set to nothing is read on the node it starts on, which the row shows as the value it runs on.
  if (item.account === null && item.label && item.startsOn) return t("messengers.label.node_summary", { node: t("messengers.label.node_default", { node: labelOf(item.startsOn) }) });
  if (item.account === null) return t("messengers.label.mode_none");
  if (item.account.mode === "own") return item.account.handle ? t("messengers.label.own_summary", { handle: item.account.handle }) : t("messengers.label.mode_own");

  if (!item.account.node) return t("messengers.label.mode_node");
  if (goneFrom(item.account) !== null) return t("messengers.label.node_summary_gone", { node: item.account.node });

  return t("messengers.label.node_summary", { node: labelOf(item.account.node) });
}

// The node a draft starts on: the one the account names, reached or not, so nothing replaces it unasked, else the one
// the service connects an account naming none from.
function startingNode(item: Item): string {
  return item.account?.node ?? item.startsOn ?? "";
}

function open(item: Item): void {
  editingItem.value = item;
  draft.mode = item.account?.mode ?? "none";
  draft.handle = item.account?.handle ?? "";
  draft.node = startingNode(item);
  draft.signIn = Object.fromEntries((item.signIn?.fields ?? []).map((field) => [field, ""]));
  refused.value = "";
  editing.value = true;
}

async function read(): Promise<void> {
  try {
    const read = await $fetch<{ items: Item[]; nodes?: Node[] | null }>("/api/account/messengers");

    nodes.value = read.nodes ?? null;
    items.value = read.items;
    failed.value = "";
  } catch (error) {
    failed.value = failureText(error, t("messengers.error.read_failed"));
  }
}

// The draft saved, a way of none taking the account away; the dialog closes and the section is read again as it
// stands, or stays open with the refusal under the form.
async function save(): Promise<void> {
  const service = editingItem.value?.service;

  if (service === undefined || !changes.dirty.value) return;

  saving.value = true;
  refused.value = "";

  try {
    const path = `/api/account/messengers/${encodeURIComponent(service)}`;

    if (draft.mode === "none") await $fetch(path, { method: "DELETE" });
    else await $fetch(path, { method: "PUT", body: { mode: draft.mode, handle: draft.handle, node: draft.mode === "node" ? draft.node : undefined, signIn: draft.signIn } });

    editing.value = false;
    await Promise.all([read(), keeping.value?.read()]);
  } catch (error) {
    refused.value = failureText(error, t("messengers.error.save_failed"));
  } finally {
    saving.value = false;
  }
}

onMounted(() => {
  void read();
});
</script>
