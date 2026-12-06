<template>
  <!-- A person's machine (docs/web.md, 「System and organisation」, its chart; docs/accounts.md, 「Invitations and a person's
       machine」): the one their account is bound to, bound to another — the one named, or a fresh name — with its
       installs until it attaches, declared co-owned where it stands so other accounts may be bound to it too, or taken
       away; the further machines the account is designated onto beside it, each taken off, and one added by its name;
       and the account's default node, shown on the machine marked and moved by any other's mark. The chart and the
       people tab open the same dialog. Binding, a fresh machine's installs and taking the machine away are the
       administrator's; the declaration, the designations and the default stand for every reader who opens it, a
       company's head among them, agency judging each in the reader's name. -->
  <SettingsDialog v-model:open="open" :title="props.user === null ? '' : $t('organization.label.machine', { name: props.name })" :dirty="dirty">
    <div class="flex flex-col gap-4">
      <ContentSkeleton v-if="machine === null && machineFailure === ''" :rows="1" :label="$t('organization.status.loading')">
        <SkeletonLine width="w-1/2" />
      </ContentSkeleton>
      <template v-else>
        <div v-if="machine !== null" class="flex items-center gap-2" data-machine>
          <template v-if="machine.agent !== undefined && machine.agent !== null">
            <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
              <code class="min-w-0 truncate text-sm">{{ machine.agent }}</code>
              <UBadge :color="machine.attached ? 'success' : 'warning'" variant="subtle" :label="machine.attached ? $t('organization.status.attached') : $t('organization.status.waiting')" />
              <UBadge v-if="machine.attached && machine.kind != null" color="neutral" variant="subtle" :label="$t(machine.kind === 'desktop' ? 'machines.label.desktop' : 'machines.label.installed')" data-machine-kind />
              <UBadge v-if="settled && machine.coOwned" color="neutral" variant="subtle" :label="$t('organization.status.co_owned')" data-machine-co-owned-state />
              <UBadge v-if="settled && machine.default" color="primary" variant="subtle" :label="$t('organization.status.default_node')" data-default-state />
            </div>
            <IconButton
              v-if="settled && machine.node !== null && !machine.default"
              icon="i-material-symbols-star-outline"
              :label="$t('organization.action.make_default')"
              :loading="machineBusy === `default:${machine.node}`"
              :disabled="machineBusy !== null"
              data-machine-default
              @click="void markDefault(machine.node)"
            />
          </template>
          <EmptyState v-else :text="$t('organization.label.machine_none')" />
        </div>

        <!-- The code the person's desktop app shows, approved for their account from here while the machine is not
             connected, so a person who cannot sign in and holds no invitation link is connected all the same
             (docs/accounts.md, 「Desktop pairing」). -->
        <form v-if="administrator && machine !== null && !machine.attached" class="flex flex-col gap-2" data-machine-app-code @submit.prevent="void pairApp()">
          <!-- The button stands beside the code's box, and the field's line under both. -->
          <UFormField :label="$t('organization.label.app_code')" :help="$t('organization.message.app_code')">
            <div class="flex min-w-0 gap-2">
              <UInput v-model="appCode" class="min-w-0 flex-1 font-mono uppercase" autocomplete="off" spellcheck="false" placeholder="XXXX-XXXX" data-machine-app-code-input />
              <UButton type="submit" :label="$t('organization.action.app_connect')" :loading="machineBusy === 'pair'" :disabled="machineBusy !== null || appCode.trim() === ''" data-machine-app-connect />
            </div>
          </UFormField>
          <p v-if="appPaired" role="status" class="break-keep text-sm text-toned" data-machine-app-paired>{{ $t("organization.status.app_paired") }}</p>
        </form>

        <UFormField v-if="administrator" :label="$t('organization.label.machine_name')">
          <UInput v-model="machineName" :placeholder="$t('organization.label.machine_name_placeholder')" class="w-full" />
        </UFormField>

        <USwitch
          v-if="administrator"
          v-model="machineCoOwned"
          :label="$t('organization.label.machine_co_owned')"
          :description="$t('organization.label.machine_co_owned_help')"
          :ui="{ description: 'break-keep whitespace-pre-line' }"
          data-machine-co-owned
        />

        <div v-if="installs.length > 0" class="flex flex-col gap-2">
          <p class="whitespace-pre-line break-keep break-words text-sm">{{ $t("organization.message.install") }}</p>
          <div v-for="install in installs" :key="install.label" class="flex flex-col gap-1">
            <span class="text-sm font-medium">{{ install.label }}</span>
            <div class="flex items-start gap-2">
              <code class="min-w-0 flex-1 break-all rounded-md bg-elevated p-2 text-sm">{{ install.line }}</code>
              <IconButton
                :icon="copied === install.line ? 'i-material-symbols-check' : 'i-material-symbols-content-copy-outline'"
                :label="copied === install.line ? $t('common.status.copied') : $t('common.action.copy')"
                data-install-copy
                @click="copy(install.line)"
              />
            </div>
          </div>
        </div>

        <section v-if="machine !== null" class="flex flex-col gap-2" :aria-label="$t('organization.label.designations')" data-designations>
          <h3 class="text-sm font-medium">{{ $t("organization.label.designations") }}</h3>
          <ul v-if="machine.designations.length > 0" class="flex flex-col gap-1">
            <li v-for="designation in machine.designations" :key="designation.node" class="flex items-center gap-2" data-designation>
              <!-- The node by the node service's label, a person's words, else by its name in the code face; its marks
                   wrap under it on a narrow screen, the buttons kept at the row's end. -->
              <div class="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                <span v-if="designation.label !== null" class="min-w-0 truncate text-sm" :title="designation.node">{{ designation.label }}</span>
                <code v-else class="min-w-0 truncate text-sm">{{ designation.node }}</code>
                <UBadge :color="designation.attached ? 'success' : 'warning'" variant="subtle" :label="designation.attached ? $t('organization.status.attached') : $t('organization.status.waiting')" />
                <UBadge v-if="designation.own" color="neutral" variant="subtle" :label="$t('organization.status.own_node')" data-own-state />
                <UBadge v-if="designation.default" color="primary" variant="subtle" :label="$t('organization.status.default_node')" data-default-state />
              </div>
              <IconButton
                v-if="!designation.default"
                icon="i-material-symbols-star-outline"
                :label="$t('organization.action.make_default')"
                :loading="machineBusy === `default:${designation.node}`"
                :disabled="machineBusy !== null"
                data-designation-default
                @click="void markDefault(designation.node)"
              />
              <IconButton
                icon="i-material-symbols-link-off"
                :label="$t('organization.action.undesignate')"
                :loading="machineBusy === `undesignate:${designation.node}`"
                :disabled="machineBusy !== null"
                data-designation-remove
                @click="void undesignate(designation.node)"
              />
            </li>
          </ul>
          <EmptyState v-else :text="$t('organization.label.designation_none')" />
          <div class="flex items-end gap-2">
            <UFormField :label="$t('organization.label.node_name')" class="min-w-0 flex-1">
              <UInput v-model="designationName" class="w-full" data-designation-name @keydown.enter.prevent="void designate()" />
            </UFormField>
            <UButton
              color="neutral"
              variant="subtle"
              :label="$t('organization.action.designate')"
              :loading="machineBusy === 'designate'"
              :disabled="machineBusy !== null || designationName.trim() === ''"
              data-designation-add
              @click="void designate()"
            />
          </div>
        </section>

        <UAlert v-if="machineFailure !== ''" color="error" variant="subtle" :description="machineFailure" />
      </template>
    </div>

    <template #footer>
      <!-- Taking the machine away is asked where its button stands, the foot holding the question alone while it
           stands: the machine named and what becomes of it, the way out first and the way through last. -->
      <div
        v-if="asking && bound"
        role="group"
        :aria-label="$t('organization.title.unbind', { name: machine?.agent })"
        class="flex w-full flex-col gap-2 border-s-2 border-error ps-3 text-sm"
        data-machine-unbind-ask
      >
        <i18n-t keypath="organization.title.unbind" tag="p" scope="global" class="break-keep break-words text-highlighted">
          <template #name>
            <span class="font-mono">{{ machine?.agent }}</span>
          </template>
        </i18n-t>
        <p class="whitespace-pre-line break-keep break-words text-toned">{{ unbindEffect }}</p>
        <div class="flex flex-wrap items-center justify-end gap-2">
          <UButton ref="cancelButton" color="neutral" variant="ghost" :label="$t('common.action.cancel')" :disabled="machineBusy === 'unbind'" @click="void cancel()" />
          <UButton color="error" :label="$t('organization.action.unbind_confirm')" :loading="machineBusy === 'unbind'" data-machine-unbind-confirm @click="void unbind()" />
        </div>
      </div>
      <template v-else>
        <UButton
          v-if="bound && administrator"
          ref="unbindButton"
          color="error"
          variant="ghost"
          :label="$t('organization.action.unbind')"
          :disabled="machineBusy !== null"
          data-machine-unbind
          @click="void ask()"
        />
        <UButton
          v-if="bound && settled"
          color="neutral"
          variant="ghost"
          :label="machine?.coOwned ? $t('organization.action.co_own_off') : $t('organization.action.co_own')"
          :loading="machineBusy === 'coOwn'"
          :disabled="machineBusy !== null"
          data-machine-co-own
          @click="coOwn"
        />
        <UButton v-if="waiting && administrator" color="neutral" variant="subtle" :label="$t('organization.action.check')" :loading="machineBusy === 'check'" :disabled="machineBusy !== null" @click="check" />
        <UButton
          v-if="administrator"
          ref="bindButton"
          :label="bound ? $t('organization.action.rebind') : $t('organization.action.bind')"
          :loading="machineBusy === 'bind'"
          :disabled="machineBusy !== null || machine === null"
          @click="bind"
        />
      </template>
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useIsland } from "bmo-ui/app/domain/island";

