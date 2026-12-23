<template>
  <!-- A role's dialog (docs/web.md, 「Agent management screen」, the roles tab; the agency's docs/agent-roles.md): one
       form with one save at its foot holding every field of a role, and, for a role that stands, its session history
       under the form. The roles tab and the role's own screen open this one dialog; with no name it adds a role. -->
  <SettingsDialog v-model:open="open" wide :title="adding ? $t('agents.title.role_add') : (props.name ?? '')" :dirty="changes">
    <p v-if="failed" role="alert" class="text-sm text-error">{{ $t("agents.error.roles_read_failed") }}</p>
    <ContentSkeleton v-else-if="!adding && role === null" :rows="3" :label="$t('agents.status.roles_loading')">
      <div class="flex flex-col gap-2">
        <SkeletonBar class="h-5 w-32" />
        <SkeletonBar class="h-8 w-full rounded-md" />
      </div>
    </ContentSkeleton>

    <div v-else class="flex flex-col gap-8">
      <form :id="formId" class="flex flex-col gap-4" @submit.prevent="void save()">
        <DialogTabs v-model="tab" :tabs="tabs" :refused="refused" :aria-label="$t('common.aria.dialog_tabs')">
          <template #basic>
            <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="basic">
              <UFormField required :label="$t('common.label.name')" name="name" :error="errorAt('name')">
                <UInput v-model="form.name" class="w-full font-mono sm:w-64" :disabled="!adding || busy" :aria-label="$t('common.label.name')" />
              </UFormField>

              <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.description')" name="description" :error="errorAt('description')">
                <UInput v-model="form.description" class="w-full" :disabled="busy" :aria-label="$t('agents.label.description')" />
              </UFormField>

              <UFormField required :label="$t('agents.label.run_line')" name="line" :error="errorAt('line')">
                <ChoiceSelect v-model="form.line" :items="lineItems" value-key="value" class="w-full sm:w-64" :disabled="busy" :aria-label="$t('agents.label.run_line')" />
              </UFormField>

              <!-- Whether its agents follow the supervisor that asks a run of them, each agent's own road its fallback. -->
              <UFormField name="followsAsker" :error="errorAt('followsAsker')">
                <SettingsRow class="py-0!" :label="$t('agents.label.agent_follows')">
                  <USwitch :aria-label="$t('agents.label.agent_follows')" v-model="form.followsAsker" :disabled="busy" data-role-follows />
                </SettingsRow>
              </UFormField>
            </div>
          </template>
          <template #abilities>
            <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="abilities">
              <UFormField :label="$t('agents.label.column_bundles')" name="bundles" :error="errorAt('bundles')">
                <PickList v-model="form.bundles" :items="bundleChoices" :label="$t('agents.label.column_bundles')" :disabled="busy" data-role-bundles />
              </UFormField>

              <!-- The skills the role's runs carry: none named leaves them the whole plugin the release places for the
                   role, and a list names them one by one. -->
              <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.agent_skills')" name="skills" :error="errorAt('skills')">
                <div class="flex flex-col gap-3">
                  <SettingsRow class="py-0!" :label="$t('agents.label.role_skills_own')" :description="$t('agents.label.role_skills_hint')">
                    <USwitch :aria-label="$t('agents.label.role_skills_own')" :model-value="form.skills !== null" :disabled="busy" data-role-skills-own @update:model-value="(on: boolean) => (form.skills = on ? [] : null)" />
                  </SettingsRow>
                  <PickList :model-value="form.skills ?? []" :items="skillItems" :label="$t('agents.label.agent_skills')" :disabled="busy || form.skills === null" data-role-skills @update:model-value="chooseSkills" />
                </div>
              </UFormField>
            </div>
          </template>
          <template #prompt>
            <div class="flex min-w-0 flex-col gap-4" data-dialog-tab="prompt">
              <!-- The prompt every run of the role opens with grows with what it holds, and the dialog's body scrolls. -->
              <UFormField :hint="$t('common.label.optional')" :label="$t('agents.label.role_prompt')" name="prompt" :error="errorAt('prompt')">
                <div class="flex flex-col gap-2">
                  <GrowingTextarea v-model="form.prompt" :rows="6" class="font-mono" :ui="{ base: 'text-sm' }" :disabled="busy" :aria-label="$t('agents.label.role_prompt')" />
                  <!-- Whether the prompt follows the release, and the way back to it for a person's own text. -->
                  <ReleaseStanding
                    v-if="role !== null"
                    :standing="releaseStanding(role.promptFollowsRelease, role.promptDiffersFromRelease)"
                    :name="$t('agents.label.role_prompt')"
                    put-back
                    :busy="puttingBack === PROMPT_SLOT"
                    :disabled="busy || puttingBack !== null"
                    data-role-prompt-release
                    @put-back="void putBack(null)"
                  />
                </div>
              </UFormField>

              <!-- What a run of the role carries after the prompt, by the provider its program stands on: a box for every
                   provider whose program carries the role's line, and for any other the role still holds a text for. -->
              <UFormField :hint="$t('common.label.optional')" v-if="promptProviders.length > 0" :label="$t('agents.label.provider_prompts')" name="providerPrompts" :error="errorAt('providerPrompts')">
                <div class="flex flex-col gap-3" data-provider-prompts>
                  <UFormField v-for="provider in promptProviders" :key="provider" :label="providerWord(providers, provider)" :name="`providerPrompts.${provider}`">
                    <GrowingTextarea
                      :model-value="form.providerPrompts[provider] ?? ''"
                      :rows="2"
                      class="font-mono"
                      :ui="{ base: 'text-sm' }"
                      :disabled="busy"
                      :aria-label="$t('agents.aria.provider_prompt_of', { provider: providerWord(providers, provider) })"
                      :data-provider-prompt="provider"
                      @update:model-value="(text: string | undefined) => (form.providerPrompts = { ...form.providerPrompts, [provider]: text ?? '' })"
                    />
                    <ReleaseStanding
                      v-if="role !== null && role.providerPrompts[provider] !== undefined"
                      class="mt-2"
                      :standing="providerStanding(role, provider)"
                      :name="$t('agents.aria.provider_prompt_of', { provider: providerWord(providers, provider) })"
                      put-back
                      :busy="puttingBack === provider"
                      :disabled="busy || puttingBack !== null"
                      :data-provider-prompt-release="provider"
                      @put-back="void putBack(provider)"
                    />
                  </UFormField>
                </div>
              </UFormField>
            </div>
          </template>
          <template #history>
            <RoleSessionHistory v-if="props.name !== null" :role="props.name" />
          </template>
        </DialogTabs>

        <p v-if="errorAt('form') !== undefined" role="alert" class="break-words text-sm text-error">{{ errorAt("form") }}</p>
      </form>

    </div>

    <template #footer="{ close }">
      <UButton :label="$t('common.action.cancel')" color="neutral" variant="ghost" :disabled="busy" @click="close()" />
      <UButton type="submit" :form="formId" :label="adding ? $t('common.action.add') : $t('common.action.save')" :loading="busy" :disabled="busy || !changes.dirty.value || !complete" />
    </template>
  </SettingsDialog>
