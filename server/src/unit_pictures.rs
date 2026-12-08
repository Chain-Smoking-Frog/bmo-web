//! A unit's own picture (docs/accounts.md, 「A unit's picture」; docs/boundary.md, 「Organisation units」): one
//! picture a unit keeps, set, changed and taken away by whoever changes the unit's name, taken and handed back as
//! every picture this service keeps is, and named by an address that carries the moment it was set.

use axum::Router;
use axum::body::Bytes;
use axum::extract::rejection::BytesRejection;
use axum::extract::{DefaultBodyLimit, Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::response::Response;
use axum::routing::get;
use sea_orm::ConnectionTrait;

use crate::pictures::{PICTURE_MOST, picture_answer, picture_in};
use crate::readers::actor;
use crate::units::{administrator, unit_in};
use crate::{Refusal, Service, now_ms, one, run};

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new().route(
    "/units/{unit}/picture",
    get(picture_route)
      .put(set_route)
      .delete(drop_route)
      .layer(DefaultBodyLimit::max(PICTURE_MOST)),
  )
}

/// The address a unit reference carries for a picture set at `set_at`: this service's own route, with the moment
/// that tells one picture from the next.
pub fn address(unit: i64, set_at: i64) -> String {
  format!("/units/{unit}/picture?v={set_at}")
}

/// The address of a unit's picture, read off a row that selected the moment it was set as `column`; none where the
/// unit keeps no picture.
pub fn address_in(row: &sea_orm::QueryResult, unit: i64, column: &str) -> Result<Option<String>, Refusal> {
  Ok(row.try_get::<Option<i64>>("", column)?.map(|at| address(unit, at)))
}

/// The unit a path names, refused 404 where it does not stand.
async fn standing<C: ConnectionTrait>(db: &C, path: &str) -> Result<i32, Refusal> {
  let unit = unit_in(path)?;

  one(db, r#"SELECT "id" FROM "organizations" WHERE "id" = $1::bigint"#, vec![unit.into()])
    .await?
    .ok_or_else(|| Refusal::absent(format!("no unit {unit}")))?;

  Ok(unit)
}

async fn picture_route(
  State(service): State<Service>,
  Path(unit): Path<String>,
) -> Result<Response, Refusal> {
  let unit = unit_in(&unit)?;
  let row = one(
    &service.db,
    r#"SELECT "picture", "picture_type" FROM "unit_pictures" WHERE "unit_id" = $1"#,
    vec![unit.into()],
  )
  .await?
  .ok_or_else(|| Refusal::absent(format!("unit {unit} keeps no picture")))?;

  Ok(picture_answer(row.try_get("", "picture")?, row.try_get("", "picture_type")?))
}

async fn set_route(
  State(service): State<Service>,
  Path(unit): Path<String>,
  headers: HeaderMap,
  body: Result<Bytes, BytesRejection>,
) -> Result<StatusCode, Refusal> {
  administrator(&service.db, &headers).await?;
  let unit = standing(&service.db, &unit).await?;
  let (bytes, kind) = picture_in(body)?;

  run(
    &service.db,
    r#"INSERT INTO "unit_pictures" ("unit_id", "picture", "picture_type", "set_by", "set_at")
       VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT ("unit_id") DO UPDATE SET
         "picture" = $2, "picture_type" = $3, "set_by" = $4, "set_at" = $5"#,
    vec![unit.into(), bytes.into(), kind.into(), actor(&headers).into(), now_ms().into()],
  )
  .await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn drop_route(
  State(service): State<Service>,
  Path(unit): Path<String>,
  headers: HeaderMap,
) -> Result<StatusCode, Refusal> {
  administrator(&service.db, &headers).await?;
  let unit = standing(&service.db, &unit).await?;

  run(&service.db, r#"DELETE FROM "unit_pictures" WHERE "unit_id" = $1"#, vec![unit.into()]).await?;

  Ok(StatusCode::NO_CONTENT)
}
