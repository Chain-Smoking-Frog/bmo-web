import type { ResearchPreset, ResearchPresetPut } from "#shared/research";
import type { OwnedDefault } from "./pipeline-editor";

// What the preset editor calls (docs/web.md, 「Lent editors」): the console's own routes on its research screen, and a
// borrowing screen's on that screen's.
export interface PresetEditorList {
  default: OwnedDefault | null;
  presets: ResearchPreset[];
  // The shared ones beside an owner's, which are read and copied there and nothing else.
  shared: ResearchPreset[];
}

export interface PresetEditorApi {
  list: () => Promise<PresetEditorList>;
  // Makes the preset of the name, or replaces it whole.
  put: (name: string, preset: ResearchPresetPut) => Promise<unknown>;
  remove: (name: string) => Promise<void>;
  // Left out where the list has no default to choose.
  setDefault?: (name: string) => Promise<void>;
}

/** The pack's sentences for a borrowing screen's refusal codes; the console's own routes answer their sentence. */
export const PRESET_PUT_REFUSALS: Record<string, string> = { "bad-request": "research.error.preset_refused", conflict: "research.error.preset_taken" };
export const PRESET_REMOVE_REFUSALS: Record<string, string> = { "not-found": "research.error.no_preset", conflict: "research.error.preset_default_held" };

const presetAt = (name: string): string => `/api/research/presets/${encodeURIComponent(name)}`;

export const consolePresets: PresetEditorApi = {
  list: async () => ({ default: null, presets: await $fetch<ResearchPreset[]>("/api/research/presets"), shared: [] }),
  put: (name, preset) => $fetch<unknown>(presetAt(name), { method: "PUT", body: preset }),
  remove: async (name) => {
    await $fetch<null>(presetAt(name), { method: "DELETE" });
  }
};
