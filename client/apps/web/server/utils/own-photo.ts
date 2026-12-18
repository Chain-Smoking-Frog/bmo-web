import { useWebSql } from "./db";

// Each account's switch to show its own photo beside its own messages (docs/accounts.md, 「Showing one's own
// photo」): off unless the account turned it on, and kept as a row of `web_own_photo_shown` for each login that did.

export async function ownPhotoShown(user: string): Promise<boolean> {
  return (await useWebSql().get("SELECT 1 AS shown FROM web_own_photo_shown WHERE user_name = $1", user)) !== null;
}

export async function saveOwnPhoto(user: string, shown: boolean, now: number, userId: number | null): Promise<void> {
  if (shown) {
    await useWebSql().run(`INSERT INTO web_own_photo_shown (user_name, user_id, shown_at) VALUES ($1, $2, $3)
       ON CONFLICT (user_name) DO UPDATE SET user_id = excluded.user_id, shown_at = excluded.shown_at`, user, userId, now);
  } else {
    await useWebSql().run("DELETE FROM web_own_photo_shown WHERE user_name = $1", user);
  }
}
