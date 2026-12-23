<template>
  <!-- The machine section (docs/web.md, 「Settings」, the machine section): the reader's machines as a list, the
       machine their account is connected to first, as the account service answers it, read each time the section
       opens, and the nodes they stand on beside it, each line with the host and what the PC is as its last reading
       says. Each line carries what the reader may do with it: mark it the default node, give it another name where it
       is their own PC, and take it away, asked first. Once agency's record names the bound
       machine, it is declared co-owned or no longer at once in agency, which judges that and the default in the
       reader's name. A person connects their machine through the desktop app, or adds a node to their account by one
       install line from Add node; connecting an account to another machine is the administrator's. -->
  <SettingsGroup data-machines>
    <FailedRead v-if="failure !== ''" class="py-3" :message="failure" :reading="reading" @retry="void read()" />
    <SettingsRow v-else-if="node !== null && items.length === 0" data-machines-none :label="$t('machines.label.none')" :description="$t('machines.message.none')">
      <UButton to="/desktop" color="neutral" variant="outline" icon="i-material-symbols-download" :label="$t('machines.action.desktop')" />
    </SettingsRow>
    <SkeletonStatus v-else-if="node === null" as="div" :label="$t('machines.status.loading')">
      <div v-for="one in 2" :key="one" class="flex flex-col gap-2 py-3">
        <SkeletonBar class="h-4 w-1/3" />
        <SkeletonBar class="h-3 w-2/3" />
      </div>
    </SkeletonStatus>
    <div v-else data-machine-list>
      <SettingsList :rows="items" :columns="columns" :row-key="(item: MachineItem) => item.key" :fields="fields" :empty="$t('machines.label.none')" :loading-label="$t('machines.status.loading')">
        <template #title="{ row }"><MachineName :item="row" /></template>
        <template #sub="{ row }"><span v-if="row.line !== ''" class="break-words" data-machine-facts>{{ row.line }}</span></template>
        <template #name-cell="{ row }"><MachineName :item="row.original" /></template>
        <template #facts-cell="{ row }"><span v-if="row.original.line !== ''" class="break-words" data-machine-facts>{{ row.original.line }}</span></template>
        <template #actions="{ row }">
          <IconButton v-if="row.node !== null && !row.default" size="sm" icon="i-material-symbols-star-outline" :label="$t('organization.action.make_default')" :loading="changing === `default:${row.node}`" :disabled="changing !== null" data-machine-make-default @click="void markDefault(row.node)" />
          <IconButton v-if="row.node !== null && row.mine" size="sm" icon="i-material-symbols-edit-outline" :label="$t('organization.action.rename')" :disabled="changing !== null" data-machine-rename @click="startRenaming(row)" />
          <IconButton size="sm" icon="i-material-symbols-link-off" :label="row.mine || row.bound ? $t('machines.action.unbind_confirm') : $t('organization.action.undesignate')" :disabled="changing !== null || unbinding" :loading="unbinding && leaving === row.key" data-machine-disconnect @click="void disconnect(row)" />
        </template>
      </SettingsList>
    </div>
    <template v-if="node !== null && failure === ''">
      <SettingsRow v-if="node.nodeSettled === true" :label="$t('machines.label.co_owned_switch')" :description="$t('organization.label.machine_co_owned_help')" data-machine-co-owned>
        <USwitch :model-value="node.coOwned === true" :loading="changing === 'coOwned'" :disabled="changing !== null" :aria-label="$t('machines.label.co_owned_switch')" @update:model-value="(on: boolean) => void coOwn(on)" />
      </SettingsRow>
      <p v-if="changeFailure !== ''" role="alert" class="pb-3 text-sm text-error" data-machine-change-failure>{{ changeFailure }}</p>
    </template>
    <SettingsRow v-if="node !== null && failure === ''" :label="$t('machines.action.add_node')" :description="$t('machines.message.add_node_row')" data-machine-add-node>
      <UButton color="neutral" variant="outline" icon="i-material-symbols-add" :label="$t('machines.action.add_node')" @click="adding = true" />
    </SettingsRow>
    <NodeInstallDialog v-model:open="adding" @settled="void read()" />
    <SettingsDialog v-model:open="renameOpen" :title="$t('organization.action.rename')" :dirty="renameChanges">
      <form id="machine-rename-form" class="flex flex-col gap-4" data-machine-rename-form @submit.prevent="void rename()">
        <UFormField :label="$t('machines.label.node_name')" name="name">
          <UInput v-model="renameDraft" :maxlength="NODE_NAME_MOST" class="w-full" data-machine-rename-input />
        </UFormField>
        <p v-if="renameFailure !== ''" role="alert" class="text-sm text-error" data-machine-rename-failure>{{ renameFailure }}</p>
      </form>
      <template #footer="{ close }">
        <UButton color="neutral" variant="ghost" :label="$t('common.action.cancel')" @click="close()" />
        <UButton type="submit" form="machine-rename-form" :label="$t('common.action.save')" :loading="changing === 'rename'" :disabled="changing !== null || !renameChanges.dirty.value || !nodeNameFits(renameDraft)" data-machine-rename-save />
      </template>
    </SettingsDialog>
  </SettingsGroup>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { formatStamp, toUnixSeconds } from "bmo-ui/app/domain/time";

