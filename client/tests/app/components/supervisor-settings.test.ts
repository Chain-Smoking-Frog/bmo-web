import { describe, expect, test } from "bun:test";

// A supervisor's settings (docs/web.md, 「Agent management screen」 and 「Agent screen」): one form with one save — its
// own settings, its provider order among them, then its generation settings, reference, persona and system prompt, or
// the texts its system prompt is composed of — opened by the reader's own agents and the supervisor's own screen alike.

const read = async (name: string) => await Bun.file(new URL(`../../../apps/web/app/${name}`, import.meta.url)).text();
const server = async (name: string) => await Bun.file(new URL(`../../../apps/web/server/${name}`, import.meta.url)).text();

const page = await read("pages/agents/[name].vue");
const dialog = await read("components/SupervisorSettingsDialog.vue");
const fields = await read("components/SupervisorFields.vue");
const documents = await read("components/ChatDocumentsFields.vue");
const pieces = await read("components/SupervisorPiecesFields.vue");
const ownAgents = await read("components/SettingsOwnAgents.vue");
const listing = await server("api/chat-documents.get.ts");
const changing = await server("api/chat-documents/[documentName].patch.ts");
const patch = await server("api/supervisors/[name].patch.ts");
const road = await read("components/RoadField.vue");
const roadList = await read("components/AgentRoads.vue");
const sleep = await read("components/SupervisorSleepFields.vue");
const sleepRead = await server("api/supervisors/[name]/sleep.get.ts");
const sleepSave = await server("api/supervisors/[name]/sleep.put.ts");

describe("a supervisor's settings", () => {
  test("are one dialog, opened by the reader's own agents and the supervisor's own screen", () => {
    expect(page).toContain('<SupervisorSettingsDialog v-if="writable && settingsKind === \'supervisor\'" v-model:open="settingsOpen" :name="name"');
    expect(ownAgents).toContain("<SupervisorSettingsDialog");
  });

  test("hold one save at the foot over every block, the supervisor's own change sent first", () => {
    expect(dialog).toContain("useFormSave(t)");
    expect(dialog.indexOf("<SupervisorFields")).toBeLessThan(dialog.indexOf("<SupervisorPiecesFields"));
    expect(pieces).toContain("useFormPart(");
    expect(pieces).toContain("<GenerationFields");
    expect(pieces).toContain("`/api/supervisors/${encodeURIComponent(view.value.name)}/settings`");
    expect(fields).toContain("useFormPart(");
    expect(documents).toContain("useFormPart(");
    expect(fields).toContain("<AgentRoads");
  });

  test("read the three documents, each saved as the owner's text or put back to its file with the form's save", () => {
    expect(documents).toContain('$fetch<ChatDocumentsView>("/api/chat-documents")');
    expect(documents).toContain('{ action: "reset" }');
    expect(documents).toContain('{ action: "save", text: drafts[document.name] }');
    expect(documents).toContain("chat_document_opening");
    expect(documents).toContain("chat_document_absolute_rules");
    expect(documents).toContain("chat_document_manual");
  });

  // A road's advisor (docs/web.md, 「Agent management screen」): it waits for the form's save, a provider or a model
  // picked names none, and a road that takes none says why under its provider.
  test("hold a road's advisor where its provider takes one, set back to none by a provider or a model picked", () => {
    expect(road).toContain("advisorChoices(t, provider.value, models.value.view, road.value.advisor)");
    expect(road).toContain(':error="errorAt(\'advisor\')"');
    expect(road).toContain("change({ model, effort: keptEffort(model), advisor: null });");
    expect(road).toContain("road.value = { provider: name, model: \"\", effort: null, thinking: null, answerTokens: null, advisor: null, subagentModel: null };");
    expect(road).toContain('t("agents.message.advisor_follows")');
  });

  // A standing road changed in its row (docs/web.md, 「Agent management screen」): its provider stays, the change names
  // the fields that moved alone, and the rest of the list is held while the row is open.
  test("change a standing road in its row, its provider fixed and the rest of the list held", () => {
    expect(road).toContain(':disabled="props.disabled || props.providerFixed"');
    expect(roadList).toContain('<RoadField v-model="editing.road" :line="props.line" whole provider-fixed');
    expect(roadList).toContain("data-agent-road-edit");
    expect(roadList).toContain("data-agent-road-edit-account");
    expect(roadList).toContain("t('agents.aria.road_edit'");
    expect(roadList).toContain('const EDITABLE = ["model", "effort", "thinking", "answerTokens", "advisor", "subagentModel"] as const;');
    expect(roadList).toContain("EDITABLE.filter((field) => open.road[field] !== standing[field])");
    expect(roadList).toContain('$fetch<RoadsAnswer>(at(`/${index}`), { method: "PATCH", body: part })');
    expect(roadList).toContain("busy.value || props.disabled || editing.value !== null");
    expect(roadList).toContain(':movable="() => !props.disabled && editing === null"');
    expect(fields).toContain("@unsaved=\"(held) => emit('unsaved', held)\"");
    expect(dialog).toContain(':dirty="form.dirty.value || roadUnsaved"');
  });

  // A supervisor's nightly sleep (the agency's docs/sleep.md, 「Its setting」): a block of the same form, every hour of
  // the day a choice with the agency's own marked as the default, carried to the agency's own sleep route.
  test("hold whether the supervisor sleeps each night and at what hour, saved with the form", () => {
    expect(dialog.indexOf("<SupervisorFields")).toBeLessThan(dialog.indexOf("<SupervisorSleepFields"));
    expect(sleep).toContain("useFormPart(");
    expect(sleep).toContain("markedDefault(t,");
    expect(sleep).toContain("hour === held.value?.defaultHour ? null : hour");
    expect(sleepRead).toContain('agencyRoute<SupervisorSleepView>("GET", `/supervisors/${encodeURIComponent(name)}/sleep`)');
    expect(sleepSave).toContain('agencyRoute<SupervisorSleepView>("PUT", `/supervisors/${encodeURIComponent(name)}/sleep`, { on: body.on, hour })');
    expect(sleepSave).toContain("requireOwnSupervisor(event, name)");
  });

  test("are carried to the agency by the console's own routes", () => {
    expect(listing).toContain('agencyRoute<ChatDocumentsView>("GET", "/chat-documents")');
    expect(changing).toContain('agencyRoute<ChatDocumentView>("PATCH", `/chat-documents/${encodeURIComponent(name)}`');
    expect(patch).toContain("supervisorChangeOf(await readBody<unknown>(event))");
    expect(patch).toContain("signedInUser(event)");
  });
});
