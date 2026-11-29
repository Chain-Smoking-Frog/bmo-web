//! Who lets a person into a room and takes one out (docs/accounts.md, 「A room's callers」): every member lets in, its
//! opener or a head of the opener's unit takes out, within the room's company, and the administrator only where he is
//! named so or no account and no unit leads the room; and a sender linked to a user by the administrator alone.

use std::collections::HashMap;
use std::sync::Arc;

use crate::support::{OWNER, ROOM, Scratch, console_hash, ready};
use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::one;
use bmo_web_server::receiver::MemberRights;
use bmo_web_server::routes::in_force;
use bmo_web_server::users::set_sign_in;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

const TOKEN: &str = "the server's token";

async fn unit(scratch: &Scratch, name: &str, parent: Option<i32>) -> i32 {
  one(
    scratch.db(),
    r#"INSERT INTO "organizations" ("name", "parent_id") VALUES ($1, $2) RETURNING "id""#,
    vec![name.into(), parent.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get::<i32>("", "id")
  .unwrap()
}

async fn placed(scratch: &Scratch, name: &str, unit: i32, administrator: bool) -> i32 {
  let user = set_sign_in(scratch.db(), name, "the password", administrator).await.unwrap().user;

  scratch
    .run(
      r#"UPDATE "users" SET "organization_id" = $1 WHERE "id" = $2"#,
      vec![unit.into(), user.into()],
    )
    .await;

  user
}

async fn sent(
  app: &Router,
  method: Method,
  path: &str,
  role: Option<&str>,
  body: Option<Value>,
) -> (StatusCode, Value) {
  let mut request = Request::builder()
    .method(method)
    .uri(path)
    .header("x-real-ip", "127.0.0.1")
    .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"));

  if let Some(role) = role {
    request = request.header("owner-role", role);
  }

  let request = match body {
    Some(body) => request
      .header(header::CONTENT_TYPE, "application/json")
      .body(Body::from(body.to_string()))
      .unwrap(),
    None => request.body(Body::empty()).unwrap(),
  };
  let answer = app.clone().oneshot(request).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();
  let said = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() };

  (status, said)
}

#[tokio::test]
async fn a_person_is_let_into_a_room_by_its_opener_or_a_head_of_the_openers_unit_within_its_company() {
  ready();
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

  let company = unit(&scratch, "company-a", None).await;
  let centre = unit(&scratch, "centre-a", Some(company)).await;
  let team = unit(&scratch, "team-a", Some(centre)).await;
  let elsewhere = unit(&scratch, "team-b", Some(company)).await;
  let other = unit(&scratch, "company-b", None).await;
  let opener = placed(&scratch, "opener-a", team, false).await;
  let colleague = placed(&scratch, "colleague-a", elsewhere, false).await;
  let head = placed(&scratch, "head-a", centre, false).await;
  let outsider = placed(&scratch, "outsider", other, false).await;
  let admin = placed(&scratch, "admin-a", other, true).await;

  scratch
    .run(
      r#"INSERT INTO "relation_tuples"
           ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
         VALUES ('organization', $1, 'manager', 'user', $2, '')"#,
      vec![centre.to_string().into(), head.to_string().into()],
    )
    .await;
  // The room was opened by the opener, whose own BMO leads it.
  scratch.rooms.leaders.lock().unwrap().insert(ROOM, vec![opener]);

  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();
  // Taking out, the act asked about where none is named.
  let entry = |actor: i32, user: i32, room: i64| json!({ "room": room, "actor": actor.to_string(), "user": user.to_string() });
  let allowed = |said: (StatusCode, Value)| {
    assert_eq!(said.0, StatusCode::OK, "{}", said.1);
    said.1["allowed"].as_bool().unwrap()
  };

  // The opener lets a colleague of another unit in, with no consent of that unit's head.
  let said = sent(&app, Method::POST, "/checks/entry", None, Some(entry(opener, colleague, ROOM))).await;

  assert_eq!(said.1["grant"], json!(format!("bmo_room:{ROOM}#entry")));
  assert!(allowed(said));
  // A head of the opener's unit may; a member who neither opened it nor heads the opener's unit may not.
  assert!(allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(entry(head, colleague, ROOM))).await
  ));
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(entry(colleague, head, ROOM))).await
  ));
  // Nobody lets a person of another company in.
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(entry(opener, outsider, ROOM))).await
  ));
  // The administrator, neither leading the room nor heading its leader's unit, acts on nobody in it.
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(entry(admin, colleague, ROOM))).await
  ));

  // A room no account and no unit leads is the administrator's to act in, bounded by his own company as any actor's is.
  let leaderless = ROOM - 1;

  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(entry(head, colleague, leaderless))).await
  ));
  assert!(allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(entry(admin, outsider, leaderless))).await
  ));
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(entry(admin, colleague, leaderless))).await
  ));

  // Named a head of the opener's unit, the administrator acts in the room as a head does, within its company.
  scratch
    .run(
      r#"INSERT INTO "relation_tuples"
           ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
         VALUES ('organization', $1, 'manager', 'user', $2, '')"#,
      vec![centre.to_string().into(), admin.to_string().into()],
    )
    .await;
  assert!(allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(entry(admin, colleague, ROOM))).await
  ));
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(entry(admin, outsider, ROOM))).await
  ));

  let missing = sent(&app, Method::POST, "/checks/entry", None, Some(entry(opener, 9999, ROOM))).await;

  assert_eq!(missing.0, StatusCode::NOT_FOUND);
}

