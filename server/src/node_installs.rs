//! A node added by an install code (docs/accounts.md, 「A node added by an install code」): an account asks for a
//! node install, which names a fresh machine `u<user>-<tail>` and a code; the one-line installs carry the code alone
//! and fetch the machine's script from the console by it, so the machine attaches under a name the node service
//! reads as that account's. The code closes once the hub holds its machine or after a day. The console then sets the
//! machine in agency as the account's node and marks the install settled.

use axum::Json;
use axum::Router;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode, header};
use axum::response::{IntoResponse, Response};
use axum::routing::{get, post};
use bmo_web_client::{Installs, NodeInstall, NodeInstallAsk, NodeInstallState, NodeInstallsPending};
use sea_orm::{ConnectionTrait, QueryResult};
use sha2::{Digest, Sha256};

use crate::issued::unmarked;
use crate::machines::{administrator_or_itself, fresh_name, not_left, user_exists};
use crate::nodes::{Nodes, attached_named, code_installs};
use crate::routes::{Answer, Body, user_in};
use crate::{Refusal, Service, all, now_ms, one, run};

/// How long an install code stays open.
pub const LIFETIME_MS: i64 = 24 * 3_600_000;

/// The most UTF-16 units of the name an install carries: the node service's own limit of a label (its
/// `crates/store/src/nodes.rs`, `LABEL_MOST`, counted by `checked_label`), so the name put on the node is never refused.
pub const LABEL_MOST: usize = 48;

pub fn routes() -> Router<Service> {
  Router::new()
    .route("/users/{user}/node-installs", post(make_route))
    .route("/users/{user}/node-installs/{agent}", get(state_route))
    .route("/node-installs/proof", post(proof_route))
    .route("/node-installs/{agent}/settled", post(settled_route))
    .route("/node-install-scripts/{code}/{script}", get(script_route))
}

fn hub(service: &Service) -> Result<&Nodes, Refusal> {
  service.nodes.as_deref().ok_or_else(|| {
    Refusal::new(StatusCode::SERVICE_UNAVAILABLE, "no jake hub is set, so no node can be installed")
      .coded("no-hub")
  })
}

fn hashed(code: &str) -> String {
  Sha256::digest(code.as_bytes()).iter().map(|byte| format!("{byte:02x}")).collect()
}

/// The console's public address an install line fetches its script under: an http or https address with nothing
/// a shell or PowerShell line would read as more than the address.
fn console_address(console: &str) -> Result<String, Refusal> {
  let console = console.trim().trim_end_matches('/');
  let parsed = reqwest::Url::parse(console).ok();
  let plain = console
    .chars()
    .all(|c| c.is_ascii_graphic() && !matches!(c, '\'' | '"' | '`' | '$' | '\\'));

  match parsed {
    Some(url) if plain && matches!(url.scheme(), "http" | "https") => Ok(console.to_owned()),
    _ => Err(Refusal::bad(format!("`{console}` is no console address an install line can carry"))),
  }
}

/// The name an install carries as kept: trimmed, an empty one none, refused where it is not one line of at most
/// `LABEL_MOST` characters.
fn label_of(label: Option<&str>) -> Result<Option<String>, Refusal> {
  let label = label.map(str::trim).unwrap_or_default();

  if label.is_empty() {
    return Ok(None);
  }
  if label.contains(['\n', '\r']) || label.encode_utf16().count() > LABEL_MOST {
    return Err(Refusal::bad(format!(
      "the name of a node is not one line of 1 to {LABEL_MOST} UTF-16 units"
    )));
  }

  Ok(Some(label.to_owned()))
}

fn state_of(row: &QueryResult) -> Result<NodeInstallState, Refusal> {
  Ok(NodeInstallState {
    user: row.try_get::<i64>("", "user_id")?.to_string(),
    agent: row.try_get("", "agent")?,
    label: row.try_get("", "label")?,
    closes_at: row.try_get("", "closes_at")?,
    attached_at: row.try_get("", "attached_at")?,
    settled_at: row.try_get("", "settled_at")?,
  })
}

/// A node install made for an account: a fresh machine name and an open code, with the installs that carry it.
pub async fn make<C: ConnectionTrait>(
  db: &C,
  user: i32,
  console: &str,
  label: Option<&str>,
) -> Result<NodeInstall, Refusal> {
  let console = console_address(console)?;
  let label = label_of(label)?;

  user_exists(db, user).await?;
  not_left(db, user).await?;

  // Bare of the mark, since a chat that hides a secret's shape would break the line it stands in; kept as its
  // hash alone.
  let code = unmarked();
  let agent = fresh_name(user);
  let made_at = now_ms();
  let closes_at = made_at + LIFETIME_MS;

  run(
    db,
    r#"INSERT INTO "node_installs" ("agent", "code_hash", "user_id", "made_at", "closes_at", "label")
       VALUES ($1, $2, $3::bigint, $4, $5, $6)"#,
    vec![
      agent.clone().into(),
      hashed(&code).into(),
      user.into(),
      made_at.into(),
      closes_at.into(),
      label.into(),
    ],
  )
  .await?;

  let (linux, windows) = code_installs(&console, &code);

  Ok(NodeInstall {
    code,
    agent,
    closes_at,
    install: Installs { linux, windows },
  })
}

