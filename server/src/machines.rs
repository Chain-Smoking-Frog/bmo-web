//! An account's machine bound again or taken away (docs/accounts.md, 「Invitations and a person's machine」;
//! docs/boundary.md, 「Invitations」): the binding an invitation made moved to another machine by the administrator,
//! with that machine's credential and installs, proven once the hub holds it, declared co-owned where it stands, or
//! removed by the administrator or by the account itself; the account designated onto further machines beside its
//! binding, or taken off them; one of its machines marked its default node; and a machine name no account stands on
//! revoked at the hub.

use axum::Json;
use axum::Router;
use axum::extract::{Path, State};
use axum::http::{HeaderMap, StatusCode};
use axum::routing::{post, put};
use bmo_web_client::{
  Installs, MachineRevoked, NodeBinding, NodeCoOwning, OWNER_KEY, OWNER_ROLE, Rebound, UserNode,
};
use rand::RngCore;
use sea_orm::{ConnectionTrait, TransactionTrait};

use crate::invites::node_of;
use crate::nodes::{Nodes, agent_of, attached_named};
use crate::routes::{Answer, Body, user_in};
use crate::units::administrator;
use crate::{Refusal, Service, now_ms, one, run};

/// The longest machine name the service binds an account to.
const LONGEST_NAME: usize = 63;

