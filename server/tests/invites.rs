//! Invitations and a person's machine (docs/accounts.md, 「Invitations and a person's machine」): who invites into
//! which unit, read with its parent and its company, an invitation into a unit at any depth or into the company itself
//! accepted into that unit with its role, an invitation the table already holds taken as it was made, an invitation
//! that is closed opens nothing, acceptance makes a disabled account bound to its machine
//! with a credential made for that name, the account is enabled once the hub holds the machine, and the
//! administrator binds an account to another machine or takes its machine away.

use std::sync::{Arc, Mutex};

use crate::support::{OWNER, Scratch, console_hash, ready};
use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bmo_web_client::MachineRevoked;
use bmo_web_server::Refusal;
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::nodes::{AttachedAgent, NodeHub, Nodes};
use bmo_web_server::routes::in_force;
use bmo_web_server::users::{ORGANIZATION, set_sign_in};
use bmo_web_server::{one, run};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

const TOKEN: &str = "the server's token";

// The versions an installed agent and the desktop app's built-in agent announce in their hello.
const INSTALLED: &str = "0.2.1+gabc1234";
const DESKTOP: &str = "desktop-0.2.1";

/// The agents attached, and the names revoked, in the order they were.
#[derive(Default)]
struct StandInHub(Mutex<Vec<AttachedAgent>>, Mutex<Vec<String>>);

impl StandInHub {
  fn attach(&self, name: &str, version: &str) {
    self.0.lock().unwrap().push(AttachedAgent {
      name: name.to_owned(),
      version: version.to_owned(),
    });
  }
}

#[async_trait::async_trait]
impl NodeHub for StandInHub {
  async fn attached(&self) -> Result<Vec<AttachedAgent>, Refusal> {
    Ok(self.0.lock().unwrap().clone())
  }

  async fn revoke(&self, agent: &str) -> Result<MachineRevoked, Refusal> {
    let mut attached = self.0.lock().unwrap();
    let left = attached.iter().any(|one| one.name == agent);

    attached.retain(|one| one.name != agent);
    self.1.lock().unwrap().push(agent.to_owned());

    Ok(MachineRevoked {
      agent: agent.to_owned(),
      left,
    })
  }
}

struct Stood {
  app: Router,
  hub: Arc<StandInHub>,
  scratch: Scratch,
  company: i32,
  team: i32,
  head: i32,
  member: i32,
}

async fn stood() -> Stood {
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  run_move(
    scratch.db(),
    MoveAsk {
      owner_senders: vec![OWNER],
    },
  )
  .await
  .unwrap();
  let made = |name: &'static str, parent: Option<i32>| {
    let db = scratch.db().clone();
    async move {
      one(
        &db,
        r#"INSERT INTO "organizations" ("name", "parent_id") VALUES ($1, $2) RETURNING "id""#,
        vec![name.into(), parent.into()],
      )
      .await
      .unwrap()
      .unwrap()
      .try_get::<i32>("", "id")
      .unwrap()
    }
  };
  let company = made("company-a", None).await;
  let team = made("team-a", Some(company)).await;
  let head = set_sign_in(scratch.db(), "head-a", "the password", false).await.unwrap().user;
  let member = set_sign_in(scratch.db(), "member-a", "the password", false).await.unwrap().user;

  for user in [head, member] {
    scratch
      .run(
        r#"UPDATE "users" SET "organization_id" = $1 WHERE "id" = $2"#,
        vec![team.into(), user.into()],
      )
      .await;
  }
  scratch
    .run(
      r#"INSERT INTO "relation_tuples" ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
         VALUES ('organization', $1, 'manager', 'user', $2, '')"#,
      vec![team.to_string().into(), head.to_string().into()],
    )
    .await;
  let hub = Arc::new(StandInHub::default());
  let nodes = Nodes {
    hub: hub.clone(),
    hub_url: "wss://hub.invalid".into(),
    install_base: "https://install.invalid/jake".into(),
    agent_key: "agent-key".into(),
    stream_ports: vec![22, 47201, 47202],
  };
  let app = in_force(scratch.service.clone().with_nodes(nodes), TOKEN.into()).await.unwrap();

  Stood {
    app,
    hub,
    scratch,
    company,
    team,
    head,
    member,
  }
}

async fn asked(
  app: &Router,
  method: Method,
  path: &str,
  body: Option<Value>,
  login: Option<(i32, &str)>,
) -> (StatusCode, Value) {
  let mut request = Request::builder()
    .method(method)
    .uri(path)
    .header("x-real-ip", "127.0.0.1")
    .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
    .header(header::CONTENT_TYPE, "application/json");

  if let Some((user, role)) = login {
    request = request.header("owner-key", user.to_string()).header("owner-role", role);
  }

  let body = body.map(|body| Body::from(body.to_string())).unwrap_or_else(Body::empty);
  let answer = app.clone().oneshot(request.body(body).unwrap()).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();

  (
    status,
    if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() },
  )
}

#[tokio::test]
async fn a_head_invites_a_member_into_their_unit_and_no_one_else_does() {
  ready();
  let stood = stood().await;
  let body = json!({ "unit": stood.team, "head": false, "hours": 2 });
  let (status, invite) =
    asked(&stood.app, Method::POST, "/invites", Some(body.clone()), Some((stood.head, "member"))).await;

  assert_eq!(status, StatusCode::CREATED, "{invite}");
  assert_eq!(invite["unit"]["id"], stood.team);
  assert_eq!(invite["company"]["name"], "company-a");

  // A member heads nothing; a head invites no head.
  let (status, said) =
    asked(&stood.app, Method::POST, "/invites", Some(body), Some((stood.member, "member"))).await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
  let (status, said) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team, "head": true })),
    Some((stood.head, "member")),
  )
  .await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");

  // The head lists it, and reads their unit, with its parent, its picture and its company, as all they may
  // invite into.
  stood
    .scratch
    .run(
      r#"INSERT INTO "unit_pictures" ("unit_id", "picture", "picture_type", "set_at") VALUES ($1, $2, 'image/png', 1700)"#,
      vec![stood.team.into(), b"\x89PNG".to_vec().into()],
    )
    .await;
  let (_, listed) = asked(&stood.app, Method::GET, "/invites", None, Some((stood.head, "member"))).await;
  assert_eq!(listed["invites"].as_array().unwrap().len(), 1, "{listed}");
  let (_, units) =
    asked(&stood.app, Method::GET, "/invites/units", None, Some((stood.head, "member"))).await;
  assert_eq!(
    units["units"],
    json!([{ "id": stood.team, "name": "team-a", "parent": stood.company,
             "picture": format!("/units/{}/picture?v=1700", stood.team),
             "company": { "id": stood.company, "name": "company-a" } }]),
  );
}

/// An invitation accepted, answering the account it made.
async fn accepted_as(stood: &Stood, token: &str, name: &str) -> i32 {
  let (status, accepted) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": name, "password": "fixture-password" })),
    None,
  )
  .await;
  assert_eq!(status, StatusCode::CREATED, "{accepted}");

  accepted["user"].as_str().unwrap().parse().unwrap()
}