/// A stand-in agency filing supervisors under organisation units, by name.
struct Filed(HashMap<String, i32>);

#[async_trait::async_trait]
impl bmo_web_server::agency::Agency for Filed {
  async fn register_supply(&self, _url: &str, _token: &str) -> Result<(), bmo_web_server::Refusal> {
    Ok(())
  }

  async fn supply_roads(&self, _user: &str) -> Result<Vec<String>, bmo_web_server::Refusal> {
    Ok(Vec::new())
  }

  async fn supervisor_units(&self) -> Option<HashMap<String, i32>> {
    Some(self.0.clone())
  }
}

#[tokio::test]
async fn a_room_an_organisation_unit_leads_is_its_heads_to_let_people_into_and_never_the_administrators() {
  ready();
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

  let company = unit(&scratch, "company-a", None).await;
  let team = unit(&scratch, "team-a", Some(company)).await;
  let head = placed(&scratch, "head-a", company, false).await;
  let colleague = placed(&scratch, "colleague-a", company, false).await;
  let admin = placed(&scratch, "admin-a", company, true).await;

  scratch
    .run(
      r#"INSERT INTO "relation_tuples"
           ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
         VALUES ('organization', $1, 'manager', 'user', $2, '')"#,
      vec![team.to_string().into(), head.to_string().into()],
    )
    .await;

  // One room the receiver says the team leads; one naming the team's supervisor, which the agency files under the
  // team while the receiver names no unit; and one naming a supervisor filed under no unit, which no one leads.
  let named = ROOM;
  let filed = ROOM - 1;
  let unled = ROOM - 2;

  scratch.rooms.units.lock().unwrap().insert(named, vec![team]);
  scratch.rooms.supervisors.lock().unwrap().insert(filed, vec!["agent-team".to_owned()]);
  scratch.rooms.supervisors.lock().unwrap().insert(unled, vec!["agent-free".to_owned()]);

  let agency = Filed(HashMap::from([("agent-team".to_owned(), team)]));
  let app = in_force(scratch.service.clone().calling_agency(Arc::new(agency)), TOKEN.into())
    .await
    .unwrap();
  let asked = |actor: i32, room: i64| json!({ "room": room, "actor": actor.to_string(), "user": colleague.to_string(), "act": "let-in" });
  let allowed = |said: (StatusCode, Value)| {
    assert_eq!(said.0, StatusCode::OK, "{}", said.1);
    said.1["allowed"].as_bool().unwrap()
  };

  for room in [named, filed] {
    assert!(allowed(sent(&app, Method::POST, "/checks/entry", None, Some(asked(head, room))).await));
    assert!(!allowed(
      sent(&app, Method::POST, "/checks/entry", None, Some(asked(admin, room))).await
    ));
  }
  assert!(allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(admin, unled))).await
  ));
}

