//! The platform administrator's permanent delete (docs/accounts.md, 「Deleting an account for good」, 「Deleting a
//! unit or a company」 and 「The removal record」): the read counts what the delete removes, each refusal in its
//! order, the secret spaces taken with the rows, another account's rows left standing, and the record kept.

use crate::support::secret_store::Secrets;
use crate::support::{Scratch, console_hash, ready};
use crate::tree::{placed_as, unit};
use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::one;
use bmo_web_server::routes::in_force;
use http_body_util::BodyExt;
use sea_orm::{ConnectionTrait, TransactionTrait};
use serde_json::{Value, json};
use tower::ServiceExt;

const TOKEN: &str = "the server's token";

/// The move's administrator's company, with a second administrator and a member in it; another company with a
/// division under it and a team under that, a person in the team; and a secret store stood in, with a space
/// planted for every account and unit and one for the platform.
struct World {
  scratch: Scratch,
  app: Router,
  secrets: Secrets,
  administrator: i32,
  second_administrator: i32,
  company: i32,
  member: i32,
  bystander: i32,
  other_company: i32,
  division: i32,
  team: i32,
  in_team: i32,
}

async fn world() -> World {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  run_move(scratch.db(), MoveAsk::default()).await.unwrap();
  let administrator = one(scratch.db(), r#"SELECT "id" FROM "users" WHERE "username" = 'boss'"#, vec![])
    .await
    .unwrap()
    .unwrap()
    .try_get::<i32>("", "id")
    .unwrap();
  let company = one(
    scratch.db(),
    r#"SELECT "organization_id" FROM "users" WHERE "id" = $1"#,
    vec![administrator.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get::<i32>("", "organization_id")
  .unwrap();
  let second_administrator = placed_as(&scratch, "second-boss", company, true).await;
  let member = placed_as(&scratch, "member-a", company, false).await;
  let bystander = placed_as(&scratch, "member-b", company, false).await;
  let other_company = unit(&scratch, "company-b", None).await;
  let division = unit(&scratch, "division-b", Some(other_company)).await;
  let team = unit(&scratch, "team-b", Some(division)).await;
  let in_team = placed_as(&scratch, "member-team", team, false).await;
  let secrets = Secrets::standing().await;

  secrets.planted(&format!("users/{member}"), &["token-a", "token-a.previous"]);
  secrets.planted(&format!("users/{bystander}"), &["token-b"]);
  secrets.planted(&format!("units/{team}"), &["unit-key"]);
  secrets.planted("root", &["platform-key"]);

  let service = scratch.service.clone().calling_secrets(secrets.client());
  let app = in_force(service, TOKEN.into()).await.unwrap();

  World {
    scratch,
    app,
    secrets,
    administrator,
    second_administrator,
    company,
    member,
    bystander,
    other_company,
    division,
    team,
    in_team,
  }
}

impl World {
  /// A request made for `user` in `role`.
  async fn as_role(
    &self,
    method: Method,
    path: &str,
    body: Option<Value>,
    user: i32,
    role: &str,
  ) -> (StatusCode, Value) {
    let request = Request::builder()
      .method(method)
      .uri(path)
      .header("x-real-ip", "127.0.0.1")
      .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"))
      .header(header::CONTENT_TYPE, "application/json")
      .header("owner-key", user.to_string())
      .header("owner-role", role)
      .body(body.map(|body| Body::from(body.to_string())).unwrap_or_else(Body::empty))
      .unwrap();
    let answer = self.app.clone().oneshot(request).await.unwrap();
    let status = answer.status();
    let bytes = answer.into_body().collect().await.unwrap().to_bytes();
    let said = if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() };

    (status, said)
  }

  async fn admin(&self, method: Method, path: &str, body: Option<Value>) -> (StatusCode, Value) {
    self.as_role(method, path, body, self.administrator, "administrator").await
  }

  async fn count(&self, sql: &str, user: i32) -> i64 {
    self.scratch.count(sql, vec![user.into()]).await
  }

  /// Rows of several kinds for `user`: a profile, a sender, a presence switch, an own photo switch,
  /// a thinking line switch, a pinned room, a sign-in, a post in `unit` and a grant.
  async fn rows_of(&self, user: i32, unit: i32, sender: i64) {
    let db = &self.scratch;

    db.run(
      r#"INSERT INTO "user_profiles" ("user_id", "job_title", "landline", "mobile", "email", "updated_at")
         VALUES ($1, 'a title', '', '', '', 1)"#,
      vec![user.into()],
    )
    .await;
    db.run(
      r#"INSERT INTO "user_senders" ("sender_id", "user_id", "linked_at") VALUES ($1, $2, 1)"#,
      vec![sender.into(), user.into()],
    )
    .await;
    db.run(
      r#"INSERT INTO "web_presence_hidden" ("user_id", "hidden_at") VALUES ($1, 1)"#,
      vec![user.into()],
    )
    .await;
    db.run(
      r#"INSERT INTO "web_own_photo_shown" ("user_name", "user_id", "shown_at")
         SELECT "username", "id", 1 FROM "users" WHERE "id" = $1"#,
      vec![user.into()],
    )
    .await;
    db.run(
      r#"INSERT INTO "web_room_thinking_hidden" ("user_name", "user_id", "hidden_at")
         SELECT "username", "id", 1 FROM "users" WHERE "id" = $1"#,
      vec![user.into()],
    )
    .await;
    db.run(
      r#"INSERT INTO "web_pinned_rooms" ("user_name", "user_id", "rooms", "updated_at")
         SELECT "username", "id", '[1]', 1 FROM "users" WHERE "id" = $1"#,
      vec![user.into()],
    )
    .await;
    db.run(
      r#"INSERT INTO "user_sign_ins" ("user_id", "signed_in_at") VALUES ($1, 1)"#,
      vec![user.into()],
    )
    .await;
    db.run(
      r#"INSERT INTO "relation_tuples"
           ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
         VALUES ('bmo_section', 'notes', 'read', 'user', $1, '')"#,
      vec![user.to_string().into()],
    )
    .await;
    db.run(
      r#"INSERT INTO "unit_posts" ("user_id", "unit_id", "role_id", "given_by", "given_at") VALUES ($1, $2, NULL, NULL, 1)"#,
      vec![user.into(), unit.into()],
    )
    .await;
  }
}

/// The counts a read answered, beside the counts a delete answered, as maps of whole numbers.
fn counts(said: &Value, field: &str) -> serde_json::Map<String, Value> {
  said[field].as_object().cloned().unwrap_or_default()
}

#[tokio::test]
async fn an_account_is_counted_refused_until_it_left_then_deleted_whole_and_recorded() {
  let world = world().await;
  let member = world.member;
  let bystander = world.bystander;

  world.rows_of(member, world.division, 9001).await;
  world.rows_of(bystander, world.division, 9002).await;

  let (status, read) = world.admin(Method::GET, &format!("/users/{member}/removal"), None).await;
  assert_eq!(status, StatusCode::OK, "{read}");
  assert_eq!(read["name"], "member-a");
  assert_eq!(read["left"], false);
  assert_eq!(read["refusal"], "not-left");
  assert_eq!(read["counts"]["profiles"], 1);
  assert_eq!(read["counts"]["senders"], 1);
  assert_eq!(read["counts"]["console-settings"], 4);
  assert_eq!(read["counts"]["posts"], 1);
  assert_eq!(read["counts"]["users"], 1);
  assert_eq!(read["counts"]["secrets"], 2);
  assert!(read["counts"]["grants"].as_i64().unwrap() >= 1, "{read}");

  let (status, refused) = world
    .admin(Method::DELETE, &format!("/users/{member}"), Some(json!({ "units": {} })))
    .await;
  assert_eq!(status, StatusCode::CONFLICT);
  assert_eq!(refused["code"], "not-left");
  assert!(world.secrets.stands(&format!("users/{member}")), "a refused delete removes nothing");

  let (status, _) = world.admin(Method::POST, &format!("/users/{member}/leave"), None).await;
  assert_eq!(status, StatusCode::NO_CONTENT);

  let (_, read) = world.admin(Method::GET, &format!("/users/{member}/removal"), None).await;
  assert_eq!(read["refusal"], Value::Null, "{read}");
  assert_eq!(read["counts"]["departures"], 1);

  let units = json!({ "units": { "agency": { "supervisors": 1 }, "web": { "forged": 7 } } });
  let (status, removed) = world.admin(Method::DELETE, &format!("/users/{member}"), Some(units)).await;
  assert_eq!(status, StatusCode::OK, "{removed}");
  assert_eq!(
    counts(&removed, "removed"),
    counts(&read, "counts"),
    "the delete removes what the read counted"
  );

  assert_eq!(world.count(r#"SELECT count(*) FROM "users" WHERE "id" = $1"#, member).await, 0);
  assert_eq!(
    world
      .count(r#"SELECT count(*) FROM "user_profiles" WHERE "user_id" = $1"#, member)
      .await,
    0
  );
  let own_photo = r#"SELECT count(*) FROM "web_own_photo_shown" WHERE "user_id" = $1"#;
  assert_eq!(world.count(own_photo, member).await, 0);
  assert_eq!(world.count(own_photo, bystander).await, 1);
  let room_thinking = r#"SELECT count(*) FROM "web_room_thinking_hidden" WHERE "user_id" = $1"#;
  assert_eq!(world.count(room_thinking, member).await, 0);
  assert_eq!(world.count(room_thinking, bystander).await, 1);
  let pinned_rooms = r#"SELECT count(*) FROM "web_pinned_rooms" WHERE "user_id" = $1"#;
  assert_eq!(world.count(pinned_rooms, member).await, 0);
  assert_eq!(world.count(pinned_rooms, bystander).await, 1);
  assert!(!world.secrets.stands(&format!("users/{member}")));

  // Another account's rows and space stand as they stood, and so does the platform's.
  assert_eq!(
    world
      .count(r#"SELECT count(*) FROM "user_profiles" WHERE "user_id" = $1"#, bystander)
      .await,
    1
  );
  assert_eq!(
    world
      .count(r#"SELECT count(*) FROM "unit_posts" WHERE "user_id" = $1"#, bystander)
      .await,
    1
  );
  assert_eq!(world.secrets.holds(&format!("users/{bystander}")), 1);
  assert!(world.secrets.stands("root"), "the platform's own space stands");

  // A removal already finished answers not found, both ways.
  let (status, _) = world.admin(Method::GET, &format!("/users/{member}/removal"), None).await;
  assert_eq!(status, StatusCode::NOT_FOUND);
  let (status, _) = world.admin(Method::DELETE, &format!("/users/{member}"), Some(json!({}))).await;
  assert_eq!(status, StatusCode::NOT_FOUND);

  // The record keeps what each unit handed over, and the service's own result under `web`, never the caller's.
  let (status, records) = world.admin(Method::GET, "/removals", None).await;
  assert_eq!(status, StatusCode::OK);
  let record = &records["removals"][0];
  assert_eq!(record["what"], "account");
  assert_eq!(record["subject"], member);
  assert_eq!(record["login"], "member-a");
  assert_eq!(record["by"], world.administrator.to_string());
  assert_eq!(record["id"], removed["record"]);
  assert_eq!(record["result"]["agency"]["supervisors"], 1);
  assert_eq!(record["result"]["web"], removed["removed"]);
}

#[tokio::test]
async fn an_account_removal_is_refused_in_its_order_and_to_anyone_but_an_administrator() {
  let world = world().await;
  let administrator = world.administrator;
  let second = world.second_administrator;

  let (_, own) = world.admin(Method::GET, &format!("/users/{administrator}/removal"), None).await;
  assert_eq!(own["refusal"], "own-account");
  let (status, refused) =
    world.admin(Method::DELETE, &format!("/users/{administrator}"), Some(json!({}))).await;
  assert_eq!((status, refused["code"].as_str()), (StatusCode::CONFLICT, Some("own-account")));

  // The account the data move made is no one's special: another administrator is refused it only as any account
  // that has not left.
  let (_, first) = world
    .as_role(Method::GET, &format!("/users/{administrator}/removal"), None, second, "administrator")
    .await;
  assert_eq!(first["refusal"], "not-left", "{first}");

  let (_, standing) = world.admin(Method::GET, &format!("/users/{second}/removal"), None).await;
  assert_eq!(standing["administrator"], true);
  assert_eq!(standing["refusal"], "not-left", "another administrator stands beside them");

  // A member, and a login naming the role but not held the platform administrator, are refused every route.
  for (user, role) in [(world.bystander, "member"), (world.bystander, "administrator")] {
    let (status, _) = world
      .as_role(Method::GET, &format!("/users/{}/removal", world.member), None, user, role)
      .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _) = world
      .as_role(Method::DELETE, &format!("/users/{}", world.member), Some(json!({})), user, role)
      .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _) = world
      .as_role(Method::GET, &format!("/units/{}/removal", world.team), None, user, role)
      .await;
    assert_eq!(status, StatusCode::FORBIDDEN);
    let (status, _) = world.as_role(Method::GET, "/removals", None, user, role).await;
    assert_eq!(status, StatusCode::FORBIDDEN);
  }
}

#[tokio::test]
async fn a_company_is_refused_while_people_stand_in_it_then_deleted_whole_with_its_units() {
  let world = world().await;
  let (company, division, team) = (world.other_company, world.division, world.team);

  // The company's roles are kept by its heads: the administrator names its first, who keeps them.
  let (status, _) = world
    .admin(Method::PUT, &format!("/units/{company}/heads/{}", world.in_team), None)
    .await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let (status, said) = world
    .as_role(
      Method::PUT,
      &format!("/companies/{company}/roles"),
      Some(json!({ "roles": [{ "key": "lead", "name": "Lead" }] })),
      world.in_team,
      "member",
    )
    .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let (status, _) = world
    .admin(Method::PUT, &format!("/units/{division}/heads/{}", world.bystander), None)
    .await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  world
    .scratch
    .run(
      r#"INSERT INTO "user_invites" ("token", "unit_id", "head", "made_by", "created_at", "expires_at", "full_name")
         VALUES ('an-invite', $1, false, $2, 1, 9999999999999, '')"#,
      vec![team.into(), world.administrator.into()],
    )
    .await;
  // A post another company's person holds in the team goes with the team, whoever holds it.
  world
    .scratch
    .run(
      r#"INSERT INTO "unit_posts" ("user_id", "unit_id", "role_id", "given_by", "given_at") VALUES ($1, $2, NULL, NULL, 1)"#,
      vec![world.bystander.into(), team.into()],
    )
    .await;

  let (status, read) = world.admin(Method::GET, &format!("/units/{company}/removal"), None).await;
  assert_eq!(status, StatusCode::OK, "{read}");
  assert_eq!(read["refusal"], "unit-holds-people");
  assert_eq!(read["company"], company);
  let order: Vec<i64> = read["units"]
    .as_array()
    .unwrap()
    .iter()
    .map(|unit| unit["id"].as_i64().unwrap())
    .collect();
  assert_eq!(
    order,
    vec![i64::from(team), i64::from(division), i64::from(company)],
    "the deepest first"
  );
  assert_eq!(read["people"][0]["user"], world.in_team.to_string());
  assert_eq!(read["people"][0]["left"], false);

  let (status, refused) = world
    .admin(Method::DELETE, &format!("/units/{company}"), Some(json!({ "units": {} })))
    .await;
  assert_eq!((status, refused["code"].as_str()), (StatusCode::CONFLICT, Some("unit-holds-people")));

  // The person goes first, as the console's cascade takes them.
  world.admin(Method::POST, &format!("/users/{}/leave", world.in_team), None).await;
  let (status, _) =
    world.admin(Method::DELETE, &format!("/users/{}", world.in_team), Some(json!({}))).await;
  assert_eq!(status, StatusCode::OK);

  let (_, read) = world.admin(Method::GET, &format!("/units/{company}/removal"), None).await;
  assert_eq!(read["refusal"], Value::Null, "{read}");
  assert_eq!(read["counts"]["units"], 3);
  assert_eq!(read["counts"]["roles"], 1);
  assert_eq!(read["counts"]["invitations"], 1);
  assert_eq!(read["counts"]["posts"], 1);
  assert_eq!(read["counts"]["secrets"], 1);
  assert!(read["counts"]["grants"].as_i64().unwrap() >= 1, "{read}");

  let ask = json!({ "units": { "receiver": { "rooms": 0 } } });
  let (status, removed) = world.admin(Method::DELETE, &format!("/units/{company}"), Some(ask)).await;
  assert_eq!(status, StatusCode::OK, "{removed}");
  assert_eq!(counts(&removed, "removed"), counts(&read, "counts"));

  let gone = world
    .scratch
    .count(
      r#"SELECT count(*) FROM "organizations" WHERE "id" IN ($1, $2, $3)"#,
      vec![company.into(), division.into(), team.into()],
    )
    .await;
  assert_eq!(gone, 0);
  assert!(!world.secrets.stands(&format!("units/{team}")));
  let (status, _) = world.admin(Method::GET, &format!("/units/{company}/removal"), None).await;
  assert_eq!(status, StatusCode::NOT_FOUND);

  // The administrators' company stands, with its people.
  let (status, _) = world.admin(Method::GET, &format!("/units/{}", world.company), None).await;
  assert_eq!(status, StatusCode::OK);
  assert_eq!(world.count(r#"SELECT count(*) FROM "users" WHERE "id" = $1"#, world.bystander).await, 1);

  let (_, records) = world.admin(Method::GET, "/removals", None).await;
  assert_eq!(records["removals"][0]["what"], "unit");
  assert_eq!(records["removals"][0]["name"], "company-b");
  assert_eq!(records["removals"][0]["result"]["receiver"]["rooms"], 0);
}

#[tokio::test]
async fn a_unit_an_administrator_stands_in_is_refused_whatever_else_holds() {
  let world = world().await;

  let (status, read) = world.admin(Method::GET, &format!("/units/{}/removal", world.company), None).await;
  assert_eq!(status, StatusCode::OK);
  assert_eq!(read["refusal"], "unit-holds-administrator");
  let (status, refused) =
    world.admin(Method::DELETE, &format!("/units/{}", world.company), Some(json!({}))).await;
  assert_eq!(
    (status, refused["code"].as_str()),
    (StatusCode::CONFLICT, Some("unit-holds-administrator"))
  );
}

/// The account removal and `POST /room-moves` take the console tables' locks in one order, the read marks before the
/// pinned rooms, so neither ever waits on the other in a ring.
#[tokio::test]
async fn an_account_removal_waiting_on_a_room_move_holds_no_pinned_room_the_move_has_yet_to_take() {
  let world = world().await;
  let member = world.member;

  world.rows_of(member, world.division, 9001).await;
  let (status, _) = world.admin(Method::POST, &format!("/users/{member}/leave"), None).await;
  assert_eq!(status, StatusCode::NO_CONTENT);

  let moving = world.scratch.db().begin().await.unwrap();
  moving
    .execute_unprepared(r#"LOCK TABLE "web_room_reads" IN SHARE ROW EXCLUSIVE MODE"#)
    .await
    .unwrap();

  let path = format!("/users/{member}");
  let removal = world.admin(Method::DELETE, &path, Some(json!({})));
  let lock = async {
    waits_on(&world, "web_room_reads").await;

    let taken = moving
      .execute_unprepared(r#"LOCK TABLE "web_pinned_rooms" IN SHARE ROW EXCLUSIVE MODE NOWAIT"#)
      .await;

    moving.rollback().await.unwrap();

    taken
  };
  let ((status, said), taken) = tokio::join!(removal, lock);

  assert!(taken.is_ok(), "the waiting removal holds the pinned rooms: {taken:?}");
  assert_eq!(status, StatusCode::OK, "{said}");
}

/// Until a session of this test's database waits for a lock on `table`, for a minute at most.
async fn waits_on(world: &World, table: &str) {
  let waiting = r#"SELECT count(*) FROM pg_locks
    WHERE NOT "granted" AND "relation" = to_regclass($1)
      AND "database" = (SELECT "oid" FROM pg_database WHERE "datname" = current_database())"#;

  tokio::time::timeout(std::time::Duration::from_secs(60), async {
    while world.scratch.count(waiting, vec![table.into()]).await == 0 {
      tokio::time::sleep(std::time::Duration::from_millis(10)).await;
    }
  })
  .await
  .expect("the removal waits for the lock");
}