/// The unit an account stands in.
async fn unit_of(stood: &Stood, user: i32) -> i32 {
  one(
    stood.scratch.db(),
    r#"SELECT "organization_id" FROM "users" WHERE "id" = $1"#,
    vec![user.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get("", "organization_id")
  .unwrap()
}

/// Whether a user heads a unit, through a grant on it or above it.
async fn heads(stood: &Stood, user: i32, unit: i32) -> bool {
  let (_, check) = asked(
    &stood.app,
    Method::POST,
    "/checks/unit",
    Some(json!({ "unit": unit, "user": user.to_string() })),
    None,
  )
  .await;

  check["allowed"].as_bool().unwrap()
}

#[tokio::test]
async fn an_invitation_into_a_nested_unit_or_the_company_takes_the_person_in_there_with_its_role() {
  ready();
  let stood = stood().await;
  let made = |name: &'static str, parent: i32| {
    let db = stood.scratch.db().clone();
    async move {
      one(
        &db,
        r#"INSERT INTO "organizations" ("name", "parent_id") VALUES ($1, $2) RETURNING "id""#,
        vec![name.into(), parent.into()],
      )
      .await
      .unwrap()
      .unwrap()
      .try_get::<i32>("", "id")
      .unwrap()
    }
  };
  let part = made("part-a", stood.team).await;
  let cell = made("cell-a", part).await;

  // The administrator reads the unit three levels down after its parent, under its company.
  let (_, units) = asked(&stood.app, Method::GET, "/invites/units", None, Some((1, "administrator"))).await;
  let units = units["units"].as_array().unwrap();
  let place = |id: i32| units.iter().position(|unit| unit["id"] == id).unwrap();
  assert!(
    place(stood.company) < place(stood.team)
      && place(stood.team) < place(part)
      && place(part) < place(cell)
  );
  assert_eq!(units[place(cell)]["parent"], part);
  assert_eq!(units[place(cell)]["company"], json!({ "id": stood.company, "name": "company-a" }));

  // Its head, invited there, stands there heading it and nothing above it.
  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": cell, "head": true })),
    Some((1, "administrator")),
  )
  .await;
  assert_eq!(invite["company"]["id"], stood.company, "{invite}");
  let user = accepted_as(&stood, invite["token"].as_str().unwrap(), "cell-head").await;
  assert_eq!(unit_of(&stood, user).await, cell);
  assert!(heads(&stood, user, cell).await);
  assert!(!heads(&stood, user, part).await);

  // A member invited into the company itself stands in it, heading nothing.
  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.company, "head": false })),
    Some((1, "administrator")),
  )
  .await;
  assert_eq!(invite["unit"]["id"], stood.company, "{invite}");
  let user = accepted_as(&stood, invite["token"].as_str().unwrap(), "company-member").await;
  assert_eq!(unit_of(&stood, user).await, stood.company);
  assert!(!heads(&stood, user, stood.company).await);
}

#[tokio::test]
async fn an_invitation_the_table_already_holds_is_taken_as_it_was_made() {
  ready();
  let stood = stood().await;

  stood
    .scratch
    .run(
      r#"INSERT INTO "user_invites" ("token", "unit_id", "head", "made_by", "created_at", "expires_at")
         VALUES ('standing', $1::bigint, true, $2::bigint, 0, 9223372036854775807)"#,
      vec![stood.team.into(), stood.head.into()],
    )
    .await;

  let (_, listed) = asked(&stood.app, Method::GET, "/invites", None, Some((stood.head, "member"))).await;
  assert_eq!(listed["invites"][0]["token"], "standing", "{listed}");
  assert_eq!(listed["invites"][0]["unit"]["id"], stood.team);
  assert_eq!(listed["invites"][0]["head"], true);
  assert_eq!(listed["invites"][0]["fullName"], "");
  let (_, view) = asked(&stood.app, Method::GET, "/invites/standing", None, None).await;
  assert_eq!(view["state"], "open", "{view}");
  assert_eq!(view["company"]["id"], stood.company);

  let user = accepted_as(&stood, "standing", "standing-head").await;
  assert_eq!(unit_of(&stood, user).await, stood.team);
  assert!(heads(&stood, user, stood.team).await);
}

#[tokio::test]
async fn a_renamed_company_still_takes_in_invited_and_made_accounts() {
  ready();
  let stood = stood().await;
  let first: i32 = one(
    stood.scratch.db(),
    r#"SELECT "id" FROM "organizations" WHERE "name" = $1"#,
    vec![ORGANIZATION.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get("", "id")
  .unwrap();

  stood
    .scratch
    .run(
      r#"UPDATE "organizations" SET "name" = 'Renamed Company' WHERE "id" = $1"#,
      vec![first.into()],
    )
    .await;

  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": first, "head": false })),
    Some((1, "administrator")),
  )
  .await;
  let token = invite["token"].as_str().unwrap().to_owned();
  let (status, accepted) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": "newcomer", "password": "fixture-password" })),
    None,
  )
  .await;
  assert_eq!(status, StatusCode::CREATED, "{accepted}");

  // A user made outside an invitation still goes into the first company, under its new name.
  let made = set_sign_in(stood.scratch.db(), "made-later", "the password", false).await.unwrap();
  let organization: i32 = one(
    stood.scratch.db(),
    r#"SELECT "organization_id" FROM "users" WHERE "id" = $1"#,
    vec![made.user.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get("", "organization_id")
  .unwrap();
  assert_eq!(organization, first);
}

/// The person's name a user is read by, as the user's own route answers it.
async fn full_name_of(stood: &Stood, user: i32) -> Value {
  let (status, read) = asked(&stood.app, Method::GET, &format!("/users/{user}"), None, None).await;
  assert_eq!(status, StatusCode::OK, "{read}");

  read["fullName"].clone()
}

#[tokio::test]
async fn an_invitation_made_with_a_persons_name_gives_it_to_the_account_unless_acceptance_corrects_it() {
  ready();
  let stood = stood().await;
  let made = |name: &'static str| {
    let app = stood.app.clone();
    let team = stood.team;
    let head = stood.head;

    async move {
      let (status, invite) = asked(
        &app,
        Method::POST,
        "/invites",
        Some(json!({ "unit": team, "fullName": name })),
        Some((head, "member")),
      )
      .await;
      assert_eq!(status, StatusCode::CREATED, "{invite}");
      assert_eq!(invite["fullName"], name.trim());

      invite["token"].as_str().unwrap().to_owned()
    }
  };

  let kept = made("  Person A ").await;
  let (_, listed) = asked(&stood.app, Method::GET, "/invites", None, Some((stood.head, "member"))).await;
  assert_eq!(listed["invites"][0]["fullName"], "Person A", "{listed}");
  let (_, view) = asked(&stood.app, Method::GET, &format!("/invites/{kept}"), None, None).await;
  assert_eq!(view["fullName"], "Person A", "{view}");

  let user = accepted_as(&stood, &kept, "person-a").await;
  assert_eq!(full_name_of(&stood, user).await, "Person A");

  let corrected = made("Person B").await;
  let (status, accepted) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{corrected}/accept"),
    Some(json!({ "name": "person-b", "password": "fixture-password", "fullName": " Person Bee " })),
    None,
  )
  .await;
  assert_eq!(status, StatusCode::CREATED, "{accepted}");
  let user: i32 = accepted["user"].as_str().unwrap().parse().unwrap();
  assert_eq!(full_name_of(&stood, user).await, "Person Bee");

  let unnamed = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team })),
    Some((stood.head, "member")),
  )
  .await
  .1["token"]
    .as_str()
    .unwrap()
    .to_owned();
  let user = accepted_as(&stood, &unnamed, "person-c").await;
  assert_eq!(full_name_of(&stood, user).await, "");
}

