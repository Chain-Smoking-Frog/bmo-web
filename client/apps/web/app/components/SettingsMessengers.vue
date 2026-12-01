<template>
  <!-- The messengers section (docs/web.md, 「Settings」, the messengers section): every chat service the receiver lists
       as a row, with the messenger account the reader uses there, their own login or the one signed in on a node they
       reach; a service their organisation does not let them use is marked so and takes no account. A service it does
       is changed in a dialog of its own, which asks before a change is thrown away: the way of the account, the name of
       their own login, the node it connects from with their default taken until they choose, and the guide a service
       declares, as Telegram's app registration. Under them, the administrator alone is shown whether each chat service's
       rooms not added are kept. -->
  <div class="flex flex-col gap-4" data-settings-messengers :aria-busy="saving">
    <p class="text-sm text-toned">{{ $t("messengers.message.intro") }}</p>

    <ContentSkeleton v-if="items === null && failed === ''" :rows="2" :label="$t('messengers.status.loading')">
      <SkeletonLine width="w-1/2" />
    </ContentSkeleton>

    <SettingsGroup v-else-if="items !== null" data-messenger-rows>
      <SettingsRow v-for="item in items" :key="item.service" :label="roadName(t, item.service)" :description="summary(item)" :data-messenger="item.service">
        <UButton v-if="item.offered" color="neutral" variant="outline" :label="$t('messengers.action.change')" data-messenger-edit @click="open(item)" />
      </SettingsRow>
    </SettingsGroup>

    <p v-if="failed !== ''" role="alert" class="break-words text-sm text-error">{{ failed }}</p>

    <SettingsMessengerKeeping />

    <SettingsDialog v-model:open="editing" :title="editingItem === null ? '' : roadName(t, editingItem.service)" :dirty="changes">
      <UForm id="messenger-form" :state="draft" class="flex flex-col gap-4" data-messenger-form @submit="save">
        <UFormField :label="$t('messengers.label.way')" name="mode">
          <ChoiceSelect
            v-model="draft.mode"
            :items="modes"
            value-key="value"
            :aria-label="$t('messengers.label.mode', { service: editingItem === null ? '' : roadName(t, editingItem.service) })"
            class="w-full"
            data-messenger-mode
          />
        </UFormField>

        <UFormField v-if="draft.mode === 'own'" :label="$t('messengers.label.handle_name')" name="handle" :hint="$t('common.label.optional')">
          <UInput v-model="draft.handle" class="w-full" data-messenger-handle />
        </UFormField>

        <template v-if="draft.mode === 'node'">
          <UFormField v-if="nodes.length > 0" :label="$t('messengers.label.node_field')" name="node">
            <ChoiceSelect
              v-model="draft.node"
              :items="nodeChoices"
              value-key="value"
              :aria-label="$t('messengers.label.node', { service: editingItem === null ? '' : roadName(t, editingItem.service) })"
              class="w-full"
              data-messenger-node
            />
          </UFormField>
          <p v-else class="text-sm text-toned" data-messenger-no-node>{{ $t("messengers.message.no_node") }}</p>
          <p class="text-sm text-toned">{{ $t("messengers.message.node_needs") }}</p>
        </template>

        <p v-if="editingItem?.registration" class="text-sm text-toned" data-messenger-registration>
          {{ $t("messengers.message.registration", { service: roadName(t, editingItem.service), url: editingItem.registration.url, fields: editingItem.registration.fields.join(", ") }) }}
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
  default: boolean;
}

interface Item {
  service: string;
  offered: boolean;
  account: Account | null;
  registration?: { url: string; fields: string[] } | null;
}

type Mode = "own" | "node" | "none";

const { t } = useI18n();

const items = ref<Item[] | null>(null);
const nodes = ref<Node[]>([]);
const failed = ref("");
const editing = ref(false);
const editingItem = ref<Item | null>(null);
const draft = reactive<{ mode: Mode; handle: string; node: string }>({ mode: "none", handle: "", node: "" });
const saving = ref(false);
const refused = ref("");

// Closing the dialog with a change in it asks first (docs/web.md, 「Forms」).
const changes = useOpenedWith(() => ({ mode: draft.mode, handle: draft.mode === "own" ? draft.handle : "", node: draft.mode === "node" ? draft.node : "" }), { open: editing });

const modes = computed(() => [
  { label: t("messengers.label.mode_none"), value: "none" },
  { label: t("messengers.label.mode_own"), value: "own" },
  { label: t("messengers.label.mode_node"), value: "node" }
]);

const nodeChoices = computed(() =>
  nodes.value.map((one) => ({ label: one.default ? t("messengers.label.node_default", { node: one.node }) : one.node, value: one.node }))
);

// What a row says of its service: that the organisation does not let the reader use it, or the account set there.
function summary(item: Item): string {
  if (!item.offered) return t("messengers.label.not_offered");
  if (item.account === null) return t("messengers.label.mode_none");
  if (item.account.mode === "own") return item.account.handle ? t("messengers.label.own_summary", { handle: item.account.handle }) : t("messengers.label.mode_own");

  return item.account.node ? t("messengers.label.node_summary", { node: item.account.node }) : t("messengers.label.mode_node");
}

// The node a draft starts on: the one the account names, else the reader's default, else the first they reach.
function startingNode(account: Account | null): string {
  return account?.node ?? nodes.value.find((one) => one.default)?.node ?? nodes.value[0]?.node ?? "";
}

function open(item: Item): void {
  editingItem.value = item;
  draft.mode = item.account?.mode ?? "none";
  draft.handle = item.account?.handle ?? "";
  draft.node = startingNode(item.account);
  refused.value = "";
  editing.value = true;
}

async function read(): Promise<void> {
  try {
    const read = await $fetch<{ items: Item[]; nodes: Node[] }>("/api/account/messengers");

    nodes.value = read.nodes;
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
    else await $fetch(path, { method: "PUT", body: { mode: draft.mode, handle: draft.handle, node: draft.mode === "node" ? draft.node : undefined } });

    editing.value = false;
    await read();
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
