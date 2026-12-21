<template>
  <!-- A shared room's members and rights, under the members tab (docs/web.md, 「Shared rooms」): the owner, the admins
       and each member's permissions, what the reader may do to them, leaving, the settings, an offered ownership and
       a succession under way. Every act goes to the room at once and the room is read again; a refusal is said under
       the list. -->
  <section class="mt-4 flex min-w-0 flex-col gap-3 border-t border-default pt-4" data-room-federation>
    <div class="flex min-w-0 items-center gap-2">
      <h3 class="min-w-0 flex-1 truncate text-base text-highlighted">{{ $t("room_federation.title.section") }}</h3>
      <UButton
        v-if="standing !== null && standing.settings !== 'none'"
        size="sm"
        color="neutral"
        variant="ghost"
        icon="i-material-symbols-settings-outline"
        :label="$t('room_federation.action.settings')"
        data-room-federation-settings-open
        @click="settingsOpen = true"
      />
      <UButton
        v-if="standing?.leaves"
        size="sm"
        color="neutral"
        variant="ghost"
        icon="i-material-symbols-logout"
        :label="$t('members.action.leave')"
        :loading="busy === 'leave'"
        :disabled="busy !== ''"
        data-room-federation-leave
        @click="void leave()"
      />
    </div>

    <ReadFailure :failure="failure" :message="failed" :reading="pending" @retry="read()" />
    <ContentSkeleton v-if="view === null && pending" :rows="2" :label="$t('members.status.loading')">
      <SkeletonBar class="h-4 w-48" />
    </ContentSkeleton>

    <template v-if="view !== null && standing !== null">
      <div v-if="view.transfer !== null" class="flex min-w-0 flex-wrap items-center gap-2" data-room-federation-transfer>
        <span class="min-w-0 flex-1 break-words text-sm text-toned">{{ $t("room_federation.label.offered", { name: nameOf(view.transfer.to) }) }}</span>
        <UButton
          v-if="standing.accepts"
          size="sm"
          :label="$t('room_federation.action.accept')"
          :loading="busy === 'accept'"
          :disabled="busy !== ''"
          data-room-federation-accept
          @click="void act('accept', 'ownership/accept', 'POST')"
        />
      </div>

      <div v-if="view.succession.open || view.succession.claims.length > 0" class="flex min-w-0 flex-col gap-2" data-room-federation-succession>
        <span class="text-sm text-toned">
          {{
            view.succession.open
              ? $t("room_federation.label.succession_open")
              : $t("room_federation.label.succession_claims", { n: view.succession.claims.length, total: view.succession.voters.length })
          }}
        </span>
        <span v-for="(candidate, voter) in view.succession.votes" :key="voter" class="break-words text-sm text-dimmed" data-room-federation-ballot>
          {{ $t("room_federation.label.ballot", { voter: nameOf(String(voter)), candidate: nameOf(candidate) }) }}
        </span>
        <div v-if="standing.votes" class="flex min-w-0 items-center gap-2">
          <ChoiceSelect v-model="choice" class="min-w-0 flex-1" :items="candidates" value-key="value" :aria-label="$t('room_federation.label.candidate')" :placeholder="$t('room_federation.label.candidate')" data-room-federation-candidate />
          <UButton
            :label="$t('room_federation.action.vote')"
            :loading="busy === 'vote'"
            :disabled="busy !== '' || choice === undefined"
            data-room-federation-vote
            @click="void act('vote', 'votes', 'POST', { candidate: choice })"
          />
        </div>
      </div>

      <ul class="flex min-w-0 flex-col gap-1">
        <li v-for="row in rows" :key="row.member.user" class="flex min-w-0 flex-col" :data-room-federation-member="row.member.user">
          <div class="flex min-h-12 min-w-0 items-start gap-2 px-2 py-2">
            <div class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-sm text-highlighted">{{ nameOf(row.member.user) }}</span>
              <span class="truncate text-sm text-dimmed">{{ row.member.server }}</span>
              <div v-if="row.badges.length > 0" class="flex flex-wrap items-center gap-1 pt-1">
                <UBadge v-for="badge in row.badges" :key="badge" :label="badge" color="primary" variant="subtle" />
              </div>
            </div>
            <IconButton
              v-if="row.acts"
              :icon="opened === row.member.user ? 'i-material-symbols-expand-less' : 'i-material-symbols-expand-more'"
              :label="$t('room_federation.action.manage', { name: nameOf(row.member.user) })"
              :aria-expanded="opened === row.member.user"
              data-room-federation-manage
              @click="opened = opened === row.member.user ? '' : row.member.user"
            />
          </div>
          <div v-if="row.acts && opened === row.member.user" class="flex min-w-0 flex-col gap-3 px-2 pb-3">
            <div v-if="row.acts.grants.length > 0" class="grid grid-cols-2 gap-2">
              <USwitch
                v-for="permission in ROOM_PERMISSIONS"
                :key="permission"
                :model-value="row.member.permissions.includes(permission)"
                :label="$t(PERMISSION_LABELS[permission])"
                :loading="busy === `${permission} ${row.member.user}`"
                :disabled="busy !== '' || !row.acts.grants.includes(permission)"
                :data-room-federation-permission="permission"
                @update:model-value="(on: boolean) => void grant(row.member, permission, on)"
              />
            </div>
            <div class="flex flex-wrap items-center gap-2">
              <UButton
                v-if="row.acts.admin !== null"
                size="sm"
                color="neutral"
                variant="subtle"
                :label="$t(row.acts.admin === 'appoint' ? 'room_federation.action.appoint' : 'room_federation.action.dismiss')"
                :loading="busy === `admin ${row.member.user}`"
                :disabled="busy !== ''"
                data-room-federation-admin
                @click="void act(`admin ${row.member.user}`, `admins/${encodeURIComponent(row.member.user)}`, row.acts!.admin === 'appoint' ? 'PUT' : 'DELETE')"
              />
              <UButton
                v-if="row.acts.transfer"
                size="sm"
                color="neutral"
                variant="subtle"
                :label="$t('room_federation.action.transfer')"
                :loading="busy === `transfer ${row.member.user}`"
                :disabled="busy !== ''"
                data-room-federation-transfer-to
                @click="void transfer(row.member)"
              />
              <UButton
                v-if="row.acts.kick"
                size="sm"
                color="error"
                variant="subtle"
                :label="$t('members.action.take_out')"
                :loading="busy === `kick ${row.member.user}`"
                :disabled="busy !== ''"
                data-room-federation-kick
                @click="void kick(row.member)"
              />
            </div>
          </div>
        </li>
      </ul>

      <RoomFederationSettingsDialog v-model:open="settingsOpen" :chat-id="props.chatId" :settings="view.settings" :owner="standing.owner" @saved="void changed()" />
    </template>
    <p v-if="actFailure !== ''" role="alert" class="text-sm text-error" data-room-federation-failure>{{ actFailure }}</p>
  </section>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { useConfirm } from "~/domain/confirm";