#[tokio::test]
async fn an_accepted_invitation_makes_a_disabled_account_enabled_once_its_machine_attaches() {
  ready();
  let stood = stood().await;
  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team, "head": true })),
    Some((1, "administrator")),
  )
  .await;
  let token = invite["token"].as_str().unwrap().to_owned();
  let (status, view) = asked(&stood.app, Method::GET, &format!("/invites/{token}"), None, None).await;
  assert_eq!(status, StatusCode::OK, "{view}");
  assert_eq!(view["state"], "open");

  let (status, accepted) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": "newcomer", "password": "fixture-password" })),
    None,
  )
  .await;
  assert_eq!(status, StatusCode::CREATED, "{accepted}");
  let user: i32 = accepted["user"].as_str().unwrap().parse().unwrap();
  let agent = accepted["agent"].as_str().unwrap().to_owned();
  assert_eq!(agent, format!("u{user}"));
  assert!(accepted["credential"].as_str().unwrap().starts_with(&format!("{agent}.")));
  assert!(accepted["install"]["linux"].as_str().unwrap().contains(&agent));
  // The agent lets the hub stream to the ports agency's link to a person's PC needs from its first start.
  assert!(
    accepted["install"]["linux"]
      .as_str()
      .unwrap()
      .ends_with(" --stream-ports '22,47201,47202'")
  );
  assert!(
    accepted["install"]["windows"]
      .as_str()
      .unwrap()
      .ends_with(" -StreamPorts '22,47201,47202'\"")
  );

  // Disabled, placed, a head as the invitation said; the invitation is used.
  let row = one(
    stood.scratch.db(),
    r#"SELECT "is_enabled", "organization_id" FROM "users" WHERE "id" = $1"#,
    vec![user.into()],
  )
  .await
  .unwrap()
  .unwrap();
  assert!(!row.try_get::<bool>("", "is_enabled").unwrap());
  assert_eq!(row.try_get::<i32>("", "organization_id").unwrap(), stood.team);
  let (_, check) = asked(
    &stood.app,
    Method::POST,
    "/checks/unit",
    Some(json!({ "unit": stood.team, "user": user.to_string() })),
    None,
  )
  .await;
  assert_eq!(check["allowed"], true, "{check}");
  let (status, said) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": "other", "password": "fixture-password" })),
    None,
  )
  .await;
  assert_eq!(status, StatusCode::CONFLICT, "{said}");
  assert_eq!(said["code"], "invite-closed");

  // Not proven while the hub holds no such machine; proven and enabled once it does.
  let (_, proof) = asked(&stood.app, Method::POST, &format!("/invites/{token}/proof"), None, None).await;
  assert_eq!(proof["active"], false, "{proof}");
  stood.hub.attach(&agent, INSTALLED);
  let (_, proof) = asked(&stood.app, Method::POST, &format!("/invites/{token}/proof"), None, None).await;
  assert_eq!(proof["active"], true, "{proof}");
  let row = one(
    stood.scratch.db(),
    r#"SELECT "is_enabled" FROM "users" WHERE "id" = $1"#,
    vec![user.into()],
  )
  .await
  .unwrap()
  .unwrap();
  assert!(row.try_get::<bool>("", "is_enabled").unwrap());

  // The machine reads attached, with how it is connected and when the account was connected to it; gone, it
  // reads gone, and how it was connected with it.
  let (_, node) = asked(&stood.app, Method::GET, &format!("/users/{user}/node"), None, None).await;
  assert_eq!(node["agent"], agent);
  assert_eq!(node["attached"], true);
  assert_eq!(node["kind"], "installed");
  assert!(node["boundAt"].is_i64(), "{node}");
  stood.hub.0.lock().unwrap().clear();
  let (_, node) = asked(&stood.app, Method::GET, &format!("/users/{user}/node"), None, None).await;
  assert_eq!(node["attached"], false);
  assert!(node.get("kind").is_none(), "{node}");
  assert!(node["boundAt"].is_i64(), "{node}");
  // An account bound to no machine reads none.
  let (_, node) =
    asked(&stood.app, Method::GET, &format!("/users/{}/node", stood.member), None, None).await;
  assert!(node.get("agent").is_none(), "{node}");
}

#[tokio::test]
async fn an_expired_invitation_opens_nothing() {
  ready();
  let stood = stood().await;
  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team })),
    Some((stood.head, "member")),
  )
  .await;
  let token = invite["token"].as_str().unwrap().to_owned();

  stood
    .scratch
    .run(
      r#"UPDATE "user_invites" SET "expires_at" = 0 WHERE "token" = $1"#,
      vec![token.clone().into()],
    )
    .await;
  let (_, view) = asked(&stood.app, Method::GET, &format!("/invites/{token}"), None, None).await;
  assert_eq!(view["state"], "expired");
  let (status, said) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": "late", "password": "fixture-password" })),
    None,
  )
  .await;
  assert_eq!(status, StatusCode::CONFLICT, "{said}");
}