import { useAdministrator } from "~/domain/access";
import { copyText } from "~/domain/copy";
import { leaveEffectKey } from "~/domain/machine-unlink";

import type { PersonNodes } from "#shared/person-machine";
import type { Rebound, UserNode } from "@web/server-client";

// The machine as the console's server answers it: the binding, with agency's records of the person's nodes beside it.
type Machine = UserNode & PersonNodes;

interface Props {
  // The person whose machine it is, and the name they are shown by.
  user: string | null;
  name: string;
}

const props = defineProps<Props>();
// Said once a change of the machine went through: bound, co-owned or no longer, marked the default, attached, or
// taken away.
const emit = defineEmits<{ changed: [] }>();
const open = defineModel<boolean>("open", { default: false });

const { t } = useI18n();
const island = useIsland(t);
const administrator = useAdministrator();

// What the service says of the machine, and the installs of the machine just bound while it has not attached.
const machine = ref<Machine | null>(null);
const machineName = ref("");
const machineCoOwned = ref(false);
const rebound = ref<Rebound | null>(null);
const machineFailure = ref("");
const machineBusy = ref<"bind" | "unbind" | "check" | "coOwn" | "pair" | "designate" | `undesignate:${string}` | `default:${string}` | null>(null);
// The code the person's desktop app shows, and whether one was approved and the app is now waited for.
const appCode = ref("");
const appPaired = ref(false);
// The name of the further machine to designate the account onto.
const designationName = ref("");
const copied = ref<string | null>(null);
// Whether the foot stands as the question of taking the machine away, and the buttons the keyboard's place moves among.
const asking = ref(false);
const unbindButton = useTemplateRef<{ $el: HTMLElement }>("unbindButton");
const cancelButton = useTemplateRef<{ $el: HTMLElement }>("cancelButton");
const bindButton = useTemplateRef<{ $el: HTMLElement }>("bindButton");
let machineTimer: ReturnType<typeof setInterval> | undefined;