pub fn routes() -> Router<Service> {
  Router::new()
    .route("/users/{user}/node", put(rebind_route).delete(unbind_route))
    .route("/users/{user}/node/proof", post(proof_route))
    .route("/users/{user}/node/co-owned", put(co_own_route))
    .route("/users/{user}/nodes/{agent}", put(designate_route).delete(undesignate_route))
    .route(
      "/users/{user}/nodes/{agent}/default",
      put(mark_default_route).delete(unmark_default_route),
    )
    .route("/machines/{agent}/revoke", post(revoke_route))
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
fn fresh_name(user: i32) -> String {
  let mut bytes = [0u8; 4];

  rand::rng().fill_bytes(&mut bytes);
  let tail: String = bytes.iter().map(|byte| format!("{byte:02x}")).collect();

  format!("{}-{tail}", agent_of(user))
}

async fn user_exists<C: ConnectionTrait>(db: &C, user: i32) -> Result<(), Refusal> {
  one(db, r#"SELECT "id" FROM "users" WHERE "id" = $1::bigint"#, vec![user.into()])
    .await?
    .map(|_| ())
    .ok_or_else(|| Refusal::absent(format!("no user {user}")))
}

/// The account marked left, refused `left`: an account that has left stands on no machine again.
async fn not_left<C: ConnectionTrait>(db: &C, user: i32) -> Result<(), Refusal> {
  if node_of(db, None, user).await?.left {
    return Err(
      Refusal::new(StatusCode::CONFLICT, "the account has left, so it is bound to no machine again")
        .coded("left"),
    );
  }

  Ok(())
}

/// An account bound to another machine: the one named, or a fresh name where none is. The binding is proven at
/// once where the hub already holds the machine, and otherwise waits for it; a designation onto the machine becomes
/// the binding, and a binding made where the account marks no default node becomes its default. Its writes go
/// together only inside a transaction the caller holds.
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

  // Another account's binding to the machine stands beside this one only where both declared it co-owned.
  if one(
    db,
    r#"SELECT 1 AS "one" FROM "user_nodes" WHERE "agent" = $1 AND "user_id" <> $2::bigint
       AND NOT ("co_owned" AND $3)"#,
    vec![agent.clone().into(), user.into(), binding.co_owned.into()],
  )
  .await?
  .is_some()
  {
    return Err(
      Refusal::new(
        StatusCode::CONFLICT,
        format!("another account is bound to the machine {agent}, and not both bindings are co-owned"),
      )
      .coded("node-taken"),
    );
  }

  let attached = attached_named(&nodes.hub.attached().await?, &agent).is_some();
  let proven_at = attached.then(now_ms);

  // The binding it held moves: the machine it was bound to is no longer the account's. Bound again to a machine
  // it stands on, the account keeps the moment it was first connected to it.
  run(
    db,
    r#"DELETE FROM "user_nodes" WHERE "user_id" = $1::bigint AND "bound" AND "agent" <> $2"#,
    vec![user.into(), agent.clone().into()],
  )
  .await?;
  run(
    db,
    r#"INSERT INTO "user_nodes" ("user_id", "agent", "bound", "co_owned", "proven_at", "bound_at", "is_default")
       VALUES ($1::bigint, $2, true, $3, $4, $5,
         NOT EXISTS (SELECT 1 FROM "user_nodes" WHERE "user_id" = $1::bigint AND "is_default"))
       ON CONFLICT ("user_id", "agent") DO UPDATE SET "bound" = true, "co_owned" = EXCLUDED."co_owned",
       "proven_at" = EXCLUDED."proven_at", "is_default" = "user_nodes"."is_default" OR EXCLUDED."is_default""#,
    vec![
      user.into(),
      agent.clone().into(),
      binding.co_owned.into(),
      proven_at.into(),
      now_ms().into(),
    ],
  )
  .await?;

  let (linux, windows) = nodes.installs(&agent);

  Ok(Rebound {
    credential: nodes.credential(&agent),
    agent,
    co_owned: binding.co_owned,
    hub_url: nodes.hub_url.clone(),
    install: Installs { linux, windows },
    attached,
  })
}

/// The account's machine declared co-owned with other accounts, or no longer co-owned, where it stands: the machine
/// and its proof are kept. Refused where the account is bound to none, and a declaration taken back while another
/// account is bound to the machine is refused `node-taken`, since that account's binding stands only beside a
/// co-owned one.
pub async fn co_own<C: ConnectionTrait>(
  db: &C,
  nodes: &Nodes,
  user: i32,
  co_owning: &NodeCoOwning,
) -> Result<UserNode, Refusal> {
  let agent = node_of(db, None, user)
    .await?
    .agent
    .ok_or_else(|| Refusal::absent(format!("user {user} is bound to no machine")))?;

  if !co_owning.co_owned
    && one(
      db,
      r#"SELECT 1 AS "one" FROM "user_nodes" WHERE "agent" = $1 AND "user_id" <> $2::bigint"#,
      vec![agent.clone().into(), user.into()],
    )
    .await?
    .is_some()
  {
    return Err(
      Refusal::new(
        StatusCode::CONFLICT,
        format!("another account is bound to the machine {agent}, so it stays co-owned"),
      )
      .coded("node-taken"),
    );
  }

  run(
    db,
    r#"UPDATE "user_nodes" SET "co_owned" = $1 WHERE "user_id" = $2::bigint AND "bound""#,
    vec![co_owning.co_owned.into(), user.into()],
  )
  .await?;

  node_of(db, Some(nodes), user).await
}

/// An account bound to no machine any more, its designations standing; refused where it is bound to none.
pub async fn unbind<C: ConnectionTrait>(db: &C, user: i32) -> Result<(), Refusal> {
  let removed = one(
    db,
    r#"DELETE FROM "user_nodes" WHERE "user_id" = $1::bigint AND "bound" RETURNING "agent""#,
    vec![user.into()],
  )
  .await?;

  removed
    .map(|_| ())
    .ok_or_else(|| Refusal::absent(format!("user {user} is bound to no machine")))
}

/// The account designated onto a further machine the hub holds now, co-owned and not its default, beside its binding:
/// refused where the machine is the one it is bound to, `bound`, or another account holds it alone, `node-taken`. A
/// designation already standing is answered as it stands.
pub async fn designate<C: ConnectionTrait>(
  db: &C,
  nodes: &Nodes,
  user: i32,
  agent: &str,
) -> Result<UserNode, Refusal> {
  user_exists(db, user).await?;
  not_left(db, user).await?;

  let agent = named(agent)?;

  if node_of(db, None, user).await?.agent.as_deref() == Some(agent.as_str()) {
    return Err(
      Refusal::new(StatusCode::CONFLICT, format!("the account is bound to the machine {agent} already"))
        .coded("bound"),
    );
  }

  if attached_named(&nodes.hub.attached().await?, &agent).is_none() {
    return Err(
      Refusal::absent(format!(
        "the hub holds no machine named {agent}, so no account is designated onto it"
      ))
      .coded("no-machine"),
    );
  }

  if one(
    db,
    r#"SELECT 1 AS "one" FROM "user_nodes" WHERE "agent" = $1 AND "user_id" <> $2::bigint AND NOT "co_owned""#,
    vec![agent.clone().into(), user.into()],
  )
  .await?
  .is_some()
  {
    return Err(
      Refusal::new(
        StatusCode::CONFLICT,
        format!("another account holds the machine {agent} alone"),
      )
      .coded("node-taken"),
    );
  }

  run(
    db,
    r#"INSERT INTO "user_nodes" ("user_id", "agent", "bound", "co_owned", "bound_at")
       VALUES ($1::bigint, $2, false, true, $3) ON CONFLICT ("user_id", "agent") DO NOTHING"#,
    vec![user.into(), agent.into(), now_ms().into()],
  )
  .await?;

  node_of(db, Some(nodes), user).await
}

/// A designation of the account taken away, revoking nothing; refused where it holds none onto the machine.
pub async fn undesignate<C: ConnectionTrait>(db: &C, user: i32, agent: &str) -> Result<(), Refusal> {
  one(
    db,
    r#"DELETE FROM "user_nodes" WHERE "user_id" = $1::bigint AND "agent" = $2 AND NOT "bound"
       RETURNING "agent""#,
    vec![user.into(), agent.into()],
  )
  .await?
  .map(|_| ())
  .ok_or_else(|| Refusal::absent(format!("user {user} is designated onto no machine named {agent}")))
}

/// The account's machine named `agent`, its binding or a designation, refused `not-found` where it stands on none.
async fn stands_on<C: ConnectionTrait>(db: &C, user: i32, agent: &str) -> Result<(), Refusal> {
  one(
    db,
    r#"SELECT 1 AS "one" FROM "user_nodes" WHERE "user_id" = $1::bigint AND "agent" = $2"#,
    vec![user.into(), agent.into()],
  )
  .await?
  .map(|_| ())
  .ok_or_else(|| Refusal::absent(format!("user {user} stands on no machine named {agent}")))
}

/// One of the account's machines marked its default node, the mark on its others cleared first, since the table
/// holds one an account; its two writes go together only inside a transaction the caller holds.
pub async fn mark_default<C: ConnectionTrait>(
  db: &C,
  nodes: &Nodes,
  user: i32,
  agent: &str,
) -> Result<UserNode, Refusal> {
  stands_on(db, user, agent).await?;
  run(
    db,
    r#"UPDATE "user_nodes" SET "is_default" = false WHERE "user_id" = $1::bigint AND "is_default"
       AND "agent" <> $2"#,
    vec![user.into(), agent.into()],
  )
  .await?;
  run(
    db,
    r#"UPDATE "user_nodes" SET "is_default" = true WHERE "user_id" = $1::bigint AND "agent" = $2"#,
    vec![user.into(), agent.into()],
  )
  .await?;

  node_of(db, Some(nodes), user).await
}

/// The default mark taken off one of the account's machines, the account marking none; a machine not marked is
/// answered as it stands.
pub async fn unmark_default<C: ConnectionTrait>(
  db: &C,
  nodes: &Nodes,
  user: i32,
  agent: &str,
) -> Result<UserNode, Refusal> {
  stands_on(db, user, agent).await?;
  run(
    db,
    r#"UPDATE "user_nodes" SET "is_default" = false WHERE "user_id" = $1::bigint AND "agent" = $2"#,
    vec![user.into(), agent.into()],
  )
  .await?;

  node_of(db, Some(nodes), user).await
}

/// A machine name revoked at the hub once no account stands on it, so the machine under it is told to leave now or
/// at its next hello; refused `node-taken` while any account is still bound to the name or designated onto it.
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

  nodes.hub.revoke(&agent).await
}

