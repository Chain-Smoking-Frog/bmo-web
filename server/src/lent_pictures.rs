//! The pictures a company once lent its people's BMOs (docs/accounts.md, 「A person's BMO profile」): no BMO wears a
//! company's picture now, and those kept before move here so the console can tell a picture it once lent a person's
//! BMO from one set on the BMO itself. Listed, read and taken away by a unit's own call alone; nothing adds one.

use axum::Json;
use axum::Router;
use axum::extract::{Extension, Path, State};
use axum::http::StatusCode;
use axum::response::Response;
use axum::routing::get;
use bmo_web_client::LentPictures;
use sea_orm::ConnectionTrait;

use crate::admission::OwnCall;
use crate::pictures::picture_answer;
use crate::routes::Answer;
use crate::{Refusal, Service, all, one, run};

/// The routes of this module.
pub fn routes() -> Router<Service> {
  Router::new()
    .route("/lent-pictures", get(list_route))
    .route("/lent-pictures/{company}", get(picture_route).delete(drop_route))
}

/// The call, refused 403 to anyone but a unit's own.
fn unit_alone(own: OwnCall) -> Result<(), Refusal> {
  if own.0 {
    return Ok(());
  }

  Err(Refusal::forbidden("the lent pictures are a unit's own call's"))
}

/// The company a path names by its number.
fn company_in(path: &str) -> Result<i64, Refusal> {
  path
    .trim()
    .parse()
    .map_err(|_| Refusal::bad(format!("`{path}` is no company's number")))
}

async fn list_route(
  State(service): State<Service>,
  Extension(own): Extension<OwnCall>,
) -> Answer<LentPictures> {
  unit_alone(own)?;

  let rows =
    all(&service.db, r#"SELECT "company_id" FROM "lent_pictures" ORDER BY "company_id""#, vec![]).await?;
  let companies = rows.iter().map(|row| row.try_get("", "company_id")).collect::<Result<_, _>>()?;

  Ok(Json(LentPictures { companies }))
}

async fn picture_route(
  State(service): State<Service>,
  Extension(own): Extension<OwnCall>,
  Path(company): Path<String>,
) -> Result<Response, Refusal> {
  unit_alone(own)?;

  let company = company_in(&company)?;
  let row = kept(&service.db, company)
    .await?
    .ok_or_else(|| Refusal::absent(format!("company {company} lent no picture")))?;

  Ok(picture_answer(row.0, row.1))
}

async fn drop_route(
  State(service): State<Service>,
  Extension(own): Extension<OwnCall>,
  Path(company): Path<String>,
) -> Result<StatusCode, Refusal> {
  unit_alone(own)?;

  let company = company_in(&company)?;

  run(
    &service.db,
    r#"DELETE FROM "lent_pictures" WHERE "company_id" = $1"#,
    vec![company.into()],
  )
  .await?;

  Ok(StatusCode::NO_CONTENT)
}

/// The bytes a company lent, with their type.
async fn kept<C: ConnectionTrait>(db: &C, company: i64) -> Result<Option<(Vec<u8>, String)>, Refusal> {
  let Some(row) = one(
    db,
    r#"SELECT "picture", "picture_type" FROM "lent_pictures" WHERE "company_id" = $1"#,
    vec![company.into()],
  )
  .await?
  else {
    return Ok(None);
  };

  Ok(Some((row.try_get("", "picture")?, row.try_get("", "picture_type")?)))
}