/// A stand-in agency that refuses every read of its supervisors, answered at the address returned.
async fn failing_agency() -> String {
  let app =
    Router::new().route("/supervisors", axum::routing::get(|| async { StatusCode::INTERNAL_SERVER_ERROR }));
  let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
  let address = format!("http://{}", listener.local_addr().unwrap());

  tokio::spawn(async move { axum::serve(listener, app).await });

  address
}

#[tokio::test]
async fn a_room_naming_a_supervisor_counts_as_led_where_no_agency_can_say_whom_it_is_filed_under() {
  ready();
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

  let company = unit(&scratch, "company-a", None).await;
  let colleague = placed(&scratch, "colleague-a", company, false).await;
  let admin = placed(&scratch, "admin-a", company, true).await;

  // The receiver names no unit leading the room and no account owns the supervisor it names.
  scratch.rooms.supervisors.lock().unwrap().insert(ROOM, vec!["agent-team".to_owned()]);

  let failing =
    bmo_web_server::agency::AgencyClient::new(&failing_agency().await, "the agency's token").unwrap();
  let agencies: [Arc<dyn bmo_web_server::agency::Agency>; 2] =
    [Arc::new(bmo_web_server::agency::NoAgency), Arc::new(failing)];
  let asked =
    json!({ "room": ROOM, "actor": admin.to_string(), "user": colleague.to_string(), "act": "let-in" });

  for agency in agencies {
    let app = in_force(scratch.service.clone().calling_agency(agency), TOKEN.into()).await.unwrap();
    let said = sent(&app, Method::POST, "/checks/entry", None, Some(asked.clone())).await;

    assert_eq!(said.0, StatusCode::OK, "{}", said.1);
    assert_eq!(said.1["allowed"], json!(false));
  }
}

#[tokio::test]
async fn every_member_of_a_room_lets_a_person_in_and_only_its_leaders_and_their_heads_take_one_out() {
  ready();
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

  let company = unit(&scratch, "company-a", None).await;
  let other = unit(&scratch, "company-b", None).await;
  let opener = placed(&scratch, "opener-a", company, false).await;
  let member = placed(&scratch, "member-a", company, false).await;
  let guest = placed(&scratch, "guest-a", company, false).await;
  let stranger = placed(&scratch, "stranger-a", company, false).await;
  let outsider = placed(&scratch, "outsider", other, false).await;

  scratch.rooms.leaders.lock().unwrap().insert(ROOM, vec![opener]);
  scratch.rooms.members.lock().unwrap().insert(ROOM, vec![opener, member]);

  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();
  let asked = |actor: i32, user: i32, act: &str| json!({ "room": ROOM, "actor": actor.to_string(), "user": user.to_string(), "act": act });
  let allowed = |said: (StatusCode, Value)| {
    assert_eq!(said.0, StatusCode::OK, "{}", said.1);
    said.1["allowed"].as_bool().unwrap()
  };

  // A member who did not open the room lets a person of its company in, and takes nobody out.
  assert!(allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(member, guest, "let-in"))).await
  ));
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(member, opener, "take-out"))).await
  ));
  // The opener takes a member out.
  assert!(allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(opener, member, "take-out"))).await
  ));
  // A member lets nobody of another company in, and one who is no member lets nobody in.
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(member, outsider, "let-in"))).await
  ));
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(stranger, guest, "let-in"))).await
  ));

  // A manager's grant of the let-in right reaches a person who is no member, and a grant of the take-out right
  // lets a member take one out, the baseline alone could not. The grant never reaches past the room's company.
  scratch.rooms.grants.lock().unwrap().insert(
    (ROOM, stranger),
    MemberRights {
      let_in: true,
      take_out: false,
    },
  );
  assert!(allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(stranger, guest, "let-in"))).await
  ));
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(stranger, outsider, "let-in"))).await
  ));
  // A let-in grant carries no take-out act.
  assert!(!allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(stranger, opener, "take-out"))).await
  ));
  scratch.rooms.grants.lock().unwrap().insert(
    (ROOM, member),
    MemberRights {
      let_in: false,
      take_out: true,
    },
  );
  assert!(allowed(
    sent(&app, Method::POST, "/checks/entry", None, Some(asked(member, opener, "take-out"))).await
  ));

  let unknown = sent(&app, Method::POST, "/checks/entry", None, Some(asked(member, guest, "invite"))).await;

  assert_eq!(unknown.0, StatusCode::BAD_REQUEST);
}

