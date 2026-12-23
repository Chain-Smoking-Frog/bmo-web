import { useWebSql } from "./db";

// Each account's switch to show the thinking line on a room's screen (docs/accounts.md, 「Showing the thinking
// line」): shown unless the account turned it off, and kept as a row of `web_room_thinking_hidden` for each login
// that did.

export async function roomThinkingShown(user: string): Promise<boolean> {
  return (await useWebSql().get("SELECT 1 AS hidden FROM web_room_thinking_hidden WHERE user_name = $1", user)) === null;
}

export async function saveRoomThinking(user: string, shown: boolean, now: number, userId: number | null): Promise<void> {
  if (shown) {
    await useWebSql().run("DELETE FROM web_room_thinking_hidden WHERE user_name = $1", user);
  } else {
    await useWebSql().run(`INSERT INTO web_room_thinking_hidden (user_name, user_id, hidden_at) VALUES ($1, $2, $3)
       ON CONFLICT (user_name) DO UPDATE SET user_id = excluded.user_id, hidden_at = excluded.hidden_at`, user, userId, now);
  }
}
