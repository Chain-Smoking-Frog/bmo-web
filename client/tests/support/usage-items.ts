// A person's own usage items as the agency keeps them (the agency's `docs/usage-sources.md`), for the browser check of
// the usage popover (tests/browser/usage-items.test.ts): each reader keyed by the account its `Owner-Key` names starts
// with two items, one read and one whose last read failed, and adds, changes and removes theirs alone.

export const USAGE_ITEMS = {
  read: "Service A",
  failed: "Service B",
  added: "Service C"
} as const;

interface Held {
  id: number;
  name: string;
  url: string;
  secret: string | null;
  enabled: boolean;
  addedAt: number;
  meters: Record<string, unknown>[];
  readAt: number | null;
  failure: string | null;
  failedAt: number | null;
}

const held = new Map<string, Held[]>();
let next = 1;

function seeded(): Held[] {
  const now = Date.now();
  const meters = [
    { name: "Daily", used: 12_000_000, limit: 50_000_000, remaining: 38_000_000, unit: "tokens", resetsAt: Math.floor(now / 1000) + 3 * 3600 },
    { name: "Requests", used: 95, limit: 100, remaining: 5, unit: null, resetsAt: null }
  ];

  return [
    { id: next++, name: USAGE_ITEMS.read, url: "https://usage.example.com/a", secret: null, enabled: true, addedAt: now, meters, readAt: now, failure: null, failedAt: null },
    {
      id: next++, name: USAGE_ITEMS.failed, url: "https://usage.example.com/b", secret: null, enabled: true, addedAt: now,
      meters: [{ name: "Weekly", used: 70, limit: null, remaining: null, unit: null, resetsAt: null }], readAt: now - 600_000,
      failure: "the address answered 500", failedAt: now
    }
  ];
}

function itemsOf(request: Request): Held[] {
  const owner = request.headers.get("owner-key") ?? "";
  const items = held.get(owner) ?? seeded();

  held.set(owner, items);

  return items;
}

/** The agency's `/usage-sources` routes as the stand-in answers them, or null for any other path. */
export async function usageItemsAnswer(path: string, request: Request): Promise<Response | null> {
  if (path !== "/usage-sources" && !path.startsWith("/usage-sources/")) return null;

  const items = itemsOf(request);

  // A failed read stands two and a half minutes back from whenever it is asked, so a console kept for more than one
  // run reads the same.
  if (path === "/usage-sources" && request.method === "GET") {
    return Response.json({ items: items.map((one) => (one.failure === null ? one : { ...one, failedAt: Date.now() - 150_000 })) });
  }
  if (path === "/usage-sources" && request.method === "POST") {
    const body = (await request.json()) as { name: string; url: string; secret?: string };
    const added: Held = { id: next++, name: body.name, url: body.url, secret: body.secret ?? null, enabled: true, addedAt: Date.now(), meters: [], readAt: null, failure: null, failedAt: null };

    items.push(added);

    return Response.json(added, { status: 201 });
  }

  const id = Number(path.slice("/usage-sources/".length));
  const at = items.findIndex((item) => item.id === id);

  if (at < 0) return Response.json({ code: "unknown-source", error: "no such usage source" }, { status: 404 });
  if (request.method === "DELETE") {
    items.splice(at, 1);

    return new Response(null, { status: 204 });
  }

  const body = (await request.json()) as Partial<Held>;
  const item = items[at]!;

  Object.assign(item, {
    name: body.name ?? item.name,
    url: body.url ?? item.url,
    secret: body.secret === undefined ? item.secret : body.secret === "" ? null : body.secret,
    enabled: body.enabled ?? item.enabled
  });

  return Response.json(item);
}
