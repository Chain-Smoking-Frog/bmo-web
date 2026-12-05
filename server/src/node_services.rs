//! The node services (docs/accounts.md, 「Node services」): services a unit reads on a person's own node that are no
//! chat service, each declared by the unit that reads it as it starts, so a person chooses among their own nodes the
//! one it reads on, the same way they choose a messenger account's node. A declaration names the service's key, the
//! name it is shown by and the probe a node is asked with; any unit may declare a key again, so several units reading
//! the same service declare it alike, and the latest declaration stands.

use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::routing::{get, put};
use axum::{Json, Router};
use bmo_web_client::{ChatNodeProbe, NodeService, NodeServices};
use sea_orm::{ConnectionTrait, QueryResult};

use crate::routes::{Answer, Body};
use crate::{Refusal, Service, all, now_ms, run};

/// The longest key a node service takes, so its account kind, `chat.<key>.account`, stays within a kind's key.
pub const KEY_MAX: usize = 40;
/// The longest name a node service is shown by, in characters.
pub const LABEL_MAX: usize = 80;

fn broken(rule: impl Into<String>) -> Refusal {
  Refusal::bad(rule).coded("bad-node-service")
}

/// A key of lowercase letters, digits and hyphens, beginning with a letter.
fn key_fits(key: &str) -> bool {
  (1..=KEY_MAX).contains(&key.len())
    && key.starts_with(|first: char| first.is_ascii_lowercase())
    && key
      .bytes()
      .all(|byte| byte.is_ascii_lowercase() || byte.is_ascii_digit() || byte == b'-')
}

/// A declaration judged: refused where its key, its name or its probe breaks a rule.
fn judged(key: &str, declared: NodeService) -> Result<NodeService, Refusal> {
  if declared.key != key {
    return Err(broken(format!("the body declares `{}`, the path names `{key}`", declared.key)));
  }
  if !key_fits(key) {
    return Err(broken(format!(
      "a node service's key is 1 to {KEY_MAX} lowercase letters, digits and hyphens, beginning with a letter"
    )));
  }
  if key == crate::messengers::RECORD_ROAD {
    return Err(broken(format!("`{key}` names the receiver's own record road")));
  }

  let label = declared.label.trim().to_owned();

  if label.is_empty() || label.chars().count() > LABEL_MAX {
    return Err(broken(format!("a node service's name is 1 to {LABEL_MAX} characters")));
  }
  if let Some(probe) = &declared.node_probe
    && (probe.missing.trim().is_empty() || (probe.powershell.is_none() && probe.linux.is_none()))
  {
    return Err(broken(
      "a probe names a command for at least one shell and what is missing where it fails",
    ));
  }

  Ok(NodeService { label, ..declared })
}

fn service_of(row: &QueryResult) -> Result<NodeService, Refusal> {
  let probe: Option<String> = row.try_get("", "node_probe")?;
  let node_probe =
    probe
      .map(|probe| serde_json::from_str::<ChatNodeProbe>(&probe))
      .transpose()
      .map_err(|why| {
        Refusal::new(
          StatusCode::INTERNAL_SERVER_ERROR,
          format!("a kept node service's probe does not read: {why}"),
        )
        .coded("database")
      })?;

  Ok(NodeService {
    key: row.try_get("", "key")?,
    label: row.try_get("", "label")?,
    node_probe,
  })
}

/// Every node service declared, by key.
pub async fn list<C: ConnectionTrait>(db: &C) -> Result<Vec<NodeService>, Refusal> {
  all(
    db,
    r#"SELECT "key", "label", "node_probe"::text AS "node_probe" FROM "node_services" ORDER BY "key""#,
    vec![],
  )
  .await?
  .iter()
  .map(service_of)
  .collect()
}

/// A node service declared, or declared again with what this declaration says.
pub async fn declare<C: ConnectionTrait>(
  db: &C,
  key: &str,
  declared: NodeService,
) -> Result<NodeService, Refusal> {
  let declared = judged(key, declared)?;
  let probe = declared
    .node_probe
    .as_ref()
    .map(serde_json::to_string)
    .transpose()
    .map_err(|why| Refusal::bad(format!("the probe does not write: {why}")))?;

  run(
    db,
    r#"INSERT INTO "node_services" ("key", "label", "node_probe", "declared_at") VALUES ($1, $2, $3::jsonb, $4)
       ON CONFLICT ("key") DO UPDATE SET "label" = $2, "node_probe" = $3::jsonb, "declared_at" = $4"#,
    vec![declared.key.clone().into(), declared.label.clone().into(), probe.into(), now_ms().into()],
  )
  .await?;

  Ok(declared)
}

async fn list_route(State(service): State<Service>) -> Answer<NodeServices> {
  Ok(Json(NodeServices {
    items: list(&service.db).await?,
  }))
}

async fn declare_route(
  State(service): State<Service>,
  Path(key): Path<String>,
  Body(declared): Body<NodeService>,
) -> Answer<NodeService> {
  Ok(Json(declare(&service.db, &key, declared).await?))
}

pub fn routes() -> Router<Service> {
  Router::new()
    .route("/node-services", get(list_route))
    .route("/node-services/{key}", put(declare_route))
}
