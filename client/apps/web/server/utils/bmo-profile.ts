import sharp from "sharp";

import { wording } from "#shared/wording";

import { AccountRefusal, bmoPictureOf, dropLentPicture, lentPictureOf, lentPictures, platformAdministrator, setOwnBmoPicture, shownName, standingBmoOf, userOf } from "./account-service";
import { agency, agencyCall } from "./agency";
import { agentNumbers } from "./agent-numbers";
import { filedAccount } from "./agent-ownership";
import { avatarRows, receiverNamed, receiverPicture } from "./avatars";
import { ownerHeaders } from "./owner-key";
import { receiver, receiverCall, receiverRoute } from "./receiver";

import type { OwnBmoView, ProfileSource } from "#shared/bmo-profile";
import type { components } from "@agency/client/schema";

type Schemas = components["schemas"];

// A person's BMO profile applied to that person's own BMO (docs/web.md, 「A person's BMO profile on the agency and the
// receiver」): the account service decides what stands (docs/accounts.md, 「A person's BMO profile」), and this writes
// it where the rooms read it, the label and the call names on the agency and the picture on the receiver.
// The owner's own BMO and every supervisor of no account are never touched: only the supervisor the account owns is.

/** A stand-in for the profile's name inside the label's words, which no person's name or profile's name holds. */
const AGENT_MARK = "\u0000";

/** The titles a person's own BMO and its private room stand under. */
export interface OwnTitles {
  label: string;
  room: string;
}

/** The titles a person's own BMO and its private room are made with: the person's name with the name the BMO's
 * profile stands with, the pack's word for a BMO where none stands, and the person's name alone for the room. */
export function ownTitles(name: string, agent: string = wording("account.label.bmo_name")): OwnTitles {
  return { label: wording("account.label.own_bmo", { name, agent }), room: wording("account.label.own_bmo_room", { name }) };
}

/**
 * Whether a label is one the console made itself, which it may write again: the account's key or the login, or the
 * label's words made from any of `names` with any profile's name. A label someone chose by hand is none of these.
 */
export function consoleMadeLabel(label: string, user: number, login: string, names: readonly string[]): boolean {
  if (label === `u${user}` || label === login) return true;

  return names
    .filter((name) => name !== "")
    .some((name) => {
      const [head = "", tail = ""] = wording("account.label.own_bmo", { name, agent: AGENT_MARK }).split(AGENT_MARK);

      return label.length > head.length + tail.length && label.startsWith(head) && label.endsWith(tail);
    });
}

/** The call names the agency keeps for a supervisor, as its row carries them, one comma-separated text. */
export function callNamesOn(aliases: string | null | undefined): string[] {
  return (aliases ?? "")
    .split(",")
    .map((name) => name.trim())
    .filter((name) => name !== "");
}

/** What the picture asks of the receiver: set from the profile's own picture, or dropped where none of its own stands,
 * since nothing lends a BMO a picture (docs/web.md, 「Profile photos」). */
export function pictureAct(from: ProfileSource): "set" | "drop" {
  return from === "own" ? "set" : "drop";
}

// A person's change to their BMO's picture carries that person in `Owner-Key`, with their own role as the relation
// check answers it, and the receiver lets it through where they hold `editor` on the BMO's supervisor, as its owner
// does. A check that cannot be asked holds no administrator's role.
async function pictureGrant(user: number): Promise<Record<string, string>> {
  const administrator = await platformAdministrator(user).catch(() => false);

  return ownerHeaders({ name: `u${user}`, id: user, administrator });
}

function personName(user: number, person: { name: string; fullName: string } | null): string {
  if (person === null) return `u${user}`;

  return shownName(person);
}

async function logged(user: number, what: string, act: () => Promise<unknown>): Promise<void> {
  try {
    await act();
  } catch (error) {
    console.error(`account ${user}: its BMO's ${what} could not be set: ${String(error)}`);
  }
}

/**
 * The profile standing for a person applied to their own BMO. Always the label, the call names and the private room's
 * title, each only where it differs and the label and the title only where the console made them; with `profile`,
 * also the picture, which moves only when the profile does. `before` is the person's name until now,
 * whose titles the console made. A part that cannot be set is written to the log and the rest goes on.
 */