import { capacityText } from "~/domain/hardware";
import { countText } from "~/domain/numbers";
import { useConfirm } from "~/domain/confirm";
import { leaveEffectKey } from "~/domain/machine-unlink";
import { NODE_NAME_MOST, machineText, nodeNameFits, systemMachineName } from "#shared/person-machine";

import type { SearchField } from "bmo-ui/shared/search";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { MachineFacts } from "#shared/hardware";
import type { PersonNodes } from "#shared/person-machine";
import type { MachineItem } from "~/domain/machine-unlink";
import type { MachineKind, UserNode } from "@web/server-client";

// The machine as the console's server answers it: the binding, with agency's records beside it where they could be
// read.
type Machine = UserNode & Partial<PersonNodes>;

const { t } = useI18n();
const confirm = useConfirm();

const node = ref<Machine | null>(null);
// What each node's last reading says of its PC, by the node's name; none read yet reads as none.
const facts = ref<Record<string, MachineFacts>>({});
// How often the section reads the machine again while its node has not landed in agency.
const SETTLING_READ_MS = 5_000;
let settlingTimer: ReturnType<typeof setTimeout> | undefined;

// Waiting while the hub holds it not, being checked while the hub holds it and agency's record does not name it yet,
// and connected once it does or where agency could not be read (docs/web.md, 「Settings」, the machine section).
const state = computed(() => {
  if (node.value?.attached !== true) return { key: "waiting", color: "warning" as const, label: "machines.status.waiting" };
  if (node.value.nodeSettled === false) return { key: "settling", color: "neutral" as const, label: "machines.status.settling" };

  return { key: "attached", color: "success" as const, label: "machines.status.attached" };
});
const reading = ref(false);
const failure = ref("");
// The line being taken away, and the line whose name is being changed with its draft.
const leaving = ref<string | null>(null);
const renaming = ref<MachineItem | null>(null);
const renameDraft = ref("");
const renameFailure = ref("");
const renameOpen = computed({
  get: () => renaming.value !== null,
  set: (open: boolean) => {
    if (!open) renaming.value = null;
  }
});
const renameChanges = useOpenedWith(() => renameDraft.value, { open: renameOpen });
// The install dialog of Add node, open or not.
const adding = ref(false);
const unbinding = ref(false);
// The change of the co-owned mark, the default node, a name or a node taken away under way, and its refusal.
const changing = ref<"coOwned" | "rename" | `default:${string}` | null>(null);
const changeFailure = ref("");

// The line under a name: the host, the system, the processor with its threads and the memory the last reading names, the host left out
// where it is the name already.
function factsLine(name: string, nodeName: string | null): string {
  const one = nodeName === null ? undefined : facts.value[nodeName];

  if (one === undefined) return "";

  const host = one.host !== null && one.host.trim().toLowerCase() !== name.trim().toLowerCase() ? one.host : null;

  const threads = one.threads === null ? null : t("hardware.label.threads", { n: countText(one.threads) });

  return [host, one.os, one.cpu, threads, one.memoryKb === null ? null : capacityText(one.memoryKb)].filter((part): part is string => part !== null && part !== "").join(" · ");
}

// The reader's machines as agency's records name them, the bound machine's first, each by its label where the node
// service lists one. A machine the system named, by its name or by a label that only repeats it, is My PC, the bound
// one first and the rest numbered after it.
const items = computed<MachineItem[]>(() => {
  const one = node.value;

  if (one === null) return [];

  const settled = one.nodeSettled === true && typeof one.node === "string";
  const listed: Omit<MachineItem, "name" | "line">[] = [];
  const raw: string[] = [];

  if (typeof one.agent === "string") {
    raw.push(one.label ?? one.agent);
    listed.push({
      key: "bound",
      node: settled ? one.node! : null,
      bound: true,
      mine: settled && one.mine === true,
      coOwned: one.coOwned === true,
      default: settled && one.default === true,
      state: state.value,
      kind: one.attached && one.kind != null ? one.kind : null
    });
  }

  for (const designation of one.designations ?? []) {
    raw.push(designation.label ?? designation.node);
    listed.push({
      key: `node:${designation.node}`,
      node: designation.node,
      bound: false,
      mine: designation.mine,
      coOwned: designation.coOwned,
      default: designation.default,
      state: designation.attached ? { key: "attached", color: "success", label: "machines.status.attached" } : { key: "waiting", color: "warning", label: "machines.status.waiting" },
      kind: null
    });
  }

  let counted = 0;

  return listed.map((item, index) => {
    const name = systemMachineName(raw[index]!) ? machineText(t, raw[index]!, ++counted) : raw[index]!;
    const line = factsLine(name, item.node);
    const bound = item.bound && one.boundAt != null ? `${t("machines.label.bound_at")} ${formatStamp(toUnixSeconds(one.boundAt))}` : "";

    return { ...item, name, line: [line, bound].filter((part) => part !== "").join(" · ") };
  });
});

