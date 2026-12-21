<!-- One room of the sidebar's rooms (docs/web.md, 「Sidebar」): a menu of its one entry, drawn again only when that entry
     changed, so a room switch or a message in another room leaves the row as it stands. -->
<template>
  <UNavigationMenu as="div" :items="items" :collapsed="collapsed" tooltip orientation="vertical">
    <!-- The room's face is drawn by the one profile-photo component, held no press here: the row is a way to the room,
         and on the room's own screen its bar already opens the picture, so a second press on the row's thumbnail would
         only fight the row and repeat the bar's control (docs/web.md, 「Profile photos」). -->
    <template #item-leading="{ item, ui, active }">
      <ProfilePhoto
        v-if="item.avatar"
        :face="item.avatar"
        :name="String(item.label)"
        :enlarge="false"
        :size="(ui.linkLeadingAvatarSize() as AvatarProps['size'])"
        data-slot="linkLeadingAvatar"
        :class="ui.linkLeadingAvatar({ active })"
      />
      <UIcon v-else-if="item.icon" :name="item.icon" data-slot="linkLeadingIcon" :class="ui.linkLeadingIcon({ active })" />
    </template>
    <!-- While somebody writes in the room, a still mark before the count (docs/web.md, 「Presence and typing」); the unread
         count turns as messages land and are read, on the menu's own badge. -->
    <template #item-trailing="{ item, ui }">
      <UIcon v-if="item.shared" name="i-material-symbols-hub-outline" class="size-5 shrink-0 text-muted" data-room-shared role="img" :aria-label="String(item.shared)" />
      <UIcon v-if="item.typing" name="i-material-symbols-more-horiz" class="size-5 shrink-0 text-muted" data-room-typing aria-hidden="true" />
      <UBadge v-if="typeof item.badge === 'object'" v-bind="item.badge" :label="undefined" data-slot="linkTrailingBadge" :class="ui.linkTrailingBadge()">
        <RollingNumber :value="item.unread" :text="String(item.badge.label)" />
      </UBadge>
    </template>
  </UNavigationMenu>
</template>

<script setup lang="ts">
import type { AvatarProps, NavigationMenuItem } from "@nuxt/ui";

const props = defineProps<{
  room: NavigationMenuItem;
  collapsed: boolean;
}>();

const items = computed<NavigationMenuItem[]>(() => [props.room]);
</script>
