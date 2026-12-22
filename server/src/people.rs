//! The people directory (docs/accounts.md, 「The people directory」; docs/boundary.md, 「Users and senders」):
//! the users of the reader's own company, whatever unit of it they stand in, and for the platform
//! administrator of every further company that made him a head of its own unit, found by their name, their unit
//! and the contact details the reader may see. Asked with a room, the search and the members list answer instead
//! the people the reader may let into that room, on the entry check's own rule (docs/accounts.md, 「A room's
//! callers」), and none of them marked left. The contact details stand only for the platform administrator and
//! for the person themselves, and a search matches only the fields its reader may see, so a refused field is not
//! an answer either. The members list answers the reader's whole company, each person by key, name and unit.

use axum::Json;
use axum::Router;
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::routing::get;
use bmo_web_client::{
  EntryAct, Member, Members, People as WirePeople, Person, PersonDetail, PersonPost, RoleRef,
};
use sea_orm::{ConnectionTrait, QueryResult, Value};
use serde::Deserialize;

use crate::entry::{EntryBound, entry_set};
use crate::ids::shown;
use crate::readers::{Reader, actor};
use crate::routes::{Answer, user_in};
use crate::{Refusal, Service, all, one};

/// The most people one search answers, and the most it answers where the call names none.
const DEFAULT_LIMIT: i64 = 20;
const MAX_LIMIT: i64 = 50;

/// What a search asks: the words, how many people it may answer, and the room whose letting-in rule bounds it
/// where one is named.
#[derive(Debug, Deserialize)]
pub struct SearchAsk {
  q: Option<String>,
  limit: Option<i64>,
  room: Option<i64>,
}

/// What a members list asks: the room whose letting-in rule bounds it where one is named.
#[derive(Debug, Deserialize)]
pub struct MembersAsk {
  room: Option<i64>,
}

/// The users a company holds: those whose unit stands under it.
const IN_COMPANY: &str =
  r#"u."organization_id" IN (SELECT "descendant_id" FROM "org_closure" WHERE "ancestor_id" = $1)"#;

/// The people one road answers. Its condition reads the statement's three leading places: `$1` the company the
/// road starts from — the reader's own, or a room's — `$2` whether the reader is the platform administrator and
/// `$3` the reader as sumida keeps a subject. A road answering one company alone leaves the last two unused.
struct Reach {
  condition: String,
  company: i32,
}

impl Reach {
  /// The people of one company and of no other, whoever reads them.
  fn of_company(company: i32) -> Self {
    Self {
      condition: IN_COMPANY.to_owned(),
      company,
    }
  }

  /// The people of the reader's own company and, for the platform administrator, of every further company whose
  /// own unit it made him a head of. A reader whose unit stands in no company reads no directory.
  fn of_reader(reader: &Reader) -> Result<Self, Refusal> {
    Ok(Self {
      condition: format!(
        r#"({IN_COMPANY} OR ($2::boolean AND u."organization_id" IN (
             SELECT "descendant_id" FROM "org_closure" WHERE "ancestor_id" IN ({})
           )))"#,
        crate::readers::headed_companies("$3"),
      ),
      company: reader.own_company()?,
    })
  }

  /// The values the condition binds, in the order it names them.
  fn binds(&self, reader: &Reader) -> Vec<Value> {
    vec![self.company.into(), reader.administrator.into(), shown(reader.user).into()]
  }
}

/// The columns one person is read by.
const COLUMNS: &str = r#"
  u."id",
  COALESCE(NULLIF(u."full_name", ''), u."username") AS "name",
  o."name" AS "organization",
  COALESCE(p."job_title", '') AS "job_title",
  COALESCE(p."rank", '') AS "rank",
  COALESCE(p."duty", '') AS "duty",
  r."key" AS "role_key", r."name" AS "role_name", r."place" AS "role_place",
  COALESCE(p."landline", '') AS "landline",
  COALESCE(p."mobile", '') AS "mobile",
  COALESCE(NULLIF(p."email", ''), NULLIF(u."email", ''), '') AS "email"
"#;

const FROM: &str = r#"
  FROM "users" u
  JOIN "organizations" o ON o."id" = u."organization_id"
  LEFT JOIN "user_profiles" p ON p."user_id" = u."id"
  LEFT JOIN "user_roles" ur ON ur."user_id" = u."id"
  LEFT JOIN "company_roles" r ON r."id" = ur."role_id"
"#;

/// The people who have not left: a room is never offered a person its letting-in road marks left.
const NOT_LEFT: &str = r#"NOT EXISTS (SELECT 1 FROM "user_departures" d WHERE d."user_id" = u."id")"#;

/// The order the directory answers people in: by name, then by user id.
const ORDER: &str = r#"ORDER BY lower(COALESCE(NULLIF(u."full_name", ''), u."username")), u."id""#;