#[tokio::test]
async fn the_administrator_binds_an_account_to_another_machine_and_takes_it_away() {
  ready();
  let stood = stood().await;
  let node_path = format!("/users/{}/node", stood.member);

  // Only the administrator binds a machine.
  let (status, _) =
    asked(&stood.app, Method::PUT, &node_path, Some(json!({})), Some((stood.head, "member"))).await;
  assert_eq!(status, StatusCode::FORBIDDEN);

  // Named no machine, the account is given a fresh name of its own, with that name's credential and installs.
  let (status, rebound) =
    asked(&stood.app, Method::PUT, &node_path, Some(json!({})), Some((1, "administrator"))).await;
  assert_eq!(status, StatusCode::OK, "{rebound}");
  let fresh = rebound["agent"].as_str().unwrap().to_owned();
  assert!(fresh.starts_with(&format!("u{}-", stood.member)), "{fresh}");
  assert!(rebound["credential"].as_str().unwrap().starts_with(&format!("{fresh}.")));
  assert!(rebound["install"]["windows"].as_str().unwrap().contains(&fresh));
  assert_eq!(rebound["attached"], false);

  // Not proven while the hub does not hold it; proven once it does.
  let proof_path = format!("{node_path}/proof");
  let (_, node) = asked(&stood.app, Method::POST, &proof_path, None, None).await;
  assert_eq!(node["agent"], fresh.as_str());
  assert_eq!(node["attached"], false);
  assert!(node.get("provenAt").is_none(), "{node}");
  stood.hub.attach(&fresh, INSTALLED);
  let (_, node) = asked(&stood.app, Method::POST, &proof_path, None, None).await;
  assert_eq!(node["attached"], true);
  assert!(node["provenAt"].is_i64(), "{node}");

  // A machine the hub holds already is proven as it is bound; one another account holds is refused.
  stood.hub.attach("desk-a", INSTALLED);
  let (_, rebound) = asked(
    &stood.app,
    Method::PUT,
    &node_path,
    Some(json!({ "agent": "desk-a" })),
    Some((1, "administrator")),
  )
  .await;
  assert_eq!(rebound["attached"], true, "{rebound}");
  let (_, node) = asked(&stood.app, Method::GET, &node_path, None, None).await;
  assert!(node["provenAt"].is_i64(), "{node}");

  // Held as the desktop app's agent, the machine reads so. Bound again to the machine it stands on, the account
  // keeps when it was connected to it; bound to another, it is connected anew.
  stood.hub.0.lock().unwrap().retain(|agent| agent.name != "desk-a");
  stood.hub.attach("desk-a", DESKTOP);
  run(
    stood.scratch.db(),
    r#"UPDATE "user_nodes" SET "bound_at" = 1 WHERE "user_id" = $1"#,
    vec![stood.member.into()],
  )
  .await
  .unwrap();
  let bind_desk_a = asked(
    &stood.app,
    Method::PUT,
    &node_path,
    Some(json!({ "agent": "desk-a" })),
    Some((1, "administrator")),
  );
  assert_eq!(bind_desk_a.await.0, StatusCode::OK);
  let (_, node) = asked(&stood.app, Method::GET, &node_path, None, None).await;
  assert_eq!((node["kind"].clone(), node["boundAt"].clone()), (json!("desktop"), json!(1)), "{node}");
  let bind_fresh = asked(&stood.app, Method::PUT, &node_path, Some(json!({})), Some((1, "administrator")));
  assert_eq!(bind_fresh.await.0, StatusCode::OK);
  let (_, node) = asked(&stood.app, Method::GET, &node_path, None, None).await;
  assert!(node["boundAt"].as_i64().is_some_and(|at| at > 1), "{node}");
  let bind_desk_a = asked(
    &stood.app,
    Method::PUT,
    &node_path,
    Some(json!({ "agent": "desk-a" })),
    Some((1, "administrator")),
  );
  assert_eq!(bind_desk_a.await.0, StatusCode::OK);

  let (status, said) = asked(
    &stood.app,
    Method::PUT,
    &format!("/users/{}/node", stood.head),
    Some(json!({ "agent": "desk-a" })),
    Some((1, "administrator")),
  )
  .await;
  assert_eq!(status, StatusCode::CONFLICT, "{said}");
  assert_eq!(said["code"], "node-taken");
  let (status, _) = asked(
    &stood.app,
    Method::PUT,
    &node_path,
    Some(json!({ "agent": "desk a; true" })),
    Some((1, "administrator")),
  )
  .await;
  assert_eq!(status, StatusCode::BAD_REQUEST);

  // Taken away, the account is bound to none; a second time there is nothing to take.
  let (status, _) = asked(&stood.app, Method::DELETE, &node_path, None, Some((1, "administrator"))).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let (_, node) = asked(&stood.app, Method::GET, &node_path, None, None).await;
  assert!(node.get("agent").is_none(), "{node}");
  let (status, _) = asked(&stood.app, Method::DELETE, &node_path, None, Some((1, "administrator"))).await;
  assert_eq!(status, StatusCode::NOT_FOUND);

  // An account that has left is bound to no machine again.
  let (status, _) = asked(
    &stood.app,
    Method::POST,
    &format!("/users/{}/leave", stood.member),
    None,
    Some((1, "administrator")),
  )
  .await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let (status, said) =
    asked(&stood.app, Method::PUT, &node_path, Some(json!({})), Some((1, "administrator"))).await;
  assert_eq!(status, StatusCode::CONFLICT, "{said}");
  assert_eq!(said["code"], "left");
}

#[tokio::test]
async fn a_person_takes_their_own_machine_away_and_no_one_elses() {
  ready();
  let stood = stood().await;
  let member_path = format!("/users/{}/node", stood.member);
  let head_path = format!("/users/{}/node", stood.head);
  let bind = |path: String| asked_as_administrator(&stood.app, Method::PUT, path, json!({}));
  assert_eq!(bind(member_path.clone()).await.0, StatusCode::OK);
  assert_eq!(bind(head_path.clone()).await.0, StatusCode::OK);

  // Another account that is not the administrator is refused, and the machine stays.
  let as_head = Some((stood.head, "member"));
  let (status, _) = asked(&stood.app, Method::DELETE, &member_path, None, as_head).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (_, node) = asked(&stood.app, Method::GET, &member_path, None, None).await;
  assert!(node["agent"].is_string(), "{node}");

  // The account itself takes its own away.
  let as_member = Some((stood.member, "member"));
  let (status, _) = asked(&stood.app, Method::DELETE, &member_path, None, as_member).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let (_, node) = asked(&stood.app, Method::GET, &member_path, None, None).await;
  assert!(node.get("agent").is_none(), "{node}");

  // The administrator still takes anyone's away.
  let (status, _) = asked(&stood.app, Method::DELETE, &head_path, None, Some((1, "administrator"))).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn a_machine_name_is_revoked_at_the_hub_once_no_account_is_bound_to_it() {
  ready();
  let stood = stood().await;
  let member_path = format!("/users/{}/node", stood.member);
  let head_path = format!("/users/{}/node", stood.head);
  let co_owned = json!({ "agent": "desk-b", "coOwned": true });
  let revoke = |agent: &str| {
    let (app, path) = (stood.app.clone(), format!("/machines/{agent}/revoke"));
    async move { asked(&app, Method::POST, &path, None, None).await }
  };

  stood.hub.attach("desk-b", DESKTOP);
  assert_eq!(
    asked_as_administrator(&stood.app, Method::PUT, member_path.clone(), co_owned.clone())
      .await
      .0,
    StatusCode::OK
  );
  assert_eq!(
    asked_as_administrator(&stood.app, Method::PUT, head_path.clone(), co_owned).await.0,
    StatusCode::OK
  );

  // While an account is bound to the name, co-owned or not, the hub is not asked.
  let (status, said) = revoke("desk-b").await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("node-taken")), "{said}");
  assert_eq!(
    asked(&stood.app, Method::DELETE, &member_path, None, Some((1, "administrator")))
      .await
      .0,
    StatusCode::NO_CONTENT
  );
  let (status, said) = revoke("desk-b").await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("node-taken")), "{said}");
  assert!(stood.hub.1.lock().unwrap().is_empty());

  // Once the last binding goes, the name is revoked and the machine attached under it is told to leave; a name no
  // machine stands under is revoked all the same, so it is refused when it comes back.
  assert_eq!(
    asked(&stood.app, Method::DELETE, &head_path, None, Some((1, "administrator"))).await.0,
    StatusCode::NO_CONTENT
  );
  let (status, revoked) = revoke("desk-b").await;
  assert_eq!((status, revoked), (StatusCode::OK, json!({ "agent": "desk-b", "left": true })));
  let (status, revoked) = revoke("desk-c").await;
  assert_eq!((status, revoked), (StatusCode::OK, json!({ "agent": "desk-c", "left": false })));
  assert_eq!(*stood.hub.1.lock().unwrap(), vec!["desk-b".to_owned(), "desk-c".to_owned()]);

  // A name the bindings never take is refused before the hub is asked.
  assert_eq!(revoke("desk%20b%3Btrue").await.0, StatusCode::BAD_REQUEST);
  assert_eq!(stood.hub.1.lock().unwrap().len(), 2);
}