/// The machine name an open code installs; refused `not-found` for a code no install holds, and `install-closed`
/// where it closed, its machine attached or its day past.
pub async fn open_agent<C: ConnectionTrait>(db: &C, code: &str) -> Result<String, Refusal> {
  let row = one(
    db,
    r#"SELECT "agent", "closes_at", "attached_at" FROM "node_installs" WHERE "code_hash" = $1"#,
    vec![hashed(code.trim()).into()],
  )
  .await?
  .ok_or_else(|| Refusal::absent("no node install has this code"))?;
  let closes_at: i64 = row.try_get("", "closes_at")?;
  let attached_at: Option<i64> = row.try_get("", "attached_at")?;

  if attached_at.is_some() || closes_at <= now_ms() {
    return Err(
      Refusal::new(
        StatusCode::GONE,
        "this install code is closed: its machine attached, or its day passed",
      )
      .coded("install-closed"),
    );
  }

  Ok(row.try_get("", "agent")?)
}

/// Every open install whose machine the hub holds now marked attached, closing its code; then the installs still
/// waiting on something, oldest first.
pub async fn prove<C: ConnectionTrait>(db: &C, nodes: &Nodes) -> Result<NodeInstallsPending, Refusal> {
  let now = now_ms();
  let open = all(
    db,
    r#"SELECT "agent" FROM "node_installs" WHERE "attached_at" IS NULL AND "closes_at" > $1"#,
    vec![now.into()],
  )
  .await?;

  if !open.is_empty() {
    let attached = nodes.hub.attached().await?;

    for row in &open {
      let agent: String = row.try_get("", "agent")?;

      if attached_named(&attached, &agent).is_some() {
        run(
          db,
          r#"UPDATE "node_installs" SET "attached_at" = $1 WHERE "agent" = $2 AND "attached_at" IS NULL"#,
          vec![now.into(), agent.into()],
        )
        .await?;
      }
    }
  }

  let rows = all(
    db,
    r#"SELECT "agent", "user_id", "label", "closes_at", "attached_at", "settled_at" FROM "node_installs"
       WHERE "settled_at" IS NULL AND ("attached_at" IS NOT NULL OR "closes_at" > $1) ORDER BY "made_at""#,
    vec![now.into()],
  )
  .await?;

  Ok(NodeInstallsPending {
    items: rows.iter().map(state_of).collect::<Result<_, _>>()?,
  })
}

/// One install of an account as it stands; refused `not-found` where the account made none of that name.
pub async fn state<C: ConnectionTrait>(
  db: &C,
  user: i32,
  agent: &str,
) -> Result<NodeInstallState, Refusal> {
  let row = one(
    db,
    r#"SELECT "agent", "user_id", "label", "closes_at", "attached_at", "settled_at" FROM "node_installs"
       WHERE "agent" = $1 AND "user_id" = $2::bigint"#,
    vec![agent.into(), user.into()],
  )
  .await?
  .ok_or_else(|| Refusal::absent(format!("user {user} made no node install {agent}")))?;

  state_of(&row)
}

/// An attached install marked settled, its machine set as the account's node; refused `not-found` where no
/// attached install has the name.
pub async fn settle<C: ConnectionTrait>(db: &C, agent: &str) -> Result<(), Refusal> {
  let changed = run(
    db,
    r#"UPDATE "node_installs" SET "settled_at" = COALESCE("settled_at", $1)
       WHERE "agent" = $2 AND "attached_at" IS NOT NULL"#,
    vec![now_ms().into(), agent.into()],
  )
  .await?;

  if changed == 0 {
    return Err(Refusal::absent(format!("no attached node install is named {agent}")));
  }

  Ok(())
}

async fn make_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path(user): Path<String>,
  Body(ask): Body<NodeInstallAsk>,
) -> Result<(StatusCode, Json<NodeInstall>), Refusal> {
  let user = user_in(&user)?;

  administrator_or_itself(&service.db, &headers, user).await.map_err(|_| {
    Refusal::forbidden("a node install is asked by the account itself or the administrator")
  })?;
  hub(&service)?;

  Ok((
    StatusCode::CREATED,
    Json(make(&service.db, user, &ask.console, ask.label.as_deref()).await?),
  ))
}

async fn state_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path((user, agent)): Path<(String, String)>,
) -> Answer<NodeInstallState> {
  let user = user_in(&user)?;

  administrator_or_itself(&service.db, &headers, user)
    .await
    .map_err(|_| Refusal::forbidden("a node install is read by the account itself or the administrator"))?;

  Ok(Json(state(&service.db, user, &agent).await?))
}

async fn proof_route(State(service): State<Service>) -> Answer<NodeInstallsPending> {
  let nodes = hub(&service)?;

  Ok(Json(prove(&service.db, nodes).await?))
}

async fn settled_route(
  State(service): State<Service>,
  Path(agent): Path<String>,
) -> Result<StatusCode, Refusal> {
  settle(&service.db, &agent).await?;

  Ok(StatusCode::NO_CONTENT)
}

/// The script an install line fetches, `install.sh` or `install.ps1`, as plain text; it carries the machine's
/// credential, so nothing keeps it.
async fn script_route(
  State(service): State<Service>,
  Path((code, script)): Path<(String, String)>,
) -> Result<Response, Refusal> {
  let nodes = hub(&service)?;
  let agent = open_agent(&service.db, &code).await?;
  let text = match script.as_str() {
    "install.sh" => nodes.linux_script(&agent),
    "install.ps1" => nodes.windows_script(&agent),
    other => return Err(Refusal::absent(format!("a node install has no script {other}"))),
  };

  Ok(
    (
      [(header::CONTENT_TYPE, "text/plain; charset=utf-8"), (header::CACHE_CONTROL, "no-store")],
      text,
    )
      .into_response(),
  )
}
