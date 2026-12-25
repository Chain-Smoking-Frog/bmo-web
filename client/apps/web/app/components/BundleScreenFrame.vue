<template>
  <!-- The page area, and for a screen a unit brings the frame it stands in (docs/web.md, 「Screens a unit brings」,
       「The title bar」): the box its fixed positions are laid out in, and over it the console's own bar where the
       screen's route asks for it, holding the screen's name and mark alone. -->
  <div class="relative flex min-h-0 min-w-0 flex-1" :class="bar === null ? '' : 'flex-col'" v-bind="area">
    <ConsoleTitleBar v-if="bar !== null" :title="$t(bar.title)" :icon="bar.icon" />
    <slot />
    <!-- What a service draws beside whatever screen stands, each a direct child of the page area, which a panel that
         floats over it reads as its area. -->
    <component :is="one.component" v-for="one in beside" :key="`${one.service}/${one.name}`" />
  </div>
</template>

<script setup lang="ts">
import { useBundleArea, useBundleBar } from "~/domain/console-screens";
import { CONSOLE_PANELS, NO_PANELS } from "~/domain/panel-lend";

import type { ConsolePanelOffer } from "~/domain/panel-lend";

const area = useBundleArea();
const bar = useBundleBar();
const beside = inject<ConsolePanelOffer>(CONSOLE_PANELS, NO_PANELS).at("frame");
</script>
