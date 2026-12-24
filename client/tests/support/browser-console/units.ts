// Every unit's stand-in, by the name its settings carry.

import { HARNESS_NAMED_UNIT, HARNESS_SCREEN_UNITS, harnessNamedTitle } from "../harness-screens";
import { mailServersAnswer } from "../mail-servers";
import { capturedMachines, capturedReadings } from "../node-machines";
import { orgBrainAnswer } from "../org-brain";
import { agencyUnit } from "./agency";
import { OWN_ITEM_BASE, ownItem } from "./agency-answers";
import { receiverUnit } from "./receiver";
import { releasedUnit, screenUnit } from "./screen-units";
import { silentStream, state, TOKEN, type UnitAnswer } from "./state";

// The storage places as bmo-artifact's stand-in answers them (its `docs/api.md`, 「Storage places」): the local place and
// a SharePoint library with the settings it takes, and a link's value judged — a SharePoint value naming its site, drive
// and a folder naming the document's number — and put on the account service's chain in the caller's name, naming
// bmo-artifact as the kind's declarer; any other value refused 400 `bad-request`.
async function storageAnswer(path: string, request: Request): Promise<Response | null> {
  if (path === "/storage-places" && request.method === "GET") {
    return Response.json({
      places: [
        { name: "local", description: "local", fields: [] },
        {
          name: "sharepoint",
          description: "sharepoint",
          fields: [
            { key: "site", shape: "text", required: true },
            { key: "drive", shape: "text", required: true },
            { key: "folder", shape: "text", required: true },
            { key: "account", shape: "number", required: false }
          ]
        }
      ]
    });
  }

  const link = /^\/storage\/([^/]+)$/.exec(path)?.[1];

  if (link === undefined || request.method !== "PUT") return null;

  const { value } = (await request.json()) as { value: Record<string, unknown> | null };
  const judged = value === null || value.place === "local" || (value.place === "sharepoint" && typeof value.site === "string" && typeof value.drive === "string" && String(value.folder ?? "").includes("{document}"));

  if (!judged) return Response.json({ code: "bad-request", error: "the storage value does not read" }, { status: 400 });

  return await fetch(`http://127.0.0.1:${state.accountServicePort}/chain/kinds/artifact.storage/links/${link}/value`, {
    method: "PUT",
    headers: { authorization: `Bearer ${TOKEN}`, "owner-key": request.headers.get("owner-key") ?? "", "declared-by": "artifact", "content-type": "application/json" },
    body: JSON.stringify({ value })
  });
}

// What each unit's stand-in answers, read from that unit's documented routes; anything else is the unit's own
// not-found. The tests serve the rest of what they measure through the page's routes themselves.
export const UNITS: Record<string, UnitAnswer> = {
  AGENCY: agencyUnit,
  JOB: (path, request) => {
    if (path === "/events") return silentStream();
    // A member's own item, one for each account a board asks after by its `account` label, read whole by its number
    // too, so the TODO panel of a member stands on the items their own supervisors filed (docs/web.md, the TODO
    // panel's section).
    const label = path === "/items" ? new URL(request.url).searchParams.get("label") : null;
    const account = /^account=(\d+)$/.exec(label ?? "")?.[1];

    if (account !== undefined) return Response.json({ items: [ownItem(Number(account))], more: false });

    const ownNumber = /^\/items\/(\d+)$/.exec(path)?.[1];

    if (ownNumber !== undefined && Number(ownNumber) > OWN_ITEM_BASE) return Response.json(ownItem(Number(ownNumber) - OWN_ITEM_BASE));

    if (path === "/items" || path === "/questions" || path === "/queues") return Response.json({ items: [], more: false });
    if (path === "/queue/holds") return Response.json({ paused: false });

    return null;
  },
  RECEIVER: receiverUnit,
  BRAIN: () => null,
  // The brain again, for organisations' memories (tests/support/org-brain.ts).
  ORG_BRAIN: (path, request) => orgBrainAnswer(path, request),
  // The node service, its machines as a running one answers them (tests/support/node-machines.ts), stamped now: the
  // monitor's own reads are served from them, so a file driving the monitor through the console's server reads what
  // the service sends. It lists no node, so the monitor's tiles are the machines its answer names.
  NODE: (path, request) => {
    if (path === "/nodes") return Response.json({ items: [], more: false });
    if (path === "/machines") return Response.json(capturedMachines());

    const readings = /^\/machines\/([^/]+)\/readings$/.exec(path);

    if (readings !== null) {
      return Response.json(capturedReadings(decodeURIComponent(readings[1]!), Number(new URL(request.url).searchParams.get("after"))));
    }

    const one = /^\/machines\/([^/]+)$/.exec(path);
    const machine = one === null ? undefined : capturedMachines().items.find((item) => item.name === decodeURIComponent(one[1]!));

    return machine === undefined ? null : Response.json(machine);
  },
  // The first screen names the console's own members service under `calls`, and the second names nothing; the third
  // is released while the console runs.
  SCREEN_A: (path) => screenUnit(HARNESS_SCREEN_UNITS[0], path, ["people"]),
  SCREEN_B: (path) => screenUnit(HARNESS_SCREEN_UNITS[1], path),
  SCREEN_RELEASED: (path, request) => releasedUnit(HARNESS_SCREEN_UNITS[2], path, request),
  // A screen standing in a member's own menu and among the administrator services for the administrator, named by
  // another word for each.
  SCREEN_NAMED: (path) =>
    screenUnit(
      HARNESS_NAMED_UNIT,
      path,
      [],
      { sidebarSection: "account", sidebarSections: { administrator: "administration" }, sidebarTitles: { member: `${HARNESS_NAMED_UNIT}.member_title` } },
      { title: harnessNamedTitle("administrator"), member_title: harnessNamedTitle("member") }
    ),
  ARTIFACT: (path, request) => storageAnswer(decodeURIComponent(path), request),
  // bmo-mail, for the organisation screen's mail servers (tests/support/mail-servers.ts).
  MAIL: (path, request) => mailServersAnswer(path, request, `http://127.0.0.1:${state.accountServicePort}`, TOKEN),
  TELEGRAM: () => null,
  CACHE_SIREN: () => null,
  CACHE_WARMER: (path) => path === "/round" ? Response.json({ stopped: false }) : null
};