import { useReadFailure } from "~/domain/events";
import { ROOM_PERMISSIONS, roomCandidates, roomMemberActs, roomStanding } from "~/domain/room-federation";

import type { RoomFederation, RoomFederationMember, RoomPermission } from "#shared/types";

const PERMISSION_LABELS: Record<RoomPermission, string> = {
  read: "room_federation.label.permission_read",
  write: "room_federation.label.permission_write",
  invite: "room_federation.label.permission_invite",
  kick: "room_federation.label.permission_kick",
  redact: "room_federation.label.permission_redact",
  settings: "room_federation.label.permission_settings",
  bring_supervisor: "room_federation.label.permission_bring_supervisor",
  supervisor_tools: "room_federation.label.permission_supervisor_tools"
};

const props = defineProps<{ chatId: number }>();
// `changed` after an act the room took, so the room's own members are read again; `left` once the reader has left.
const emit = defineEmits<{ changed: []; left: [] }>();

defineExpose({ read });

const { t } = useI18n();
const confirm = useConfirm();

const view = ref<RoomFederation | null>(null);
const pending = ref(false);
const failed = ref("");
const actFailure = ref("");
// The act under way, so no second one is written beside it.
const busy = ref("");
// The member whose permissions and acts stand open.
const opened = ref("");
const settingsOpen = ref(false);
const choice = ref<string | undefined>(undefined);
let generation = 0;
onScopeDispose(() => { generation++; });

