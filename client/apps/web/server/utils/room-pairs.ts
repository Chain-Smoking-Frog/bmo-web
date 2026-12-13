import { receiverRooms } from "./receiver";

// The rooms of the receiver's room list that are a one-to-one between two people on a chat service (docs/web.md,
// 「Profile photos」): the receiver's `pair`, the two sender numbers its last kept member list holds. The receiver
// reads that off its store and asks no chat service, so reading it for every room is cheap.

/** A room of the receiver's room list: its title, the people that have stood in it, the two people it is between where
 * it is a one-to-one, whether it is some account's private room, sealed ones among them, and the account whose private
 * room it is where the receiver knows it. */
export interface RoomLine {
  id: number;
  title: string | null;
  senders: readonly number[];
  pair: readonly [number, number] | null;
  private: boolean;
  privateOf: number | null;
}

function numberOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) ? value : null;
}

function pairIn(value: unknown): readonly [number, number] | null {
  if (!Array.isArray(value) || value.length !== 2) return null;

  const one = numberOf(value[0]);
  const other = numberOf(value[1]);

  return one === null || other === null || one === other ? null : [one, other];
}

/** Every room the receiver lists, as one read of its room list. A receiver that answers none gives no room. */
export async function roomLines(): Promise<RoomLine[]> {
  const page: { items?: unknown } | null = await receiverRooms().catch(() => null);

  if (!Array.isArray(page?.items)) return [];

  return (page.items as unknown[]).flatMap((one) => {
    const view = typeof one === "object" && one !== null ? (one as Record<string, unknown>) : null;
    const id = numberOf(view?.id);

    if (view === null || id === null) return [];

    const senders = Array.isArray(view.senders) ? view.senders.flatMap((sender: unknown) => numberOf(sender) ?? []) : [];

    return [
      {
        id,
        title: typeof view.title === "string" ? view.title : null,
        senders,
        pair: pairIn(view.pair),
        private: numberOf(view.privateOf) !== null || view.sealed === true,
        privateOf: numberOf(view.privateOf)
      }
    ];
  });
}

/** The person a one-to-one is with, seen from a reader who holds `own`: the one of the two the reader does not hold,
 * where they hold exactly one of them. A reader who holds neither is no one of the room, and one who holds both is
 * alone in it, so each is told no one. */
export function partnerIn(pair: readonly [number, number], own: ReadonlySet<number>): number | null {
  const [one, other] = pair;

  if (own.has(one) === own.has(other)) return null;

  return own.has(one) ? other : one;
}