export async function standOwnBmo(user: number, options: { before?: string; profile?: boolean } = {}): Promise<void> {
  const page = await agencyCall(agency().GET("/supervisors"));
  // The account's own BMO is the one it was given, `u<user>`; another supervisor it owns keeps its own name and call
  // names (docs/accounts.md, 「A person's BMO profile」).
  const own = page.items.find((supervisor) => supervisor.name === `u${user}` && filedAccount(supervisor) === user);

  if (own === undefined) return;

  const person = await userOf(user);

  if (person === null) return;

  const standing = await standingBmoOf(user).catch((error: unknown) => {
    console.error(`account ${user}: its BMO's profile could not be read: ${String(error)}`);

    return null;
  });
  const name = personName(user, person);
  const now = ownTitles(name, standing?.name.value ?? undefined);
  const label = own.label ?? own.name;

  if (label !== now.label && consoleMadeLabel(label, user, person.name, [name, person.name, options.before ?? "", `u${user}`])) {
    await logged(user, "label", () => agencyCall(agency().PATCH("/supervisors/{supervisorName}", { params: { path: { supervisorName: own.name } }, body: { label: now.label } })));
  }

  const callNames = standing?.callNames.value ?? [];

  if (standing !== null && callNamesOn(own.aliases).join(",") !== callNames.join(",")) {
    // The agency's change takes the whole list of call names, and its read serves them back as one comma-separated
    // line (its `docs/supervisors.md`, 「Its call names」); they go beside the label rather than with it, so a refusal of
    // one leaves the other standing.
    const change: Schemas["SupervisorChange"] & { aliases: string[] } = { aliases: callNames };

    await logged(user, "call names", () => agencyCall(agency().PATCH("/supervisors/{supervisorName}", { params: { path: { supervisorName: own.name } }, body: change })));
  }

  await logged(user, "room title", () => followRoomTitle(own.name, now.room, [name, person.name, options.before ?? "", `u${user}`]));

  if (options.profile !== true || standing === null) return;

  await logged(user, "picture", async () => {
    const path = `/avatars/agent/${encodeURIComponent(own.name)}`;

    if (pictureAct(standing.picture.from) === "drop") {
      await dropPicture(path, await pictureGrant(user));

      return;
    }

    const picture = await bmoPictureOf(user);
    const form = new FormData();

    form.set("picture", new Blob([new Uint8Array(picture.bytes)], { type: picture.type }), "bmo");
    await receiverRoute(path, { method: "PUT", body: form, headers: await pictureGrant(user) });
  });
}

// A BMO's picture taken off the receiver, none standing there already being the same, under the headers given: the
// person's own grant for their change, or none for the move at start, which acts for no person.
async function dropPicture(path: string, headers: Record<string, string>): Promise<void> {
  await receiverRoute(path, { method: "DELETE", headers }).catch((error: unknown) => {
    if ((error as { statusCode?: number }).statusCode !== 404) throw error;
  });
}

// The private room of a person's own BMO titled by their name, where its title is one the console made.
async function followRoomTitle(supervisor: string, title: string, names: readonly string[]): Promise<void> {
  const rooms = await receiverCall(receiver().GET("/supervisors/{supervisorName}/rooms", { params: { path: { supervisorName: supervisor } } }));
  const room = rooms.items.find((held) => held.alone);
  const standing = room?.title ?? null;
  const made = new Set(names.filter((name) => name !== "").map((name) => ownTitles(name).room));

  if (room === undefined || standing === title || (standing !== null && !made.has(standing))) return;

  await receiverCall(receiver().PUT("/rooms/{roomId}/title", { params: { path: { roomId: room.id } }, body: { title } }));
}

/** The profile applied to every person named, one after another, after the act that moved it has answered. */
export function standOwnBmos(users: readonly number[]): void {
  void (async () => {
    for (const user of users) {
      await standOwnBmo(user, { profile: true }).catch((error: unknown) => console.error(`account ${user}: its BMO could not take its profile: ${String(error)}`));
    }
  })();
}

/** What the start pass did with the pictures the persons' own BMOs wore on the receiver. */
export interface BmoPictureTally {
  // Set on the BMO's agent page and now registered in the person's BMO profile.
  carried: number;
  // A company's once lent picture, taken off the receiver.
  dropped: number;
  // Set on the BMO's agent page for a person who may not personalise their BMO, so it cannot stand in the profile and
  // is left on the receiver as it is.
  withheld: number;
  // Not read or not written; the lent pictures are kept for the next start.
  failed: number;
}

