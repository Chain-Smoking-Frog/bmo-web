import { readFileSync } from "node:fs";
import { join } from "node:path";

import { CONSOLE_MANIFEST_ROUTE, consoleManifest } from "bmo-ui/shared/console-manifest";

import { attachmentsRead, leftOutReason, unitsOf } from "../server/utils/console-manifests";
import { ACCOUNT_SERVICE_UNIT, CONSOLE_NAMESPACE } from "../server/utils/console-key";
import { OWNER_KEY_HEADER, OWNER_ROLE_HEADER } from "../server/utils/owner-key";
import { roadFetch } from "../server/utils/road";
import { unitAt, unitHeaders } from "../server/utils/units";
import { bundleUses, misfits } from "../shared/bundle-uses";

import type { UnitAddress } from "../server/utils/units";
import type { ConsoleOffers } from "../shared/bundle-uses";
import type { ConsoleManifest } from "bmo-ui/shared/console-manifest";

// Whether the screens units bring open on a console (docs/web.md, 「Screens a unit brings」), told without a
// browser: the deployment bundles this as `console-fit/fit.js` beside the `offers.json` of the same release.
// `fit.js --live` holds every unit the console's environment and the attachments name to it; `fit.js` alone holds
// the one unit its standard input names as `{address, token, name}`. It ends 0 where all that was read fits, 1
// where something does not, and 2 where it could not judge. No credential is ever written.

const FITS = 0;
const UNFIT = 1;
const UNTOLD = 2;

// How long each ask waits for its unit; the variable is a test's to shorten.
const WAIT_MS = Number(process.env.BMO_CONSOLE_FIT_WAIT_MS || 5000);

// What a unit's screen came to: no screen at all, one that fits, one the console would not open, or one that
// could not be read.
type Verdict = { kind: "none" | "fits" } | { kind: "unfit" | "unread"; lines: string[] };

class Unread extends Error {}

async function textOf(address: string, headers: Record<string, string>): Promise<string> {
  let response: Response;
  let text: string;

  try {
    response = await roadFetch(address, { headers, signal: AbortSignal.timeout(WAIT_MS) });
    text = await response.text();
  } catch (error) {
    throw new Unread(`${new URL(address).pathname} did not answer: ${(error as Error).message}`);
  }

  if (!response.ok) throw new Unread(`${new URL(address).pathname} answered ${response.status}`, { cause: response.status });

  return text;
}

async function jsonOf(address: string, headers: Record<string, string>): Promise<object> {
  const text = await textOf(address, headers);
  let value: unknown;

  try {
    value = JSON.parse(text);
  } catch {
    value = null;
  }

  if (typeof value !== "object" || value === null || Array.isArray(value)) throw new Unread(`${new URL(address).pathname} answered no JSON object`);

  return value;
}

// The bundle's own files are asked as a reader of the manifest's role asks them, the console standing for the
// reader where the manifest wants a key.
async function filesMisfit(unit: UnitAddress, manifest: ConsoleManifest, offers: ConsoleOffers): Promise<string[]> {
  const headers = {
    ...unitHeaders(unit),
    [OWNER_ROLE_HEADER]: manifest.role,
    ...(manifest.ownerKey ? { [OWNER_KEY_HEADER]: `service:${CONSOLE_NAMESPACE}` } : {})
  };

  return misfits(await bundleUses(`${unit.address}${manifest.bundle}`, (address) => textOf(address, headers)), offers);
}

async function judged(unit: UnitAddress, name: string, offers: ConsoleOffers, again = true): Promise<Verdict> {
  let value: object;

  try {
    value = await jsonOf(`${unit.address}${CONSOLE_MANIFEST_ROUTE}`, { ...unitHeaders(unit), accept: "application/json" });
  } catch (error) {
    if (!(error instanceof Unread)) throw error;

    // A unit with no screens has no manifest route.
    return error.cause === 404 && again ? { kind: "none" } : { kind: "unread", lines: [`${name}: ${error.message}`] };
  }

  let manifest: ConsoleManifest;

  try {
    manifest = consoleManifest(value);
  } catch (error) {
    return { kind: "unfit", lines: [`${name}: ${(error as Error).message}`] };
  }

  const left = leftOutReason(manifest);

  if (left !== null) return { kind: "unfit", lines: [`${manifest.name}: ${left}`] };

  try {
    await jsonOf(`${unit.address}${manifest.words}`, unitHeaders(unit));

    const lines = (await filesMisfit(unit, manifest, offers)).map((line) => `${manifest.name}: ${line}`);

    return lines.length === 0 ? { kind: "fits" } : { kind: "unfit", lines };
  } catch (error) {
    // A unit released since its manifest was read serves its files under new names, so it is read once more.
    if (error instanceof Unread && again) return judged(unit, name, offers, false);

    return { kind: "unread", lines: [`${manifest.name}: ${(error as Error).message}`] };
  }
}

function say(lines: readonly string[]): void {
  for (const line of lines) console.log(line);
}

async function live(offers: ConsoleOffers): Promise<number> {
  const account = unitAt(ACCOUNT_SERVICE_UNIT);
  let unlisted = false;

  if (account !== null) {
    try {
      await textOf(`${account.address}/attachments`, unitHeaders(account));
    } catch (error) {
      unlisted = true;
      say([`not checked: screens found by attachment alone, since the account service's ${(error as Error).message}`]);
    }
  }

  // Other programs' settings end in `_ADDRESS` too, such as the session bus's.
  const units = unitsOf(unlisted ? [] : await attachmentsRead(process.env, AbortSignal.timeout(WAIT_MS))).filter(({ unit }) => /^https?:/i.test(unit.address));

  if (units.length === 0) throw new Error("the environment names no unit");

  const verdicts = await Promise.all(units.map(({ name, unit }) => judged(unit, name.toLowerCase().replaceAll("_", "-"), offers)));
  let code = FITS;

  for (const verdict of verdicts) {
    if (verdict.kind === "unfit") {
      code = UNFIT;
      say(verdict.lines);
    } else if (verdict.kind === "unread") say(verdict.lines.map((line) => `not checked: ${line}`));
  }

  say([`${verdicts.filter(({ kind }) => kind === "fits").length} screens fit this console`]);

  return code;
}

async function one(offers: ConsoleOffers): Promise<number> {
  const { address, token, name } = (await Bun.stdin.json()) as { address?: unknown; token?: unknown; name?: unknown };

  if (typeof address !== "string" || typeof token !== "string" || typeof name !== "string") throw new Error("standard input names no address, token and name");

  const verdict = await judged({ address: address.replace(/\/+$/, ""), token }, name, offers);

  if (verdict.kind === "fits") return FITS;

  say(verdict.kind === "none" ? [`${name}: it answers no console manifest`] : verdict.lines);

  return UNFIT;
}

// Every end that judged nothing is said apart from a screen that does not fit, a fault of this program's included.
try {
  const offers = JSON.parse(readFileSync(join(import.meta.dir, "offers.json"), "utf8")) as ConsoleOffers;

  process.exit(await (process.argv.includes("--live") ? live(offers) : one(offers)));
} catch (error) {
  console.error(`the fit of the console's screens could not be told: ${(error as Error).message}`);
  process.exit(UNTOLD);
}
