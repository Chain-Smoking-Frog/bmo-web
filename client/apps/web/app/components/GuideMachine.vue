<template>
  <!-- The start guide's machine step (docs/web.md, 「The start guide」): the join page's desktop way, the PC connected by
       the reader signing in on the app, and the machine asked after every few seconds until it attaches. -->
  <div class="flex flex-col gap-4" data-guide-machine>
    <UAlert v-if="done" color="success" variant="subtle" icon="i-material-symbols-check-circle-outline" :description="$t('guide.status.machine_attached')" data-guide-machine-attached />
    <template v-else>
      <DesktopAppSteps :unavailable="$t('guide.message.desktop_unavailable')" />
      <p class="text-sm text-muted" data-guide-machine-waiting>{{ $t("guide.status.waiting_machine") }}</p>
    </template>
  </div>
</template>

<script setup lang="ts">
import type { UserNode } from "@web/server-client";

const done = defineModel<boolean>("done", { required: true });

let timer: ReturnType<typeof setInterval> | undefined;

// Whether the reader's machine has attached, recorded as proven once it has.
async function prove(): Promise<void> {
  try {
    const machine = await $fetch<UserNode>("/api/me/machine/proof", { method: "POST" });

    if (typeof machine.agent === "string" && machine.attached === true) {
      done.value = true;
      if (timer !== undefined) clearInterval(timer);
    }
  } catch {
    // A failed ask is asked again at the next beat.
  }
}

onMounted(() => {
  void prove();
  timer = setInterval(() => void prove(), 5000);
});
onBeforeUnmount(() => {
  if (timer !== undefined) clearInterval(timer);
});
</script>