// A name typed or the co-owned switch thrown and not yet sent asks before the dialog closes; taken back, it asks
// nothing.
const dirty = computed(() => machineName.value.trim() !== "" || machineCoOwned.value || designationName.value.trim() !== "" || appCode.value.trim() !== "");
const bound = computed(() => typeof machine.value?.agent === "string");
const waiting = computed(() => bound.value && machine.value?.attached === false);
// Whether agency's record names the bound machine, so its marks may be changed.
const settled = computed(() => machine.value?.nodeSettled === true);
const installs = computed(() =>
  rebound.value === null || !waiting.value || rebound.value.agent !== machine.value?.agent
    ? []
    : [
        { label: t("organization.label.linux"), line: rebound.value.install.linux },
        { label: t("organization.label.windows"), line: rebound.value.install.windows }
      ]
);

function machinePath(): string {
  return `/api/organization/users/${encodeURIComponent(props.user ?? "")}/node`;
}

function designationsPath(): string {
  return `/api/organization/users/${encodeURIComponent(props.user ?? "")}/nodes`;
}

function stopWatching(): void {
  if (machineTimer !== undefined) clearInterval(machineTimer);
  machineTimer = undefined;
}

async function readMachine(): Promise<void> {
  try {
    machine.value = await $fetch<Machine>(machinePath());
  } catch (error) {
    machineFailure.value = failureText(error, t("organization.error.failed"));
  }
}