#[tokio::test]
async fn the_administrator_binds_several_accounts_to_a_machine_declared_co_owned() {
  ready();
  let stood = stood().await;
  let member_path = format!("/users/{}/node", stood.member);
  let head_path = format!("/users/{}/node", stood.head);
  let bind = |path: String, binding: Value| asked_as_administrator(&stood.app, Method::PUT, path, binding);
  stood.hub.attach("desk-shared", INSTALLED);

  // A machine bound co-owned reads back as co-owned.
  let (status, rebound) =
    bind(member_path.clone(), json!({ "agent": "desk-shared", "coOwned": true })).await;
  assert_eq!(status, StatusCode::OK, "{rebound}");
  assert_eq!(rebound["coOwned"], true);
  let (_, node) = asked(&stood.app, Method::GET, &member_path, None, None).await;
  assert_eq!(node["coOwned"], true, "{node}");

  // A second binding that does not declare it co-owned is refused as a taken machine.
  let (status, said) = bind(head_path.clone(), json!({ "agent": "desk-shared" })).await;
  assert_eq!(status, StatusCode::CONFLICT, "{said}");
  assert_eq!(said["code"], "node-taken");

  // Declared co-owned on both sides, the two bindings stand side by side.
  let (status, rebound) = bind(head_path.clone(), json!({ "agent": "desk-shared", "coOwned": true })).await;
  assert_eq!(status, StatusCode::OK, "{rebound}");
  assert_eq!(rebound["attached"], true);
  let (_, node) = asked(&stood.app, Method::GET, &head_path, None, None).await;
  assert_eq!((node["agent"].as_str(), node["coOwned"].as_bool()), (Some("desk-shared"), Some(true)));

  // A machine one account holds alone is not taken by a binding declaring it co-owned.
  stood.hub.attach("desk-own", INSTALLED);
  let (status, _) = bind(member_path, json!({ "agent": "desk-own" })).await;
  assert_eq!(status, StatusCode::OK);
  let (status, said) = bind(head_path, json!({ "agent": "desk-own", "coOwned": true })).await;
  assert_eq!(status, StatusCode::CONFLICT, "{said}");
  assert_eq!(said["code"], "node-taken");
}

#[tokio::test]
async fn the_account_already_on_a_machine_is_declared_co_owned_where_it_stands() {
  ready();
  let stood = stood().await;
  let member_path = format!("/users/{}/node", stood.member);
  let head_path = format!("/users/{}/node", stood.head);
  let co_own = |path: &str, co_owned: bool| {
    asked_as_administrator(
      &stood.app,
      Method::PUT,
      format!("{path}/co-owned"),
      json!({ "coOwned": co_owned }),
    )
  };
  stood.hub.attach("desk-a", INSTALLED);
  let (status, _) =
    asked_as_administrator(&stood.app, Method::PUT, member_path.clone(), json!({ "agent": "desk-a" }))
      .await;
  assert_eq!(status, StatusCode::OK);
  let (_, before) = asked(&stood.app, Method::GET, &member_path, None, None).await;

  // Only the administrator declares it.
  let (status, _) = asked(
    &stood.app,
    Method::PUT,
    &format!("{member_path}/co-owned"),
    Some(json!({ "coOwned": true })),
    Some((stood.head, "member")),
  )
  .await;
  assert_eq!(status, StatusCode::FORBIDDEN);

  // Declared, the machine and its proof stand as they were, and a second account is bound to it co-owned.
  let (status, node) = co_own(&member_path, true).await;
  assert_eq!(status, StatusCode::OK, "{node}");
  assert_eq!(
    (node["agent"].clone(), node["coOwned"].clone(), node["provenAt"].clone()),
    (json!("desk-a"), json!(true), before["provenAt"].clone())
  );
  let (status, _) = asked_as_administrator(
    &stood.app,
    Method::PUT,
    head_path.clone(),
    json!({ "agent": "desk-a", "coOwned": true }),
  )
  .await;
  assert_eq!(status, StatusCode::OK);

  // Taken back only while no other account is bound there; an account bound to none has nothing to declare.
  let (status, said) = co_own(&member_path, false).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("node-taken")));
  let (status, _) = asked(&stood.app, Method::DELETE, &head_path, None, Some((1, "administrator"))).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let (status, node) = co_own(&member_path, false).await;
  assert_eq!((status, node["coOwned"].clone()), (StatusCode::OK, json!(false)));
  let (status, _) = co_own(&head_path, true).await;
  assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn an_account_is_designated_onto_further_machines_beside_the_one_it_is_bound_to() {
  ready();
  let stood = stood().await;
  let member = stood.member;
  let node_path = format!("/users/{member}/node");
  let designation = |agent: &str| format!("/users/{member}/nodes/{agent}");
  stood.hub.attach("desk-own", INSTALLED);
  stood.hub.attach("desk-team", INSTALLED);
  let (status, _) =
    asked_as_administrator(&stood.app, Method::PUT, node_path.clone(), json!({ "agent": "desk-own" }))
      .await;
  assert_eq!(status, StatusCode::OK);
  let (status, _) = asked_as_administrator(
    &stood.app,
    Method::PUT,
    format!("/users/{}/node", stood.head),
    json!({ "agent": "desk-team", "coOwned": true }),
  )
  .await;
  assert_eq!(status, StatusCode::OK);

  // Only the administrator designates, onto a machine the hub holds that is not the account's own binding.
  let (status, _) =
    asked(&stood.app, Method::PUT, &designation("desk-team"), None, Some((stood.head, "member"))).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, said) =
    asked_as_administrator(&stood.app, Method::PUT, designation("desk-gone"), json!({})).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::NOT_FOUND, json!("no-machine")), "{said}");
  let (status, said) =
    asked_as_administrator(&stood.app, Method::PUT, designation("desk-own"), json!({})).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("bound")), "{said}");

  // Designated onto the head's co-owned machine, the account keeps its binding and reads the designation beside it.
  let (status, node) =
    asked_as_administrator(&stood.app, Method::PUT, designation("desk-team"), json!({})).await;
  assert_eq!(status, StatusCode::OK, "{node}");
  assert_eq!((node["agent"].clone(), node["coOwned"].clone()), (json!("desk-own"), json!(false)));
  assert_eq!(
    (node["designations"][0]["agent"].clone(), node["designations"][0]["attached"].clone()),
    (json!("desk-team"), json!(true)),
    "{node}"
  );
  assert_eq!(binding_of(&stood, member).await, ("desk-own".to_owned(), false));

  // While it stands, the head's machine stays co-owned and its name is not revoked.
  let (status, said) = asked_as_administrator(
    &stood.app,
    Method::PUT,
    format!("/users/{}/node/co-owned", stood.head),
    json!({ "coOwned": false }),
  )
  .await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("node-taken")));

  // A machine another account holds alone takes no designation.
  let (status, said) = asked_as_administrator(
    &stood.app,
    Method::PUT,
    format!("/users/{}/nodes/desk-own", stood.head),
    json!({}),
  )
  .await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("node-taken")), "{said}");

  // Taking the binding away leaves the designation; taking the designation away leaves nothing behind.
  let (status, _) = asked(&stood.app, Method::DELETE, &node_path, None, Some((1, "administrator"))).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let (_, node) = asked(&stood.app, Method::GET, &node_path, None, None).await;
  assert_eq!(
    (node.get("agent"), node["designations"].as_array().map(Vec::len)),
    (None, Some(1)),
    "{node}"
  );
  // Another member does not take it away; the account itself does.
  let (status, _) = asked(
    &stood.app,
    Method::DELETE,
    &designation("desk-team"),
    None,
    Some((stood.head, "member")),
  )
  .await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, _) =
    asked(&stood.app, Method::DELETE, &designation("desk-team"), None, Some((member, "member"))).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  // The deployment's own call is let through too, and finds nothing left to take.
  let (status, _) = asked(&stood.app, Method::DELETE, &designation("desk-team"), None, None).await;
  assert_eq!(status, StatusCode::NOT_FOUND);
  let (_, node) = asked(&stood.app, Method::GET, &node_path, None, None).await;
  assert_eq!(node["designations"], json!([]), "{node}");
}

