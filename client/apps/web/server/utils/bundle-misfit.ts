import { readFile } from "node:fs/promises";
import { resolve } from "node:path";

import { joinURL } from "ufo";

import { consoleBase } from "#shared/paths";
import { wording } from "#shared/wording";
import { lacks } from "../../shared/bundle-uses";
import { bundleUsesOf } from "./bundle-files";
import { attachedBundles } from "./console-manifests";
import { clipBody } from "./push";
import { roadFetch } from "./road";

import type { ConsoleOffers } from "../../shared/bundle-uses";
import type { AttachedBundle } from "./console-manifests";
import type { NoticeHearers } from "./notice-hearers";
import type { ring } from "./push";

// A screen a browser could not open for not fitting this console, held to what the console offers by the server
// itself (docs/web.md, 「Screens a unit brings」): where the bundle does take what is lacking, the log names it and
// the platform administrators' devices are rung once for that module.

const READ_WAIT_MS = 10_000;

// The modules the administrators were rung about, by address.
const rung = new Set<string>();

/** What a report is judged with. */
export interface MisfitHands {
  // The signed-in login that reported it, and whether it may open a bundle's screen.
  reader: string;
  opens: (bundle: AttachedBundle) => Promise<boolean>;
  // The console's base path.
  base: string;
  ring: typeof ring;
  hearers: Pick<NoticeHearers, "hears">;
  // The table the build wrote beside its output; the console runs from the folder holding that output.
  offersFile?: string;
}

async function textOf(address: string, headers: Record<string, string>): Promise<string> {
  const response = await roadFetch(address, { headers, signal: AbortSignal.timeout(READ_WAIT_MS) });

  if (!response.ok) throw new Error(`${new URL(address).pathname} answered ${response.status}`);

  return await response.text();
}

// What the bundle takes that this console does not offer, each as `<path>` or `<path>#<name>`.
async function lacking({ unit, manifest }: AttachedBundle, offersFile: string): Promise<string[]> {
  const offers = JSON.parse(await readFile(offersFile, "utf8")) as ConsoleOffers;

  return lacks(await bundleUsesOf(unit, manifest, textOf), offers).map(([path, name]) => (name === null ? path : `${path}#${name}`));
}

/** Judges a report that the screen of this name did not open on this console. */
export async function reportUnfit(name: string, hands: MisfitHands): Promise<void> {
  const bundle = attachedBundles().find((one) => one.manifest.name === name);
  const reported = `console bundles: ${JSON.stringify(name.slice(0, 80))} was reported unfit by ${hands.reader}`;

  if (bundle === undefined || !(await hands.opens(bundle))) {
    console.warn(`${reported}, and no attached screen of theirs bears the name`);

    return;
  }

  const address = `${bundle.unit.address}${bundle.manifest.bundle}`;
  let missing: string[];

  try {
    missing = await lacking(bundle, hands.offersFile ?? resolve(process.env.BMO_WEB_OUTPUT_DIR ?? ".output", "console-offers.json"));
  } catch (error) {
    console.error(`${reported}, and it could not be held to what the console offers: ${(error as Error).message}`);

    return;
  }

  if (missing.length === 0) {
    console.warn(`${reported}, and nothing it takes is lacking`);

    return;
  }

  console.error(`${reported}: the console lacks ${missing.join(", ")}`);

  if (rung.has(address)) return;

  rung.add(address);

  await hands.ring(
    {
      kind: "system",
      title: wording("push.title.system"),
      body: clipBody(wording("push.message.screen_unfit", { screen: bundle.manifest.name, missing: missing.join(", ") })),
      url: joinURL(consoleBase(hands.base), bundle.manifest.screenPath),
      tag: `screen-unfit:${bundle.manifest.name}`
    },
    new Set(),
    async (login) => await hands.hearers.hears(login, { role: "administrator" })
  );
}
