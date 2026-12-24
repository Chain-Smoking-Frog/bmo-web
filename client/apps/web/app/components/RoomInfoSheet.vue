<template>
  <!-- The room information the room's name opens (docs/web.md, the room screen's room information): its head the room's
       picture and name, and under it one row of tabs over what the room is and what it holds. A side sheet on a wide
       screen and a drawer from the bottom on a narrow one, at one height whichever tab stands. A tab reads what it
       shows the first time it is shown in an opening and keeps it while the view stays open. Nothing in it waits to
       be saved, so every way out closes it at once. -->
  <component
    :is="narrow ? UDrawer : USlideover"
    :open="open"
    :title="props.title"
    :description="$t('room_info.title.sheet')"
    :ui="narrow ? DRAWER_UI : SHEET_UI"
    @update:open="(standing: boolean) => (open = standing)"
  >
    <template #title>
      <span class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
        <span class="flex max-w-full min-w-0 items-center gap-3">
          <!-- The room's picture, and the press that opens it whole, stand in the one profile-photo component. -->
          <ProfilePhoto :face="props.avatar" :name="props.title" size="md" />
          <span class="min-w-0 truncate">{{ props.title }}</span>
        </span>
        <UBadge v-if="props.federated" :label="$t('room.label.shared_room')" color="neutral" variant="subtle" class="shrink-0" data-room-shared />
        <!-- The chat services carrying the room, for the owner, each one small label by the road's word. -->
        <UBadge v-for="road in roads.filter((road) => road.key !== FEDERATION_ROAD)" :key="road.key" :label="road.label" color="neutral" variant="subtle" class="shrink-0" />
      </span>
    </template>

    <template #actions>
      <IconButton
        v-if="props.federated"
        icon="i-material-symbols-key-outline"
        :label="$t('room_info.action.invite_code')"
        @click="inviteOpen = true"
      />
      <IconButton
        v-if="props.pictureSettable"
        icon="i-material-symbols-add-photo-alternate-outline"
        :label="$t('room_info.action.picture')"
        @click="pictureOpen = true"
      />
      <!-- The platform administrator's permanent delete of the room, in a room he governs (docs/web.md, the room screen's room information). -->
      <IconButton
        v-if="props.removable"
        icon="i-material-symbols-delete-forever-outline"
        color="error"
        :label="$t('removal.action.delete')"
        @click="emit('remove')"
      />
    </template>

    <template #close="{ ui }">
      <ShellClose :class="ui.close()" />
    </template>

    <template #body>
      <UTabs
        v-model="tab"
        :items="tabs"
        :content="false"
        color="neutral"
        variant="link"
        size="sm"
        :class="['h-10 shrink-0 px-2', TAB_ROW_LINE]"
        :ui="TAB_ROW_UI"
        :aria-label="$t('room_info.aria.tabs')"
      />
      <div class="min-h-0 flex-1 overflow-y-auto p-4">
        <RoomAvatarModeSwitch
          v-if="shown.has('members')"
          v-show="tab === 'members'"
          class="mb-2"
          :chat-id="props.chatId"
          @turned="void membersPanel?.read()"
        />
        <RoomProgramRoom
          v-if="shown.has('members')"
          v-show="tab === 'members'"
          class="mb-2"
          :chat-id="props.chatId"
          @unlinked="void membersPanel?.read()"
        />
        <RoomMembersPanel
          v-if="shown.has('members')"
          ref="membersPanel"
          v-show="tab === 'members'"
          :chat-id="props.chatId"
          :title="props.title"
          :avatars="props.avatars"
          v-model:let-in="letIn"
          :administrator="props.administrator"
          :manages="props.manages"
          :federated="props.federated"
          @left="emit('left')"
        />
        <template v-for="holding in ROOM_HOLDINGS" :key="holding">
          <RoomHoldingPanel v-if="shown.has(holding)" v-show="tab === holding" :chat-id="props.chatId" :holding="holding" @show="showInMessage" />
        </template>
        <RoomSituationPanel v-if="shown.has('situation')" v-show="tab === 'situation'" :chat-id="props.chatId" />
        <RoomSessionPanel v-if="props.administrator && shown.has('session')" v-show="tab === 'session'" :chat-id="props.chatId" />
      </div>
    </template>
  </component>

  <InviteCodeDialog v-if="props.federated" v-model:open="inviteOpen" :chat-id="props.chatId" />

  <PictureDialog
    v-if="props.pictureSettable"
    :key="pictureOpenings"
    v-model:open="pictureOpen"
    :title="$t('picture.label.room')"
    :description="props.title"
    kind="room"
    :subject="props.chatId"
    :avatar="props.avatar"
  />
</template>

<script setup lang="ts">
import { useOpenings } from "bmo-ui/app/domain/openings";
import { useNarrow } from "bmo-ui/app/domain/screen";
import { TAB_ROW_LINE, TAB_ROW_UI } from "bmo-ui/app/domain/tabs";

