//! A person's registered picture (docs/accounts.md, 「A person's picture」; docs/boundary.md, 「Users and senders」):
//! the one picture a person sets as their own face in the console, kept here so the console shows it whatever a chat
//! service hands in. Set and taken away by the person themselves or a platform administrator, read by them and by a
//! unit's own call, and listed with the moment each was set so a caller names one picture from the next.

use axum::Json;
use axum::Router;
use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{DefaultBodyLimit, Extension, Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use axum::routing::get;
use bmo_web_client::{UserPicture, UserPictures};
use sea_orm::ConnectionTrait;

use crate::admission::OwnCall;
use crate::pictures::{PICTURE_MOST, picture_answer, picture_in};
use crate::readers::{actor, administers, reads_model};
use crate::routes::{Answer, user_in};
use crate::{Refusal, Service, all, now_ms, one, run};

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new()
    .route(
      "/users/{user}/picture",
      get(picture_route)
        .put(set_route)
        .delete(drop_route)
        .layer(DefaultBodyLimit::max(PICTURE_MOST)),
    )
    .route("/user-pictures", get(list_route))
}

/// The user a path names, refused 404 where they do not stand.
async fn standing<C: ConnectionTrait>(db: &C, path: &str) -> Result<i32, Refusal> {
  let user = user_in(path)?;

  one(db, r#"SELECT "id" FROM "users" WHERE "id" = $1::bigint"#, vec![user.into()])
    .await?
    .ok_or_else(|| Refusal::absent(format!("no user {user}")))?;

  Ok(user)
}

/// Whether the call is the user's own or a platform administrator's.
async fn own_or_administrator<C: ConnectionTrait>(
  db: &C,
  headers: &HeaderMap,
  user: i32,
) -> Result<bool, Refusal> {
  Ok(actor(headers) == Some(user) || administers(db, headers).await?)
}

/// A change of the picture, refused 403 to anyone but the person themselves and a platform administrator.
async fn changed_by<C: ConnectionTrait>(db: &C, headers: &HeaderMap, path: &str) -> Result<i32, Refusal> {
  let user = standing(db, path).await?;

  if !own_or_administrator(db, headers, user).await? {
    return Err(Refusal::forbidden(
      "a person's picture is set by the person themselves or an administrator",
    ));
  }

  Ok(user)
}

async fn picture_route(
  State(service): State<Service>,
  Extension(own): Extension<OwnCall>,
  Path(user): Path<String>,
  headers: HeaderMap,
) -> Result<Response, Refusal> {
  let db = &service.db;
  let user = standing(db, &user).await?;

  if !(reads_model(db, &headers, own).await? || actor(&headers) == Some(user)) {
    return Err(Refusal::forbidden(
      "a person's picture is read by the person, an administrator or a unit",
    ));
  }

  let row = one(
    db,
    r#"SELECT "picture", "picture_type" FROM "user_pictures" WHERE "user_id" = $1"#,
    vec![user.into()],
  )
  .await?
  .ok_or_else(|| Refusal::absent(format!("user {user} keeps no picture")))?;

  Ok(picture_answer(row.try_get("", "picture")?, row.try_get("", "picture_type")?))
}

async fn set_route(
  State(service): State<Service>,
  Path(user): Path<String>,
  headers: HeaderMap,
  body: Result<Bytes, BytesRejection>,
) -> Result<StatusCode, Refusal> {
  let db = &service.db;
  let user = changed_by(db, &headers, &user).await?;
  let (bytes, kind) = picture_in(body)?;

  run(
    db,
    r#"INSERT INTO "user_pictures" ("user_id", "picture", "picture_type", "set_by", "set_at")
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ("user_id") DO UPDATE SET
         "picture" = $2, "picture_type" = $3, "set_by" = $4, "set_at" = $5"#,
    vec![user.into(), bytes.into(), kind.into(), actor(&headers).into(), now_ms().into()],
  )
  .await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn drop_route(
  State(service): State<Service>,
  Path(user): Path<String>,
  headers: HeaderMap,
) -> Result<StatusCode, Refusal> {
  let db = &service.db;
  let user = changed_by(db, &headers, &user).await?;

  run(db, r#"DELETE FROM "user_pictures" WHERE "user_id" = $1"#, vec![user.into()]).await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn list_route(
  State(service): State<Service>,
  Extension(own): Extension<OwnCall>,
  headers: HeaderMap,
) -> Answer<UserPictures> {
  let db = &service.db;

  if !reads_model(db, &headers, own).await? {
    return Err(Refusal::forbidden("the registered pictures are listed for an administrator or a unit"));
  }

  let rows =
    all(db, r#"SELECT "user_id", "set_at" FROM "user_pictures" ORDER BY "user_id""#, vec![]).await?;
  let mut items = Vec::with_capacity(rows.len());

  for row in rows {
    let user: i32 = row.try_get("", "user_id")?;

    items.push(UserPicture {
      user: user.into(),
      set_at: row.try_get("", "set_at")?,
    });
  }

  Ok(Json(UserPictures { items }))
}
