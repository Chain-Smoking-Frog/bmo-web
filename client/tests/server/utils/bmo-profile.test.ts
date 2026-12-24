import { describe, expect, test } from "bun:test";
import sharp from "sharp";

import { globalsRestoredAfter } from "../../support/globals";
import { answer, standIn } from "../../support/units";

import { callNamesOn, carryBmoPictures, consoleMadeLabel, ownTitles, samePicture, standOwnBmo } from "../../../apps/web/server/utils/bmo-profile";
import { wording } from "../../../apps/web/shared/wording";

import type { OwnBmoView } from "../../../apps/web/shared/bmo-profile";

// A person's BMO profile applied to their own BMO (docs/web.md, 「A person's BMO profile on the agency and the
// receiver」): the name into the label made with the person's name, the call names onto the agency, and
// the picture onto the receiver, each only where it differs, a label chosen by hand left as it stands. The account
// service, the agency and the receiver are stood in for; what stands is the service's to decide, so these tests hand
// the profile in and read what the console wrote.

const globals = globalThis as Record<string, unknown>;

globalsRestoredAfter(["createError"]);
globals.createError = (options: { statusCode: number; message: string; data?: unknown }) => Object.assign(new Error(options.message), options);

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const deployment = { from: "deployment" as const };

// The profile the service answers for the person, as its wire carries it.
let profile: Record<string, unknown> = {};
let supervisors: Record<string, unknown>[] = [];
let persona: string | null = null;
// The pictures once lent, by company, the picture the receiver keeps under the BMO's number, whether it is marked as
// set by the console, and what the service answers a person's own picture being set.
let lent: Record<number, Uint8Array> = {};
let worn: Uint8Array | null = null;
let wornSet = true;
let ownPictureAnswer: () => Response = () => new Response(null, { status: 204 });

const service = standIn("WEB_SERVER", (call) => {
  if (call.method === "GET" && call.path === "/users/12") return answer({ user: "12", name: "member-d", fullName: "Person D", administrator: false, senders: [] });
  if (call.method === "GET" && call.path === "/users/12/agent") return answer(profile);
  if (call.method === "GET" && call.path === "/users/12/agent/picture") return new Response(PNG, { headers: { "content-type": "image/png" } });
  if (call.method === "PUT" && call.path === "/users/12/agent/picture") return ownPictureAnswer();
  if (call.method === "GET" && call.path === "/lent-pictures") return answer({ companies: Object.keys(lent).map(Number) });

  const company = /^\/lent-pictures\/(\d+)$/.exec(call.path)?.[1];

  if (company !== undefined && lent[Number(company)] !== undefined) {
    if (call.method === "DELETE") return new Response(null, { status: 204 });

    return new Response(new Blob([new Uint8Array(lent[Number(company)]!)]), { headers: { "content-type": "image/png" } });
  }

  return answer({ code: "not-found", error: "no route" }, 404);
}, { headers: true });

const agency = standIn("AGENCY", (call) => {
  if (call.method === "GET" && call.path.split("?")[0] === "/supervisors") return answer({ items: supervisors, more: false });
  if (call.method === "GET" && call.path === "/supervisors/u12/rooms") return answer({ items: [{ roomId: 42 }], more: false });
  if (call.method === "GET" && call.path === "/supervisors/u12/settings") return answer({ agent: "u12", settings: { persona }, personaFile: "", system: {}, sessions: [] });
  if (call.method === "PATCH") return answer({ ...supervisors[0], ...call.body });

  return answer({ code: "no-route", error: "no route" }, 404);
});