/// The login reading the directory, refused where the call names no user of this deployment. A reader whose unit
/// stands in no company is refused by the roads that read a company, not here: a room's road may not need one.
async fn caller<C: ConnectionTrait>(db: &C, headers: &HeaderMap) -> Result<Reader, Refusal> {
  let user = actor(headers).ok_or_else(|| {
    Refusal::forbidden("the people are read by a signed-in user, and the call names none")
  })?;

  Reader::of(db, user).await
}

/// The role a row's person carries in their home unit, where they carry one.
pub fn role_of(row: &QueryResult) -> Result<Option<RoleRef>, Refusal> {
  match row.try_get::<Option<String>>("", "role_key")? {
    Some(key) => Ok(Some(RoleRef {
      key,
      name: row.try_get("", "role_name")?,
      place: row.try_get("", "role_place")?,
    })),
    None => Ok(None),
  }
}

/// One row as the reader may see it: the contact details only for the administrator and the person themselves.
fn person_of(row: &QueryResult, reader: &Reader) -> Result<Person, Refusal> {
  let user: i32 = row.try_get("", "id")?;
  let contact = reader.administrator || user == reader.user;

  let rank: String = row.try_get("", "rank")?;
  let role = role_of(row)?;
  let kept: String = row.try_get("", "job_title")?;

  Ok(Person {
    user: shown(user),
    name: row.try_get("", "name")?,
    organization: row.try_get("", "organization")?,
    job_title: crate::lang::job_titles::shown(&rank, role.as_ref().map(|role| role.name.as_str()), &kept),
    rank,
    role,
    duty: row.try_get("", "duty")?,
    landline: contact.then(|| row.try_get::<String>("", "landline")).transpose()?,
    mobile: contact.then(|| row.try_get::<String>("", "mobile")).transpose()?,
    email: contact.then(|| row.try_get::<String>("", "email")).transpose()?,
  })
}

/// The company whose people the reader may let into `room`, on the entry check's own rule, and none where they
/// may let in nobody.
async fn room_company<C: ConnectionTrait>(
  db: &C,
  service: &Service,
  reader: &Reader,
  room: i64,
) -> Result<Option<i32>, Refusal> {
  Ok(
    match entry_set(db, service.receiver.as_ref(), reader.user, room, EntryAct::LetIn).await? {
      EntryBound::NoOne => None,
      EntryBound::Company(company) => Some(company),
    },
  )
}

/// The users the reader reaches whose name, unit, job title or permitted contact details hold the words,
/// in the directory's order. Words that are empty answer nobody, unless a room is named, where they answer
/// the whole set the reader may let into it. A search that finds none answers no one.
async fn search<C: ConnectionTrait>(
  db: &C,
  service: &Service,
  reader: &Reader,
  words: &str,
  limit: Option<i64>,
  room: Option<i64>,
) -> Result<Vec<Person>, Refusal> {
  let words = words.trim();
  let (reach, left) = match room {
    None => {
      if words.is_empty() {
        return Ok(Vec::new());
      }

      (Reach::of_reader(reader)?, String::new())
    }
    Some(room) => match room_company(db, service, reader, room).await? {
      None => return Ok(Vec::new()),
      Some(company) => (Reach::of_company(company), format!("AND {NOT_LEFT}")),
    },
  };

  let limit = limit.unwrap_or(DEFAULT_LIMIT).clamp(1, MAX_LIMIT);
  // A member matches their own contact details alone; the administrator matches those of everyone he reaches.
  let contact = if reader.administrator {
    r#"OR strpos(lower(COALESCE(p."landline", '')), lower($4)) > 0
       OR strpos(lower(COALESCE(p."mobile", '')), lower($4)) > 0
       OR strpos(lower(COALESCE(p."email", '')), lower($4)) > 0
       OR strpos(lower(COALESCE(u."email", '')), lower($4)) > 0"#
  } else {
    r#"OR (u."id" = $6 AND (
         strpos(lower(COALESCE(p."landline", '')), lower($4)) > 0
         OR strpos(lower(COALESCE(p."mobile", '')), lower($4)) > 0
         OR strpos(lower(COALESCE(p."email", '')), lower($4)) > 0
         OR strpos(lower(COALESCE(u."email", '')), lower($4)) > 0
       ))"#
  };
  // A room's road asked with no words answers the whole set it reaches; words narrow it as every search does.
  let matched = if words.is_empty() {
    String::new()
  } else {
    format!(
      r#"AND (
         strpos(lower(u."username"), lower($4)) > 0
         OR strpos(lower(COALESCE(u."full_name", '')), lower($4)) > 0
         OR strpos(lower(o."name"), lower($4)) > 0
         OR strpos(lower(COALESCE(p."job_title", '')), lower($4)) > 0
         OR strpos(lower(COALESCE(p."rank", '')), lower($4)) > 0
         OR strpos(lower(COALESCE(p."duty", '')), lower($4)) > 0
         OR strpos(lower(COALESCE(r."name", '')), lower($4)) > 0
         {contact}
       )"#
    )
  };
  let sql = format!(
    r#"SELECT {COLUMNS} {FROM}
       WHERE {condition} {left} {matched}
       {ORDER}
       LIMIT $5"#,
    condition = reach.condition,
  );
  let mut binds = reach.binds(reader);

  binds.extend([words.to_owned().into(), limit.into(), reader.user.into()]);

  let rows = all(db, &sql, binds).await?;

  rows.iter().map(|row| person_of(row, reader)).collect()
}

