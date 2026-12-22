//! The owner records (bmo-app-sdk's `docs/attach.md`, which states the contract): what a unit that holds things
//! together states of each, followed by others through a revision that only grows.

use std::collections::BTreeMap;
use std::sync::atomic::{AtomicBool, Ordering};
use std::time::Duration;

use axum::extract::{Extension, Path, Query, State};
use axum::http::StatusCode;
use axum::routing::{get, put};
use axum::{Json, Router};
use bmo_web_client::{OwnerAccess, OwnerList, OwnerPerson, OwnerRead, OwnerRecord, OwnerWrite};
use sea_orm::{QueryResult, TransactionTrait};
use tokio::sync::Notify;
use tokio::time::{Instant, timeout_at};

use crate::attachments::keyed;
use crate::callers::Caller;
use crate::routes::{Answer, Body};
use crate::{Refusal, Service, all, one, run};

/// The most records one answer holds.
const PAGE: i64 = 200;
/// The longest label taken.
const LONGEST: usize = 256;
/// How long a follower's ask is held while there is nothing new.
pub const HOLD: Duration = Duration::from_secs(60);

/// What holds the followers' asks: woken as a record changes, and let go as the service stops.
pub struct Feed {
  changed: Notify,
  closing: AtomicBool,
  hold: Duration,
}

impl Default for Feed {
  fn default() -> Self {
    Self::holding(HOLD)
  }
}

impl Feed {
  pub fn holding(hold: Duration) -> Self {
    Self {
      changed: Notify::new(),
      closing: AtomicBool::new(false),
      hold,
    }
  }

  /// Answers every held ask and holds no further one, so a stop does not wait out the hold.
  pub fn close(&self) {
    self.closing.store(true, Ordering::Release);
    self.changed.notify_waiters();
  }
}

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new()
    .route("/owners", get(list_route))
    .route("/owners/{owner}", put(put_route).get(get_route).delete(delete_route))
}

/// The namespace a label `<namespace>:<id>` stands in.
fn namespace_of(owner: &str) -> Result<&str, Refusal> {
  owner
    .split_once(':')
    .filter(|(namespace, id)| {
      owner.len() <= LONGEST
        && crate::relations::named(namespace)
        && !id.is_empty()
        && id.chars().all(|c| c.is_ascii_alphanumeric() || matches!(c, '-' | '_' | '.'))
    })
    .map(|(namespace, _)| namespace)
    .ok_or_else(|| Refusal::bad(format!("`{owner}` is no label; one is `<namespace>:<id>`")))
}

/// The label, where it is the caller's to state.
fn own(caller: Caller, owner: &str) -> Result<(), Refusal> {
  let namespace = keyed(caller)?;

  if namespace_of(owner)? != namespace {
    return Err(Refusal::forbidden(format!(
      "the key is `{namespace}`'s, which states the records labelled `{namespace}:<id>` alone"
    )));
  }

  Ok(())
}

/// What a record holds beside its label and revision.
#[derive(PartialEq, Default)]
struct Content {
  name: String,
  room: Option<String>,
  archived: bool,
  deleted: bool,
  people: String,
}

/// The record stated: nothing changes where it already stands so, and a deleted label stays deleted. The revision
/// is taken under a lock held to the commit, so no follower passes a revision still to appear.
async fn state(service: &Service, owner: &str, content: Content) -> Result<StatusCode, Refusal> {
  let transaction = service.db.begin().await?;

  all(&transaction, "SELECT pg_advisory_xact_lock(hashtext('owner_records'))", vec![]).await?;

  let before = one(
    &transaction,
    r#"SELECT "name", "room", "archived", "deleted", "people" FROM "owner_records" WHERE "owner" = $1"#,
    vec![owner.into()],
  )
  .await?
  .map(|row| {
    Ok::<_, Refusal>(Content {
      name: row.try_get("", "name")?,
      room: row.try_get("", "room")?,
      archived: row.try_get("", "archived")?,
      deleted: row.try_get("", "deleted")?,
      people: row.try_get("", "people")?,
    })
  })
  .transpose()?;

  if let Some(before) = &before {
    if before.deleted && !content.deleted {
      return Err(
        Refusal::new(StatusCode::GONE, format!("`{owner}` was deleted, and stays so"))
          .coded("owner-deleted"),
      );
    }

    if before.deleted || *before == content {
      return Ok(StatusCode::NO_CONTENT);
    }
  }

  run(
    &transaction,
    r#"INSERT INTO "owner_records" ("owner", "name", "room", "archived", "deleted", "people", "revision")
       VALUES ($1, $2, $3, $4, $5, $6, (SELECT COALESCE(max("revision"), 0) + 1 FROM "owner_records"))
       ON CONFLICT ("owner") DO UPDATE SET "name" = $2, "room" = $3, "archived" = $4, "deleted" = $5,
         "people" = $6, "revision" = EXCLUDED."revision""#,
    vec![
      owner.into(),
      content.name.into(),
      content.room.into(),
      content.archived.into(),
      content.deleted.into(),
      content.people.into(),
    ],
  )
  .await?;
  transaction.commit().await?;
  service.owners.changed.notify_waiters();

  Ok(StatusCode::NO_CONTENT)
}