const receiver = standIn("RECEIVER", (call) => {
  if (call.method === "GET" && call.path === "/default-answerer") return answer({ supervisor: "agent-a" });
  if (call.method === "GET" && call.path === "/supervisors/u12/rooms") return answer({ items: [{ id: 42, title: "Person D", named: false, alone: true }], more: false });
  // As the receiver judges an agent's picture: account 12 owns u12, so edits it, and is let through; any other
  // account named is refused; a call naming none is the deployment's own grant.
  if (call.path === "/avatars/agent/u12") {
    const key = call.headers?.["owner-key"];

    return key === undefined || key === "12" ? new Response(null, { status: 204 }) : answer({ code: "picture-forbidden", error: "forbidden" }, 403);
  }
  if (call.method === "GET" && call.path === "/rooms") return answer({ items: [{ id: 42 }], more: false });
  if (call.method === "GET" && call.path === "/rooms/42/own-number?agentName=u12") return answer({ number: 77 });
  if (call.method === "GET" && call.path.startsWith("/avatars?")) return answer({ items: worn === null ? [] : [{ kind: "person", id: 77, takenAt: 1, set: wornSet }], more: false });
  if (call.method === "GET" && call.path === "/people/77/avatar" && worn !== null) return new Response(new Blob([new Uint8Array(worn)]), { headers: { "content-type": "image/jpeg" } });

  return answer({ code: "no-route", error: "no route" }, 404);
}, { headers: true });

process.env.WEB_SERVER_TOKEN = "token";

const own = (label: string, aliases: string | null = null) => ({ name: "u12", label, aliases, ownerAccount: 12, provider: "codex", model: "model-a" });
const standing = (over: Record<string, unknown> = {}) => ({
  personalize: false,
  company: { id: 1, name: "company-a" },
  name: { from: "company", name: "Dear" },
  callNames: { from: "company", callNames: ["Dear", "dear-b"] },
  picture: { from: "company" },
  own: { callNames: [], picture: false },
  ...over
});

function fresh(): void {
  service.asked.length = 0;
  agency.asked.length = 0;
  receiver.asked.length = 0;
}

const writes = (unit: { asked: { method: string; path: string; body: unknown }[] }) => unit.asked.filter((one) => one.method !== "GET").map((one) => [one.method, one.path, one.body]);

describe("a company's default applied to a person's BMO", () => {
  // docs/web.md, 「Profile photos」: a BMO wears the picture set on it or its letter; a company lends none, so a picture
  // standing from anything but the BMO's own is taken off the receiver.
  test("titles it with the person's name and the company's name, gives it the call names and lends it no picture", async () => {
    fresh();
    supervisors = [own(ownTitles("Person D").label)];
    profile = standing();
    persona = null;

    await standOwnBmo(12, { profile: true });

    expect(writes(agency)).toEqual([
      ["PATCH", "/supervisors/u12", { label: ownTitles("Person D", "Dear").label }],
      ["PATCH", "/supervisors/u12", { aliases: ["Dear", "dear-b"] }]
    ]);
    expect(ownTitles("Person D", "Dear").label).toBe(wording("account.label.own_bmo", { name: "Person D", agent: "Dear" }));
    // The picture is dropped for the person whose BMO it is, named in `Owner-Key` under their own role.
    expect(receiver.asked.filter((one) => one.path === "/avatars/agent/u12").map((one) => [one.method, one.headers?.["owner-key"], one.headers?.["owner-role"]])).toEqual([["DELETE", "12", "member"]]);
    // No persona is written: it is the supervisor's own.
    expect(agency.asked.some((one) => one.method === "PATCH" && one.path.endsWith("/settings"))).toBe(false);
  });

  test("writes nothing again where the label and the call names already stand, and leaves the picture alone on a sign-in", async () => {
    fresh();
    supervisors = [own(ownTitles("Person D", "Dear").label, "Dear,dear-b")];
    profile = standing();

    await standOwnBmo(12);

    expect(writes(agency)).toEqual([]);
    expect(receiver.asked.some((one) => one.path === "/avatars/agent/u12")).toBe(false);
  });

  test("leaves a label someone chose by hand, and drops the picture where the deployment's stands", async () => {
    fresh();
    supervisors = [own("Doctor D")];
    profile = standing({ name: { from: "deployment" }, callNames: { from: "deployment", callNames: [] }, picture: deployment });

    await standOwnBmo(12, { profile: true });

    expect(writes(agency)).toEqual([]);
    expect(receiver.asked.filter((one) => one.path === "/avatars/agent/u12").map((one) => one.method)).toEqual(["DELETE"]);
  });

  test("wears the picture set on the BMO itself, for the person whose BMO it is", async () => {
    fresh();
    supervisors = [own(ownTitles("Person D", "Dear").label, "Dear,dear-b")];
    profile = standing({ personalize: true, picture: { from: "own" }, own: { callNames: [], picture: true } });

    await standOwnBmo(12, { profile: true });

    expect(receiver.asked.filter((one) => one.path === "/avatars/agent/u12").map((one) => [one.method, one.headers?.["owner-key"], one.headers?.["owner-role"]])).toEqual([["PUT", "12", "member"]]);
  });

  test("writes no persona on the agency: the persona is the supervisor's own", async () => {
    fresh();
    supervisors = [own(ownTitles("Person D", "Dear").label, "Dear,dear-b")];
    profile = standing({ personalize: true });
    persona = "Set on its pieces.";

    await standOwnBmo(12, { profile: true });

    expect(writes(agency).filter(([, path]) => path === "/supervisors/u12/settings")).toEqual([]);
  });

  // A supervisor added under the account by a name of its own is no account's own BMO (docs/accounts.md, 「A person's
  // BMO profile」): it keeps its call names whatever the profile says.
  test("touches no other supervisor the account owns, only the u-named one it was given", async () => {
    fresh();
    supervisors = [{ ...own("Another", "Another"), name: "agent-b" }];
    profile = standing();

    await standOwnBmo(12, { profile: true });

    expect(writes(agency)).toEqual([]);
    expect(writes(receiver)).toEqual([]);
  });

  test("touches no supervisor of no account", async () => {
    fresh();
    supervisors = [{ ...own("Agent A"), name: "agent-a", ownerAccount: null }];
    profile = standing();

    await standOwnBmo(12, { profile: true });

    expect(writes(agency)).toEqual([]);
    expect(writes(receiver)).toEqual([]);
  });
});

