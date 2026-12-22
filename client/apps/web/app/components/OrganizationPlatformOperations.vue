<template>
  <!-- The platform's operations apart from its supply (docs/web.md, 「System and organisation」, the deploys and notices
       page): how often the agency puts the waiting commits live, the spans and sizes of its queue notices, and the
       owner's notice switches, each a tab of the page, under the deployment's rest while it rests. -->
  <div class="flex flex-col gap-4" data-platform-operations>
    <!-- The deployment's rest, while it rests, with its end for the administrator. -->
    <RestBand :rest="rest" :now="now" :take="takeRest" />

    <DeployFlushSetting v-if="part === 'deploy'" />

    <NoticeSwitchSetting v-if="part === 'kinds'" />
    <NoticeSettingsGroup v-else :part="part" />
  </div>
</template>

<script setup lang="ts">
import { useNowSeconds } from "bmo-ui/app/domain/time";

import { useRest } from "~/domain/rest";

defineProps<{ part: "deploy" | "job" | "kinds" }>();

// Whether the deployment rests, read on its own clock, and the time its mark counts down from.
const { now } = useNowSeconds(1_000);
const { data: rest, take: takeRest } = useRest();
</script>
