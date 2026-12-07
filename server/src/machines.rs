//! An account's machine bound again or taken away (docs/accounts.md, 「Invitations and a person's machine」;
//! docs/boundary.md, 「Invitations」): the binding an invitation made moved to another machine by the administrator,
//! with that machine's credential and installs, proven once the hub holds it, or removed by the administrator or by
//! the account itself; a machine name no account is bound to revoked at the hub; and the rows kept from before
//! agency's records alone held which nodes an account stands on, read and marked folded as the console folds them.

use axum::Json;
use axum::Router;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{get, post, put};
use bmo_web_client::{
  Installs, MachineRevoked, NodeBinding, NodeFold, NodeFolded, NodeFolds, OWNER_KEY, Rebound, UserNode,
};
use rand::RngCore;
use sea_orm::{ConnectionTrait, TransactionTrait};

use crate::invites::node_of;
use crate::nodes::{Nodes, agent_of, attached_named};
use crate::routes::{Answer, Body, user_in};
use crate::units::administrator;
use crate::{Refusal, Service, all, now_ms, one, run};

/// The longest machine name the service binds an account to.
const LONGEST_NAME: usize = 63;

pub fn routes() -> Router<Service> {
  Router::new()
    .route("/users/{user}/node", put(rebind_route).delete(unbind_route))
    .route("/users/{user}/node/proof", post(proof_route))
    .route("/machines/{agent}/revoke", post(revoke_route))
    .route("/node-folds", get(folds_route))
    .route("/node-folds/{id}", post(folded_route))
}

/// A machine name an administrator named: letters, digits, `-` and `_`, as an install line carries it unquoted.
pub(crate) fn named(agent: &str) -> Result<String, Refusal> {
  let agent = agent.trim();
  let fits = !agent.is_empty()
    && agent.len() <= LONGEST_NAME
    && agent.chars().all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_');

  if fits {
    Ok(agent.to_owned())
  } else {
    Err(Refusal::bad(format!(
      "a machine's name is 1 to {LONGEST_NAME} letters, digits, `-` and `_`, and `{agent}` is not"
    )))
  }
}

/// A machine name no earlier binding of the account used: its first name with a random tail, so a credential
/// handed out for a machine the account was bound to before proves nothing now.
pub(crate) fn fresh_name(user: i32) -> String {
  let mut bytes = [0u8; 4];

  rand::rng().fill_bytes(&mut bytes);
  let tail: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();

  format!("{}-{tail}", agent_of(user))
}