</template>

<script setup lang="ts">
import { useOpenedWith } from "bmo-ui/app/domain/form-save";

import { providerWord, refusalOf, useProviders } from "~/domain/axes";
import { useConfirm } from "~/domain/confirm";
import { sameValue } from "~/domain/form-values";
import { providerStanding, releaseStanding } from "~/domain/prompt-release";

import type { RolesView, RoleView } from "#shared/axes";

interface Props {
  // The role to edit; none opens the dialog for a new role.
  name?: string | null;
}

const props = withDefaults(defineProps<Props>(), { name: null });
const open = defineModel<boolean>("open", { required: true });
const emit = defineEmits<{ saved: [role: RoleView] }>();

const { t } = useI18n();
const formId = useId();
const askFirst = useConfirm();

// The roles tab reads the same answer under the same key.
const { data: view, refresh } = useFetch<RolesView>("/api/roles", {
  key: "roles:all",
  lazy: true,
  server: false
});
const { data: providers } = useProviders();

const adding = computed(() => props.name === null);
const role = computed<RoleView | null>(() => (props.name === null ? null : (view.value?.roles.find((one) => one.name === props.name) ?? null)));
const failed = ref(false);

// A role's fields as the form holds them.
interface RoleForm {
  name: string;
  description: string;
  line: string;
  bundles: string[];
  // The skills it names, or null where it names none.
  skills: string[] | null;
  prompt: string;
  // The text each provider's runs carry after the prompt, an empty one standing for none.
  providerPrompts: Record<string, string>;
  // Whether its agents follow the supervisor that asks a run of them.
  followsAsker: boolean;
}

