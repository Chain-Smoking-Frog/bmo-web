import { useFormPart, useOpenedWith } from "bmo-ui/app/domain/form-save";

import type { Ref } from "vue";
import type { SupervisorSettingsView } from "#shared/axes";

// A block of a supervisor's settings form holding some of its settings: read from the settings route when the block
// opens, and saved through it as the fields that moved, with the form's one save.
export interface SupervisorBlock<Draft, Refusal> {
  draftOf: (view: SupervisorSettingsView) => Draft;
  changeOf: (now: Draft, opened: Draft) => Record<string, unknown>;
  refusalOf: (failure: unknown) => Refusal;
}

export function useSupervisorSettingsDraft<Draft, Refusal>(name: () => string, block: SupervisorBlock<Draft, Refusal>) {
  const held = ref(null) as Ref<SupervisorSettingsView | null>;
  const draft = ref(null) as Ref<Draft | null>;
  const failed = ref(false);
  const busy = ref(false);
  const refusal = ref(null) as Ref<Refusal | null>;

  const address = computed(() => `/api/supervisors/${encodeURIComponent(name())}/settings`);

  async function read(): Promise<void> {
    try {
      const view = await $fetch<SupervisorSettingsView>(address.value);

      held.value = view;
      draft.value = block.draftOf(view);
      failed.value = false;
    } catch {
      failed.value = true;
    }
  }

  const changes = useOpenedWith(() => draft.value, { ready: () => draft.value !== null });

  async function save(): Promise<boolean> {
    const now = draft.value;
    const before = held.value;

    if (now === null || before === null) return true;

    const change = block.changeOf(now, block.draftOf(before));

    if (Object.keys(change).length === 0) return true;

    busy.value = true;
    refusal.value = null;

    try {
      const view = await $fetch<SupervisorSettingsView>(address.value, { method: "PATCH", body: change });

      held.value = view;
      draft.value = block.draftOf(view);

      return true;
    } catch (failure) {
      refusal.value = block.refusalOf(failure);

      return false;
    } finally {
      busy.value = false;
    }
  }

  useFormPart({
    dirty: changes,
    save,
    discard: () => {
      draft.value = held.value === null ? null : block.draftOf(held.value);
      refusal.value = null;
    }
  });

  onMounted(() => void read());

  return { held, draft, failed, busy, refusal };
}
