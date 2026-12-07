//! The PCs an account's desktop app is paired on (docs/accounts.md, 「Desktop pairing」): each PC the app names by
//! its machine fingerprint attaches under a machine name of its own, so two PCs of one account are two nodes and
//! never take one name from each other. The account's first PC takes the machine the account is bound to, each
//! later one a fresh `u<user>-<tail>`, which the node service reads as that account's. The console then sets each
//! attached PC in agency as the account's node, shown by the PC's computer name, and marks it settled.

use axum::Json;
use axum::Router;
use axum::extract::{Path, State};
use axum::http::StatusCode;
use axum::routing::post;
use bmo_web_client::{DesktopMachineState, DesktopMachinesPending, MachineKind, NodeBinding};
use sea_orm::{ConnectionTrait, QueryResult};

use crate::invites::node_of;
use crate::machines::{fresh_name, rebind};
use crate::nodes::{Nodes, attached_named};
use crate::routes::Answer;
use crate::{Refusal, Service, all, now_ms, one, run};

/// How long a paired PC the hub never held is still waited for.
const WAITED_MS: i64 = 24 * 3_600_000;

pub fn routes() -> Router<Service> {
  Router::new()
    .route("/desktop-machines/proof", post(proof_route))
    .route("/desktop-machines/{agent}/settled", post(settled_route))
}

fn left() -> Refusal {
  Refusal::new(StatusCode::CONFLICT, "the account has left, so it is bound to no machine").coded("left")
}

/// The machine name the PC of `fingerprint` attaches under for `user`: the one it was paired under before; the
/// machine the account is bound to, bound afresh where it is bound to none, while no other PC of the account took
/// it and no installed agent holds it; else a fresh name. The PC's computer name is kept with it, the latest one
/// the app named.
pub(crate) async fn agent_for<C: ConnectionTrait>(
  db: &C,
  nodes: &Nodes,
  user: i32,
  fingerprint: &str,
  computer: Option<&str>,
) -> Result<String, Refusal> {
  let node = node_of(db, None, user).await?;

  if node.left {
    return Err(left());
  }

  if let Some(row) = one(
    db,
    r#"SELECT "agent" FROM "desktop_machines" WHERE "user_id" = $1::bigint AND "fingerprint" = $2"#,
    vec![user.into(), fingerprint.into()],
  )
  .await?
  {
    let agent: String = row.try_get("", "agent")?;

    if let Some(computer) = computer {
      run(
        db,
        r#"UPDATE "desktop_machines" SET "computer" = $1 WHERE "agent" = $2"#,
        vec![computer.into(), agent.clone().into()],
      )
      .await?;
    }

    return Ok(agent);
  }

  let agent = match node.agent {
    None => rebind(db, nodes, user, &NodeBinding::default()).await?.agent,
    Some(bound) if !taken(db, &bound).await? && !installed(nodes, &bound).await? => bound,
    Some(_) => fresh_name(user),
  };

  run(
    db,
    r#"INSERT INTO "desktop_machines" ("agent", "user_id", "fingerprint", "computer", "made_at")
       VALUES ($1, $2::bigint, $3, $4, $5)"#,
    vec![
      agent.clone().into(),
      user.into(),
      fingerprint.into(),
      computer.map(str::to_owned).into(),
      now_ms().into(),
    ],
  )
  .await?;

  Ok(agent)
}

/// Whether a PC took the machine name already.
async fn taken<C: ConnectionTrait>(db: &C, agent: &str) -> Result<bool, Refusal> {
  Ok(
    one(
      db,
      r#"SELECT 1 AS "one" FROM "desktop_machines" WHERE "agent" = $1"#,
      vec![agent.into()],
    )
    .await?
    .is_some(),
  )
}

/// Whether the hub holds an agent installed apart under the name, which a desktop app taking the name would push off.
async fn installed(nodes: &Nodes, agent: &str) -> Result<bool, Refusal> {
  Ok(
    attached_named(&nodes.hub.attached().await?, agent)
      .is_some_and(|attached| attached.kind() == MachineKind::Installed),
  )
}

/// Whether the machine name is one the account's desktop app was paired under.
pub(crate) async fn belongs<C: ConnectionTrait>(db: &C, user: i32, agent: &str) -> Result<bool, Refusal> {
  Ok(
    one(
      db,
      r#"SELECT 1 AS "one" FROM "desktop_machines" WHERE "user_id" = $1::bigint AND "agent" = $2"#,
      vec![user.into(), agent.into()],
    )
    .await?
    .is_some(),
  )
}

fn state_of(row: &QueryResult) -> Result<DesktopMachineState, Refusal> {
  Ok(DesktopMachineState {
    user: row.try_get::<i64>("", "user_id")?.to_string(),
    agent: row.try_get("", "agent")?,
    computer: row.try_get("", "computer")?,
    attached_at: row.try_get("", "attached_at")?,
  })
}

/// Every paired PC whose machine the hub holds now marked attached; then those not yet settled, oldest first: each
/// attached one, and each the hub has not held yet within a day of its pairing.
pub async fn prove<C: ConnectionTrait>(db: &C, nodes: &Nodes) -> Result<DesktopMachinesPending, Refusal> {
  let now = now_ms();
  let open = all(
    db,
    r#"SELECT "agent" FROM "desktop_machines" WHERE "attached_at" IS NULL AND "settled_at" IS NULL"#,
    vec![],
  )
  .await?;

  if !open.is_empty() {
    let attached = nodes.hub.attached().await?;

    for row in &open {
      let agent: String = row.try_get("", "agent")?;

      if attached_named(&attached, &agent).is_some() {
        run(
          db,
          r#"UPDATE "desktop_machines" SET "attached_at" = $1 WHERE "agent" = $2 AND "attached_at" IS NULL"#,
          vec![now.into(), agent.into()],
        )
        .await?;
      }
    }
  }

  let rows = all(
    db,
    r#"SELECT "agent", "user_id", "computer", "attached_at" FROM "desktop_machines"
       WHERE "settled_at" IS NULL AND ("attached_at" IS NOT NULL OR "made_at" > $1)
       ORDER BY "made_at", "agent""#,
    vec![(now - WAITED_MS).into()],
  )
  .await?;

  Ok(DesktopMachinesPending {
    items: rows.iter().map(state_of).collect::<Result<_, _>>()?,
  })
}

/// An attached PC marked settled, set as its account's node; refused `not-found` where no attached PC has the name.
pub async fn settle<C: ConnectionTrait>(db: &C, agent: &str) -> Result<(), Refusal> {
  let changed = run(
    db,
    r#"UPDATE "desktop_machines" SET "settled_at" = COALESCE("settled_at", $1)
       WHERE "agent" = $2 AND "attached_at" IS NOT NULL"#,
    vec![now_ms().into(), agent.into()],
  )
  .await?;

  if changed == 0 {
    return Err(Refusal::absent(format!("no attached desktop machine is named {agent}")));
  }

  Ok(())
}

fn hub(service: &Service) -> Result<&Nodes, Refusal> {
  service.nodes.as_deref().ok_or_else(|| {
    Refusal::new(StatusCode::SERVICE_UNAVAILABLE, "no jake hub is set, so no machine can be proven")
      .coded("no-hub")
  })
}

async fn proof_route(State(service): State<Service>) -> Answer<DesktopMachinesPending> {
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
