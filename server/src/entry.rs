//! Who may let a person into a room or take them out (docs/accounts.md, 「A room's callers」): the room's leader — its
//! opener, for a room opened in the console — or a head of the leader's unit, a head of the organisation unit that
//! leads it, the administrator on a room no account and no unit leads, and for letting in every member of the room
//! besides, never across the room's company. Beside that baseline a manager's grant of the right for the act stands,
//! read from the receiver's `room_grants` row for the actor and added to it without replacing it, never carried
//! across the company bound either. The decision is read from the room's leaders and members as the receiver answers
//! them, and from the units the agency files the room's supervisors under where the receiver names no unit leading
//! it; a room naming a supervisor whose unit the agency cannot tell counts as led, and a grant the receiver cannot
//! answer reads as none.

use axum::Json;
use axum::Router;
use axum::extract::State;
use axum::http::StatusCode;
use axum::routing::post;
use bmo_web_client::{CheckAnswer, EntryAct, EntryCheckAsk};
use sea_orm::ConnectionTrait;
use sumida::api::authz::Authz;

use crate::agency::Agency;
use crate::ids::shown;
use crate::receiver::Receiver;
use crate::routes::{Answer, Body, user_in};
use crate::units::{company_of, heads, unit_of_user};
use crate::users::user_subject;
use crate::{Refusal, Service, one};

pub fn routes() -> Router<Service> {
  Router::new().route("/checks/entry", post(entry_check))
}

/// The decision an entry check asks for, as a refusal names it.
fn entry_grant(room: i64) -> String {
  format!("bmo_room:{room}#entry")
}

/// The company a room stands in: its first leading account's that stands in one, else its first leading unit's, none
/// where no leader does.
async fn company_of_room<C: ConnectionTrait>(
  db: &C,
  leaders: &[i32],
  units: &[i32],
) -> Result<Option<i32>, Refusal> {
  for &leader in leaders {
    if let Some(company) = company_of_user(db, leader).await? {
      return Ok(Some(company));
    }
  }

  for &unit in units {
    if let Some(company) = company_of(db, unit).await? {
      return Ok(Some(company));
    }
  }

  Ok(None)
}

/// The organisation units that lead a room: those the receiver names, where its answer names units; otherwise the
/// units the agency files the supervisors the room names under, a supervisor filed under a unit and no account. None
/// where the room names a supervisor and the agency cannot say whom it is filed under, so the room counts as led by
/// units no one is known to head, never as no one's.
async fn leading_units(
  receiver: &dyn Receiver,
  agency: &dyn Agency,
  room: i64,
  named: Option<Vec<i32>>,
) -> Result<Option<Vec<i32>>, Refusal> {
  if let Some(units) = named {
    return Ok(Some(units));
  }

  let supervisors = receiver.supervisors_of(room).await?;

  if supervisors.is_empty() {
    return Ok(Some(Vec::new()));
  }

  let Some(filed) = agency.supervisor_units().await else {
    return Ok(None);
  };
  let mut units: Vec<i32> = supervisors.iter().filter_map(|name| filed.get(name).copied()).collect();

  units.dedup();

  Ok(Some(units))
}

/// The people one reader may act on within a room, as one rule read for both the entry check and the list of
/// the people a room search named for it answers.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum EntryBound {
  /// The reader may act on nobody in the room.
  NoOne,
  /// The reader may act on the people standing in this company.
  Company(i32),
}

