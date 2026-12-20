<template>
  <!-- One member of a room: their face with the dot of their presence, their name over their presence in words and the
       status line their chat service read, the supervisor mark where the member is a supervisor's bot, and the
       console user's mark where the account service knows them as an account (docs/web.md, the room screen's members
       entry, 「Presence and typing」). The face is the one profile-photo component, so pressing it opens the member's
       picture whole here too, which is the whole point of the fix. -->
  <ProfilePhoto :face="face" :name="props.member.name" size="md" class="shrink-0" data-member-picture />
  <div class="flex min-w-0 flex-1 flex-col">
    <span class="truncate text-sm text-highlighted">{{ props.member.name }}</span>
    <span v-if="props.presence?.line" class="truncate text-sm text-muted" data-member-presence>{{ props.presence.line }}</span>
    <span v-if="props.member.status !== null" class="truncate text-sm text-muted" data-member-status>{{ props.member.status }}</span>
    <div v-if="props.member.account !== null || props.member.supervisor !== null" class="flex flex-wrap items-center gap-1 pt-1">
      <UBadge v-if="props.member.supervisor !== null" :label="$t('members.label.supervisor')" color="primary" variant="subtle" data-member-supervisor />
      <UBadge v-if="props.member.account !== null" :label="$t('members.label.console_user')" color="primary" variant="subtle" />
    </div>
  </div>
</template>

<script setup lang="ts">
import { avatarFor } from "~/domain/avatars";
import { agentAvatar } from "~/domain/room";

import type { AvatarIndex } from "~/domain/avatars";
import type { MemberPresence } from "~/domain/presence";
import type { RoomMember } from "#shared/types";

// The member's presence, as the sheet reads it from the room's: the dot on the face and the words under the name.
const props = defineProps<{ member: RoomMember; avatars: AvatarIndex; presence?: MemberPresence }>();

// A supervisor's bot wears its supervisor's face. Anyone else wears the picture the archive keeps for their person
// number, else their letter on their own hue (docs/web.md, 「Profile photos」). The corner carries their presence.
const face = computed(() => {
  const { supervisor, face: number, name } = props.member;
  const picture = supervisor === null
    ? avatarFor(props.avatars, "person", number, name)
    : agentAvatar(props.avatars, supervisor.name, supervisor.label);

  return props.presence === undefined ? picture : { ...picture, chip: props.presence.chip };
});
</script>
