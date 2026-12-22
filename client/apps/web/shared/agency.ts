// The agency's answers as its routes give them (the agency's `docs/api.md`): the shapes the agency screens read
// and the bodies they send. They are written here because the console reads the agency over HTTP and imports
// none of its code; a field the agency adds is one the screens do not read until they are written to.

interface SettingBase {
  name: string;
  // Whether the chat template reads it, so the request carries it under `chat_template_kwargs`.
  template?: true;
}

export interface NumberSetting extends SettingBase {
  switch?: undefined;
  min: number;
  // The highest value, or null where the registration's window sets it.
  max: number | null;
  // Whether the lowest value itself is refused, as `top_p` 0 is.
  aboveMin?: boolean;
  // Whether it takes whole numbers only.
  whole?: boolean;
}

// A setting that takes on or off, with no bounds.
export interface SwitchSetting extends SettingBase {
  switch: true;
}

export type GenerationSetting = NumberSetting | SwitchSetting;

export interface ModelUseView extends ModelUse {
  logTail: string[];
}

export interface CatalogueEntryView extends CatalogueEntry {
  // Whether its engine serves its file now, as the engine's health names it.
  serving: boolean;
}

export interface CatalogueView {
  entries: CatalogueEntryView[];
  uses: ModelUseView[];
}

// The model files the deployment's own engines serve (the agency's docs/model-catalogue.md): each entry a name, a label, the
// file with its size and hash, where it comes from, the engine that serves it and the registration
// that engine is reached by, the nodes it lies on, how a request to it is asked by default, and a
// note; beside them, every time an entry was chosen for its engine.

// How a request to a model is asked where the asker names nothing; each one empty or a value.
export interface GenerationDefaults {
  thinking: boolean | null;
  temperature: number | null;
  topP: number | null;
  presencePenalty: number | null;
  maxTokens: number | null;
}

export interface CatalogueEntry extends GenerationDefaults {
  name: string;
  label: string;
  file: string;
  bytes: number;
  sha256: string;
  // An https address it is fetched from, or the path under the data root of the run that made it.
  source: string | null;
  // The engine that serves it, by its installer's name.
  engine: string | null;
  // The registration that engine is reached by.
  registration: string | null;
  // The nodes the file lies on, by their names in the node list.
  nodes: string[];
  note: string | null;
}

// One time an entry was chosen for its engine, and how it went.
export type ModelUseState = "running" | "done" | "failed";

export interface ModelUse {
  id: number;
  entry: string;
  engine: string;
  chosenBy: string;
  startedAt: number;
  endedAt: number | null;
  state: ModelUseState;
  // Where it stands while running, and why it failed where it did.
  step: string | null;
  reason: string | null;
  // Its log under the data root.
  log: string | null;
}

// One registered model as the agency's model resource serves it (the agency's docs/api.md,
// 「providers, models, pin-checks, tiers and fallback」): its key names the registry's provider and the
// registration apart, `tier` is the first tier the registration is mapped at, and `healthy` says
// whether its addresses answer.

export interface ModelView {
  key: string;
  // The registration's own name, which a supervisor's fixed model holds.
  name?: string;
  // The name a screen shows it by, read where the agency answers it beside the fields its published type states;
  // absent where it does not, and its name stands for it (docs/boundary.md, 「Gaps the console meets」).
  label?: string | null;
  provider: string;
  model: string;
  healthy: boolean | null;
  // When the engine last answered a health probe, in unix seconds, where it ever has; absent from a
  // registration answered before the agency kept it.
  lastAnsweredAt?: number | null;
  // The arbiter service its engine is, where it names one, and whether that service's instances keep role files.
  cardService?: string | null;
  roleFiles?: boolean;
  // Every supervisor, role and repository whose order or pin names it, and every model file standing behind it, as
  // the agency names each.
  usedBy?: string[];
  // The registration's own run settings: its window, its answer ceiling and its thinking default.
  contextTokens?: number | null;
  answerTokens?: number | null;
  thinking?: boolean | null;
}

// Whether a supervisor sleeps each night and its own hour, none for the agency's, beside the agency's hour, the day it
// last slept for and the moment it last tried (the agency's `docs/sleep.md`, 「Its setting」).
export interface SupervisorSleepView {
  on: boolean;
  hour: number | null;
  defaultHour: number;
  sleptOn: string | null;
  triedAt: number | null;
}

// The partners chosen for a supervisor to share memories with, and those whose memory it can read now (the agency's
// `docs/api.md`, 「supervisors」).
export interface SupervisorMemorySharesView {
  with: string[];
  reads: { name: string; label: string | null; ownerAccount: number }[];
}

// One of the chat agent's own documents the owner may keep a text of (the agency's `docs/api.md`,
// 「chat-documents」): the text it stands as now, where that text comes from, and when it was last saved.
export interface ChatDocumentView {
  name: string;
  kind: "chat";
  source: "stored" | "file";
  version: number | null;
  text: string;
}

export interface ChatDocumentsView {
  items: ChatDocumentView[];
  more: boolean;
}

// A page of the registered models; the list is not paged, so `more` is false.
export interface ModelPage {
  items: ModelView[];
  more: boolean;
}


// The job pipelines' definitions (the agency's `docs/api.md`, 「Pipelines」): a graph of nodes and the edges between
// them, each pipeline kept as numbered versions.
export type PipelineNodeKind = "work" | "instruction" | "tool" | "review" | "check" | "join";

export type PipelineCondition = "always" | "pass" | "fail";

export interface PipelineTool {
  namespace: string;
  name: string;
  input: Record<string, unknown>;
}

export interface PipelineAgent {
  prompt: string;
  provider: string;
  model: string;
  effort: string | null;
}

export interface PipelineNode {
  key: string;
  name: string;
  kind: PipelineNodeKind;
  agent: string;
  instruction: string;
  tool: PipelineTool | null;
  repeat: "parts" | null;
  commits: boolean;
  seat: string | null;
  declare: PipelineAgent | null;
  aside: boolean;
}

export interface PipelineEdge {
  from: string;
  to: string;
  when: PipelineCondition;
  max: number | null;
}

export interface PipelineDefinition {
  node: PipelineNode[];
  edge: PipelineEdge[];
}

export interface PipelineVersion {
  version: number;
  writtenBy: string;
  writtenAt: number;
}

export interface PipelineSummary {
  name: string;
  version: number;
  default: boolean;
  writtenBy: string;
  writtenAt: number;
}

export interface PipelineList {
  default: string;
  pipelines: PipelineSummary[];
}

export interface PipelineRecord extends PipelineDefinition {
  name: string;
  version: number;
  default: boolean;
  versions: PipelineVersion[];
}

// What a node's role or seat may be named by: a role's name and the label it is shown by, an agent's key and its label.
export interface PipelineChoice {
  name: string;
  label: string;
}

export interface PipelineChoices {
  roles: PipelineChoice[];
  agents: PipelineChoice[];
}

// A check run when a coder says the work is done (the agency's `docs/job-review.md`, 「The worker's word that the work is
// done」): a command that passes on exit code 0, and the words handed back to the coder where it fails.
export interface WorkCheck {
  name: string;
  label: string;
  command: string;
  words: string;
  repositories: string[];
  once: boolean;
  enabled: boolean;
  timeoutSeconds: number;
  updatedAt: number;
}

export interface WorkCheckList {
  checks: WorkCheck[];
}

// What a check is written with: the whole of it but its name and the time it was written.
export type WorkCheckContent = Omit<WorkCheck, "name" | "updatedAt">;
