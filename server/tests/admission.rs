//! Who may call the service (docs/accounts.md, 「Where it answers」), and the relations the service declares for itself
//! (`relations.toml`): the server's token and a unit's key both admit a call, a key admits it only by the relation its
//! declaration holds, a call naming no person is the account model's reader only where its key holds it, and a link made
//! holds its relation until it is used or taken back.

use std::path::Path;

use crate::support::{Scratch, console_hash, ready};
use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bmo_web_client::InviteAsk;
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::designed::{OWN, declare_own, read_lines};
use bmo_web_server::invites::make;
use bmo_web_server::link_grants::{backfill, invite_object, revoke_invite};
use bmo_web_server::routes::in_force;
use bmo_web_server::users::set_sign_in;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use sha2::{Digest, Sha256};
use tower::ServiceExt;

const TOKEN: &str = "the server's token";
const AGENCY_KEY: &str = "key of the agency";
const STRANGER_KEY: &str = "key of a stranger";
const RECEIVER_KEY: &str = "key of the receiver";

/// How a test presents itself: the server's token, a key as `Caller-Key`, a key as the bearer, a person.
#[derive(Default, Clone)]
struct Presented {
  token: bool,
  caller_key: Option<&'static str>,
  bearer_key: Option<&'static str>,
  person: Option<i32>,
}

fn kept(folder: &Path, namespace: &str, key: &str) {
  std::fs::write(folder.join(format!("{namespace}.token")), format!("{key}\n")).unwrap();
}

struct World {
  scratch: Scratch,
  app: Router,
  boss: i32,
  member: i32,
  _folder: tempfile::TempDir,
}

/// A service with the model in force, its own relations declared, and two units' keys: one a unit `relations.toml`
/// names, one it does not.
async fn world() -> World {
  ready();
  let scratch = Scratch::new().await;
  let folder = tempfile::tempdir().unwrap();

  scratch.console_account("boss", &console_hash("the password")).await;
  let moved = run_move(scratch.db(), MoveAsk::default()).await.unwrap();
  let boss = moved.administrator.expect("the move names the administrator");
  let member = set_sign_in(scratch.db(), "member-a", "member password", false).await.unwrap().user;

  kept(folder.path(), "agency", AGENCY_KEY);
  kept(folder.path(), "agent-a", STRANGER_KEY);
  kept(folder.path(), "receiver", RECEIVER_KEY);

  let service = scratch.service.clone().reading_identities(folder.path().to_owned());

  declare_own(&service).await.expect("the service's own relations are written");

  let app = in_force(service, TOKEN.into()).await.unwrap();

  World {
    scratch,
    app,
    boss,
    member,
    _folder: folder,
  }
}

async fn send(
  app: &Router,
  method: Method,
  path: &str,
  presented: &Presented,
  body: Value,
) -> (StatusCode, Value) {
  let mut request = Request::builder()
    .method(method)
    .uri(path)
    .header("x-real-ip", "127.0.0.1")
    .header(header::CONTENT_TYPE, "application/json");

  if presented.token {
    request = request.header(header::AUTHORIZATION, format!("Bearer {TOKEN}"));
  }
  if let Some(key) = presented.bearer_key {
    request = request.header(header::AUTHORIZATION, format!("Bearer {key}"));
  }
  if let Some(key) = presented.caller_key {
    request = request.header("caller-key", key);
  }
  if let Some(person) = presented.person {
    request = request.header("owner-key", person.to_string());
  }

  let answer = app.clone().oneshot(request.body(Body::from(body.to_string())).unwrap()).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();

  (
    status,
    if bytes.is_empty() {
      Value::Null
    } else {
      serde_json::from_slice(&bytes).unwrap_or(Value::Null)
    },
  )
}

fn token() -> Presented {
  Presented {
    token: true,
    ..Presented::default()
  }
}

fn key_alone(key: &'static str) -> Presented {
  Presented {
    caller_key: Some(key),
    ..Presented::default()
  }
}