// What taking a line away does: for the bound machine, its BMO and agents leave it and, where it is sent a leave, how
// its program ends; for a PC of the reader's own, the PC is told to leave too; for any other node, only the account's
// place on it goes.
function effectOf(item: MachineItem): string {
  if (!item.bound) return t(item.mine && !item.coOwned ? "machines.message.disconnect_own" : "machines.message.disconnect_other");

  const leave = leaveEffectKey(node.value);

  return [t("machines.message.unbind"), ...(leave === null ? [] : [t(leave)])].join("\n");
}

// One change made at once and the machine read again from what it answers; a refusal said under the list.
async function change(what: NonNullable<typeof changing.value>, work: () => Promise<Machine>, fallback = "machines.error.failed"): Promise<boolean> {
  changing.value = what;
  changeFailure.value = "";
  try {
    node.value = await work();

    return true;
  } catch (error) {
    changeFailure.value = failureText(error, t(fallback));

    return false;
  } finally {
    changing.value = null;
  }
}

function coOwn(on: boolean): void {
  void change("coOwned", () => $fetch<Machine>("/api/me/machine/co-owned", { method: "PUT", body: { coOwned: on } }));
}

function markDefault(name: string): void {
  void change(`default:${name}`, () => $fetch<Machine>(`/api/me/machine/nodes/${encodeURIComponent(name)}/default`, { method: "PUT" }));
}

function startRenaming(item: MachineItem): void {
  renameFailure.value = "";
  renameDraft.value = item.name;
  renaming.value = item;
}

// A name given from its dialog; a refusal is said in it.
async function rename(): Promise<void> {
  const node = renaming.value?.node ?? null;

  if (node === null || !nodeNameFits(renameDraft.value)) return;

  const label = renameDraft.value.trim();

  renameFailure.value = "";

  if (await change("rename", () => $fetch<Machine>(`/api/me/machine/nodes/${encodeURIComponent(node)}/label`, { method: "PUT", body: { label } }), "machines.error.rename_failed")) renaming.value = null;
  else {
    renameFailure.value = changeFailure.value;
    changeFailure.value = "";
  }
}

async function read(): Promise<void> {
  reading.value = true;
  try {
    node.value = await $fetch<Machine>("/api/me/machine");
    failure.value = "";
    clearTimeout(settlingTimer);
    if (state.value.key === "settling") settlingTimer = setTimeout(() => void read(), SETTLING_READ_MS);
    void readFacts();
  } catch (error) {
    failure.value = failureText(error, t("machines.error.failed"));
  } finally {
    reading.value = false;
  }
}

// What the readings say of the reader's machines, read apart so the list stands without them; where they cannot be
// read, the lines stand with their names alone.
async function readFacts(): Promise<void> {
  facts.value = await $fetch<Record<string, MachineFacts>>("/api/me/machine/facts").catch(() => ({}));
}

// The line taken away once the reader goes through, and the section read again; a refusal is said under the list. The
// bound machine goes by the route that unbinds it, any other node by its own.
async function disconnect(item: MachineItem): Promise<void> {
  const own = item.mine || item.bound;
  const asked = {
    title: t("machines.title.unbind", { name: item.name }),
    effect: effectOf(item),
    confirm: own ? t("machines.action.unbind_confirm") : t("organization.action.undesignate")
  };

  if (!(await confirm(asked))) return;

  leaving.value = item.key;
  unbinding.value = true;
  changeFailure.value = "";
  try {
    if (item.bound) {
      await $fetch("/api/me/machine", { method: "DELETE" });
    } else if (item.node !== null) {
      node.value = await $fetch<Machine>(`/api/me/machine/nodes/${encodeURIComponent(item.node)}`, { method: "DELETE" });
    }
    await read();
  } catch (error) {
    changeFailure.value = failureText(error, t(item.bound ? "machines.error.unbind_failed" : "machines.error.disconnect_failed"));
  } finally {
    unbinding.value = false;
  }
}

const columns = computed<SettingsColumn<MachineItem>[]>(() => [
  { id: "name", header: t("common.label.name"), ceiling: 320 },
  { id: "facts", header: t("settings.label.col_facts"), ceiling: 260 }
]);
const fields = (item: MachineItem): SearchField[] => [item.name, item.line].map((text) => ({ label: "", text, shown: true }));

onMounted(() => void read());
onBeforeUnmount(() => clearTimeout(settlingTimer));
</script>