/// The account's machine as the hub holds it now, the moment recorded as its proof where the hub holds it.
pub async fn prove<C: ConnectionTrait>(db: &C, nodes: &Nodes, user: i32) -> Result<UserNode, Refusal> {
  let waited = crate::invites::waits(db, user).await?;
  let mut node = node_of(db, Some(nodes), user).await?;

  if node.attached {
    let now = now_ms();

    run(
      db,
      r#"UPDATE "user_nodes" SET "proven_at" = $1 WHERE "user_id" = $2::bigint AND "bound""#,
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
/// machine or one of its designations away.
fn administrator_or_itself(headers: &HeaderMap, user: i32) -> Result<(), Refusal> {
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

/// The administrator, or the deployment's own call, which names no login at all: who may declare a machine co-owned,
/// designate an account, take a designation away and mark its default node. The console makes the deployment's call once agency, which judges
/// who may set a node record, has accepted the change in the name of the person who asked it.
fn administrator_or_deployment(headers: &HeaderMap) -> Result<(), Refusal> {
  if headers.get(OWNER_ROLE).is_none() && headers.get(OWNER_KEY).is_none() {
    return Ok(());
  }

  administrator(headers).map_err(|_| {
    Refusal::forbidden(
      "an account's machines are set by the administrator, or by the deployment's own call once agency accepted the \
       change",
    )
  })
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

async fn designate_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path((user, agent)): Path<(String, String)>,
) -> Answer<UserNode> {
  administrator_or_deployment(&headers)?;
  let nodes = hub(&service)?;

  Ok(Json(designate(&service.db, nodes, user_in(&user)?, &agent).await?))
}

async fn undesignate_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path((user, agent)): Path<(String, String)>,
) -> Result<StatusCode, Refusal> {
  let user = user_in(&user)?;

  administrator_or_deployment(&headers).or_else(|_| administrator_or_itself(&headers, user))?;
  undesignate(&service.db, user, &agent).await?;

  Ok(StatusCode::NO_CONTENT)
}

async fn co_own_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path(user): Path<String>,
  Body(co_owning): Body<NodeCoOwning>,
) -> Answer<UserNode> {
  administrator_or_deployment(&headers)?;
  let nodes = hub(&service)?;

  Ok(Json(co_own(&service.db, nodes, user_in(&user)?, &co_owning).await?))
}

async fn mark_default_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path((user, agent)): Path<(String, String)>,
) -> Answer<UserNode> {
  administrator_or_deployment(&headers)?;
  let nodes = hub(&service)?;
  let txn = service.db.begin().await?;
  let node = mark_default(&txn, nodes, user_in(&user)?, &agent).await?;

  txn.commit().await?;

  Ok(Json(node))
}

async fn unmark_default_route(
  State(service): State<Service>,
  headers: HeaderMap,
  Path((user, agent)): Path<(String, String)>,
) -> Answer<UserNode> {
  administrator_or_deployment(&headers)?;
  let nodes = hub(&service)?;

  Ok(Json(unmark_default(&service.db, nodes, user_in(&user)?, &agent).await?))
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
