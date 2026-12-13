import { agency, agencyCall } from "./agency";
import { deploymentJob, jobCall } from "./job";
import { frameEvent } from "./sse-frames";

// Which room a frame of bmo-job's, the agency's or the voice engine's stream is of, as the console relays them
// (docs/web.md, 「Access」). bmo-job names a room as its number written as text in a member's `scope`, an item's and a
// question's, and the members under an item or a question name it through theirs (bmo-job's `docs/api.md`, 「Events」);
// the agency names a room as a `roomId` on a run, a session or a background work, and a turn through the session it
// went in (the agency's `docs/api.md`, 「Events」); the voice engine as a briefing's `chatId`. What a frame needs read to
// tell its room is read once for the stream, a burst of frames about one member waiting on the same read, and kept
// with what the stream's own events said of the same member. A deletion that carries nothing but the key of what was
// deleted names no room, unless the stream already told the room of that key.

/** The room a frame is of: one room, none (the deployment's running), or a room that cannot be told. */
export type UnitFrameRoom = { room: number } | "none" | "unknown";

/** What a frame of a member under another needs read to tell its room, each read given up once `signal` ends. */
export interface UnitRoomReads {
  /** A bmo-job item's scope, null where it carries none. */
  itemScope(item: number, signal?: AbortSignal): Promise<string | null>;
  /** A bmo-job question's scope, null where it carries none. */
  questionScope(question: number, signal?: AbortSignal): Promise<string | null>;
  /** The room an agency session is held in, null where it is no room's. */
  sessionRoom(session: string, signal?: AbortSignal): Promise<number | null>;
}

/** The reads made on bmo-job and the agency themselves, as the deployment's own. */
export function unitRoomReads(): UnitRoomReads {
  return {
    itemScope: async (item, signal) => (await jobCall(deploymentJob().GET("/items/{itemId}", { params: { path: { itemId: item } }, signal }))).scope ?? null,
    questionScope: async (question, signal) => (await jobCall(deploymentJob().GET("/questions/{questionId}", { params: { path: { questionId: question } }, signal }))).scope ?? null,
    sessionRoom: async (session, signal) => (await agencyCall(agency().GET("/sessions/{sessionId}", { params: { path: { sessionId: session } }, signal }))).roomId ?? null
  };
}

// The agency's kinds that carry nothing of a room: a supervisor, a role or a repository changed, a role's slot, and a
// Claude account's login.
const ROOM_FREE_AGENCY_KINDS: readonly string[] = ["supervisor.changed", "role.changed", "repository.changed", "repository.deleted", "slot-request.changed", "account.changed", "account-login-notice"];

type Fields = Record<string, unknown>;

function fieldsOf(value: unknown): Fields | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Fields) : null;
}

function parsed(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function roomNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value !== 0 ? value : null;
}

function idOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}

/** The room a bmo-job scope names: its text where it is a room's number, none for any other scope or none. */
function scopeRoom(scope: unknown): UnitFrameRoom {
  if (typeof scope !== "string" || !/^-?\d+$/.test(scope)) return "none";

  const room = roomNumber(Number(scope));

  return room === null ? "none" : { room };
}

// Whether a member carries nothing but its key.
function keyOnly(member: Fields): boolean {
  const keys = Object.keys(member);

  return keys.length === 1 && keys[0] === "id";
}

/**
 * The rooms of one stream's unit frames, each told from the frame or read once where the frame leaves it to a member
 * it stands under, every frame asking while the read is on its way waiting on that one read; a read that cannot be
 * made tells nothing, and a later frame asks again.
 */
export class UnitFrameRooms {
  private readonly itemScopes = new Map<number, Promise<string | null>>();
  private readonly questionScopes = new Map<number, Promise<string | null>>();
  private readonly sessionRooms = new Map<string, Promise<number | null>>();

  constructor(private readonly reads: UnitRoomReads) {}

