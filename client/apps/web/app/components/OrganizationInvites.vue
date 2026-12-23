<template>
  <!-- Invitations (docs/web.md, 「System and organisation」, the invitations tab): a link made into a unit of the organisation
       chosen the reader heads, or any for the administrator, chosen from its own tree opening on the node chosen in
       the organisation tree, with the role the person
       takes there and, where the maker gives it, the person's name, in a dialog the tab row's add opens; copied with its words and when it closes,
       in the press that makes it, or by a copy of its own in the dialog where the browser refused that; the open
       ones into the organisation listed, each copied again or taken back by its two marks; the asks to share a machine
       the reader may decide are the page's other tab. While they are first read the list keeps its
       place with a skeleton, and a read that failed says why in its place. -->
  <div class="flex flex-col gap-4">
    <p v-if="part === 'links' && units !== null && treeUnits.length === 0" class="text-sm text-muted">{{ $t("invites.label.no_units") }}</p>

    <InviteShareAsks v-if="part === 'shares'" :company="company" />

    <SettingsGroup v-if="part === 'links'" :title="$t('invites.label.open')">
      <SettingsList
        :rows="loaded ? shownInvites : null"
        :columns="columns"
        :row-key="(invite: Invite) => invite.token"
        :fields="fields"
        :empty="$t('invites.label.none')"
        :loading-label="$t('invites.status.loading')"
        :failure="loaded ? '' : readFailure"
        :reading="reading"
        @retry="load"
      >
        <!-- An invitation whose account waits for its machine stays here, its link opening on the join page's
             connection, renewed in place of taken back (docs/web.md, the invitations tab). -->
        <template #title="{ row }"><span :data-invite="row.token" :data-invite-waiting="row.state === 'waiting' ? '' : undefined">{{ inviteLine(row) }}</span></template>
        <template #sub="{ row }">{{ untilLine(row) }}</template>
        <template #invite-cell="{ row, query }"><SearchText :data-invite="row.original.token" :data-invite-waiting="row.original.state === 'waiting' ? '' : undefined" :text="inviteLine(row.original)" :query="query" /></template>
        <template #until-cell="{ row }">{{ untilLine(row.original) }}</template>
        <template #actions="{ row }">
          <IconButton
            :icon="copied === row.token ? 'i-material-symbols-check' : 'i-material-symbols-content-copy-outline'"
            :label="copied === row.token ? $t('invites.status.copied') : $t('invites.action.copy')"
            data-invite-copy
            @click="copy(row)"
          />
          <IconButton
            v-if="row.state === 'waiting' && administrator"
            icon="i-material-symbols-autorenew"
            :label="$t('invites.action.renew')"
            :loading="renewing === row.token"
            :disabled="renewing !== ''"
            data-invite-renew
            @click="void renew(row)"
          />
          <IconButton v-else color="error" icon="i-material-symbols-link-off" :label="$t('invites.action.drop')" data-invite-drop @click="drop(row.token)" />
        </template>
      </SettingsList>
    </SettingsGroup>

    <p v-if="failure !== ''" role="alert" class="text-sm text-error">{{ failure }}</p>

    <SettingsDialog v-model:open="making" :title="$t('invites.label.make')" :dirty="makeChanges">
      <!-- A link made whose copy the browser refused stands in the dialog with its own copy, which a fresh press
           puts on the clipboard. -->
      <div v-if="made !== null" class="flex flex-col gap-3" data-invite-made>
        <p class="whitespace-pre-line break-keep text-sm">{{ $t("invites.message.made_uncopied") }}</p>
        <p class="whitespace-pre-line break-keep [overflow-wrap:anywhere] rounded-md bg-elevated p-2 text-sm" data-invite-made-text>{{ inviteText(made) }}</p>
      </div>
      <form v-else id="invite-form" class="flex flex-col gap-4" @submit.prevent="make">
        <UFormField :label="$t('invites.label.full_name')" name="fullName" :hint="$t('common.label.optional')">
          <UInput v-model="fullName" class="w-full" autocomplete="off" data-invite-name />
        </UFormField>

        <!-- The link's own unit, from the tree of the units the reader may invite into; the path down to the unit
             chosen reads under it. -->
        <UFormField required :label="$t('invites.label.unit')" :description="unit === null ? undefined : chosenPath" name="unit">
          <div role="group" class="overflow-x-auto [scrollbar-width:thin]" :aria-label="$t('invites.label.unit')" data-invite-unit-tree>
            <OrganizationUnitTree v-model:expanded="expanded" class="w-max min-w-full" :units="treeUnits" :chosen="unit" @choose="(id: number) => (unit = id)" />
          </div>
        </UFormField>

        <UFormField :label="$t('invites.label.role')" name="role">
          <ChoiceSelect v-model="role" :items="roleItems" value-key="value" class="w-full" :aria-label="$t('invites.label.role')" data-invite-role />
        </UFormField>

        <UFormField :label="$t('invites.label.hours')" name="hours">
          <ChoiceSelect v-model="hours" :items="spans" value-key="value" class="w-full" :aria-label="$t('invites.label.hours')" />
        </UFormField>

        <p v-if="makeFailure !== ''" role="alert" class="break-words text-sm text-error">{{ makeFailure }}</p>
      </form>

      <template #footer="{ close }">
        <template v-if="made !== null">
          <UButton :label="$t('common.action.close')" color="neutral" variant="ghost" @click="close()" />
          <UButton
            :icon="copied === made.token ? 'i-material-symbols-check' : 'i-material-symbols-content-copy-outline'"
            :label="copied === made.token ? $t('invites.status.copied') : $t('invites.action.copy')"
            data-invite-made-copy
            @click="copy(made)"
          />
        </template>
        <template v-else>
          <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
          <UButton type="submit" form="invite-form" :label="$t('invites.action.make')" :loading="busy" :disabled="busy || unit === null" />
        </template>
      </template>
    </SettingsDialog>
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";
import { useOpenedWith } from "bmo-ui/app/domain/form-save";
import { useIsland } from "bmo-ui/app/domain/island";
import { formatStamp } from "bmo-ui/app/domain/time";