function emptyForm(): RoleForm {
  return { name: "", description: "", line: view.value?.lines[0] ?? "", bundles: [], skills: null, prompt: "", providerPrompts: {}, followsAsker: false };
}

function formOf(held: RoleView): RoleForm {
  return {
    name: held.name,
    description: held.description ?? "",
    line: held.line,
    bundles: held.bundles.map((one) => one.name),
    skills: held.skills === null ? null : [...held.skills],
    prompt: held.prompt ?? "",
    providerPrompts: { ...held.providerPrompts },
    followsAsker: held.followsAsker
  };
}

const form = ref<RoleForm>(emptyForm());
// The role as the agency holds it now, which a save is read against.
const saved = computed<RoleForm>(() => (role.value === null ? emptyForm() : formOf(role.value)));
const busy = ref(false);
const refusal = ref<{ field: string | null; text: string } | null>(null);

// The form is filled once the role it edits, or the lines a new one takes its first from, has been read.
const changes = useOpenedWith(() => form.value, { open, ready: () => (adding.value ? (view.value ?? null) !== null : role.value !== null) });
const complete = computed(() => form.value.name.trim() !== "" && form.value.line !== "");

const lineItems = computed(() => {
  const lines = view.value?.lines ?? [];

  return (form.value.line === "" || lines.includes(form.value.line) ? lines : [form.value.line, ...lines]).map((line) => ({ label: line, value: line }));
});
const FIELDS = ["name", "label", "description", "line", "bundles", "skills", "prompt", "providerPrompts", "followsAsker"];

// The providers a prompt box stands for: every one whose program carries the role's line, in the agency's order, then
// any other the role holds a text for, so that text can still be emptied.
const promptProviders = computed<string[]>(() => {
  const carrying = (providers.value ?? []).filter((one) => one.lines.includes(form.value.line)).map((one) => one.name);
  const held = Object.keys(saved.value.providerPrompts).filter((one) => !carrying.includes(one));

  return [...carrying, ...held];
});

// Every skill the agency's release carries, with any the role names that it carries no longer, so a name once
// chosen can still be taken out.
const skillChoices = computed(() => {
  const carried = view.value?.skills ?? [];

  return [...carried, ...(form.value.skills ?? []).filter((one) => !carried.includes(one))];
});

function errorAt(place: string): string | undefined {
  if (refusal.value === null) return undefined;

  const field = refusal.value.field;
  const at = field !== null && FIELDS.includes(field) ? field : "form";

  return at === place ? refusal.value.text : undefined;
}

const bundleChoices = computed(() => (view.value?.bundles ?? []).map((bundle) => ({ value: bundle.name, label: bundle.label, description: bundle.name })));
const skillItems = computed(() => skillChoices.value.map((skill) => ({ value: skill, label: skill })));

// The chosen skills are kept in the order the choices stand in.
function chooseSkills(chosen: string[]): void {
  form.value.skills = skillChoices.value.filter((one) => chosen.includes(one));
}

// The tabs the fields stand in; the session history's only for a role that stands.
const tab = ref("basic");
const tabs = computed(() => [
  { value: "basic", label: t("common.label.tab_basic"), fields: ["name", "description", "line", "followsAsker"] },
  { value: "abilities", label: t("common.label.tab_abilities"), fields: ["bundles", "skills"] },
  { value: "prompt", label: t("common.label.tab_prompt"), fields: ["prompt", "providerPrompts"] },
  ...(adding.value ? [] : [{ value: "history", label: t("agents.title.session_history") }])
]);
const refused = computed(() => (typeof refusal.value?.field === "string" ? [refusal.value.field] : []));

// Every opening starts from what the agency holds now; a role read before the list lands takes it once it does.
function load(): void {
  const held = role.value;

  form.value = held === null ? emptyForm() : formOf(held);
  refusal.value = null;
}

// Every opening and closing is counted, so a read knows whether the opening it was made for still stands.
let reads = 0;