#[tokio::test]
async fn one_machine_of_an_account_is_its_default_node() {
  ready();
  let stood = stood().await;
  let member = stood.member;
  let node_path = format!("/users/{member}/node");
  let default_of = |agent: &str| format!("/users/{member}/nodes/{agent}/default");
  stood.hub.attach("desk-own", INSTALLED);
  stood.hub.attach("desk-team", INSTALLED);
  for (path, binding) in [
    (node_path.clone(), json!({ "agent": "desk-own" })),
    (format!("/users/{}/node", stood.head), json!({ "agent": "desk-team", "coOwned": true })),
  ] {
    assert_eq!(asked_as_administrator(&stood.app, Method::PUT, path, binding).await.0, StatusCode::OK);
  }
  let (status, node) =
    asked_as_administrator(&stood.app, Method::PUT, format!("/users/{member}/nodes/desk-team"), json!({}))
      .await;
  assert_eq!(status, StatusCode::OK, "{node}");

  // The account's first binding is its default, and a designation is not as it is made.
  assert_eq!(
    (node["default"].clone(), node["designations"][0]["default"].clone()),
    (json!(true), json!(false))
  );

  // The administrator marks it, or the deployment's own call naming no login, on a machine the account stands on;
  // a member's call is refused.
  let (status, _) =
    asked(&stood.app, Method::PUT, &default_of("desk-team"), None, Some((stood.head, "member"))).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, node) = asked(&stood.app, Method::PUT, &default_of("desk-own"), None, None).await;
  assert_eq!((status, node["default"].clone()), (StatusCode::OK, json!(true)), "{node}");
  let (status, _) =
    asked_as_administrator(&stood.app, Method::PUT, default_of("desk-gone"), json!({})).await;
  assert_eq!(status, StatusCode::NOT_FOUND);

  // Marking the designation clears the binding's mark; taking it off leaves the account marking none.
  let (status, node) =
    asked_as_administrator(&stood.app, Method::PUT, default_of("desk-team"), json!({})).await;
  assert_eq!(status, StatusCode::OK, "{node}");
  assert_eq!(
    (node["default"].clone(), node["designations"][0]["default"].clone()),
    (json!(false), json!(true))
  );
  let (status, node) =
    asked(&stood.app, Method::DELETE, &default_of("desk-team"), None, Some((1, "administrator"))).await;
  assert_eq!(status, StatusCode::OK, "{node}");
  assert_eq!(
    (node["default"].clone(), node["designations"][0]["default"].clone()),
    (json!(false), json!(false))
  );

  // A binding made where the account marks none becomes its default.
  let (status, _) = asked_as_administrator(
    &stood.app,
    Method::PUT,
    node_path.clone(),
    json!({ "agent": "desk-team", "coOwned": true }),
  )
  .await;
  assert_eq!(status, StatusCode::OK);
  let (_, node) = asked(&stood.app, Method::GET, &node_path, None, None).await;
  assert_eq!(
    (node["agent"].clone(), node["default"].clone()),
    (json!("desk-team"), json!(true)),
    "{node}"
  );
}

#[tokio::test]
async fn binding_an_account_to_a_machine_it_is_designated_onto_makes_the_designation_its_binding() {
  ready();
  let stood = stood().await;
  let member = stood.member;
  stood.hub.attach("desk-team", INSTALLED);
  let (status, _) = asked_as_administrator(
    &stood.app,
    Method::PUT,
    format!("/users/{}/node", stood.head),
    json!({ "agent": "desk-team", "coOwned": true }),
  )
  .await;
  assert_eq!(status, StatusCode::OK);
  let (status, _) =
    asked_as_administrator(&stood.app, Method::PUT, format!("/users/{member}/nodes/desk-team"), json!({}))
      .await;
  assert_eq!(status, StatusCode::OK);

  let (status, rebound) = asked_as_administrator(
    &stood.app,
    Method::PUT,
    format!("/users/{member}/node"),
    json!({ "agent": "desk-team", "coOwned": true }),
  )
  .await;
  assert_eq!((status, rebound["attached"].clone()), (StatusCode::OK, json!(true)), "{rebound}");
  let (_, node) = asked(&stood.app, Method::GET, &format!("/users/{member}/node"), None, None).await;
  assert_eq!(
    (node["agent"].clone(), node["designations"].clone()),
    (json!("desk-team"), json!([])),
    "{node}"
  );
}

/// One request as the platform administrator.
async fn asked_as_administrator(
  app: &Router,
  method: Method,
  path: String,
  body: Value,
) -> (StatusCode, Value) {
  asked(app, method, &path, Some(body), Some((1, "administrator"))).await
}

/// An invitation into the team made by its head and accepted, answering its token and the account it made.
async fn waiting_account(stood: &Stood, login: &str) -> (String, i32) {
  let (status, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team, "head": false })),
    Some((stood.head, "member")),
  )
  .await;
  assert_eq!(status, StatusCode::CREATED, "{invite}");
  let token = invite["token"].as_str().unwrap().to_owned();
  let user = accepted_as(stood, &token, login).await;

  (token, user)
}

/// The machine an account is bound to and whether that binding is co-owned.
async fn binding_of(stood: &Stood, user: i32) -> (String, bool) {
  let row = one(
    stood.scratch.db(),
    r#"SELECT "agent", "co_owned" FROM "user_nodes" WHERE "user_id" = $1 AND "bound""#,
    vec![user.into()],
  )
  .await
  .unwrap()
  .unwrap();

  (row.try_get("", "agent").unwrap(), row.try_get("", "co_owned").unwrap())
}

/// The member's PC, attached under its own name and bound to the member.
async fn members_pc(stood: &Stood) {
  stood
    .scratch
    .run(
      r#"INSERT INTO "user_nodes" ("user_id", "agent", "bound") VALUES ($1, 'pc-a', true)"#,
      vec![stood.member.into()],
    )
    .await;
  stood.hub.attach("pc-a", INSTALLED);
}

