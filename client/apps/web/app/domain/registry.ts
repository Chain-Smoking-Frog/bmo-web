import { formatStamp } from "bmo-ui/app/domain/time";

import type { ModelView } from "#shared/agency";
import type { Translate } from "#shared/wording";

// The registered models as the screen reads and changes them (the agency's docs/api.md, 「providers,
// models and model files」). The model resource is one registration: its key names the registry's provider and the
// registration apart, the model behind it, its card service, whether its engine answers and what names it.

// A registration's own name, the part of its key after the provider.
export function registrationName(key: string): string {
  const at = key.indexOf("::");

  return at === -1 ? key : key.slice(at + 2);
}

// The provider every registration is held under.
const REGISTRY_PROVIDER = "registered";

// The key the registry's provider names a registration by.
export function registrationKey(name: string): string {
  return `${REGISTRY_PROVIDER}::${name}`;
}

// What a row says of a registration: whether its addresses answer, or nothing where that is not known. One
// that does not answer now says when it last did, where it ever has.
export function healthText(t: Translate, healthy: boolean | null, lastAnsweredAt: number | null = null): string {
  if (healthy === null) return "";
  if (healthy) return t("agents.label.registry_healthy");

  return lastAnsweredAt === null ? t("agents.label.registry_unhealthy") : t("agents.label.registry_last_answered", { time: formatStamp(lastAnsweredAt) });
}

export function healthMark(healthy: boolean | null): { icon: string; tone: string } | null {
  return healthy === null
    ? null
    : healthy
      ? { icon: "i-material-symbols-check-circle-outline", tone: "text-success" }
      : { icon: "i-material-symbols-error-outline", tone: "text-error" };
}

// One registration as the box edits it: its name, fixed once made, the label it is shown by, empty where its name
// stands for it, the model behind it, its card service, empty for none, and whether that service keeps role files.
export interface ModelForm {
  name: string;
  label: string;
  model: string;
  cardService: string;
  roleFiles: boolean;
}

export function emptyModelForm(): ModelForm {
  return { name: "", label: "", model: "", cardService: "", roleFiles: false };
}

// The label is the one the agency answered, empty where it answered none or the name stands for it.
export function modelForm(model: ModelView): ModelForm {
  const name = registrationName(model.key);
  const label = model.label?.trim() ?? "";

  return { name, label: label === name ? "" : label, model: model.model, cardService: model.cardService ?? "", roleFiles: model.roleFiles === true };
}

// What a new registration asks of the agency: the key its name makes, its label, the name standing for one left
// empty, the model behind it and its card service.
export function modelCreate(form: ModelForm): { key: string; label: string; model: string; cardService: string | null; roleFiles: boolean } {
  return { key: registrationKey(form.name.trim()), label: form.label.trim() === "" ? form.name.trim() : form.label.trim(), model: form.model.trim(), cardService: form.cardService.trim() === "" ? null : form.cardService.trim(), roleFiles: form.roleFiles };
}

// What a change asks: everything but its name, which is fixed once made; an emptied card service is none. The label
// goes only where it differs from the one the box opened with, so a label the list did not answer is never written
// over, and an emptied one shows the registration by its name again.
export function modelChange(form: ModelForm, opened: ModelForm): { model: string; cardService: string; roleFiles: boolean; label?: string } {
  const label = form.label.trim();

  return {
    model: form.model.trim(),
    cardService: form.cardService.trim(),
    roleFiles: form.roleFiles,
    ...(label === opened.label.trim() ? {} : { label: label === "" ? form.name.trim() : label })
  };
}

// Where in the box a refusal stands: the field the agency named, or the box as a whole.
export function modelRefusalPlace(field: string | null | undefined): "name" | "label" | "model" | "key" | "cardService" | "roleFiles" | "form" {
  const places = ["name", "label", "model", "key", "cardService", "roleFiles"] as const;

  return places.find((one) => one === field) ?? "form";
}

// The kinds the agency names a registration's users by, each with the pack's word; a kind may be more than one word.
const USER_KINDS: Readonly<Record<string, string>> = {
  supervisor: "agents.label.used_by_supervisor",
  role: "agents.label.used_by_role",
  repository: "agents.label.used_by_repository",
  provider: "agents.label.used_by_provider",
  "model file": "agents.label.used_by_model_file"
};

/** One name of what uses a registration, as the agency answers it — `<kind> <name>` — in the pack's words; any other is
 * the agency's own. */
export function usedByText(t: Translate, used: string): string {
  const kind = Object.keys(USER_KINDS).find((one) => used.startsWith(`${one} `) && used.length > one.length + 1);

  return kind === undefined ? used : t(USER_KINDS[kind] as string, { name: used.slice(kind.length + 1) });
}