watch(open, async (now) => {
  const read = ++reads;

  if (!now) return;

  load();
  tab.value = "basic";
  failed.value = false;

  let succeeded = true;

  try {
    await refresh();
  } catch {
    succeeded = false;
  }

  // A read that lands once the dialog has closed, or has opened again, belongs to no form standing now (docs/web.md,
  // 「Forms」).
  if (read !== reads) return;

  failed.value = !succeeded;

  // A form nobody has changed takes what was read; one being written keeps what was written, read against what it
  // opened with.
  if (!changes.dirty.value) {
    load();
    await changes.take();
  }
}, { immediate: true });

// What a save sends: a new role every field it holds, an edited one the fields that differ; an emptied prompt or
// description is a cleared one.
function body(): Record<string, unknown> {
  const now = form.value;
  const before = saved.value;
  const sent: Record<string, unknown> = {};
  const changed = (key: keyof RoleForm): boolean => adding.value || !sameValue(now[key], before[key]);

  // A role is shown by its name alone; the label the agency keeps for its log is the name it is added under.
  if (adding.value) sent.name = now.name.trim();
  if (adding.value) sent.label = now.name.trim();
  if (changed("description") && (!adding.value || now.description.trim() !== "")) sent.description = now.description.trim() === "" ? null : now.description;
  if (changed("line")) sent.line = now.line;
  if (changed("bundles")) sent.bundles = now.bundles;
  if (changed("followsAsker") && (!adding.value || now.followsAsker)) sent.followsAsker = now.followsAsker;
  if (changed("skills") && (!adding.value || now.skills !== null)) sent.skills = now.skills;
  if (changed("prompt") && (!adding.value || now.prompt.trim() !== "")) sent.prompt = now.prompt.trim() === "" ? null : now.prompt;

  // Each provider whose text changed: its text, or null where it was emptied; a new role sends the ones written.
  const prompts: Record<string, string | null> = {};

  for (const provider of new Set([...Object.keys(now.providerPrompts), ...Object.keys(before.providerPrompts)])) {
    const text = (now.providerPrompts[provider] ?? "").trim() === "" ? null : (now.providerPrompts[provider] as string);
    const held = (before.providerPrompts[provider] ?? "").trim() === "" ? null : (before.providerPrompts[provider] as string);

    if (adding.value ? text !== null : text !== held) prompts[provider] = text;
  }

  if (Object.keys(prompts).length > 0) sent.providerPrompts = prompts;

  return sent;
}

async function save(): Promise<void> {
  busy.value = true;
  refusal.value = null;

  try {
    const answered = adding.value
      ? await $fetch<RoleView>("/api/roles", { method: "POST", body: body() })
      : await $fetch<RoleView>(`/api/roles/${encodeURIComponent(form.value.name)}`, { method: "PATCH", body: body() });

    open.value = false;
    emit("saved", answered);
    await refresh();
  } catch (failure) {
    refusal.value = refusalOf(t, failure);
  } finally {
    busy.value = false;
  }
}

// The slot a put-back under way names: the role's own prompt, or a provider's by the provider's name.
const PROMPT_SLOT = "";
const puttingBack = ref<string | null>(null);

// A prompt put back to the release at once, asked first: the agency writes the release's text into it and every start
// after writes it again. A form nobody has changed takes the role as it then stands; one being written takes the new
// text into that box alone and keeps what else was written.
async function putBack(provider: string | null): Promise<void> {
  const held = role.value;

  if (held === null) return;

  const item = provider === null ? t("agents.label.role_prompt") : t("agents.aria.provider_prompt_of", { provider: providerWord(providers.value, provider) });
  const taken = await askFirst({ title: t("agents.message.follow_release_confirm"), item, effect: t("agents.message.follow_release_effect"), confirm: t("agents.action.follow_release") });

  if (!taken) return;

  puttingBack.value = provider ?? PROMPT_SLOT;
  refusal.value = null;

  try {
    await $fetch<RoleView>(`/api/roles/${encodeURIComponent(held.name)}`, {
      method: "PATCH",
      body: provider === null ? { promptFollowsRelease: true } : { providerPromptsFollowRelease: [provider] }
    });

    const written = changes.dirty.value;

    await refresh();

    if (!written) {
      load();
      await changes.take();
    } else if (provider === null) {
      form.value.prompt = role.value?.prompt ?? "";
    } else {
      form.value.providerPrompts = { ...form.value.providerPrompts, [provider]: role.value?.providerPrompts[provider] ?? "" };
    }
  } catch (failure) {
    refusal.value = refusalOf(t, failure);
  } finally {
    puttingBack.value = null;
  }
}
</script>
