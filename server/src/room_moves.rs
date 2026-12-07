//! A room given another number (docs/boundary.md, 「A room given another number」): how far each user has read the old
//! room becomes how far they have read the new one, under its messages' new numbers, and an account that left the old
//! room has left the new one, in one transaction. No other table of this service names a room.

use std::collections::HashSet;

use axum::extract::{DefaultBodyLimit, State};
use axum::routing::post;
use axum::{Json, Router};
use bmo_web_client::{RoomMove, RoomMoved, RoomMovedRows};
use sea_orm::{ConnectionTrait, TransactionTrait};

use crate::routes::{Answer, Body};
use crate::{Refusal, Service, run};

/// The most bytes a move takes, so a room of many messages is moved in one call.
pub const MOST_BYTES: usize = 16 * 1024 * 1024;

/// The old room's marks no later than the same user's mark in the new room, which stands.
const OVERTAKEN: &str = r#"DELETE FROM "web_room_reads" old USING "web_room_reads" new
  WHERE old."chat_id" = $1 AND new."chat_id" = $2 AND new."user_name" = old."user_name"
    AND new."sent_at" >= old."sent_at""#;

/// The new room's marks whose user's mark in the old room is the later one, once the overtaken ones are gone.
const BEHIND: &str = r#"DELETE FROM "web_room_reads" new USING "web_room_reads" old
  WHERE old."chat_id" = $1 AND new."chat_id" = $2 AND new."user_name" = old."user_name""#;

/// The marks left in the old room put in the new one, each under its message's new number.
const MOVED: &str = r#"UPDATE "web_room_reads" SET "chat_id" = $2, "message_id" = COALESCE(
    (SELECT message."to" FROM jsonb_to_recordset($3::jsonb) AS message("from" bigint, "to" bigint)
     WHERE message."from" = "web_room_reads"."message_id"),
    "message_id")
  WHERE "chat_id" = $1"#;

/// The old room's leaves of an account that left the new room too, whose own leave stands.
const LEAVE_HELD: &str = r#"DELETE FROM "web_room_leaves" old USING "web_room_leaves" new
  WHERE old."chat_id" = $1 AND new."chat_id" = $2 AND new."user_id" = old."user_id""#;

/// The leaves left in the old room put in the new one.
const LEAVE_MOVED: &str = r#"UPDATE "web_room_leaves" SET "chat_id" = $2 WHERE "chat_id" = $1"#;

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new().route("/room-moves", post(move_route).layer(DefaultBodyLimit::max(MOST_BYTES)))
}

/// `POST /room-moves`: a room's rows made another room's.
async fn move_route(State(service): State<Service>, Body(moving): Body<RoomMove>) -> Answer<RoomMoved> {
  let (from, to) = (moving.from_room_id, moving.to_room_id);

  if from == to {
    return Err(Refusal::bad("fromRoomId and toRoomId are one room"));
  }

  let mut seen = HashSet::new();

  if let Some(twice) = moving.messages.iter().find(|message| !seen.insert(message.from)) {
    return Err(Refusal::bad(format!("messages gives message {} twice", twice.from)));
  }

  let messages = serde_json::to_string(&moving.messages)
    .map_err(|why| Refusal::bad(format!("messages does not read: {why}")))?;
  let unit = service.db.begin().await?;

  // A mark the console writes meanwhile waits for the move, so none lands beside one the move puts in its place.
  unit
    .execute_unprepared(r#"LOCK TABLE "web_room_reads" IN SHARE ROW EXCLUSIVE MODE"#)
    .await?;

  let overtaken = run(&unit, OVERTAKEN, vec![from.into(), to.into()]).await?;

  run(&unit, BEHIND, vec![from.into(), to.into()]).await?;

  let moved = run(&unit, MOVED, vec![from.into(), to.into(), messages.into()]).await?;

  unit
    .execute_unprepared(r#"LOCK TABLE "web_room_leaves" IN SHARE ROW EXCLUSIVE MODE"#)
    .await?;
  run(&unit, LEAVE_HELD, vec![from.into(), to.into()]).await?;
  run(&unit, LEAVE_MOVED, vec![from.into(), to.into()]).await?;

  unit.commit().await?;

  Ok(Json(RoomMoved {
    moved: RoomMovedRows {
      room_reads: overtaken + moved,
    },
  }))
}