  /** The room `frame` is of, any read it needs given up once `signal` ends. */
  async of(frame: string, signal?: AbortSignal): Promise<UnitFrameRoom> {

    const event = frameEvent(frame);

    if (event === null) return "unknown";
    if (event.name === "job-run") return "none";

    const data = fieldsOf(parsed(event.data));

    if (data === null) return "unknown";

    const kind = typeof data.kind === "string" ? data.kind : "";
    const member = fieldsOf(data.data);

    if (event.name === "job") return await this.jobRoom(kind, member ?? {}, signal);
    if (event.name === "agency") return await this.agencyRoom(kind, member ?? data, signal);
    if (event.name === "voice") return this.voiceRoom(member ?? data);

    return "unknown";
  }

  private async jobRoom(kind: string, member: Fields, signal: AbortSignal | undefined): Promise<UnitFrameRoom> {
    const id = idOf(member.id);

    if ("scope" in member) {
      const scope = Promise.resolve(typeof member.scope === "string" ? member.scope : null);

      if (id !== null && kind.startsWith("item.")) this.itemScopes.set(id, scope);
      if (id !== null && kind.startsWith("question.")) this.questionScopes.set(id, scope);

      return scopeRoom(member.scope);
    }

    // What is deleted can no longer be read, so a deletion carrying its key alone is told by what the stream kept of
    // that key, and otherwise names no room.
    if (kind.endsWith(".deleted") && id !== null && keyOnly(member)) {
      const kept = kind === "item.deleted" ? this.itemScopes.get(id) : kind === "question.deleted" ? this.questionScopes.get(id) : undefined;
      const scope = await kept?.catch(() => undefined);

      return scope === undefined ? "none" : scopeRoom(scope);
    }

    const leased = fieldsOf(member.item);

    if (leased !== null && "scope" in leased) return scopeRoom(leased.scope);

    const item = idOf(member.itemId) ?? (kind === "item.deleted" ? id : null);

    if (item !== null) return await this.scoped(this.itemScopes, item, async (one) => await this.reads.itemScope(one, signal));

    const question = idOf(member.questionId) ?? (kind === "question.deleted" ? id : null);

    if (question !== null) return await this.scoped(this.questionScopes, question, async (one) => await this.reads.questionScope(one, signal));

    // A queue, a subscription of no scope and every other member under none is the deployment's running.
    return "none";
  }

  private async agencyRoom(kind: string, member: Fields, signal: AbortSignal | undefined): Promise<UnitFrameRoom> {
    if (ROOM_FREE_AGENCY_KINDS.includes(kind)) return "none";

    const room = roomNumber(member.roomId) ?? roomNumber(member.chatId);
    const session = typeof member.session === "string" ? member.session : typeof member.sessionId === "string" ? member.sessionId : null;

    if (kind.startsWith("session.") && typeof member.id === "string") this.sessionRooms.set(member.id, Promise.resolve(room));
    if (room !== null) return { room };

    if (kind.startsWith("job.")) {
      const item = idOf(member.itemId);

      if (item !== null) return await this.scoped(this.itemScopes, item, async (one) => await this.reads.itemScope(one, signal));
    }

    if (kind.startsWith("turn.") && session !== null) {
      const held = await this.held(this.sessionRooms, session, async (one) => await this.reads.sessionRoom(one, signal));

      return held === undefined || held === null ? "unknown" : { room: held };
    }

    // A run, a session or a job that names no room may still carry what was said in one, and is told of none.
    return "unknown";
  }

  private voiceRoom(member: Fields): UnitFrameRoom {
    const room = roomNumber(member.chatId) ?? roomNumber(member.roomId);

    return room === null ? "none" : { room };
  }

  private async scoped(held: Map<number, Promise<string | null>>, id: number, read: (id: number) => Promise<string | null>): Promise<UnitFrameRoom> {
    const scope = await this.held(held, id, read);

    return scope === undefined ? "unknown" : scopeRoom(scope);
  }

  // The value kept for a member, or the read on its way for it, read once where neither is kept; undefined where the
  // read cannot be made, which is then forgotten so a later frame asks again.
  private async held<K, V>(kept: Map<K, Promise<V>>, key: K, read: (key: K) => Promise<V>): Promise<V | undefined> {
    let value = kept.get(key);

    if (value === undefined) {
      const asked = read(key);

      value = asked;
      kept.set(key, asked);
      asked.catch(() => {
        if (kept.get(key) === asked) kept.delete(key);
      });
    }

    return await value.catch(() => undefined);
  }
}