describe("the parts of the apply", () => {
  test("a label is the console's where it is the key, the login or made from a name the person had with any profile's name", () => {
    expect(consoleMadeLabel("u12", 12, "member-d", [])).toBe(true);
    expect(consoleMadeLabel("member-d", 12, "member-d", [])).toBe(true);
    expect(consoleMadeLabel(ownTitles("Old name", "Dear").label, 12, "member-d", ["Old name"])).toBe(true);
    expect(consoleMadeLabel(ownTitles("Person D").label, 12, "member-d", ["Person D"])).toBe(true);
    expect(consoleMadeLabel("Doctor D", 12, "member-d", ["Person D"])).toBe(false);
    expect(consoleMadeLabel(ownTitles("Someone else", "Dear").label, 12, "member-d", ["Person D"])).toBe(false);
  });

  test("the agency's call names are read off its comma-separated text", () => {
    expect(callNamesOn("Dear, dear-b ,")).toEqual(["Dear", "dear-b"]);
    expect(callNamesOn(null)).toEqual([]);
  });
});

// A plain picture of one colour, as a person sets one.
async function picture(red: number, green: number, blue: number): Promise<Uint8Array> {
  return new Uint8Array(await sharp({ create: { width: 16, height: 12, channels: 3, background: { r: red, g: green, b: blue } } }).png().toBuffer());
}

// The picture as the receiver keeps it: laid on white and re-encoded.
async function kept(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await sharp(bytes).flatten({ background: "#ffffff" }).jpeg({ quality: 80 }).toBuffer());
}