// Every opening starts from what the service holds now.
watch(
  open,
  (now) => {
    stopWatching();

    if (!now || props.user === null) return;

    machine.value = null;
    machineName.value = "";
    machineCoOwned.value = false;
    appCode.value = "";
    appPaired.value = false;
    designationName.value = "";
    rebound.value = null;
    machineFailure.value = "";
    asking.value = false;
    void readMachine();
  },
  { immediate: true }
);

// The machine just bound is asked after every few seconds until it attaches, and at once when the check is pressed;
// attached, the console's server sets it as the person's node in agency.
async function check(): Promise<void> {
  machineBusy.value = "check";
  machineFailure.value = "";
  try {
    const proven = await $fetch<UserNode>(`${machinePath()}/proof`, { method: "POST" });

    if (proven.attached) {
      stopWatching();
      appPaired.value = false;
      await readMachine();
      emit("changed");
    }
  } catch (error) {
    machineFailure.value = failureText(error, t("organization.error.failed"));
  } finally {
    machineBusy.value = null;
  }
}

// The person's app approved by its code for the account's machine, a fresh binding where it is bound to none; the
// machine is then asked after every few seconds until the app attaches, as a machine just bound is.
async function pairApp(): Promise<void> {
  stopWatching();
  machineBusy.value = "pair";
  machineFailure.value = "";
  try {
    await $fetch(`${machinePath()}/pair`, { method: "POST", body: { code: appCode.value.trim() } });
    appCode.value = "";
    appPaired.value = true;
    machineTimer = setInterval(() => void check(), MACHINE_CHECK_MS);
    emit("changed");
  } catch (error) {
    machineFailure.value = failureText(error, t("organization.error.failed"));
  } finally {
    machineBusy.value = null;
  }
  await readMachine();
}

async function bind(): Promise<void> {
  stopWatching();
  machineBusy.value = "bind";
  machineFailure.value = "";
  try {
    const name = machineName.value.trim();

    const binding = { ...(name === "" ? {} : { agent: name }), ...(machineCoOwned.value ? { coOwned: true } : {}) };

    rebound.value = await $fetch<Rebound>(machinePath(), { method: "PUT", body: binding });
    machineName.value = "";
    machineCoOwned.value = false;
    if (!rebound.value.attached) machineTimer = setInterval(() => void check(), MACHINE_CHECK_MS);
    emit("changed");
  } catch (error) {
    machineFailure.value = failureText(error, t("organization.error.failed"));
  } finally {
    machineBusy.value = null;
  }
  await readMachine();
}