import { copyPending, copyText } from "~/domain/copy";

import { companyUnits, placeOf } from "~/domain/invites";
import { UNIT_KEY, branchesAbove, unitBranches, unitPath } from "~/domain/organization";

import { useAdministrator } from "~/domain/access";
import { useConfirm } from "~/domain/confirm";

import type { SearchField } from "bmo-ui/shared/search";
import type { Organization } from "~/domain/organization";
import type { SettingsColumn } from "~/domain/settings-columns";
import type { Invite, InviteUnit } from "@web/server-client";

interface Props {
  // The organisation chosen, whose units alone a link is made into and whose links alone are listed.
  company: Organization;
  part: "links" | "shares";
}

const props = defineProps<Props>();

const { t } = useI18n();
const route = useRoute();
const island = useIsland(t);
const administrator = useAdministrator();
const config = useRuntimeConfig();

const units = ref<InviteUnit[] | null>(null);
const invites = ref<Invite[]>([]);
const unit = ref<number | null>(null);
const role = ref<"member" | "head">("member");
// The keys of the tree's branches standing open.
const expanded = ref<string[]>([]);
const hours = ref("72");
// The person's name the invitation is made for, empty where the maker gives none.
const fullName = ref("");
const busy = ref(false);
// Whether the units and the open links have been read, a read under way, and why the last read failed.
const loaded = ref(false);
const reading = ref(false);
const readFailure = ref("");
const failure = ref("");
const making = ref(false);
const makeFailure = ref("");
// The link just made whose copy the browser refused, which the dialog then shows with its own copy.
const made = ref<Invite | null>(null);
const copied = ref("");
// The invitation whose link is being made anew.
const renewing = ref("");
const confirm = useConfirm();
// The dialog asks before it closes on a choice changed from what it opened with; a link made stands as what it opened
// with from then on, since the making went through.
const makeChanges = useOpenedWith(() => ({ name: fullName.value, unit: unit.value, role: role.value, hours: hours.value, made: made.value?.token ?? "" }), { open: making });

const treeUnits = computed(() => companyUnits(units.value ?? [], props.company.id));
const shownInvites = computed(() => invites.value.filter((invite) => invite.company.id === props.company.id));
const chosenPath = computed(() =>
  unitPath(treeUnits.value, unit.value ?? Number.NaN)
    .map((one) => one.name)
    .join(" › ")
);
// A head gives no head (docs/accounts.md, 「Invitations and a person's machine」), so for them the head role stands off.
const roleItems = computed(() => [
  { label: t("organization.label.role_member"), value: "member" },
  { label: t("organization.label.role_head"), value: "head", disabled: !administrator.value }
]);

// The tree opened at its top, its first branches open, with no unit chosen.
function openTop(): void {
  unit.value = null;
  expanded.value = unitBranches(treeUnits.value).map((branch) => String(branch.unit.id));
}

const spans = computed(() => [24, 72, 168, 720].map((span) => ({ label: t("invites.label.span", { hours: span }), value: String(span) })));

function link(token: string): string {
  return `${window.location.origin}${config.app.baseURL.replace(/\/$/, "")}/join/${token}`;
}

// A failure stands until a read goes through, so a read asked again from it spins on its button.
async function load(): Promise<void> {
  reading.value = true;
  try {
    [units.value, invites.value] = await Promise.all([$fetch<InviteUnit[]>("/api/invites/units"), $fetch<Invite[]>("/api/invites")]);
    const first = !loaded.value;

    readFailure.value = "";
    loaded.value = true;
    if (first && unit.value === null) openTop();
  } catch (error) {
    readFailure.value = failureText(error, t("invites.error.failed"));
  } finally {
    reading.value = false;
  }
}

// An open invitation's line: the person it was made for where it names one, where it leads and the role it gives.
function inviteLine(invite: Invite): string {
  const parts = [placeOf(invite), t(invite.head ? "organization.label.role_head" : "organization.label.role_member")];

  return (invite.fullName ? [invite.fullName, ...parts] : parts).join(" · ");
}

