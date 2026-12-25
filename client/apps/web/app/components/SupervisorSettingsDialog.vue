<template>
  <!-- A supervisor's settings (docs/web.md, 「Agent management screen」, the agents tab): one form with one save at its foot,
       its fields in tabs as an agent's are — its own settings, output languages, sleep and memory sharing in one, its
       live talk in another; for a supervisor whose sends its settings'
       pieces make its generation settings, reference, persona and system prompt, and for the one whose sends its window
       makes the texts its system prompt is composed of. Every tab stays mounted while another is shown, so a change made
       in one is kept and saved with the rest. The agents tab and the supervisor's own screen open this one dialog. A
       save sends the supervisor's change and then the rest; a refusal keeps every field as written with the reason under
       the one it names. -->
  <SettingsDialog v-model:open="open" wide :title="supervisor?.label ?? props.name" :description="supervisor === null || supervisor.label === props.name ? undefined : props.name" :dirty="form.dirty.value || roadUnsaved">
    <p v-if="failed" role="alert" class="text-sm text-error">{{ $t("agents.error.supervisors_read_failed") }}</p>
    <ContentSkeleton v-else-if="supervisor === null" :rows="3" :label="$t('agents.status.supervisors_loading')">
      <div class="flex flex-col gap-2">
        <SkeletonBar class="h-5 w-32" />
        <SkeletonBar class="h-8 w-full rounded-md" />
      </div>
    </ContentSkeleton>

    <DialogTabs v-else v-model="tab" :tabs="tabs" :refused="refused" :aria-label="$t('agents.aria.supervisor_tabs')">
      <template #general>
        <div class="flex flex-col gap-8">
          <!-- Its profile: for the reader's own BMO the name, the call names, the persona and the picture their
               organisation handed down at sign-up, each changed as far as its permissions allow; for any other supervisor
               the picture set for it here, but another account's own BMO, whose picture is that person's profile's. -->
          <SettingsBmo v-if="ownBmo" />
          <SettingsGroup v-else-if="numbered && !profiledBmo(props.name)" :title="$t('bmo_profile.label.picture')">
            <div class="flex flex-col gap-1 py-3">
              <PictureSetting kind="agent" :subject="supervisor.name" :avatar="agentPicture(supervisor, faces)" />
            </div>
          </SettingsGroup>

          <SupervisorFields ref="supervisorBlock" :supervisor="supervisor" :call-names="!ownBmo" @saved="(saved) => (supervisor = saved)" @unsaved="(held) => (roadUnsaved = held)" />

          <!-- What the place that opened the dialog adds of its own, a block of the same form: the reader's own
               instruction to their supervisor, where their own agents' table opens it. -->
          <slot name="own" />

          <SupervisorAccounts :name="props.name" />

          <SupervisorLanguageFields ref="languageBlock" :name="props.name" />

          <SupervisorSleepFields ref="sleepBlock" :name="props.name" />

          <SupervisorShareFields :name="props.name" :owner="supervisor.ownerAccount" />
        </div>
      </template>

      <template #live>
        <SupervisorLiveFields ref="liveBlock" :name="props.name" :runs-as-owner="supervisor.runsAsOwner" />
      </template>

      <template #prompt>
        <div class="flex flex-col gap-8">
          <template v-if="supervisor.promptShape === 'pieces'">
            <p v-if="piecesFailed" role="alert" class="text-sm text-error">{{ $t("agents.error.supervisors_read_failed") }}</p>
            <ContentSkeleton v-else-if="pieces === null" :rows="1" :label="$t('agents.status.supervisors_loading')">
              <SkeletonBar class="h-8 w-full rounded-md" />
            </ContentSkeleton>
            <SupervisorPiecesFields v-else ref="piecesBlock" :view="pieces" @saved="(saved) => (pieces = saved)" />
          </template>

          <ChatDocumentsFields v-else ref="documentsBlock" />
        </div>
      </template>
    </DialogTabs>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="form.saving.value" @click="close()" />
      <UButton :label="$t('common.action.save')" :loading="form.saving.value" :disabled="!form.dirty.value || form.saving.value" @click="void saveAll()" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useFormSave } from "bmo-ui/app/domain/form-save";
import { useAttached } from "~/domain/attached";