// The machine already bound declared co-owned in agency's record of it, so other accounts may stand on it too, or no
// longer co-owned.
async function coOwn(): Promise<void> {
  machineBusy.value = "coOwn";
  machineFailure.value = "";
  try {
    machine.value = await $fetch<Machine>(`${machinePath()}/co-owned`, { method: "PUT", body: { coOwned: machine.value?.coOwned !== true } });
    emit("changed");
  } catch (error) {
    machineFailure.value = failureText(error, t("organization.error.failed"));
  } finally {
    machineBusy.value = null;
  }
}

// One of the account's nodes, the bound machine's or a designation, marked its default in agency at once, the mark
// moving off the one that held it.
async function markDefault(node: string): Promise<void> {
  machineBusy.value = `default:${node}`;
  machineFailure.value = "";
  try {
    machine.value = await $fetch<Machine>(`${designationsPath()}/${encodeURIComponent(node)}/default`, { method: "PUT" });
    emit("changed");
  } catch (error) {
    machineFailure.value = failureText(error, t("organization.error.failed"));
  } finally {
    machineBusy.value = null;
  }
}

// The account designated onto the node named, co-owned, beside its own, set in agency at once.
async function designate(): Promise<void> {
  const name = designationName.value.trim();

  if (name === "" || machineBusy.value !== null) return;
  machineBusy.value = "designate";
  machineFailure.value = "";
  try {
    machine.value = await $fetch<Machine>(`${designationsPath()}/${encodeURIComponent(name)}`, { method: "PUT" });
    designationName.value = "";
    emit("changed");
  } catch (error) {
    machineFailure.value = failureText(error, t("organization.error.failed"));
  } finally {
    machineBusy.value = null;
  }
}

// A designation taken away at once, its record in agency.
async function undesignate(node: string): Promise<void> {
  machineBusy.value = `undesignate:${node}`;
  machineFailure.value = "";
  try {
    await $fetch(`${designationsPath()}/${encodeURIComponent(node)}`, { method: "DELETE" });
    emit("changed");
  } catch (error) {
    machineFailure.value = failureText(error, t("organization.error.failed"));
  } finally {
    machineBusy.value = null;
  }
  await readMachine();
}

// What taking the machine away does: the person's BMO and agents leave it, and, where it is sent a leave, how its
// program ends, each sentence on its own line.
const unbindEffect = computed(() => {
  const leave = leaveEffectKey(machine.value);

  return [t("organization.message.unbind"), ...(leave === null ? [] : [t(leave)])].join("\n");
});

// The question opened where its button stands, the keyboard's place handed to its way out; closed, it goes back to the
// button, or to binding once the machine is gone.
async function ask(): Promise<void> {
  machineFailure.value = "";
  asking.value = true;
  await nextTick();
  cancelButton.value?.$el.focus();
}

async function cancel(): Promise<void> {
  asking.value = false;
  await nextTick();
  unbindButton.value?.$el.focus();
}

async function unbind(): Promise<void> {
  stopWatching();
  machineBusy.value = "unbind";
  machineFailure.value = "";
  try {
    await $fetch(machinePath(), { method: "DELETE" });
    rebound.value = null;
    emit("changed");
  } catch (error) {
    machineFailure.value = failureText(error, t("organization.error.failed"));
  } finally {
    machineBusy.value = null;
  }
  await readMachine();
  asking.value = false;
  await nextTick();
  (bound.value ? unbindButton : bindButton).value?.$el.focus();
}

// How often a machine just bound is asked after while it has not attached.
const MACHINE_CHECK_MS = 5_000;

// The install line copied last carries a check in place of its copy mark; a copy the browser refuses says so on the
// island, since nothing in the dialog would show it.
async function copy(text: string): Promise<void> {
  if (await copyText(text)) {
    copied.value = text;
  } else {
    copied.value = null;
    island.say({ title: t("common.error.copy_failed"), tone: "error" });
  }
}

onBeforeUnmount(stopWatching);
</script>
