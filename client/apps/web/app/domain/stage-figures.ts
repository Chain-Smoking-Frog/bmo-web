import { spanClock } from "bmo-ui/app/domain/time";
import { countText } from "./numbers";
import { tokenText } from "./usage";
import type { Stage } from "./stepper";
import type { ItemFigures, TokenSplit } from "#shared/types";
import type { Translate } from "#shared/wording";

// The figures a stage of a job and an item's runs are read with (docs/web.md, 「The progress stepper」).

function spentTotal(spent: TokenSplit | null): number | null {
  if (spent === null) return null;

  const known = [spent.inputTokens, spent.outputTokens, spent.cacheReadTokens, spent.cacheWriteTokens].filter((one): one is number => one !== null);

  return known.length === 0 ? null : known.reduce((sum, one) => sum + one, 0);
}

const NOTHING = "—";

// The tokens whole, or none where no run reported any.
export function figuresTokensText(t: Translate, spent: TokenSplit | null): string {
  const tokens = spentTotal(spent);

  return tokens === null ? NOTHING : t("todo.label.step_tokens", { tokens: tokenText(tokens) });
}

// The tool calls, or none where no run counted them.
export function figuresToolsText(t: Translate, tools: number | null): string {
  return tools === null ? NOTHING : t("agents.label.job_tools", { n: countText(tools) });
}

// The stage's figures as its line reads them: the tokens whole and the calls, each an em-dash where no run
// reported it, or that there is no record where its settled work left the runs none (docs/web.md, 「The progress
// stepper」). Empty where the stage has no figures to say.
export function stageFiguresText(t: Translate, stage: Stage): string {
  const figures = stage.figures;

  if (figures === null) return stage.unrecorded ? t("common.label.no_record") : "";

  return [figuresTokensText(t, figures.spent), figuresToolsText(t, figures.tools)].join(" · ");
}

// The stage's tokens as a row the kinds' bar divides: the four kinds and the whole they are shares of. None where
// the stage spent nothing any run reported, so no bar stands over a stage never measured.
export function stageTokenTally(stage: Stage): (TokenSplit & { tokens: number }) | null {
  const spent = stage.figures?.spent ?? null;
  const tokens = spentTotal(spent);

  return spent === null || tokens === null ? null : { ...spent, tokens };
}

// The whole behind the line: how long the stage worked, the tokens whole and the calls, each left out where no run
// reported it. The kinds stand on the stage itself, as their bar.
export function stageFiguresTip(t: Translate, stage: Stage): string {
  const figures = stage.figures;

  if (figures === null) return "";

  const tokens = spentTotal(figures.spent);

  return [
    t("todo.label.step_time", { time: spanClock(t, figures.seconds) }),
    tokens === null ? null : t("usage.label.total", { tokens: tokenText(tokens) }),
    figures.tools === null ? null : t("agents.label.job_tools", { n: countText(figures.tools) })
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");
}

// The item's figures whole over every run, as the line over its stages reads it: the worked time, the tokens whole
// and the calls, a turn going now counted to the panel's clock. Empty where the runs could not be read.
export function itemFiguresLine(t: Translate, figures: ItemFigures | null | undefined, now: number): string {
  if (figures === null || figures === undefined) return "";

  const going = figures.running === null ? 0 : Math.max(0, now - figures.readAt);

  return [t("todo.label.figures_total"), spanClock(t, figures.total.seconds + going), figuresTokensText(t, figures.total.spent), figuresToolsText(t, figures.total.tools)].join(" · ");
}
