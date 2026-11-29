//! Whom the agent verbs act as (docs/verbs.md, 「Who may act」): the move's administrator, the one user the data
//! move made the administrator, answered by `GET /accounts/administrator` (docs/boundary.md, 「The account model」).

use axum::Json;
use axum::extract::State;
use axum::routing::{Router, get};
use bmo_web_client::Administrator;

use crate::{Refusal, Service, one};

/// `GET /accounts/administrator`: the move's administrator, or 404 `no-administrator` where none stands.
async fn administrator(State(service): State<Service>) -> Result<Json<Administrator>, Refusal> {
  let row = one(&service.db, r#"SELECT "bmo_administrator"() AS "id""#, vec![]).await?;
  let user = row
    .and_then(|row| row.try_get::<Option<i64>>("", "id").ok().flatten())
    .ok_or_else(|| Refusal::absent("no move's administrator stands").coded("no-administrator"))?;

  Ok(Json(Administrator {
    user: user.to_string(),
  }))
}

/// The route, which stands once the model is in force.
pub fn routes() -> Router<Service> {
  Router::new().route("/accounts/administrator", get(administrator))
}
