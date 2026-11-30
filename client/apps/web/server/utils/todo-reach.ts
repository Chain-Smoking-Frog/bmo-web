import type { H3Event } from "h3";

// Whose items the TODO routes answer for the request (docs/web.md, the TODO panel's section): every item for the
// administrator and a reader of the live section, and for any other member the items their own supervisors filed,
// which agency labels with the account it files them for. The route scope writes it; null is the whole board.
export function todoAccountOf(event: H3Event): number | null {
  const account = (event.context as { todoAccount?: unknown }).todoAccount;

  return typeof account === "number" ? account : null;
}

/** The label agency writes the filing supervisor's account under. */
export const ACCOUNT_LABEL = "account";

/** Whether an item's labels name the account. */
export function itemOfAccount(labels: unknown, account: number): boolean {
  return typeof labels === "object" && labels !== null && (labels as Record<string, unknown>)[ACCOUNT_LABEL] === String(account);
}