fn people_text(people: Vec<OwnerPerson>) -> Result<String, Refusal> {
  let mut by_account = BTreeMap::new();

  for person in people {
    if by_account.insert(person.account, person.access).is_some() {
      return Err(Refusal::bad(format!("the account {} stands twice among the people", person.account)));
    }
  }

  serde_json::to_string(&by_account).map_err(|why| Refusal::bad(why.to_string()))
}

async fn put_route(
  State(service): State<Service>,
  Extension(caller): Extension<Caller>,
  Path(owner): Path<String>,
  Body(ask): Body<OwnerWrite>,
) -> Result<StatusCode, Refusal> {
  own(caller, &owner)?;
  let content = Content {
    name: ask.name,
    room: ask.room,
    archived: ask.archived,
    deleted: false,
    people: people_text(ask.people)?,
  };

  state(&service, &owner, content).await
}

async fn delete_route(
  State(service): State<Service>,
  Extension(caller): Extension<Caller>,
  Path(owner): Path<String>,
) -> Result<StatusCode, Refusal> {
  own(caller, &owner)?;
  let content = Content {
    deleted: true,
    people: people_text(Vec::new())?,
    ..Content::default()
  };

  state(&service, &owner, content).await
}

fn record(row: &QueryResult) -> Result<OwnerRecord, Refusal> {
  Ok(OwnerRecord {
    owner: row.try_get("", "owner")?,
    name: row.try_get("", "name")?,
    room: row.try_get("", "room")?,
    archived: row.try_get("", "archived")?,
    deleted: row.try_get("", "deleted")?,
    revision: row.try_get("", "revision")?,
  })
}

#[derive(serde::Deserialize)]
struct Asked {
  account: i32,
}

async fn get_route(
  State(service): State<Service>,
  Path(owner): Path<String>,
  Query(asked): Query<Asked>,
) -> Answer<OwnerRead> {
  let row = one(
    &service.db,
    r#"SELECT "owner", "name", "room", "archived", "deleted", "revision", "people" FROM "owner_records"
       WHERE "owner" = $1"#,
    vec![owner.clone().into()],
  )
  .await?
  .ok_or_else(|| Refusal::absent(format!("no record `{owner}`")))?;
  let people: String = row.try_get("", "people")?;
  let mut people: BTreeMap<i32, OwnerAccess> = serde_json::from_str(&people)
    .map_err(|why| Refusal::new(StatusCode::INTERNAL_SERVER_ERROR, why.to_string()))?;
  let OwnerRecord {
    owner,
    name,
    room,
    archived,
    deleted,
    revision,
  } = record(&row)?;

  Ok(Json(OwnerRead {
    owner,
    name,
    room,
    archived,
    deleted,
    access: people.remove(&asked.account),
    revision,
  }))
}

#[derive(serde::Deserialize)]
struct After {
  #[serde(default)]
  after: i64,
}

async fn list_route(
  State(service): State<Service>,
  Query(After { after }): Query<After>,
) -> Answer<OwnerList> {
  let feed = &service.owners;
  let until = Instant::now() + feed.hold;

  loop {
    // Listened for before the read, so a change between the read and the wait is not missed.
    let changed = feed.changed.notified();
    tokio::pin!(changed);
    changed.as_mut().enable();

    let rows = all(
      &service.db,
      r#"SELECT "owner", "name", "room", "archived", "deleted", "revision" FROM "owner_records"
         WHERE "revision" > $1 ORDER BY "revision" LIMIT $2"#,
      vec![after.into(), PAGE.into()],
    )
    .await?;

    if !rows.is_empty() || Instant::now() >= until || feed.closing.load(Ordering::Acquire) {
      let owners = rows.iter().map(record).collect::<Result<_, _>>()?;

      return Ok(Json(OwnerList { owners }));
    }

    let _ = timeout_at(until, changed).await;
  }
}