#[tokio::test]
async fn an_invited_account_asks_to_share_a_held_machine_and_a_head_of_everyone_on_it_approves() {
  ready();
  let stood = stood().await;
  members_pc(&stood).await;
  let (token, user) = waiting_account(&stood, "newcomer").await;
  let share = format!("/invites/{token}/share");

  // A name the hub holds no agent of asks nobody anything.
  let (status, said) =
    asked(&stood.app, Method::POST, &share, Some(json!({ "machine": "pc-z" })), None).await;
  assert_eq!((status, said["code"].as_str()), (StatusCode::NOT_FOUND, Some("no-machine")), "{said}");

  let (status, answer) =
    asked(&stood.app, Method::POST, &share, Some(json!({ "machine": "pc-a" })), None).await;
  assert_eq!(status, StatusCode::OK, "{answer}");
  assert_eq!(answer, json!({ "machine": "pc-a", "state": "asked", "holders": [] }));
  let (_, read) = asked(&stood.app, Method::GET, &share, None, None).await;
  assert_eq!(read["state"], "asked", "{read}");

  // The asking account decides nothing of its own; the machine's holder reads it, and so does the team's head, who
  // heads everyone on the machine and approves it.
  let (_, listed) = asked(&stood.app, Method::GET, "/machine-shares", None, Some((user, "member"))).await;
  assert_eq!(listed["asks"], json!([]), "{listed}");
  let approve = format!("/machine-shares/{user}/approve");
  let (status, _) = asked(&stood.app, Method::POST, &approve, None, Some((user, "member"))).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (_, listed) =
    asked(&stood.app, Method::GET, "/machine-shares", None, Some((stood.member, "member"))).await;
  assert_eq!(listed["asks"][0]["user"], user.to_string(), "{listed}");

  let (_, listed) =
    asked(&stood.app, Method::GET, "/machine-shares", None, Some((stood.head, "member"))).await;
  let ask = &listed["asks"][0];
  assert_eq!(ask["user"], user.to_string(), "{listed}");
  assert_eq!(ask["login"], "newcomer");
  assert_eq!(ask["machine"], "pc-a");
  assert_eq!(ask["unit"]["id"], stood.team);
  assert_eq!(ask["holders"][0]["login"], "member-a", "{listed}");

  let (status, bound) = asked(&stood.app, Method::POST, &approve, None, Some((stood.head, "member"))).await;
  assert_eq!(status, StatusCode::OK, "{bound}");
  assert_eq!(
    bound,
    json!({ "machine": "pc-a", "state": "bound", "holders": [stood.member.to_string()] })
  );
  assert_eq!(binding_of(&stood, user).await, ("pc-a".to_owned(), true));
  assert_eq!(binding_of(&stood, stood.member).await, ("pc-a".to_owned(), true));

  // The account's own proof finds its machine attached, and the ask reads approved and waits no more.
  let (_, proof) = asked(&stood.app, Method::POST, &format!("/invites/{token}/proof"), None, None).await;
  assert_eq!(proof["active"], true, "{proof}");
  let (_, read) = asked(&stood.app, Method::GET, &share, None, None).await;
  assert_eq!(read["state"], "approved", "{read}");
  let (status, _) = asked(&stood.app, Method::POST, &approve, None, Some((stood.head, "member"))).await;
  assert_eq!(status, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn the_asking_browsers_own_machine_binds_at_once_and_a_refused_ask_reads_refused() {
  ready();
  let stood = stood().await;
  members_pc(&stood).await;

  // The browser is signed in to the member, whose machine it is: bound as it is asked.
  let (token, user) = waiting_account(&stood, "second-account").await;
  let ask = json!({ "machine": "pc-a", "owner": stood.member.to_string() });
  let (status, answer) =
    asked(&stood.app, Method::POST, &format!("/invites/{token}/share"), Some(ask), None).await;
  assert_eq!(status, StatusCode::OK, "{answer}");
  assert_eq!(answer["state"], "bound", "{answer}");
  assert_eq!(binding_of(&stood, user).await, ("pc-a".to_owned(), true));

  // Signed in to someone not on the machine, the ask waits; the administrator refuses it.
  let (token, user) = waiting_account(&stood, "third-account").await;
  let share = format!("/invites/{token}/share");
  let ask = json!({ "machine": "pc-a", "owner": stood.head.to_string() });
  let (_, answer) = asked(&stood.app, Method::POST, &share, Some(ask), None).await;
  assert_eq!(answer["state"], "asked", "{answer}");
  let refuse = format!("/machine-shares/{user}/refuse");
  let (status, _) =
    asked(&stood.app, Method::POST, &refuse, None, Some((stood.head, "administrator"))).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let (_, read) = asked(&stood.app, Method::GET, &share, None, None).await;
  assert_eq!(read["state"], "refused", "{read}");
  assert_eq!(binding_of(&stood, user).await, (format!("u{user}"), false));
}

// An invitation's acceptance holds the password to the rule every password is, eight characters or more, as a
// password reset holds it (docs/accounts.md, 「Invitations and a person's machine」): a shorter one makes nothing and
// leaves the invitation open for the person to accept with a longer one.
#[tokio::test]
async fn a_password_shorter_than_eight_characters_makes_no_account_and_leaves_the_invitation_open() {
  ready();
  let stood = stood().await;
  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team })),
    Some((stood.head, "member")),
  )
  .await;
  let token = invite["token"].as_str().unwrap().to_owned();
  let (status, said) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": "person-short", "password": "seven-7" })),
    None,
  )
  .await;

  assert_eq!(status, StatusCode::BAD_REQUEST, "{said}");
  assert_eq!(said["code"], "weak-password");

  let made = stood
    .scratch
    .count(r#"SELECT count(*) FROM "users" WHERE "username" = $1"#, vec!["person-short".into()])
    .await;

  assert_eq!(made, 0, "no account is made");

  let (_, view) = asked(&stood.app, Method::GET, &format!("/invites/{token}"), None, None).await;

  assert_eq!(view["state"], "open", "the invitation stays open");

  let user = accepted_as(&stood, &token, "person-short").await;

  assert!(user > 0, "a password of eight characters takes the invitation");
}

// An invitation used by an account that waits for its machine answers that account's connection as its acceptance
// answered it, so a person who left the join page carries on; none before it is accepted, still while the
// administrator enabled the account with its machine unproven, since it signs in nowhere then, and none once its
// machine is proven (docs/accounts.md, 「Invitations and a person's machine」).
#[tokio::test]
async fn a_used_invitation_answers_its_waiting_account_s_connection_until_its_machine_is_proven() {
  ready();
  let stood = stood().await;
  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team })),
    Some((stood.head, "member")),
  )
  .await;
  let token = invite["token"].as_str().unwrap().to_owned();
  let path = format!("/invites/{token}/connection");
  let (status, said) = asked(&stood.app, Method::POST, &path, None, None).await;

  assert_eq!(status, StatusCode::CONFLICT, "{said}");
  assert_eq!(said["code"], "invite-open", "no connection before the invitation is accepted");

  let (status, accepted) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": "person-resumed", "password": "fixture-password" })),
    None,
  )
  .await;

  assert_eq!(status, StatusCode::CREATED, "{accepted}");

  let (status, again) = asked(&stood.app, Method::POST, &path, None, None).await;

  assert_eq!(status, StatusCode::OK, "{again}");
  for field in ["user", "agent", "credential", "hubUrl", "install"] {
    assert_eq!(again[field], accepted[field], "{field} as the acceptance answered it");
  }

  stood
    .scratch
    .run(
      r#"UPDATE "users" SET "is_enabled" = true WHERE "username" = $1"#,
      vec!["person-resumed".into()],
    )
    .await;

  let (status, enabled) = asked(&stood.app, Method::POST, &path, None, None).await;

  assert_eq!(
    status,
    StatusCode::OK,
    "an account enabled with its machine unproven still connects: {enabled}"
  );

  stood
    .scratch
    .run(
      r#"UPDATE "user_nodes" SET "proven_at" = 1 WHERE "user_id" = (SELECT "id" FROM "users" WHERE "username" = $1)"#,
      vec!["person-resumed".into()],
    )
    .await;

  let (status, said) = asked(&stood.app, Method::POST, &path, None, None).await;

  assert_eq!(status, StatusCode::CONFLICT, "{said}");
  assert_eq!(said["code"], "account-active", "no connection once the account's machine is proven");
}