/// Which people `act` reaches for `actor` in `room`: whether it reaches anybody at all is the actor's standing
/// in the room — a leader of the room, a head of a leader's unit or a head of a unit that leads it for either act, the
/// administrator where no account and no unit leads the room, and every member of the room for letting in, or the
/// receiver's grant of the right for the act stood beside that baseline; and which company it is bounded to is the
/// room's own company, or the actor's for a room standing in none, the administrator's alike. A grant never reaches
/// past the company bound.
pub async fn entry_set<C: ConnectionTrait>(
  db: &C,
  receiver: &dyn Receiver,
  agency: &dyn Agency,
  actor: i32,
  room: i64,
  act: EntryAct,
) -> Result<EntryBound, Refusal> {
  let leadership = receiver.leadership(room).await?;
  let leaders = leadership.accounts;
  let told = leading_units(receiver, agency, room, leadership.units).await?;
  let unled = leaders.is_empty() && told.as_ref().is_some_and(Vec::is_empty);
  let units = told.unwrap_or_default();
  let governs_unled = unled && administrator(db, actor).await?;
  let leads = leads(db, &leaders, actor).await? || heads_any(db, &units, actor).await?;
  let member = receiver.members_of(room).await?.contains(&actor);
  // A manager's grant adds to who may act, the baseline of leaders and members untouched; the rights are read as
  // silence where the receiver cannot answer them, so the baseline stands alone there.
  let rights = receiver.member_rights(room, actor).await;
  let granted = match act {
    EntryAct::LetIn => rights.let_in,
    EntryAct::TakeOut => rights.take_out,
  };
  let allowed = governs_unled || leads || (act == EntryAct::LetIn && member) || granted;

  match company_of_room(db, &leaders, &units).await? {
    Some(company) if allowed => Ok(EntryBound::Company(company)),
    Some(_) => Ok(EntryBound::NoOne),
    None if !allowed => Ok(EntryBound::NoOne),
    None => Ok(match company_of_user(db, actor).await? {
      Some(company) => EntryBound::Company(company),
      None => EntryBound::NoOne,
    }),
  }
}

/// Whether a user may let another into a room or take them out, as `act` asks: the act must reach at all for
/// the actor — its standing in the room, as `entry_set` reads it — and the person must stand within the bound
/// it reaches, which is never a person of another company than the room's, or, for a room standing in none, than
/// the actor's.
pub async fn may_enter<C: ConnectionTrait>(
  db: &C,
  receiver: &dyn Receiver,
  agency: &dyn Agency,
  actor: i32,
  room: i64,
  user: i32,
  act: EntryAct,
) -> Result<bool, Refusal> {
  one(db, r#"SELECT "id" FROM "users" WHERE "id" = $1::bigint"#, vec![user.into()])
    .await?
    .ok_or_else(|| Refusal::absent(format!("no user {user}")))?;

  Ok(match entry_set(db, receiver, agency, actor, room, act).await? {
    EntryBound::NoOne => false,
    EntryBound::Company(company) => company_of_user(db, user).await? == Some(company),
  })
}

async fn entry_check(
  State(service): State<Service>,
  Body(ask): Body<EntryCheckAsk>,
) -> Answer<CheckAnswer> {
  let actor = user_in(&ask.actor)?;
  let user = user_in(&ask.user)?;

  Ok(Json(CheckAnswer {
    allowed: may_enter(
      &service.db,
      service.receiver.as_ref(),
      service.agency.as_ref(),
      actor,
      ask.room,
      user,
      ask.act,
    )
    .await?,
    grant: entry_grant(ask.room),
    user: Some(shown(user)),
  }))
}

async fn administrator<C: ConnectionTrait>(db: &C, user: i32) -> Result<bool, Refusal> {
  Ok(Authz::is_superuser(&user_subject(db, user).await?, db).await?)
}

/// The company a user stands in, where their unit stands in one.
async fn company_of_user<C: ConnectionTrait>(db: &C, user: i32) -> Result<Option<i32>, Refusal> {
  match unit_of_user(db, user).await? {
    Some(unit) => company_of(db, unit).await,
    None => Ok(None),
  }
}

/// Whether a user leads a room or heads the unit it belongs to, of the room's leaders: the unit of a user who owns a
/// supervisor the room names, or one above it.
async fn leads<C: ConnectionTrait>(db: &C, leaders: &[i32], actor: i32) -> Result<bool, Refusal> {
  for &leader in leaders {
    if leader == actor {
      return Ok(true);
    }

    if let Some(unit) = unit_of_user(db, leader).await?
      && heads(db, actor, unit).await?
    {
      return Ok(true);
    }
  }

  Ok(false)
}

/// Whether a user heads one of the units, as sumida's `manage` on it says; a unit that no longer stands is headed by
/// nobody.
async fn heads_any<C: ConnectionTrait>(db: &C, units: &[i32], actor: i32) -> Result<bool, Refusal> {
  for &unit in units {
    match heads(db, actor, unit).await {
      Ok(true) => return Ok(true),
      Ok(false) => {}
      Err(refusal) if refusal.status == StatusCode::NOT_FOUND => {}
      Err(refusal) => return Err(refusal),
    }
  }

  Ok(false)
}
