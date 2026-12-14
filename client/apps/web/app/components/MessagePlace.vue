<template>
  <!-- The place a message shares, as a card leading to it on the map (docs/web.md, the room screen's place card): a
       place a chat service names stands under its name and address, any other under what it is and its
       coordinates. The card asks its bubble for its own width and takes the bubble's whole width where the bubble is
       wider. It draws no map, so no reader's browser asks a map service anything until the card is pressed. -->
  <a
    :href="`https://www.google.com/maps/search/?api=1&query=${props.place.latitude},${props.place.longitude}`"
    target="_blank"
    rel="noopener noreferrer"
    data-place
    class="group flex w-72 max-w-full min-w-full items-center gap-3 rounded-lg border-s-2 border-primary bg-default/60 px-3 py-2 transition-colors hover:bg-default active:bg-accented"
    @click.stop
  >
    <UIcon name="i-material-symbols-location-on-outline" class="size-8 shrink-0 text-primary" aria-hidden="true" />
    <span class="flex min-w-0 flex-1 flex-col" :class="wordsWrap">
      <span data-place-title class="font-medium text-highlighted group-hover:underline">{{ props.place.title || $t(props.place.live ? "room.label.location_live" : "room.label.location") }}</span>
      <span data-place-detail class="text-sm text-toned tabular-nums">{{ props.place.address || `${props.place.latitude.toFixed(5)}, ${props.place.longitude.toFixed(5)}` }}</span>
    </span>
    <span class="sr-only">{{ $t("common.aria.opens_new_tab") }}</span>
  </a>
</template>

<script setup lang="ts">
import { wordsWrap } from "~/domain/room";

import type { MessagePlace } from "#shared/types";

interface Props {
  place: MessagePlace;
}

const props = defineProps<Props>();
</script>