const standing = computed(() => (view.value === null ? null : roomStanding(view.value)));
const names = computed(() => new Map(view.value?.members.map((member) => [member.user, member.name ?? member.user]) ?? []));
const candidates = computed(() => (view.value === null ? [] : roomCandidates(view.value).map((member) => ({ value: member.user, label: nameOf(member.user) }))));

function nameOf(user: string): string {
  return names.value.get(user) ?? user;
}

const rows = computed(() => {
  const room = view.value;

  if (room === null) return [];

  return room.members.map((member) => {
    const acts = roomMemberActs(room, member);
    const badges = [
      member.user === room.owner ? t("room_federation.label.owner") : null,
      room.admins.includes(member.user) ? t("room_federation.label.admin") : null,
      member.sponsor === null ? null : t("members.label.supervisor")
    ].filter((badge): badge is string => badge !== null);

    return { member, badges, acts: acts.kick || acts.admin !== null || acts.transfer || acts.grants.length > 0 ? acts : null };
  });
});

async function read(): Promise<void> {
  const mine = ++generation;

  pending.value = true;
  failed.value = "";

  try {
    const answer = await $fetch<RoomFederation>(`/api/rooms/${props.chatId}/federation`);

    if (mine === generation) view.value = answer;
  } catch (error) {
    if (mine === generation) failed.value = failureText(error, t("members.error.load_failed"));
  } finally {
    if (mine === generation) pending.value = false;
  }
}

async function changed(): Promise<void> {
  void refreshNuxtData("rooms");
  emit("changed");
  await read();
}

async function written(what: string, path: string, method: "POST" | "PUT" | "DELETE", body?: Record<string, unknown>): Promise<boolean> {
  busy.value = what;
  actFailure.value = "";

  try {
    await $fetch(`/api/rooms/${props.chatId}/federation/${path}`, { method, body });

    return true;
  } catch (error) {
    actFailure.value = failureText(error, t("room_federation.error.act"));

    return false;
  } finally {
    busy.value = "";
  }
}

async function act(what: string, path: string, method: "POST" | "PUT" | "DELETE", body?: Record<string, unknown>): Promise<void> {
  if (await written(what, path, method, body)) await changed();
}

async function grant(member: RoomFederationMember, permission: RoomPermission, on: boolean): Promise<void> {
  const permissions = on ? [...member.grants, permission] : member.grants.filter((held) => held !== permission);

  await act(`${permission} ${member.user}`, `grants/${encodeURIComponent(member.user)}`, "PUT", { permissions });
}

async function kick(member: RoomFederationMember): Promise<void> {
  const taken = await confirm({
    title: t("room_federation.title.kick"),
    item: nameOf(member.user),
    effect: t("room_federation.message.irreversible"),
    confirm: t("members.action.take_out")
  });

  if (taken) await act(`kick ${member.user}`, "kicks", "POST", { user: member.user });
}

async function transfer(member: RoomFederationMember): Promise<void> {
  const taken = await confirm({ title: t("room_federation.title.transfer"), item: nameOf(member.user), confirm: t("room_federation.action.transfer") });

  if (taken) await act(`transfer ${member.user}`, "ownership", "POST", { to: member.user });
}

async function leave(): Promise<void> {
  const taken = await confirm({ title: t("room_federation.title.leave"), effect: t("room_federation.message.irreversible"), confirm: t("members.action.leave") });

  if (taken && (await written("leave", "leave", "POST"))) {
    void refreshNuxtData("rooms");
    emit("left");
  }
}

const failure = useReadFailure({
  failed: () => failed.value !== "",
  reading: () => pending.value,
  reread: () => void read()
});

onMounted(() => void read());
</script>