const untilLine = (invite: Invite): string => (invite.state === "waiting" ? t("invites.label.waiting") : t("invites.label.until", { time: formatStamp(invite.expiresAt / 1000) }));

const columns = computed<SettingsColumn<Invite>[]>(() => [
  { id: "invite", header: t("invites.label.target"), ceiling: 360 },
  { id: "until", header: t("invites.label.state"), ceiling: 280 }
]);

const fields = (invite: Invite): SearchField[] => [{ label: "", text: inviteLine(invite), shown: true }];

// The words copied with a link: who invites whom into what, the link, and when it closes; for an invitation whose account
// waits for its machine, that the account stands and the link connects its PC.
function inviteText(invite: Invite): string {
  const words = { place: placeOf(invite), link: link(invite.token), time: formatStamp(invite.expiresAt / 1000) };

  if (invite.state === "waiting") {
    return invite.fullName ? t("invites.message.text_waiting_named", { ...words, name: invite.fullName }) : t("invites.message.text_waiting", words);
  }

  return invite.fullName ? t("invites.message.text_named", { ...words, name: invite.fullName }) : t("invites.message.text", words);
}

// A waiting invitation's link made anew once asked: the old one opens nothing from then, the row takes the new one and
// its words are copied, the copy beginning as the answer is asked so the browser still counts the press.
async function renew(invite: Invite): Promise<void> {
  const taken = await confirm({ title: t("invites.message.renew_ask"), effect: t("invites.message.renew_effect"), confirm: t("invites.action.renew") });

  if (!taken) return;

  renewing.value = invite.token;
  failure.value = "";

  const asked = $fetch<Invite>(`/api/invites/${invite.token}/renewal`, { method: "POST" });
  const copying = copyPending(asked.then(inviteText));

  try {
    const renewed = await asked;

    invites.value = invites.value.map((one) => (one.token === invite.token ? renewed : one));
    if (await copying) {
      copied.value = renewed.token;
      island.say({ title: t("invites.status.renewed") });
    } else {
      copied.value = "";
      island.say({ title: t("common.error.copy_failed"), tone: "error" });
    }
  } catch (error) {
    failure.value = failureText(error, t("invites.error.failed"));
  } finally {
    renewing.value = "";
  }
}

// An open link's words copied again; its mark turns to a check once they land, and a copy the browser refuses is said
// on the island.
async function copy(invite: Invite): Promise<void> {
  if (await copyText(inviteText(invite))) {
    copied.value = invite.token;
  } else {
    copied.value = "";
    island.say({ title: t("common.error.copy_failed"), tone: "error" });
  }
}

// The dialog opens on the unit chosen in the organisation tree where it stands below the organisation and the reader
// may invite into it, the branches down to it open; on the organisation itself, or a node the reader may not invite
// into, it opens with no unit chosen, so the link is made only into a unit pressed for it and never lands on the
// organisation by itself.
function openMake(): void {
  const node = Number(route.query[UNIT_KEY] ?? props.company.id);

  if (node !== props.company.id && treeUnits.value.some((one) => one.id === node)) {
    unit.value = node;
    expanded.value = [...new Set([...expanded.value, ...branchesAbove(treeUnits.value, node).map(String)])];
  } else openTop();
  makeFailure.value = "";
  fullName.value = "";
  made.value = null;
  making.value = true;
}

// The link asked for and its words copied in the same press: the copy begins before the service answers, so the
// browser still counts the press, and the words follow once the link is made. Copied, the dialog closes on the list
// with the new link's mark a check; refused, the dialog shows the link with a copy of its own.
async function make(): Promise<void> {
  busy.value = true;
  makeFailure.value = "";

  const asked = $fetch<Invite>("/api/invites", { method: "POST", body: { unit: unit.value, head: role.value === "head", hours: Number(hours.value), fullName: fullName.value.trim() } });
  const copying = copyPending(asked.then(inviteText));

  try {
    const invite = await asked;

    invites.value = [invite, ...invites.value];
    if (await copying) {
      copied.value = invite.token;
      making.value = false;
    } else {
      copied.value = "";
      made.value = invite;
      await makeChanges.take();
    }
  } catch (error) {
    makeFailure.value = failureText(error, t("invites.error.failed"));
  } finally {
    busy.value = false;
  }
}

async function drop(token: string): Promise<void> {
  try {
    await $fetch(`/api/invites/${token}`, { method: "DELETE" });
    invites.value = invites.value.filter((invite: Invite) => invite.token !== token);
  } catch (error) {
    failure.value = failureText(error, t("invites.error.failed"));
  }
}

onMounted(() => void load());

// The tab's create: a link, by its dialog, standing off until the units the reader may invite into are read and
// while there are none.
defineExpose({ addLabel: computed(() => (props.part === "links" ? t("invites.label.make") : null)), addDisabled: computed(() => treeUnits.value.length === 0), openAdd: openMake });
</script>
