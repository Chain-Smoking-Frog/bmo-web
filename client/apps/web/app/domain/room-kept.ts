import { PAGING } from "#shared/config";

import type { ArchivedMessage } from "#shared/types";

// Each room's newest messages, kept in this browser so that a room opened again stands before its read answers
// (docs/web.md, 「Room screen」, the saved copy). A copy is one login's and one build's: another's is never read.

const DATABASE = "bmo-rooms";
const VERSION = 1;
const ROOMS = "rooms";

/** How many rooms' copies are kept, the ones saved last. */
export const KEPT_ROOMS = 50;

export interface KeptPage {
  messages: ArchivedMessage[];
  hasMore: boolean;
  // The height the input bar took, which the screen keeps clear until it knows whether the bar stands.
  foot: number;
}

/** What a copy is judged by. */
export interface KeptStamp {
  key: string;
  login: string;
  build: string;
  savedAt: number;
}

interface KeptRoom extends KeptStamp {
  page: string;
}

export interface RoomKeptStore {
  load: (login: string, chatId: number) => Promise<KeptPage | null>;
  // Written only for the login the last purge named.
  save: (login: string, chatId: number, page: KeptPage) => Promise<void>;
  forget: (login: string, chatId: number) => Promise<void>;
  // Every copy that is not this login's of this build is let go of; with nobody signed in, every copy.
  purge: (login: string | null) => Promise<void>;
}

/** Whether a copy may be shown to this login by this build. */
export function holds(stamp: KeptStamp, login: string | null, build: string): boolean {
  return stamp.login === login && stamp.build === build;
}

/** The keys of the copies to let go of: another login's, another build's, and those past the rooms kept. */
export function droppedRooms(stamps: readonly KeptStamp[], login: string | null, build: string): string[] {
  const staying = new Set(
    stamps
      .filter((stamp) => holds(stamp, login, build))
      .sort((one, other) => other.savedAt - one.savedAt)
      .slice(0, KEPT_ROOMS)
      .map((stamp) => stamp.key)
  );

  return stamps.filter((stamp) => !staying.has(stamp.key)).map((stamp) => stamp.key);
}

/** The newest of the messages held, as a copy keeps them. */
export function keptPage(messages: readonly ArchivedMessage[], older: boolean, foot: number): KeptPage {
  return { messages: messages.slice(-PAGING.defaultSize), hasMore: older || messages.length > PAGING.defaultSize, foot };
}

function asked<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function done(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error);
    transaction.onabort = () => reject(transaction.error);
  });
}

function open(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, VERSION);

  request.onupgradeneeded = () => {
    request.result.createObjectStore(ROOMS, { keyPath: "key" });
  };

  return asked(request);
}

// A browser that keeps nothing opens every room from its read alone.
const forgetful: RoomKeptStore = {
  load: async () => null,
  save: async () => undefined,
  forget: async () => undefined,
  purge: async () => undefined
};

function roomKeptStore(build: string): RoomKeptStore {
  if (typeof indexedDB === "undefined") return forgetful;

  let database: Promise<IDBDatabase> | null = null;
  let holder: string | null = null;
  // One after another, so a save asked before a purge or a forget never lands after it.
  let queue: Promise<void> = Promise.resolve();

  const db = (): Promise<IDBDatabase> => (database ??= open());
  const keyOf = (login: string, chatId: number): string => `${login}\n${chatId}`;

  function queued(write: (rooms: () => Promise<IDBTransaction>) => Promise<void>): Promise<void> {
    queue = queue.then(() => write(async () => (await db()).transaction(ROOMS, "readwrite"))).catch(() => undefined);

    return queue;
  }

  async function drop(writing: () => Promise<IDBTransaction>, login: string | null): Promise<void> {
    const transaction = await writing();
    const rooms = transaction.objectStore(ROOMS);

    for (const key of droppedRooms((await asked(rooms.getAll())) as KeptRoom[], login, build)) rooms.delete(key);

    await done(transaction);
  }

  return {
    load: async (login, chatId) => {
      try {
        await queue;

        const rooms = (await db()).transaction(ROOMS, "readonly").objectStore(ROOMS);
        const room = (await asked(rooms.get(keyOf(login, chatId)))) as KeptRoom | undefined;

        return room !== undefined && holds(room, login, build) ? (JSON.parse(room.page) as KeptPage) : null;
      } catch {
        return null;
      }
    },
    save: (login, chatId, page) =>
      queued(async (writing) => {
        if (login !== holder) return;

        const transaction = await writing();

        transaction.objectStore(ROOMS).put({ key: keyOf(login, chatId), login, build, savedAt: Date.now(), page: JSON.stringify(page) } satisfies KeptRoom);
        await done(transaction);
        await drop(writing, login);
      }),
    forget: (login, chatId) =>
      queued(async (writing) => {
        const transaction = await writing();

        transaction.objectStore(ROOMS).delete(keyOf(login, chatId));
        await done(transaction);
      }),
    purge: (login) => {
      holder = login;

      return queued((writing) => drop(writing, login));
    }
  };
}

let shared: RoomKeptStore | null = null;

/** The tab's one store, so every write stands in one line. */
export function useKeptRooms(): RoomKeptStore {
  return (shared ??= roomKeptStore(useRuntimeConfig().app.buildId));
}
