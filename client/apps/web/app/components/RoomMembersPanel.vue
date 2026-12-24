<template>
  <!-- A room's members, the room information's members tab (docs/web.md, the room screen's members entry), by either road: each with their face, their name
       and the status line their chat service read, and the mark of a console user, pressed through to that person's
       page, on a member the account service knows as an account. A member it does not know stands as a member alone.
       A reader who may let people in, or call supervisors in where a messenger carries the room, opens the dialog over
       this tab, the room's menu opening the same one, and a member let in in the console leaves, or is taken out by a
       reader who may take members out, from their row (the room screen's section on opening a room and letting people
       in). Under each member who has a number of their own in the room stands the do-not-wake switch the receiver
       keeps, which a reader the receiver would take such a writing from sets there, and nobody else sees — in a
       messenger's room as in one the console made, since it is the receiver's own setting. A supervisor stands once,
       marked as a supervisor: as its bot's own row where its bot is among the people, after the people otherwise.
       Under it, for the owner in a room he may change, stands its switch that answers the room's messages in place
       of the do-not-wake one, and beside a supervisor the room names, the take-out that names it no more. -->
  <div class="flex min-w-0 flex-col">
    <div v-if="loaded && addsSomething" class="mb-2 flex justify-end">
      <UButton size="sm" icon="i-material-symbols-person-add-outline" :label="$t('members.action.let_in')" @click="letInOpen = true" />
    </div>

    <!-- One row while the first read runs: every room a chat service reads holds at least the account reading it,
         so the list that lands is never shorter than this. -->
    <ContentSkeleton v-if="!loaded && pending" :rows="1" :list-class="LIST" :label="$t('members.status.loading')">
      <div :class="ROW">
        <USkeleton class="size-8 shrink-0 rounded-full" />
        <div class="flex min-w-0 flex-1 flex-col gap-1">
          <SkeletonBar class="h-4 w-32" />
          <SkeletonBar class="h-4 w-48" />
        </div>
      </div>
    </ContentSkeleton>

    <ReadFailure :failure="failure" :message="failed" :reading="pending" @retry="read()" />

    <!-- No members at all, with one line on why where the room's chat service gave none. -->
    <div v-if="loaded && members.length === 0 && supervisors.length === 0" class="flex flex-col gap-1 text-sm text-dimmed">
      <EmptyState :text="$t('members.label.none')" />
      <p v-if="noneReason !== null">{{ noneReason }}</p>
    </div>

    <ul v-else-if="loaded" :class="LIST">
      <li
        v-for="member in members"
        :key="member.person ?? `account:${member.account ?? member.name}`"
        class="flex min-w-0 flex-col"
      >
        <div class="flex min-w-0 items-start gap-1">
          <NuxtLink
            v-if="member.account !== null && mayOpenPeople"
            :to="`/people/${member.account}`"
            :class="[ROW, 'min-w-0 flex-1 transition-colors hover:bg-elevated active:bg-accented focus-inset']"
          >
            <RoomMemberLine :member="member" :avatars="props.avatars" :presence="presenceOf(member)" />
          </NuxtLink>
          <div v-else :class="[ROW, 'min-w-0 flex-1']">
            <RoomMemberLine :member="member" :avatars="props.avatars" :presence="presenceOf(member)" />
          </div>
          <IconButton
            v-if="member.inConsole && member.account !== null && member.account === mine && entry.leaves && !props.federated"
            icon="i-material-symbols-logout"
            class="mt-2"
            :label="$t('members.action.leave')"
            :loading="busy === member.account"
            @click="void takeOut(member.account)"
          />
          <IconButton
            v-else-if="member.inConsole && member.account !== null && member.account !== mine && entry.takeOut"
            icon="i-material-symbols-person-remove-outline"
            class="mt-2"
            :label="$t('members.action.take_out')"
            :loading="busy === member.account"
            @click="void takeOut(member.account)"
          />
        </div>
        <!-- A member who is a supervisor's bot carries, for the owner in a room he may change, the supervisor's switch
             that answers the room's messages, and no do-not-wake one. Any other member carries whether their words
             may wake a supervisor in the room: the receiver's mute, stood here in a messenger's room as in one the
             console made, the change going as it is made and standing as the receiver keeps it. The line stands under
             the member it names, on the member's own column, where the member has a number of their own to mute, the
             reader's own row never carries one, and only the receiver would take this reader's writing of it. -->
        <RoomSupervisorAnswers
          v-if="member.supervisor !== null && props.manages"
          :supervisor="member.supervisor"
          :writing="answering === member.supervisor.name"
          :busy="answering !== ''"
          @turn="(on: boolean) => void setAnswering(member.supervisor!, on)"
        />
        <div
          v-else-if="member.supervisor === null && mayMute && member.muted !== null && !(member.account !== null && member.account === mine)"
          class="flex items-center gap-2 pb-2 pl-13"
        >
          <span class="text-sm text-toned">{{ $t("members.label.no_wake") }}</span>
          <USwitch
            :model-value="member.muted === true"
            :aria-label="$t('members.aria.no_wake', { name: member.name })"
            :loading="muting === mutePath(member)"
            :disabled="muting !== ''"
            @update:model-value="(on: boolean) => void setMute(member, on)"
          />
        </div>
        <RoomSupervisorOwnSession
          v-if="member.supervisor?.mayOwnSession"
          class="pb-2 pr-2 pl-13"
          :name="member.supervisor.label"
          :on="member.supervisor.ownSession"
          :writing="owning === member.supervisor.name"
          :busy="owning !== ''"
          @turn="(on: boolean) => void setOwnSession(member.supervisor!, on)"
        />
      </li>
      <!-- A supervisor standing in the room whose bot is none of its people, by its face and label and the supervisor
           mark; for the owner in a room he may change, its switch that answers the room's messages, and the take-out
           of one the room names, since one whose bot is in the room leaves only as its bot leaves the messenger's
           room. -->
      <li v-for="supervisor in supervisors" :key="`supervisor:${supervisor.name}`" class="flex min-w-0 flex-col">
        <div class="flex min-w-0 items-start gap-1">
          <div :class="[ROW, 'min-w-0 flex-1']">
            <ProfilePhoto :face="agentAvatar(props.avatars, supervisor.name, supervisor.label)" :name="supervisor.label" size="md" class="shrink-0" />
            <div class="flex min-w-0 flex-1 flex-col">
              <span class="truncate text-sm text-highlighted">{{ supervisor.label }}</span>
              <div class="flex flex-wrap items-center gap-1 pt-1">
                <UBadge :label="$t('members.label.supervisor')" color="primary" variant="subtle" data-member-supervisor />
              </div>
            </div>
          </div>
          <IconButton
            v-if="props.manages && supervisor.named && !supervisor.byAccount"
            icon="i-material-symbols-person-remove-outline"
            class="mt-2"
            :label="$t('members.action.take_out')"
            :loading="busy === supervisorBusy(supervisor.name)"
            :disabled="busy !== null"
            @click="void unname(supervisor.name)"
          />
        </div>
        <p v-if="supervisor.voiceless === 'avatar-off'" class="pb-1 pl-12 text-xs text-dimmed">
          {{ $t("members.label.avatar_off") }}
        </p>
        <RoomSupervisorAnswers
          v-if="props.manages"
          :supervisor="supervisor"
          :writing="answering === supervisor.name"
          :busy="answering !== ''"
          @turn="(on: boolean) => void setAnswering(supervisor, on)"
        />
        <RoomSupervisorOwnSession
          v-if="supervisor.mayOwnSession"
          class="pb-2 pr-2 pl-13"
          :name="supervisor.label"
          :on="supervisor.ownSession"
          :writing="owning === supervisor.name"
          :busy="owning !== ''"
          @turn="(on: boolean) => void setOwnSession(supervisor, on)"
        />
      </li>
    </ul>
    <p v-if="actFailure !== ''" role="alert" class="mt-2 text-sm text-error">{{ actFailure }}</p>
    <RoomFederationSection v-if="props.federated" ref="shared" :chat-id="props.chatId" @changed="void readMembers()" @left="emit('left')" />
    <!-- The dialog floats over the screen wherever it is written; it stands inside the tab so the tab is one element,
         which the room information shows and hides whole. -->
    <RoomLetInDialog
      v-model:open="letInOpen"
      :chat-id="props.chatId"
      :title="props.title"
      :members="memberAccounts"
      :messenger="entry.messenger"
      :can-call-in="props.manages === true"
      @added="onAdded"
    />
  </div>
</template>

<script setup lang="ts">
import { failureText } from "bmo-ui/app/domain/errors";

import { memberMuteKey } from "#shared/member-mute";

import { useReadFailure } from "~/domain/events";
import { useRoomAvatarMode } from "~/domain/room-avatar-mode";
import { agentAvatar } from "~/domain/room";
import { useSignedUser } from "~/domain/access";
import { memberPresence, memberPresenceLook, useAccountsPresence, usePresence } from "~/domain/presence";
import { useNowSeconds } from "bmo-ui/app/domain/time";
import { useSectionAccess } from "~/domain/section-access";
import { mayRead } from "#shared/sections";

import type { AvatarIndex } from "~/domain/avatars";
import type { MemberPresence } from "~/domain/presence";
import type { RoomChatMembers, RoomEntry, RoomMember, RoomMembersView, RoomNamedSupervisors, RoomSupervisorAnswering, RoomSupervisorOwnSession, RoomSupervisorStanding, RoomSupervisorsView } from "#shared/types";

interface Props {
  chatId: number;
  title: string;
  avatars: AvatarIndex;
  administrator: boolean;
  // Whether the reader is the owner in a room he may change, who turns the room's supervisors off and on and takes
  // out the ones it names.
  manages?: boolean;
  // A room shared with other servers, whose members and rights stand under the list.
  federated?: boolean;
}

// The list and each row share one shape, so the skeleton's rows stand where the members land. A row holds its picture
// and its button to its top, each 8px in, so a member of several lines keeps them beside the name's line, and a row of
// one line still stands them on its centre.
const LIST = "flex flex-col gap-1";
const ROW = "flex min-h-12 min-w-0 items-start gap-3 rounded-md px-2 py-2";

const props = defineProps<Props>();
// The reader's own row is left from rather than taken out of, and the room screen goes home once they have left.
const emit = defineEmits<{ left: [] }>();

defineExpose({ read });

const { t } = useI18n();
const access = useSectionAccess();

// A person's page is the account section's, so a member is pressed through to it only for a reader who may read
// that section (docs/web.md, 「Person's page」).
const mayOpenPeople = computed<boolean>(() => props.administrator || mayRead(access.value, "account"));

const members = ref<RoomMember[]>([]);
const entry = ref<RoomEntry>({ letIn: false, takeOut: false, messenger: false, leaves: false });
// Whether this reader may set members' do-not-wake mutes in the room, as the receiver says it beside the mutes
// themselves.
const mayMute = ref(false);
const chatMembers = ref<RoomChatMembers>("listed");
// The supervisors standing in the room, listed after its people.
const supervisors = ref<RoomSupervisorStanding[]>([]);

// Whether anyone answers the room is said beside its avatar switch, so a change of who stands reads it again.
const avatarMode = useRoomAvatarMode(props.chatId);

function rereadAvatarMode(): void {
  if (avatarMode.held.value !== null) void avatarMode.read();
}

// The add stands where the dialog would hold something for this reader: people where the room's check lets them in,
// supervisors where the reader is the administrator in a room he may change, which stands also in a messenger's
// room, whose people the messenger keeps and whose supervisors the receiver lets in.
const addsSomething = computed<boolean>(() => loaded.value && (entry.value.letIn || (entry.value.messenger && props.manages === true)));

// Something the add wrote, people or supervisors: the list is read again, which carries both.
function onAdded(): void {
  void read();
}

// Why a room with no members has none of its chat service's, where its chat service gave none.
const noneReason = computed<string | null>(() => {
  switch (chatMembers.value) {
    case "no-service":
      return t("members.label.no_service");
    case "unlisted":
      return t("members.label.unlisted");
    case "listed":
      return null;
  }
});
// The dialog that lets people in and calls supervisors in, which the room's menu opens too.
const letInOpen = defineModel<boolean>("letIn", { default: false });
const busy = ref<string | null>(null);
// The mute change under way, by the member whose row carries it, so no second one is written beside it.
const muting = ref("");
// The supervisor whose answering switch is being written, so no second one is written beside it.
const answering = ref("");
// The supervisor whose own-session switch is being written, so no second one is written beside it.
const owning = ref("");
const actFailure = ref("");
const shared = useTemplateRef<{ read(): Promise<void> }>("shared");
const signedUser = useSignedUser();
const mine = computed<string | null>(() => (signedUser.value === null ? null : String(signedUser.value)));
// Each member's presence in the room, as the stream tells it, and for an account the room tells nothing of, as the
// stream hands it by account (docs/web.md, 「Presence and typing」); the reader's own row carries none.
const presence = usePresence();
const accountsPresence = useAccountsPresence();
const { now } = useNowSeconds(60_000);

function presenceOf(member: RoomMember): MemberPresence {
  return memberPresenceLook(t, memberPresence(presence.value.get(props.chatId), member, signedUser.value, accountsPresence.value), now.value * 1000);
}
const memberAccounts = computed<string[]>(() => members.value.flatMap((member) => member.account ?? []));
const loaded = ref(false);
const pending = ref(false);
const failed = ref("");
let generation = 0;
onScopeDispose(() => { generation++; });

// Each opening of the room information reads the members afresh, since the chat service may have read them again since the last look.
async function read(): Promise<void> {
  void shared.value?.read();
  await readMembers();
}

async function readMembers(): Promise<void> {
  const mine = ++generation;

  pending.value = true;
  failed.value = "";

  try {
    const answer = await $fetch<RoomMembersView>(`/api/rooms/${props.chatId}/members`);

    if (mine !== generation) return;
    members.value = answer.members;
    entry.value = answer.entry;
    mayMute.value = answer.mayMute;
    chatMembers.value = answer.chatMembers;
    supervisors.value = answer.supervisors;
    loaded.value = true;
    rereadAvatarMode();
  } catch (error) {
    if (mine !== generation) return;
    failed.value = failureText(error, t("members.error.load_failed"));
  } finally {
    if (mine === generation) pending.value = false;
  }
}

// A member taken out, or the reader leaving; a refusal is said under the list, which stands as it was.
async function takeOut(account: string): Promise<void> {
  busy.value = account;
  actFailure.value = "";

  try {
    await $fetch(`/api/rooms/${props.chatId}/accounts/${account}`, { method: "DELETE" });

    if (account === mine.value) {
      emit("left");
      return;
    }

    await read();
  } catch (error) {
    actFailure.value = failureText(error, t("members.error.entry_failed"));
  } finally {
    busy.value = null;
  }
}

// What the busy mark holds while a supervisor is taken out, apart from any account's.
function supervisorBusy(name: string): string {
  return `supervisor:${name}`;
}

// A supervisor the room names taken out: the room's names written whole without it, then the list read again as the
// receiver holds the room now; a refusal is said under the list, which stands as it was.
async function unname(name: string): Promise<void> {
  busy.value = supervisorBusy(name);
  actFailure.value = "";

  try {
    const view = await $fetch<RoomSupervisorsView>(`/api/rooms/${props.chatId}/supervisors`);

    await $fetch<RoomNamedSupervisors>(`/api/rooms/${props.chatId}/supervisors`, {
      method: "PUT",
      body: { supervisors: view.supervisors.filter((one) => one !== name) }
    });
    await read();
  } catch (error) {
    actFailure.value = failureText(error, t("room.error.supervisors_save_failed"));
  } finally {
    busy.value = null;
  }
}

// A supervisor turned off or on in the room: its switch stands as pressed while the write runs and as the receiver
// answers once it is through; a refusal puts it back and is said under the list.
async function setAnswering(supervisor: RoomSupervisorStanding, on: boolean): Promise<void> {
  if (answering.value !== "") return;

  const stood = supervisor.on;

  supervisor.on = on;
  answering.value = supervisor.name;
  actFailure.value = "";

  try {
    const answered = await $fetch<RoomSupervisorAnswering>(`/api/rooms/${props.chatId}/supervisors/${encodeURIComponent(supervisor.name)}/answering`, {
      method: "PUT",
      body: { on }
    });

    supervisor.on = answered.on;
    rereadAvatarMode();
  } catch (error) {
    supervisor.on = stood;
    actFailure.value = failureText(error, t("room.error.supervisor_answering_failed"));
  } finally {
    answering.value = "";
  }
}

// Whether a supervisor keeps a session of its own for the room, its switch standing as the answering one does.
async function setOwnSession(supervisor: RoomSupervisorStanding, on: boolean): Promise<void> {
  if (owning.value !== "") return;

  const stood = supervisor.ownSession;

  supervisor.ownSession = on;
  owning.value = supervisor.name;
  actFailure.value = "";

  try {
    const held = await $fetch<RoomSupervisorOwnSession>(`/api/rooms/${props.chatId}/supervisors/${encodeURIComponent(supervisor.name)}/own-session`, {
      method: "PUT",
      body: { on }
    });

    supervisor.ownSession = held.on;
  } catch (error) {
    supervisor.ownSession = stood;
    actFailure.value = failureText(error, t("room.error.supervisor_own_session_failed"));
  } finally {
    owning.value = "";
  }
}

// Where a member's do-not-wake mute stands on this console's road, none where the member has no number of their own
// to mute — the same pair of roads the server reads the mute under (`#shared/member-mute`).
function mutePath(member: RoomMember): string {
  const key = memberMuteKey(member);

  return key === null ? "" : `/api/rooms/${props.chatId}/${key.family}/${key.key}/mutes`;
}

// One member muted or let speak again in the room. The switch stands as it was pressed while the write runs and as
// the receiver answers it once the write is through; a refusal puts it back and is said under the list, which stands
// as it was.
async function setMute(member: RoomMember, on: boolean): Promise<void> {
  const at = mutePath(member);
  const stood = member.muted;

  if (at === "" || stood === null || muting.value !== "") return;

  member.muted = on;
  muting.value = at;
  actFailure.value = "";

  try {
    if (on) {
      member.muted = (await $fetch<{ muted: boolean }>(at, { method: "PUT" })).muted;
    } else {
      await $fetch(at, { method: "DELETE" });
      member.muted = false;
    }
  } catch (error) {
    member.muted = stood;
    actFailure.value = failureText(error, t("members.error.mute_failed"));
  } finally {
    muting.value = "";
  }
}

const failure = useReadFailure({
  failed: () => failed.value !== "",
  reading: () => pending.value,
  reread: () => void read()
});

onMounted(() => void read());
</script>