// How far apart two pictures' pixels may be, on average over every channel of every pixel out of 255, and still be
// one picture: the receiver keeps a picture re-encoded, so the bytes differ though the pixels barely do.
const ALIKE = 8;

interface Pixels {
  data: Uint8Array;
  width: number;
  height: number;
}

// A picture's pixels laid on white, as the receiver lays a picture before it keeps it; null where it is no picture.
async function pixelsOf(bytes: Uint8Array): Promise<Pixels | null> {
  try {
    const { data, info } = await sharp(bytes).flatten({ background: "#ffffff" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });

    return { data, width: info.width, height: info.height };
  } catch {
    return null;
  }
}

/** Whether two pictures show the same pixels, one perhaps re-encoded. */
export async function samePicture(one: Uint8Array, two: Uint8Array): Promise<boolean> {
  const [a, b] = await Promise.all([pixelsOf(one), pixelsOf(two)]);

  if (a === null || b === null || a.width !== b.width || a.height !== b.height || a.data.length !== b.data.length) return false;

  let apart = 0;

  for (let at = 0; at < a.data.length; at += 1) apart += Math.abs(a.data[at]! - b.data[at]!);

  return apart / a.data.length <= ALIKE;
}

/**
 * Each account's own BMO's picture moved to where it now lives, once at every start (docs/web.md, 「Profile photos」).
 * A picture set on the BMO's agent page stood only on the receiver, under the BMO's person number; one that is a
 * company's once lent picture is taken off, and any other is registered in the person's BMO profile, so a BMO wears
 * the picture registered for it and nothing else. A BMO whose profile's own picture stands is left as it is. The lent
 * pictures are taken away after a pass in which nothing failed, and not before, so a later start still tells them.
 * Throws where the supervisors, the receiver's pictures or the lent pictures cannot be read at all.
 */
export async function carryBmoPictures(): Promise<BmoPictureTally> {
  const tally: BmoPictureTally = { carried: 0, dropped: 0, withheld: 0, failed: 0 };

  if (!receiverNamed()) return tally;

  const companies = await lentPictures();
  const lent = await Promise.all(companies.map((company) => lentPictureOf(company)));
  const page = await agencyCall(agency().GET("/supervisors"));
  // The receiver answers whether it is reached here, since its list of pictures read below stops at the first failure.
  await receiverCall(receiver().GET("/avatars", { params: { query: { limit: 1 } } }));
  const set = new Set((await avatarRows()).filter((row) => row.kind === "person" && row.set).map((row) => row.id));
  const agents = await agentNumbers();

  for (const supervisor of page.items) {
    const user = filedAccount(supervisor);

    if (user === null || supervisor.name !== `u${user}`) continue;

    const number = agents.find((agent) => agent.name === supervisor.name)?.numbers.find((one) => set.has(one)) ?? null;

    if (number === null) continue;

    try {
      const standing = await standingBmoOf(user);

      if (pictureAct(standing.picture.from) === "set") continue;

      const worn = await receiverPicture("person", number);

      if (worn === null) throw new Error(`the receiver serves no picture under ${number}`);

      if ((await Promise.all(lent.map((one) => samePicture(worn.bytes, one.bytes)))).some(Boolean)) {
        // The one call on a BMO's picture that names no account: this move acts for no person, so it goes under the
        // deployment's own platform grant (docs/web.md, 「A person's BMO profile on the agency and the receiver」).
        await dropPicture(`/avatars/agent/${encodeURIComponent(supervisor.name)}`, {});
        tally.dropped += 1;
        continue;
      }

      if (!standing.personalize) {
        tally.withheld += 1;
        continue;
      }

      await setOwnBmoPicture(user, { bytes: worn.bytes, type: worn.type }, { key: String(user) });
      tally.carried += 1;
    } catch (error) {
      if (error instanceof AccountRefusal && error.code === "personalize-withheld") {
        tally.withheld += 1;
        continue;
      }

      console.error(`account ${user}: its BMO's picture could not be moved: ${String(error)}`);
      tally.failed += 1;
    }
  }

  if (tally.failed === 0) {
    for (const company of companies) await dropLentPicture(company);
  }

  return tally;
}
