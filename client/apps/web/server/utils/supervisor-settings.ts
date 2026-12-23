import type { LiveRoad, SupervisorSettingsView } from "#shared/axes";
import type { H3Event } from "h3";

const text = (value: unknown): string | null => (typeof value === "string" ? value : null);
const whole = (value: unknown): number | null => (typeof value === "number" ? value : null);
const list = <T>(value: unknown): T[] => (Array.isArray(value) ? (value as T[]) : []);
const record = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});
const models = (value: unknown): { name: string; label: string }[] =>
  list<Record<string, unknown>>(value).flatMap((one) => {
    const name = text(one.name);

    return name === null ? [] : [{ name, label: text(one.label) ?? name }];
  });

const liveRoadOf = (value: unknown): LiveRoad | null => {
  const road = record(value);
  const provider = text(road.provider);
  const model = text(road.model);

  return provider === null || model === null ? null : { provider, model };
};

/**
 * The settings a supervisor whose sends its settings' pieces make holds of its own (the agency's `docs/api.md`,
 * 「supervisors」, a supervisor's settings): its generation settings with their bounds, its reference switch, its
 * persona beside its persona file's text, and the system prompt its next send carries.
 */
export function supervisorSettingsOf(answer: unknown): SupervisorSettingsView {
  const item = record(answer);
  const settings = record(item.settings);
  const system = record(item.system);
  const offered = record(item.outputLanguages);

  return {
    name: text(item.agent) ?? "",
    sessions: list(item.sessions).length,
    generation: (settings.generation ?? {}) as Record<string, number | boolean>,
    generationSettings: list(item.generationSettings),
    referenceOn: settings.referenceOn === true,
    persona: text(settings.persona),
    personaFile: text(item.personaFile) ?? "",
    system: { text: text(system.text) ?? "", characters: typeof system.characters === "number" ? system.characters : 0, hash: text(system.hash) ?? "" },
    liveOn: settings.liveOn === true,
    liveAnswer: settings.liveAnswer === "working" ? "working" : "separate",
    liveRoad: liveRoadOf(settings.liveRoad),
    liveExchange: settings.liveExchange !== false,
    liveHearing: whole(settings.liveHearing),
    liveVoice: whole(settings.liveVoice),
    liveSilenceMs: whole(settings.liveSilenceMs),
    livePatienceMs: whole(settings.livePatienceMs),
    liveWaits: (item.liveWaits ?? null) as SupervisorSettingsView["liveWaits"],
    messageLanguage: text(settings.messageLanguage),
    voiceLanguage: text(settings.voiceLanguage),
    briefingLanguage: text(settings.briefingLanguage),
    outputLanguages: {
      messageLanguage: list(offered.messageLanguage),
      voiceLanguage: list(offered.voiceLanguage),
      briefingLanguage: list(offered.briefingLanguage)
    },
    registrations: models(item.registrations)
  };
}

/** One supervisor's own settings as the agency holds them now, read for the person signed in on `madeFor`. */
export async function readSupervisorSettings(name: string, madeFor: H3Event): Promise<SupervisorSettingsView> {
  return supervisorSettingsOf(await agencyCall(agency(madeFor).GET("/supervisors/{supervisorName}/settings", { params: { path: { supervisorName: name } } })));
}