// The invitation of an account that waits for its machine stays listed for its maker, marked waiting, so its link can
// be handed on again; renewed by the administrator alone, never by its maker or anyone else, it takes a fresh token and
// its old link opens nothing; once the machine is proven it leaves the list and is renewed no more (docs/accounts.md,
// 「Invitations and a person's machine」).
#[tokio::test]
async fn an_invitation_whose_account_waits_is_listed_and_renewed_with_a_fresh_token() {
  ready();
  let stood = stood().await;
  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team })),
    Some((stood.head, "member")),
  )
  .await;
  let token = invite["token"].as_str().unwrap().to_owned();
  let (status, accepted) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": "person-renewed", "password": "fixture-password" })),
    None,
  )
  .await;

  assert_eq!(status, StatusCode::CREATED, "{accepted}");

  let (_, listed) = asked(&stood.app, Method::GET, "/invites", None, Some((stood.head, "member"))).await;
  let row = listed["invites"].as_array().unwrap().iter().find(|one| one["token"] == token).cloned();

  assert_eq!(row.map(|row| row["state"].clone()), Some(json!("waiting")), "{listed}");

  let renewal = format!("/invites/{token}/renewal");
  let (status, refused) =
    asked(&stood.app, Method::POST, &renewal, None, Some((stood.member, "member"))).await;

  assert_eq!(status, StatusCode::FORBIDDEN, "{refused}");

  let (status, refused) =
    asked(&stood.app, Method::POST, &renewal, None, Some((stood.head, "member"))).await;

  assert_eq!(
    status,
    StatusCode::FORBIDDEN,
    "its maker renews it no more once it made an account: {refused}"
  );

  let (status, renewed) = asked(&stood.app, Method::POST, &renewal, None, Some((1, "administrator"))).await;
  let fresh = renewed["token"].as_str().unwrap().to_owned();

  assert_eq!(status, StatusCode::OK, "{renewed}");
  assert_ne!(fresh, token);
  assert_eq!(renewed["state"], "waiting");
  assert_eq!(
    asked(&stood.app, Method::POST, &format!("/invites/{token}/connection"), None, None)
      .await
      .0,
    StatusCode::NOT_FOUND,
    "the old link opens nothing"
  );

  let (status, connection) =
    asked(&stood.app, Method::POST, &format!("/invites/{fresh}/connection"), None, None).await;

  assert_eq!(status, StatusCode::OK, "{connection}");
  assert_eq!(connection["user"], accepted["user"]);

  stood
    .scratch
    .run(
      r#"UPDATE "user_nodes" SET "proven_at" = 1 WHERE "user_id" = (SELECT "id" FROM "users" WHERE "username" = $1)"#,
      vec!["person-renewed".into()],
    )
    .await;

  let (status, said) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{fresh}/renewal"),
    None,
    Some((1, "administrator")),
  )
  .await;

  assert_eq!(
    (status, said["code"].clone()),
    (StatusCode::CONFLICT, json!("account-active")),
    "{said}"
  );

  let (_, listed) = asked(&stood.app, Method::GET, "/invites", None, Some((stood.head, "member"))).await;

  assert!(
    listed["invites"].as_array().unwrap().iter().all(|one| one["token"] != fresh),
    "{listed}"
  );
}

// A machine proven from the organisation screen enables an account an invitation made that waited for it, as the
// invitation's own proof does, and answers it active; an account disabled once its machine was proven stays disabled
// (docs/accounts.md, 「Desktop pairing」).
#[tokio::test]
async fn a_machine_proven_from_the_organisation_screen_enables_an_account_that_waited_for_it() {
  ready();
  let stood = stood().await;
  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team })),
    Some((stood.head, "member")),
  )
  .await;
  let token = invite["token"].as_str().unwrap().to_owned();
  let (_, accepted) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": "person-proven", "password": "fixture-password" })),
    None,
  )
  .await;
  let user = accepted["user"].as_str().unwrap().to_owned();
  let agent = accepted["agent"].as_str().unwrap().to_owned();
  let proof = format!("/users/{user}/node/proof");
  let enabled = |user: String| {
    let db = stood.scratch.db().clone();
    async move {
      one(
        &db,
        r#"SELECT "is_enabled" FROM "users" WHERE "id" = $1::bigint"#,
        vec![user.parse::<i64>().unwrap().into()],
      )
      .await
      .unwrap()
      .unwrap()
      .try_get::<bool>("", "is_enabled")
      .unwrap()
    }
  };

  let (_, unheld) = asked(&stood.app, Method::POST, &proof, None, None).await;

  assert_eq!(
    (unheld["active"].clone(), enabled(user.clone()).await),
    (json!(false), false),
    "{unheld}"
  );

  stood.hub.attach(&agent, DESKTOP);

  let (_, held) = asked(&stood.app, Method::POST, &proof, None, None).await;

  assert_eq!((held["active"].clone(), enabled(user.clone()).await), (json!(true), true), "{held}");

  stood
    .scratch
    .run(
      r#"UPDATE "users" SET "is_enabled" = false WHERE "id" = $1::bigint"#,
      vec![user.parse::<i64>().unwrap().into()],
    )
    .await;

  let (_, again) = asked(&stood.app, Method::POST, &proof, None, None).await;

  assert_eq!((again["active"].clone(), enabled(user).await), (json!(false), false), "{again}");
}

// An account in use whose machine the administrator took away is no longer reached by its old invitation once that
// invitation's span is over: its link answers no connection, it leaves the list, the administrator renews it no more,
// and a proof of a machine bound to it enables nothing for it; within the span it still waits (docs/accounts.md,
// 「Invitations and a person's machine」).
#[tokio::test]
async fn an_account_past_its_invitation_s_span_is_reached_by_its_link_no_more() {
  ready();
  let stood = stood().await;
  let (_, invite) = asked(
    &stood.app,
    Method::POST,
    "/invites",
    Some(json!({ "unit": stood.team })),
    Some((stood.head, "member")),
  )
  .await;
  let token = invite["token"].as_str().unwrap().to_owned();
  let (_, accepted) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/accept"),
    Some(json!({ "name": "person-past", "password": "fixture-password" })),
    None,
  )
  .await;
  let user = accepted["user"].as_str().unwrap().parse::<i64>().unwrap();
  let connection = format!("/invites/{token}/connection");

  stood
    .scratch
    .run(r#"UPDATE "users" SET "is_enabled" = true WHERE "id" = $1"#, vec![user.into()])
    .await;
  assert_eq!(
    asked(&stood.app, Method::POST, &connection, None, None).await.0,
    StatusCode::OK,
    "within its span it waits"
  );

  stood
    .scratch
    .run(
      r#"UPDATE "user_invites" SET "expires_at" = 1 WHERE "token" = $1"#,
      vec![token.clone().into()],
    )
    .await;

  let (status, said) = asked(&stood.app, Method::POST, &connection, None, None).await;

  assert_eq!(
    (status, said["code"].clone()),
    (StatusCode::CONFLICT, json!("account-active")),
    "{said}"
  );

  let (_, listed) = asked(&stood.app, Method::GET, "/invites", None, Some((stood.head, "member"))).await;

  assert!(
    listed["invites"].as_array().unwrap().iter().all(|one| one["token"] != token.as_str()),
    "{listed}"
  );

  let (status, said) = asked(
    &stood.app,
    Method::POST,
    &format!("/invites/{token}/renewal"),
    None,
    Some((1, "administrator")),
  )
  .await;

  assert_eq!(
    (status, said["code"].clone()),
    (StatusCode::CONFLICT, json!("account-active")),
    "a renewal opens no fresh span for it: {said}"
  );

  // Disabled since, a machine of its attaching enables it no more.
  stood
    .scratch
    .run(r#"UPDATE "users" SET "is_enabled" = false WHERE "id" = $1"#, vec![user.into()])
    .await;
  stood.hub.attach(accepted["agent"].as_str().unwrap(), DESKTOP);

  let (_, proof) = asked(&stood.app, Method::POST, &format!("/users/{user}/node/proof"), None, None).await;

  assert_eq!(proof["active"], json!(false), "{proof}");
}