import { UDrawer, USlideover } from "#components";
import { FEDERATION_ROAD } from "#shared/roads";
import { ROOM_HOLDINGS } from "#shared/types";

import type { AvatarIndex } from "~/domain/avatars";
import type { RoomInfoTab } from "~/domain/room-info";
import type { AvatarProps, TabsItem } from "@nuxt/ui";
import type { ExactMessageId, RoomProvidersView } from "#shared/types";

interface Props {
  chatId: number;
  // The room's name as its screen shows it.
  title: string;
  avatar: AvatarProps;
  avatars: AvatarIndex;
  // Whether the reader is the administrator, who reads the room's figures.
  administrator: boolean;
  // Whether the reader is the administrator in a room he may change, who reads its chat services and sets the
  // supervisors that answer it.
  manages: boolean;
  // Whether the administrator removes the room here: one he may change and governs.
  removable: boolean;
  // Whether the room's own picture is the reader's to set here: a room they govern and write in that stands as no
  // agent, since an agent's private room wears its agent's picture, set on the agent's page.
  pictureSettable: boolean;
  // Whether the room is shared with other servers, which its members may invite others into.
  federated?: boolean;
}

// The sheet as wide as its whole row of tabs, and the drawer at one height whichever tab stands; the tabs stand
// against the head and only what is under them scrolls. The head keeps the body's 16px at every width, and the
// drawer's own padding is taken off its container so the row of tabs and its line run to the drawer's edges.
const SHEET_UI = { content: "sm:max-w-3xl", header: "sm:px-4", description: "sr-only", body: "flex min-h-0 flex-col overflow-hidden p-0 sm:p-0" };
const DRAWER_UI = {
  content: "h-[85dvh]",
  container: "gap-0 overflow-hidden p-0",
  header: "p-4",
  description: "sr-only",
  body: "flex min-h-0 flex-col overflow-hidden p-0"
};

const TAB_LABELS: Record<RoomInfoTab, string> = {
  members: "room_info.label.members",
  media: "room_info.label.media",
  file: "room_info.label.files",
  link: "room_info.label.links",
  music: "room_info.label.music",
  voice: "room_info.label.voice",
  situation: "room_info.label.situation",
  session: "room_info.label.session"
};

const props = defineProps<Props>();
const open = defineModel<boolean>("open", { required: true });
// The tab standing, which the room's screen keeps while it stands, so the view opens on the tab it last showed.
const tab = defineModel<RoomInfoTab>("tab", { required: true });
// The members tab's dialog that lets people in, which the room's menu opens over the tab.
const letIn = defineModel<boolean>("letIn", { default: false });

// The members tab, read again where the avatar mode switch is turned or the room is unlinked, since who answers follows both.
const membersPanel = useTemplateRef<{ read: () => Promise<void> }>("membersPanel");
const emit = defineEmits<{ left: []; show: [messageId: ExactMessageId]; remove: [] }>();

const { t } = useI18n();
const narrow = useNarrow();

const tabs = computed<TabsItem[]>(() =>
  [
    "members" as const,
    ...ROOM_HOLDINGS,
    "situation" as const,
    ...(props.administrator ? ["session" as const] : [])
  ].map((value) => ({ value, label: t(TAB_LABELS[value]) }))
);

// The chat services carrying the room, read for the owner as the view opens; none where the read fails, since the
// labels only name what carries the room.
const roads = ref<RoomProvidersView["on"]>([]);

watch(
  open,
  async (standing) => {
    if (!standing || !props.manages) return;

    try {
      roads.value = (await $fetch<RoomProvidersView>(`/api/rooms/${props.chatId}/providers`)).on;
    } catch {
      roads.value = [];
    }
  },
  { immediate: true }
);

// The tabs shown since the view opened, each keeping what it read while the view stands.
const shown = ref(new Set<RoomInfoTab>());

watch([open, tab], ([standing, standingTab], before) => {
  if (!standing) return;

  const opening = before?.[0] !== true;

  shown.value = new Set(opening ? [standingTab] : [...shown.value, standingTab]);
}, { immediate: true });

// A tab the reader no longer may see — a room that turned read-only, say — gives way to the first.
watch(tabs, (items) => {
  if (!items.some((item) => item.value === tab.value)) tab.value = "members";
});

const pictureOpen = ref(false);
const inviteOpen = ref(false);
// Mounted afresh at each opening, so it stands over the view, which is set up again as a sheet or a drawer when
// the screen crosses the narrow width (docs/web.md, 「Floating things」).
const pictureOpenings = useOpenings(() => pictureOpen.value);

// A line's show-in-message closes the view, and the room brings the message into view once the view has gone.
function showInMessage(messageId: ExactMessageId): void {
  open.value = false;
  emit("show", messageId);
}
</script>