pub(crate) async fn user_exists<C: ConnectionTrait>(db: &C, user: i32) -> Result<(), Refusal> {
  one(db, r#"SELECT "id" FROM "users" WHERE "id" = $1::bigint"#, vec![user.into()])
    .await?
    .map(|_| ())
    .ok_or_else(|| Refusal::absent(format!("no user {user}")))
}

/// The account marked left, refused `left`: an account that has left stands on no machine again.
pub(crate) async fn not_left<C: ConnectionTrait>(db: &C, user: i32) -> Result<(), Refusal> {
  if node_of(db, None, user).await?.left {
    return Err(
      Refusal::new(StatusCode::CONFLICT, "the account has left, so it is bound to no machine again")
        .coded("left"),
    );
  }

  Ok(())
}

/// An account bound to another machine: the one named, or a fresh name where none is. The binding is proven at
/// once where the hub already holds the machine, and otherwise waits for it. Whether another account stands on the
/// machine too is agency's to judge as the console sets the account's record there. Its writes go together only
/// inside a transaction the caller holds.
pub async fn rebind<C: ConnectionTrait>(
  db: &C,
  nodes: &Nodes,
  user: i32,
  binding: &NodeBinding,
) -> Result<Rebound, Refusal> {
  user_exists(db, user).await?;
  not_left(db, user).await?;

  let agent = match &binding.agent {
    Some(agent) => named(agent)?,
    None => fresh_name(user),
  };

  let attached = attached_named(&nodes.hub.attached().await?, &agent).is_some();
  let proven_at = attached.then(now_ms);

  // The binding it held moves: the machine it was bound to is no longer the account's. Bound again to the machine
  // it is bound to, the account keeps the moment it was first connected to it.
  run(
    db,
    r#"INSERT INTO "user_nodes" ("user_id", "agent", "proven_at", "bound_at") VALUES ($1::bigint, $2, $3, $4)
       ON CONFLICT ("user_id") DO UPDATE SET "agent" = EXCLUDED."agent", "proven_at" = EXCLUDED."proven_at",
       "bound_at" = CASE WHEN "user_nodes"."agent" = EXCLUDED."agent" THEN "user_nodes"."bound_at"
         ELSE EXCLUDED."bound_at" END"#,
    vec![user.into(), agent.clone().into(), proven_at.into(), now_ms().into()],
  )
  .await?;

  let (linux, windows) = nodes.installs(&agent);

  Ok(Rebound {
    credential: nodes.credential(&agent),
    agent,
    hub_url: nodes.hub_url.clone(),
    install: Installs { linux, windows },
    attached,
  })
}

/// An account bound to no machine any more; refused where it is bound to none.
pub async fn unbind<C: ConnectionTrait>(db: &C, user: i32) -> Result<(), Refusal> {
  let removed = one(
    db,
    r#"DELETE FROM "user_nodes" WHERE "user_id" = $1::bigint RETURNING "agent""#,
    vec![user.into()],
  )
  .await?;

  removed
    .map(|_| ())
    .ok_or_else(|| Refusal::absent(format!("user {user} is bound to no machine")))
}

/// A machine name revoked at the hub once no account is bound to it, so the machine under it is told to leave now or
/// at its next hello, and a desktop app's PC paired under it is given a fresh name at its next pairing, since a revoked
/// name never comes back; refused `node-taken` while any account is still bound to the name.
pub async fn revoke<C: ConnectionTrait>(
  db: &C,
  nodes: &Nodes,
  agent: &str,
) -> Result<MachineRevoked, Refusal> {
  let agent = named(agent)?;

  if one(
    db,
    r#"SELECT 1 AS "one" FROM "user_nodes" WHERE "agent" = $1"#,
    vec![agent.clone().into()],
  )
  .await?
  .is_some()
  {
    return Err(
      Refusal::new(StatusCode::CONFLICT, format!("an account is still bound to the machine {agent}"))
        .coded("node-taken"),
    );
  }

  let revoked = nodes.hub.revoke(&agent).await?;

  run(db, r#"DELETE FROM "desktop_machines" WHERE "agent" = $1"#, vec![agent.into()]).await?;

  Ok(revoked)
}

/// The account's machine as the hub holds it now, the moment recorded as its proof where the hub holds it.
pub async fn prove<C: ConnectionTrait>(db: &C, nodes: &Nodes, user: i32) -> Result<UserNode, Refusal> {
  let waited = crate::invites::waits(db, user).await?;
  let mut node = node_of(db, Some(nodes), user).await?;

  if node.attached {
    let now = now_ms();

    run(
      db,
      r#"UPDATE "user_nodes" SET "proven_at" = $1 WHERE "user_id" = $2::bigint"#,
      vec![now.into(), user.into()],
    )
    .await?;
    node.proven_at = Some(now);

    // An account an invitation made that waited for its machine is enabled with it, as the invitation's own proof
    // enables it; one the administrator disabled once its machine was proven stays as it is.
    if waited {
      run(
        db,
        r#"UPDATE "users" SET "is_enabled" = true, "updated_at" = now() WHERE "id" = $1::bigint"#,
        vec![user.into()],
      )
      .await?;
    }

    node.active = waited
      || one(db, r#"SELECT "is_enabled" FROM "users" WHERE "id" = $1::bigint"#, vec![user.into()])
        .await?
        .map(|row| row.try_get::<bool>("", "is_enabled"))
        .transpose()?
        .unwrap_or(false);
  }

  Ok(node)
}

/// The administrator, or the account itself as the console names it in `Owner-Key`: who may take an account's
/// machine away.
pub(crate) fn administrator_or_itself(headers: &HeaderMap, user: i32) -> Result<(), Refusal> {
  let itself = headers
    .get(OWNER_KEY)
    .and_then(|key| key.to_str().ok())
    .and_then(|key| key.parse::<i32>().ok())
    == Some(user);

  if itself {
    Ok(())
  } else {
    administrator(headers).map_err(|_| {
      Refusal::forbidden("an account's machine is taken away by the administrator or by the account itself")
    })
  }
}

fn hub(service: &Service) -> Result<&Nodes, Refusal> {
  service.nodes.as_deref().ok_or_else(|| {
    Refusal::new(StatusCode::SERVICE_UNAVAILABLE, "no jake hub is set, so no machine can be bound")
      .coded("no-hub")
  })
}

async fn rebind_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path(user): Path<String>,
  Body(binding): Body<NodeBinding>,
) -> Answer<Rebound> {
  administrator(&headers)?;
  let nodes = hub(&service)?;
  let txn = service.db.begin().await?;
  let rebound = rebind(&txn, nodes, user_in(&user)?, &binding).await?;

  txn.commit().await?;

  Ok(Json(rebound))
}

async fn unbind_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path(user): Path<String>,
) -> Result<StatusCode, Refusal> {
  let user = user_in(&user)?;

  administrator_or_itself(&headers, user)?;
  unbind(&service.db, user).await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn proof_route(State(service): State<Service>, Path(user): Path<String>) -> Answer<UserNode> {
  let nodes = hub(&service)?;

  Ok(Json(prove(&service.db, nodes, user_in(&user)?).await?))
}

async fn revoke_route(State(service): State<Service>, Path(agent): Path<String>) -> Answer<MachineRevoked> {
  let nodes = hub(&service)?;

  Ok(Json(revoke(&service.db, nodes, &agent).await?))
}

/// The kept rows not folded yet, oldest first (docs/accounts.md, 「Invitations and a person's machine」).
pub async fn folds<C: ConnectionTrait>(db: &C) -> Result<NodeFolds, Refusal> {
  let rows = all(
    db,
    r#"SELECT "id", "user_id", "agent", "bound", "co_owned", "is_default", "bound_at" FROM "user_nodes_retired"
       WHERE "folded_at" IS NULL ORDER BY "id""#,
    vec![],
  )
  .await?;
  let items = rows
    .iter()
    .map(|row| {
      Ok(NodeFold {
        id: row.try_get("", "id")?,
        user: row.try_get::<i64>("", "user_id")?.to_string(),
        agent: row.try_get("", "agent")?,
        bound: row.try_get("", "bound")?,
        co_owned: row.try_get("", "co_owned")?,
        default: row.try_get("", "is_default")?,
        bound_at: row.try_get("", "bound_at")?,
      })
    })
    .collect::<Result<Vec<_>, Refusal>>()?;

  Ok(NodeFolds { items })
}

/// A kept row marked folded with what came of it, the row itself kept; refused `not-found` where no unfolded row has
/// the id.
pub async fn fold<C: ConnectionTrait>(db: &C, id: i64, folded: &NodeFolded) -> Result<(), Refusal> {
  let outcome = folded.outcome.trim();

  if outcome.is_empty() {
    return Err(Refusal::bad("a fold names what came of it"));
  }

  one(
    db,
    r#"UPDATE "user_nodes_retired" SET "folded_at" = $1, "outcome" = $2 WHERE "id" = $3 AND "folded_at" IS NULL
       RETURNING "id""#,
    vec![now_ms().into(), outcome.into(), id.into()],
  )
  .await?
  .map(|_| ())
  .ok_or_else(|| Refusal::absent(format!("no kept row {id} waits to be folded")))
}

async fn folds_route(State(service): State<Service>) -> Answer<NodeFolds> {
  Ok(Json(folds(&service.db).await?))
}

async fn folded_route(
  State(service): State<Service>,
  Path(id): Path<String>,
  Body(folded): Body<NodeFolded>,
) -> Result<StatusCode, Refusal> {
  let id = id.parse::<i64>().map_err(|_| Refusal::bad(format!("`{id}` is no kept row's id")))?;

  fold(&service.db, id, &folded).await?;

  Ok(StatusCode::NO_CONTENT)
}