import { useAdministrator, useSignedUser } from "~/domain/access";
import { agentPicture, profiledBmo, useAgentFaces } from "~/domain/agent-face";

import type { SupervisorSettingsView, SupervisorView } from "#shared/axes";
import type { AgentFace } from "#shared/types";

interface Props {
  // The supervisor's name; its settings are read each time the dialog opens.
  name: string;
  // What the screen it was opened on reads again once a save went through.
  reread?: () => Promise<void>;
  // Whether the save of what the opening place adds was refused.
  ownRefused?: boolean;
}

const props = withDefaults(defineProps<Props>(), { reread: async () => {}, ownRefused: false });
const open = defineModel<boolean>("open", { required: true });

const { t } = useI18n();
const form = useFormSave(t);
// A road row open with a change, which saves on its own and is asked about like the rest on closing.
const roadUnsaved = ref(false);
const supervisor = ref<SupervisorView | null>(null);
const pieces = ref<SupervisorSettingsView | null>(null);
const failed = ref(false);
const piecesFailed = ref(false);
// Whose BMO this is: the reader's own, whose profile they set as their organisation allows, or another's.
const signedId = useSignedUser();
// The reader's own BMO, whose profile above holds its name, its call names and its picture: a supervisor of their own
// account, and for an administrator, whose account every platform supervisor stands under, the one named after it.
const administrator = useAdministrator();
const ownBmo = computed(
  () =>
    supervisor.value !== null &&
    supervisor.value.ownerAccount !== null &&
    signedId.value !== null &&
    String(signedId.value) === String(supervisor.value.ownerAccount) &&
    (!administrator.value || supervisor.value.name === `u${signedId.value}`)
);
// The picture set for it, its face; it is kept under a number its words stand under, so it is set only once the
// receiver names one.
const faces = useAgentFaces();
const { data: faceRows } = useFetch<AgentFace[]>("/api/agent-faces", { key: "agent-faces", lazy: true, server: false, default: () => [] });
const numbered = computed(() => faceRows.value.some((face) => face.name === props.name && face.numbered));

// The tabs its fields stand in; the system prompt's only for a supervisor whose sends are made of pieces or a window.
const tab = ref("general");
const attached = useAttached();
const tabs = computed(() => [
  { value: "general", label: t("agents.label.agent_tab_general"), fields: ["supervisor", "own", "language", "sleep"] },
  ...(attached.value.speech ? [{ value: "live", label: t("agents.title.live_talk"), fields: ["live"] }] : []),
  ...(supervisor.value?.promptShape === "pieces" || supervisor.value?.promptShape === "window"
    ? [{ value: "prompt", label: t("agents.label.agent_prompt"), fields: ["pieces", "documents"] }]
    : [])
]);

// The blocks whose save was refused.
const blocks = {
  supervisor: useTemplateRef<{ refused: boolean }>("supervisorBlock"),
  live: useTemplateRef<{ refused: boolean }>("liveBlock"),
  language: useTemplateRef<{ refused: boolean }>("languageBlock"),
  sleep: useTemplateRef<{ refused: boolean }>("sleepBlock"),
  pieces: useTemplateRef<{ refused: boolean }>("piecesBlock"),
  documents: useTemplateRef<{ refused: boolean }>("documentsBlock")
};
const refused = computed(() => [
  ...Object.entries(blocks).flatMap(([name, block]) => (block.value?.refused === true ? [name] : [])),
  ...(props.ownRefused ? ["own"] : [])
]);

async function saveAll(): Promise<void> {
  if (!(await form.save())) return;

  open.value = false;
  await props.reread();
}

// Read each time it opens, so it shows what the agency holds now, and nothing typed and thrown away before stands in
// it.
watch(open, async (now) => {
  if (!now) return;

  form.discard();
  tab.value = "general";
  failed.value = false;
  piecesFailed.value = false;
  supervisor.value = null;
  pieces.value = null;

  try {
    supervisor.value = await $fetch<SupervisorView>(`/api/supervisors/${encodeURIComponent(props.name)}`);
  } catch {
    failed.value = true;

    return;
  }

  if (supervisor.value.promptShape !== "pieces") return;

  try {
    pieces.value = await $fetch<SupervisorSettingsView>(`/api/supervisors/${encodeURIComponent(props.name)}/settings`);
  } catch {
    piecesFailed.value = true;
  }
}, { immediate: true });
</script>