describe("each own BMO's picture moved at the start", () => {
  // docs/web.md, 「Profile photos」: a picture set on a person's own BMO's agent page is registered in their BMO profile,
  // a company's once lent picture is taken off, and the lent pictures go once a pass has failed nowhere.
  const others = [{ ...own("Another"), name: "agent-b" }, { name: "agent-c", label: "agent-c", aliases: null, provider: "codex", model: "model-a" }];

  test("a picture set on the agent page is carried into the person's profile and stays worn", async () => {
    fresh();
    supervisors = [own("Person D"), ...others];
    profile = standing({ personalize: true, picture: { from: "none" } });
    lent = { 3: await picture(200, 0, 0) };
    worn = await kept(await picture(0, 0, 200));
    wornSet = true;
    ownPictureAnswer = () => new Response(null, { status: 204 });

    expect(await carryBmoPictures()).toEqual({ carried: 1, dropped: 0, withheld: 0, failed: 0 });
    expect(service.asked.filter((one) => one.method !== "GET").map((one) => [one.method, one.path])).toEqual([
      ["PUT", "/users/12/agent/picture"],
      ["DELETE", "/lent-pictures/3"]
    ]);
    expect(service.asked.find((one) => one.method === "PUT")?.headers?.["owner-key"]).toBe("12");
    expect(writes(receiver)).toEqual([]);
  });

  test("a company's once lent picture, re-encoded by the receiver, is taken off", async () => {
    fresh();
    supervisors = [own("Person D"), ...others];
    profile = standing();
    lent = { 3: await picture(200, 0, 0) };
    worn = await kept(lent[3]!);

    expect(await carryBmoPictures()).toEqual({ carried: 0, dropped: 1, withheld: 0, failed: 0 });
    expect(writes(receiver)).toEqual([["DELETE", "/avatars/agent/u12", null]]);
    // The move acts for no person: the one call on a BMO's picture under the deployment's own grant.
    expect(receiver.asked.find((one) => one.method === "DELETE")?.headers?.["owner-key"]).toBeUndefined();
    expect(writes(service).filter(([method]) => method === "DELETE")).toEqual([["DELETE", "/lent-pictures/3", null]]);
  });

  test("a picture set for a person who may not personalise is left worn and counted", async () => {
    fresh();
    profile = standing({ personalize: false, picture: { from: "none" } });
    lent = {};
    worn = await kept(await picture(0, 0, 200));

    expect(await carryBmoPictures()).toEqual({ carried: 0, dropped: 0, withheld: 1, failed: 0 });

    fresh();
    profile = standing({ personalize: true, picture: { from: "none" } });
    ownPictureAnswer = () => answer({ code: "personalize-withheld", error: "withheld" }, 403);

    expect(await carryBmoPictures()).toEqual({ carried: 0, dropped: 0, withheld: 1, failed: 0 });
    expect(writes(receiver)).toEqual([]);
  });

  test("a carry that fails keeps the lent pictures for the next start", async () => {
    fresh();
    profile = standing({ personalize: true, picture: { from: "none" } });
    lent = { 3: await picture(200, 0, 0) };
    worn = await kept(await picture(0, 0, 200));
    ownPictureAnswer = () => answer({ code: "failed", error: "failed" }, 500);

    expect(await carryBmoPictures()).toEqual({ carried: 0, dropped: 0, withheld: 0, failed: 1 });
    expect(service.asked.some((one) => one.method === "DELETE")).toBe(false);
  });

  test("a BMO whose own picture stands, or whose receiver picture is the chat service's, is left alone", async () => {
    fresh();
    lent = { 3: await picture(200, 0, 0) };
    worn = await kept(lent[3]!);
    profile = standing({ personalize: true, picture: { from: "own" }, own: { callNames: [], picture: true } });

    expect(await carryBmoPictures()).toEqual({ carried: 0, dropped: 0, withheld: 0, failed: 0 });

    profile = standing();
    wornSet = false;

    expect(await carryBmoPictures()).toEqual({ carried: 0, dropped: 0, withheld: 0, failed: 0 });
    expect(writes(receiver)).toEqual([]);
    wornSet = true;
  });

  test("pictures are told apart by their pixels, not their bytes", async () => {
    const red = await picture(200, 0, 0);

    expect(await samePicture(red, await kept(red))).toBe(true);
    expect(await samePicture(red, await kept(await picture(0, 0, 200)))).toBe(false);
    expect(await samePicture(red, PNG)).toBe(false);
  });
});