async fn holds(app: &Router, subject: &str, relation: &str, object: &str) -> bool {
  let (status, said) = send(
    app,
    Method::POST,
    "/relations/check",
    &token(),
    json!({ "subject": subject, "relation": relation, "object": object }),
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{said}");

  said["allowed"].as_bool().unwrap()
}

/// What `hashed` makes of a token: its SHA-256 in lower-case hex.
fn hash(token: &str) -> String {
  Sha256::digest(token.as_bytes()).iter().map(|byte| format!("{byte:02x}")).collect()
}

#[test]
fn the_service_s_own_relations_read_in_its_namespace_with_subjects_a_declaration_takes() {
  let lines = read_lines(OWN).expect("relations.toml reads");

  assert!(!lines.is_empty());

  for line in &lines {
    assert!(line.object.starts_with("web/"), "{} {} {}", line.subject, line.relation, line.object);
    assert!(!line.why.trim().is_empty(), "{} says no why", line.object);

    let taken = matches!(line.subject.as_str(), "public:anyone" | "user:*" | "system:root")
      || line.subject.starts_with("service:")
      || line.subject.contains('/');

    assert!(taken, "{} is no subject a declaration takes", line.subject);
  }
}

#[tokio::test]
async fn the_service_writes_its_own_relations_as_a_declaration_does_and_again_changes_nothing() {
  let world = world().await;

  assert!(holds(&world.app, "service:agency", "member", "web/account-service:root").await);
  assert!(holds(&world.app, "service:agency", "act_for", "web/user:7").await);
  assert!(holds(&world.app, "service:receiver", "viewer", "web/watching:root").await);
  assert!(!holds(&world.app, "service:receiver", "editor", "web/watching:root").await);
  assert!(holds(&world.app, "service:agent-a", "viewer", "web/health:root").await);
  assert!(!holds(&world.app, "service:agent-a", "member", "web/account-service:root").await);

  let before = world.scratch.count(r#"SELECT count(*) FROM "relation_tuples""#, vec![]).await;

  declare_own(&world.scratch.service).await.unwrap();

  assert_eq!(world.scratch.count(r#"SELECT count(*) FROM "relation_tuples""#, vec![]).await, before);
}

#[tokio::test]
async fn the_server_s_token_still_admits_and_a_call_with_neither_token_nor_key_is_refused() {
  let world = world().await;

  let (status, _) = send(&world.app, Method::GET, "/users", &token(), Value::Null).await;
  assert_eq!(status, StatusCode::OK);

  let (status, _) = send(&world.app, Method::GET, "/users", &Presented::default(), Value::Null).await;
  assert_eq!(status, StatusCode::UNAUTHORIZED);

  let wrong = Presented {
    bearer_key: Some("a key nobody holds"),
    ..Presented::default()
  };
  let (status, _) = send(&world.app, Method::GET, "/users", &wrong, Value::Null).await;
  assert_eq!(status, StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn a_key_the_declaration_holds_passes_by_header_or_as_the_bearer_and_one_it_does_not_is_refused() {
  let world = world().await;

  for presented in [
    key_alone(AGENCY_KEY),
    Presented {
      bearer_key: Some(AGENCY_KEY),
      ..Presented::default()
    },
  ] {
    let (status, said) = send(&world.app, Method::GET, "/users", &presented, Value::Null).await;
    assert_eq!(status, StatusCode::OK, "{said}");
  }

  // A key known to the service whose unit holds nothing is refused, with the token or without it.
  let (status, _) = send(&world.app, Method::GET, "/users", &key_alone(STRANGER_KEY), Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, _) =
    send(&world.app, Method::GET, "/accounts/model", &key_alone(STRANGER_KEY), Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn a_route_of_a_class_asks_its_class_and_not_the_door() {
  let world = world().await;

  // The agency is a member of the door, which the watching's route does not ask: it asks the watching's own class.
  let (status, _) = send(&world.app, Method::GET, "/watching", &key_alone(AGENCY_KEY), Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN);

  // A unit written to read the watching, as the receiver's relation is, passes.
  let (status, said) = send(
    &world.app,
    Method::PUT,
    "/relations",
    &token(),
    json!({ "subject": "service:agent-a", "relation": "viewer", "object": "web/watching:root" }),
  )
  .await;
  assert_eq!(status, StatusCode::NO_CONTENT, "{said}");

  let (status, said) =
    send(&world.app, Method::GET, "/watching", &key_alone(STRANGER_KEY), Value::Null).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let (status, _) =
    send(&world.app, Method::PUT, "/watching", &key_alone(STRANGER_KEY), json!({ "rooms": [] })).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn a_call_naming_no_person_reads_the_account_model_only_where_its_key_holds_it() {
  let world = world().await;
  let stranger_with_token = Presented {
    token: true,
    caller_key: Some(STRANGER_KEY),
    ..Presented::default()
  };
  let agency_with_token = Presented {
    token: true,
    caller_key: Some(AGENCY_KEY),
    ..Presented::default()
  };

  // The token with a key whose unit does not hold the model is no unit's own call, and an administrator it is not.
  let (status, _) = send(&world.app, Method::GET, "/users", &stranger_with_token, Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, said) = send(&world.app, Method::GET, "/users", &agency_with_token, Value::Null).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let (status, _) = send(&world.app, Method::GET, "/units", &stranger_with_token, Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN);

  // A unit that may act for the people and names the administrator reads as that person does.
  let (status, _) = send(
    &world.app,
    Method::GET,
    "/users",
    &Presented {
      person: Some(world.boss),
      ..agency_with_token.clone()
    },
    Value::Null,
  )
  .await;
  assert_eq!(status, StatusCode::OK);
}

#[tokio::test]
async fn a_key_acts_for_the_people_it_was_given_and_for_no_one_where_it_was_given_none() {
  let world = world().await;
  let agency = Presented {
    token: true,
    caller_key: Some(AGENCY_KEY),
    person: Some(world.member),
    ..Presented::default()
  };
  let stranger = Presented {
    token: true,
    caller_key: Some(STRANGER_KEY),
    person: Some(world.member),
    ..Presented::default()
  };
  let path = format!("/users/{}/profile", world.member);

  let (status, said) = send(&world.app, Method::GET, &path, &agency, Value::Null).await;
  assert_ne!(status, StatusCode::FORBIDDEN, "{said}");
  let (status, said) = send(&world.app, Method::GET, &path, &stranger, Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
  assert!(said["error"].as_str().unwrap().contains("act_for"), "{said}");

  // The server's token with no key stands as before, naming any person.
  let (status, said) = send(
    &world.app,
    Method::GET,
    &path,
    &Presented {
      token: true,
      person: Some(world.member),
      ..Presented::default()
    },
    Value::Null,
  )
  .await;
  assert_ne!(status, StatusCode::FORBIDDEN, "{said}");
}

#[tokio::test]
async fn the_channel_and_media_units_pass_the_door_and_read_no_account_model() {
  let world = world().await;
  let folder = world._folder.path();
  let units = [
    ("telegram", "key of the telegram provider"),
    ("kakaotalk", "key of the kakaotalk provider"),
    ("ms-teams", "key of the teams provider"),
    ("face", "key of the face"),
    ("eye", "key of the eye"),
    ("song", "key of the song service"),
    ("paint", "key of the paint tool"),
  ];

  for (unit, key) in units {
    kept(folder, unit, key);

    let ask = json!({
      "subject": format!("service:{unit}"),
      "relation": "member",
      "object": "web/account-service:root",
    });
    let (status, said) = send(&world.app, Method::POST, "/relations/check", &key_alone(key), ask).await;

    assert_eq!(status, StatusCode::OK, "{unit} {said}");
    assert_eq!(said["allowed"], true, "{unit}");

    let (status, _) = send(&world.app, Method::GET, "/users", &key_alone(key), Value::Null).await;

    assert_eq!(status, StatusCode::FORBIDDEN, "{unit}");
  }
}

#[tokio::test]
async fn an_invitation_s_link_holds_its_relation_until_the_invitation_is_renewed_or_taken_back() {
  let world = world().await;
  let db = world.scratch.db();
  let unit: i64 = world
    .scratch
    .count(
      r#"SELECT "organization_id"::bigint FROM "users" WHERE "id" = $1"#,
      vec![world.member.into()],
    )
    .await;
  let invite = make(
    db,
    world.boss,
    true,
    &InviteAsk {
      unit,
      head: false,
      hours: Some(1),
      full_name: None,
    },
  )
  .await
  .unwrap();
  let object = invite_object(&invite.token);
  let link = format!("link:{}", hash(&invite.token));

  assert!(holds(&world.app, &link, "viewer", &object).await);
  assert!(!holds(&world.app, &link, "editor", &object).await);
  assert!(!holds(&world.app, &format!("link:{}", hash("another token")), "viewer", &object).await);

  // A renewal gives the new link the relation and takes the old one's away.
  let (status, renewed) = send(
    &world.app,
    Method::POST,
    &format!("/invites/{}/renewal", invite.token),
    &Presented {
      token: true,
      person: Some(world.boss),
      ..Presented::default()
    },
    Value::Null,
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{renewed}");

  let fresh = renewed["token"].as_str().unwrap().to_owned();

  assert!(!holds(&world.app, &link, "viewer", &object).await);
  assert!(holds(&world.app, &format!("link:{}", hash(&fresh)), "viewer", &invite_object(&fresh)).await);

  // Taking it back takes its relation.
  let (status, _) = send(
    &world.app,
    Method::DELETE,
    &format!("/invites/{fresh}"),
    &Presented {
      token: true,
      person: Some(world.boss),
      ..Presented::default()
    },
    Value::Null,
  )
  .await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  assert!(!holds(&world.app, &format!("link:{}", hash(&fresh)), "viewer", &invite_object(&fresh)).await);
}

#[tokio::test]
async fn the_links_standing_before_relations_stood_are_given_theirs_once_at_the_start() {
  let world = world().await;
  let db = world.scratch.db();
  let unit: i64 = world
    .scratch
    .count(
      r#"SELECT "organization_id"::bigint FROM "users" WHERE "id" = $1"#,
      vec![world.member.into()],
    )
    .await;
  let invite = make(
    db,
    world.boss,
    true,
    &InviteAsk {
      unit,
      head: false,
      hours: None,
      full_name: None,
    },
  )
  .await
  .unwrap();
  let link = format!("link:{}", hash(&invite.token));
  let object = invite_object(&invite.token);

  // A link made before the relation stood has none; the row alone admits it, as it did.
  revoke_invite(db, &invite.token).await.unwrap();
  assert!(!holds(&world.app, &link, "viewer", &object).await);
  let (status, _) =
    send(&world.app, Method::GET, &format!("/invites/{}", invite.token), &token(), Value::Null).await;
  assert_eq!(status, StatusCode::OK);

  assert_eq!(backfill(db).await.unwrap(), 1);
  assert!(holds(&world.app, &link, "viewer", &object).await);
  assert_eq!(backfill(db).await.unwrap(), 0);
}

#[tokio::test]
async fn the_gate_s_and_the_attendance_s_calls_pass_on_the_declared_lines() {
  let world = world().await;
  let folder = world._folder.path();

  kept(folder, "gate", "key of the gate");
  kept(folder, "attendance", "key of the attendance");

  let administrator = Presented {
    person: Some(world.boss),
    ..token()
  };
  let (status, company) =
    send(&world.app, Method::POST, "/units", &administrator, json!({ "name": "A company" })).await;
  assert!(status.is_success(), "{status} {company}");

  let company = company["id"].clone();
  let company = company
    .as_i64()
    .map_or_else(|| company.as_str().unwrap().to_owned(), |id| id.to_string());

  for key in ["key of the gate", "key of the attendance"] {
    for person in [None, Some(world.member)] {
      let caller = Presented {
        token: true,
        caller_key: Some(key),
        person,
        ..Presented::default()
      };
      let (status, said) =
        send(&world.app, Method::GET, &format!("/units/{company}"), &caller, Value::Null).await;
      assert_eq!(status, StatusCode::OK, "{key} {person:?} {said}");
    }

    let member = Presented {
      token: true,
      caller_key: Some(key),
      person: Some(world.member),
      ..Presented::default()
    };
    let path = format!("/users/{}/posts", world.member);
    let (status, said) = send(&world.app, Method::GET, &path, &member, Value::Null).await;
    assert_eq!(status, StatusCode::OK, "{key} {said}");

    // Every company is the administrator's to list, asked in their name as the attendance asks it.
    let boss = Presented {
      token: true,
      caller_key: Some(key),
      person: Some(world.boss),
      ..Presented::default()
    };
    let (status, said) = send(&world.app, Method::GET, "/units", &boss, Value::Null).await;
    assert_eq!(status, StatusCode::OK, "{key} {said}");

    // The key alone holds the door, as it will once the token is taken away.
    let (status, said) =
      send(&world.app, Method::GET, &format!("/units/{company}"), &key_alone(key), Value::Null).await;
    assert_eq!(status, StatusCode::OK, "{key} {said}");
  }
}

#[tokio::test]
async fn the_secret_store_s_and_the_update_server_s_keys_alone_ask_on_the_declared_lines() {
  let world = world().await;

  for (unit, key) in [("secret", "key of the secret store"), ("update", "key of the update server")] {
    kept(world._folder.path(), unit, key);

    let asked = json!({
      "subject": format!("service:{unit}"),
      "relation": "member",
      "object": "web/account-service:root",
    });
    let (status, said) = send(&world.app, Method::POST, "/relations/check", &key_alone(key), asked).await;
    assert_eq!(status, StatusCode::OK, "{unit} {said}");
    assert_eq!(said["allowed"], true, "{unit}");
  }
}

#[tokio::test]
async fn the_receiver_reads_the_model_s_state_under_its_key_alone_and_runs_no_move() {
  let world = world().await;

  let (status, said) =
    send(&world.app, Method::GET, "/accounts/model", &key_alone(RECEIVER_KEY), Value::Null).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["inForce"], true);

  let (status, said) =
    send(&world.app, Method::POST, "/accounts/move", &key_alone(RECEIVER_KEY), json!({})).await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
}

#[tokio::test]
async fn a_named_person_reads_the_platform_s_default_and_the_secret_kinds_by_their_lines_alone() {
  let world = world().await;
  let person = Presented {
    person: Some(world.member),
    ..token()
  };

  for (path, object) in [
    ("/platform/agent", "web/platform-agent:root"),
    ("/secret-kinds", "web/secret-kinds:root"),
  ] {
    let (status, said) = send(&world.app, Method::GET, path, &person, Value::Null).await;
    assert_eq!(status, StatusCode::OK, "{said}");

    world
      .scratch
      .run(r#"DELETE FROM "relation_tuples" WHERE "resource_id" = $1"#, vec![object.into()])
      .await;

    let (status, said) = send(&world.app, Method::GET, path, &person, Value::Null).await;
    assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
    let (status, said) = send(&world.app, Method::GET, path, &token(), Value::Null).await;
    assert_eq!(status, StatusCode::OK, "{said}");
  }
}

#[tokio::test]
async fn the_work_units_keys_pass_in_a_person_s_name_and_the_remote_s_passes_the_door_alone() {
  // Each unit, whether it names a person to the account service, and whether it reads its users on its own.
  const UNITS: [(&str, bool, bool); 11] = [
    ("drive", false, false),
    ("mail", true, true),
    ("note", true, false),
    ("project", true, true),
    ("schedule", true, true),
    ("research", false, false),
    ("review", false, false),
    ("work", true, true),
    ("theater", false, true),
    ("voc", true, true),
    ("voice", false, false),
  ];

  let world = world().await;
  let folder = world._folder.path();
  let path = format!("/users/{}/posts", world.member);
  let user = format!("web/user:{}", world.member);
  let calling = |key: &'static str, person: Option<i32>| Presented {
    token: true,
    caller_key: Some(key),
    person,
    ..Presented::default()
  };
  let answer = |open: bool| if open { StatusCode::OK } else { StatusCode::FORBIDDEN };

  for (unit, acts, reads) in UNITS {
    let key: &'static str = format!("key of the {unit}").leak();
    kept(folder, unit, key);

    assert!(holds(&world.app, &format!("service:{unit}"), "member", "web/account-service:root").await);
    let (status, said) =
      send(&world.app, Method::GET, &path, &calling(key, Some(world.member)), Value::Null).await;
    assert_eq!(status, answer(acts), "{unit} {said}");
    let (status, said) = send(&world.app, Method::GET, "/users", &calling(key, None), Value::Null).await;
    assert_eq!(status, answer(reads), "{unit} {said}");
  }

  let key = "key of the remote";
  kept(folder, "remote", key);

  assert!(holds(&world.app, "service:remote", "member", "web/account-service:root").await);
  assert!(!holds(&world.app, "service:remote", "act_for", &user).await);
  let (status, _) =
    send(&world.app, Method::GET, &path, &calling(key, Some(world.member)), Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, _) = send(&world.app, Method::GET, "/users", &calling(key, None), Value::Null).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
}