/// Every member of the reader's own company who has not left, by account key, name and unit, in the directory's
/// order; or, with a room, the people the reader may let into it, none marked left, in the same order. The
/// administrator's own company is the one his unit stands in, as any other reader's.
async fn members<C: ConnectionTrait>(
  db: &C,
  service: &Service,
  reader: &Reader,
  room: Option<i64>,
) -> Result<Vec<Member>, Refusal> {
  let company = match room {
    None => reader.own_company()?,
    Some(room) => match room_company(db, service, reader, room).await? {
      None => return Ok(Vec::new()),
      Some(company) => company,
    },
  };
  let sql = format!(
    r#"SELECT u."id", COALESCE(NULLIF(u."full_name", ''), u."username") AS "name", o."name" AS "organization"
       FROM "users" u
       JOIN "organizations" o ON o."id" = u."organization_id"
       WHERE {IN_COMPANY}
         AND {NOT_LEFT}
       {ORDER}"#
  );
  let rows = all(db, &sql, vec![company.into()]).await?;

  rows
    .iter()
    .map(|row| {
      Ok(Member {
        user: shown(row.try_get("", "id")?),
        name: row.try_get("", "name")?,
        organization: row.try_get("", "organization")?,
      })
    })
    .collect()
}

/// One person the reader's directory reaches, with their posts, or nothing found where the user does not stand
/// or stands beyond the reader's reach.
async fn of<C: ConnectionTrait>(db: &C, reader: &Reader, user: i32) -> Result<PersonDetail, Refusal> {
  let reach = Reach::of_reader(reader)?;
  let mut binds = reach.binds(reader);

  binds.push(user.into());

  let sql = format!(
    r#"SELECT {COLUMNS}, COALESCE(p."message", '') AS "message" {FROM} WHERE {condition} AND u."id" = $4"#,
    condition = reach.condition
  );
  let row = one(db, &sql, binds)
    .await?
    .ok_or_else(|| Refusal::absent(format!("no person {user} stands in the reader's directory")))?;

  Ok(PersonDetail {
    person: person_of(&row, reader)?,
    posts: crate::posts::posts_of(db, user)
      .await?
      .into_iter()
      .map(|post| PersonPost {
        unit: post.unit,
        role: post.role,
      })
      .collect(),
    message: row.try_get("", "message")?,
  })
}

/// `GET /users/search`: the people the words find, bounded by the reader's company or by a named room's
/// letting-in rule.
async fn search_route(
  State(service): State<Service>,
  Query(ask): Query<SearchAsk>,
  headers: HeaderMap,
) -> Answer<WirePeople> {
  let reader = caller(&service.db, &headers).await?;
  let people = search(
    &service.db,
    &service,
    &reader,
    ask.q.as_deref().unwrap_or_default(),
    ask.limit,
    ask.room,
  )
  .await?;

  Ok(Json(WirePeople { people }))
}

/// `GET /users/members`: every member of the reader's company, or the people a named room's letting-in rule
/// reaches for the reader.
async fn members_route(
  State(service): State<Service>,
  Query(ask): Query<MembersAsk>,
  headers: HeaderMap,
) -> Answer<Members> {
  let reader = caller(&service.db, &headers).await?;

  Ok(Json(Members {
    members: members(&service.db, &service, &reader, ask.room).await?,
  }))
}

/// `GET /users/{user}/person`: one person the reader reaches.
async fn person_route(
  State(service): State<Service>,
  Path(user): Path<String>,
  headers: HeaderMap,
) -> Answer<PersonDetail> {
  let reader = caller(&service.db, &headers).await?;
  let user = user_in(&user)?;

  Ok(Json(of(&service.db, &reader, user).await?))
}

/// The directory's routes, mounted with the service's own.
pub fn routes() -> Router<Service> {
  Router::new()
    .route("/users/search", get(search_route))
    .route("/users/members", get(members_route))
    .route("/users/{user}/person", get(person_route))
}
