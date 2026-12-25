import type { MonitorNode } from "#shared/types";
import type { Translate } from "#shared/wording";
import type { UserSummary } from "@web/server-client";
import type { Ref } from "vue";

// The node list as the console's own screens read it (docs/web.md, 「The console's machines」), and the names the
// accounts that own nodes go by.

export function useNodes(): { nodes: Ref<MonitorNode[]>; status: Ref<string>; error: Ref<unknown>; refresh: () => Promise<void> } {
  const { data, status, error, refresh } = useFetch<MonitorNode[]>("/api/nodes", {
    key: "nodes",
    lazy: true,
    server: false,
    default: () => []
  });

  return { nodes: data as Ref<MonitorNode[]>, status, error, refresh: () => refresh() };
}

// The account service's users by their id, for the name a personal node's account goes by: the person's name, their
// login where none stands (docs/accounts.md, 「Users and senders」).
export function accountNames(users: readonly UserSummary[]): Map<string, string> {
  return new Map(users.map((user) => [user.user, user.fullName.trim() === "" ? user.name : user.fullName]));
}

/** The name a personal node's account goes by; null for a node that names none. */
export function accountName(t: Translate, names: ReadonlyMap<string, string>, account: string | null): string | null {
  if (account === null) return null;

  return names.get(account) ?? t("hardware.label.unknown_account", { id: account });
}

/** The administrator's read of every user, for the names the node list and a node's screen show. */
export function useAccountNames(): { names: Ref<Map<string, string>>; users: Ref<UserSummary[]>; read: Ref<boolean>; error: Ref<unknown> } {
  const { data, status, error } = useFetch<UserSummary[]>("/api/users", { key: "node-account-users", lazy: true, server: false, default: () => [] });

  // Whether the names have come, so an account is never called unknown before they have.
  const read = computed(() => status.value === "success" || status.value === "error");

  return { names: computed(() => accountNames(data.value ?? [])), users: data as Ref<UserSummary[]>, read, error };
}