/// A request carrying the owner headers named, `Owner-Key` and `Owner-Role` each where given.
async fn sent_by(
  app: &Router,
  method: Method,
  path: &str,
  key: Option<i32>,
  role: Option<&str>,
) -> (StatusCode, Value) {
  let mut request = Request::builder()
    .method(method)
    .uri(path)
    .header("x-real-ip", "127.0.0.1")
    .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"));

  if let Some(key) = key {
    request = request.header("owner-key", key.to_string());
  }
  if let Some(role) = role {
    request = request.header("owner-role", role);
  }

  let answer = app.clone().oneshot(request.body(Body::empty()).unwrap()).await.unwrap();
  let status = answer.status();
  let bytes = answer.into_body().collect().await.unwrap().to_bytes();

  (
    status,
    if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() },
  )
}

#[tokio::test]
async fn a_platform_administrator_links_a_sender_to_a_user_once_and_never_moves_one_linked_elsewhere() {
  ready();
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

  let company = unit(&scratch, "company-a", None).await;
  let member = placed(&scratch, "member-a", company, false).await;
  let another = placed(&scratch, "member-b", company, false).await;
  let admin = placed(&scratch, "admin-a", company, true).await;
  let app = in_force(scratch.service.clone(), TOKEN.into()).await.unwrap();
  let identity: i64 = 9_000_000_000_001;
  let path = |user: i32| format!("/users/{user}/senders/{identity}");

  // Standing is sumida's word on the user `Owner-Key` names: a member is refused whatever role the call claims, and
  // so is a call naming nobody.
  assert_eq!(
    sent_by(&app, Method::PUT, &path(member), Some(member), Some("administrator")).await.0,
    StatusCode::FORBIDDEN
  );
  assert_eq!(
    sent_by(&app, Method::PUT, &path(member), None, Some("administrator")).await.0,
    StatusCode::FORBIDDEN
  );
  assert_eq!(
    sent_by(&app, Method::PUT, &path(member), Some(admin), None).await.0,
    StatusCode::NO_CONTENT
  );
  // Asked again, the link stands as it was.
  assert_eq!(
    sent_by(&app, Method::PUT, &path(member), Some(admin), None).await.0,
    StatusCode::NO_CONTENT
  );

  let senders = sent(&app, Method::GET, &format!("/users/{member}/senders"), None, None).await;

  assert_eq!(senders.1["senders"], json!([identity]));

  let moved = sent_by(&app, Method::PUT, &path(another), Some(admin), None).await;

  assert_eq!(moved.0, StatusCode::CONFLICT);
  assert_eq!(moved.1["code"], json!("sender-linked"));
  assert_eq!(
    sent_by(&app, Method::PUT, &path(9999), Some(admin), None).await.0,
    StatusCode::NOT_FOUND
  );
}
