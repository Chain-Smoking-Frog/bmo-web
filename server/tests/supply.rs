//! The supply tests (docs/accounts.md, 「Supply」 and 「Tests」): the order a person's runs take, the hook against
//! sumida's reservations, and the permission each relation opens. The database, the rules and
//! sumida stand as every other test file has them; the clock is never waited on, and every moment a test
//! names is fixed into the rows it reads back.

use crate::support::{Scratch, console_hash, ready};
use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::routes::in_force;
use bmo_web_server::users::set_sign_in;
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

const TOKEN: &str = "the server's token";

/// A database of its own with the data move written: the boss made the platform administrator. Every test
/// that changes a platform row needs its own, so none shares it.
async fn fresh() -> Scratch {
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  run_move(scratch.db(), MoveAsk::default()).await.unwrap();

  scratch
}

async fn app(scratch: &Scratch) -> Router {
  in_force(scratch.service.clone(), TOKEN.into()).await.unwrap()
}

/// The platform administrator's user id, as the move made it.
async fn boss(scratch: &Scratch) -> i32 {
  bmo_web_server::one(scratch.db(), r#"SELECT "id" FROM "users" WHERE "username" = 'boss'"#, vec![])
    .await
    .unwrap()
    .unwrap()
    .try_get("", "id")
    .unwrap()
}

/// A person placed in a unit.
async fn person(scratch: &Scratch, name: &str, unit: i32) -> i32 {
  let made = set_sign_in(scratch.db(), name, "the password", false).await.unwrap();

  scratch
    .run(
      r#"UPDATE "users" SET "organization_id" = $1 WHERE "id" = $2"#,
      vec![unit.into(), made.user.into()],
    )
    .await;

  made.user
}

/// A user made a head of a unit, by sumida's `manager` on it.
async fn head(scratch: &Scratch, unit: i32, user: i32) {
  bmo_web_server::units::grant_head(scratch.db(), unit, user, None).await.unwrap();
}

async fn org(scratch: &Scratch, name: &str, parent: Option<i32>) -> i32 {
  bmo_web_server::one(
    scratch.db(),
    r#"INSERT INTO "organizations" ("name", "parent_id") VALUES ($1, $2) RETURNING "id""#,
    vec![name.into(), parent.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get("", "id")
  .unwrap()
}

/// A relation granted: `manager`, `credit_manager` or `subscription_manager` on a unit, held by a user.
async fn relation(scratch: &Scratch, relation: &str, user: i32, unit: i32) {
  scratch
    .run(
      r#"INSERT INTO "relation_tuples"
           ("resource_type", "resource_id", "relation", "subject_type", "subject_id", "subject_relation")
         VALUES ('organization', $1, $2, 'user', $3, '')"#,
      vec![unit.to_string().into(), relation.into(), user.to_string().into()],
    )
    .await;
}

/// What a wallet holds: balance, live reserve, debt.
async fn wallet(scratch: &Scratch, kind: &str, owner: i32) -> (i64, i64, i64) {
  bmo_web_server::one(
    scratch.db(),
    r#"SELECT w."balance", w."debt",
              COALESCE((SELECT SUM(r."amount")::bigint FROM "credit_reservations" r
                         WHERE r."wallet_id" = w."id" AND r."status" = 'held'
                           AND (r."expires_at" IS NULL OR r."expires_at" > now())), 0) AS "held"
         FROM "credit_wallets" w WHERE w."owner_kind" = $1 AND w."owner_id" = $2"#,
    vec![kind.into(), owner.into()],
  )
  .await
  .unwrap()
  .map(|row| {
    (
      row.try_get("", "balance").unwrap(),
      row.try_get("", "held").unwrap(),
      row.try_get("", "debt").unwrap(),
    )
  })
  .unwrap_or((0, 0, 0))
}

/// Credits put into a wallet directly, as a grant would: one lot, no expiry, and the cache moved.
async fn credit(scratch: &Scratch, kind: &str, owner: i32, amount: i64) {
  let wallet_id: i32 = bmo_web_server::one(
    scratch.db(),
    r#"INSERT INTO "credit_wallets" ("owner_kind", "owner_id", "balance")
       VALUES ($1, $2, $3)
       ON CONFLICT ("owner_kind", "owner_id") DO UPDATE SET "balance" = $3
       RETURNING "id""#,
    vec![kind.into(), owner.into(), amount.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get("", "id")
  .unwrap();

  scratch
    .run(
      r#"INSERT INTO "credit_grants" ("wallet_id", "amount_granted", "amount_remaining")
         VALUES ($1, $2, $2)"#,
      vec![wallet_id.into(), amount.into()],
    )
    .await;
}

/// The platform's settings moved, by its hand, in the database: the testbed never waits on the platform's
/// own screen to ask the hook under each setting.
async fn enforce(scratch: &Scratch, on: bool) {
  scratch
    .run(r#"UPDATE "supply_settings" SET "enforce" = $1 WHERE "id" = 1"#, vec![on.into()])
    .await;
}

/// A call as `Owner-Key` names it, with the server's token.
async fn asked(
  app: &Router,
  method: Method,
  path: &str,
  body: Option<Value>,
  key: Option<i32>,
  role: &str,
) -> (StatusCode, Value) {
  let mut request = Request::builder()
    .method(method)
    .uri(path)
    .header("x-real-ip", "127.0.0.1")
    .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"));

  if let Some(key) = key {
    request = request.header("owner-key", key.to_string());
  }

  let request = request.header("owner-role", role);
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

/// The supply hook asked. The point is the service's own; the ask is what each test names.
async fn hook(app: &Router, ask: Value) -> (StatusCode, Value) {
  asked(
    app,
    Method::POST,
    "/supply/hook",
    Some(json!({ "point": "supply", "ask": ask })),
    None,
    "administrator",
  )
  .await
}

fn order(said: &Value) -> Vec<String> {
  said["answer"]["sources"]
    .as_array()
    .expect("the answer names sources")
    .iter()
    .map(Value::as_str)
    .map(|key| key.unwrap().to_owned())
    .collect()
}

// ---- the order ----

/// One source's row of the reader's view.
fn source<'a>(said: &'a Value, key: &str) -> &'a Value {
  said["sources"].as_array().unwrap().iter().find(|row| row["source"] == key).unwrap()
}

#[tokio::test]
async fn a_reservation_opens_only_for_a_source_the_resolved_order_holds() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;
  credit(&scratch, "organization", company, 1000).await;
  enforce(&scratch, true).await;
  let reserve = |run: i64| {
    hook(
      &app,
      json!({ "op": "reserve", "run": format!("job-{run}-1"), "step": 1, "account": tester, "source": "organisation", "key": format!("job-{run}-1:1:reserve") }),
    )
  };

  // Closed to the person, the organisation's supply reserves nothing though its wallet could pay.
  let (_, said) = reserve(60).await;
  assert_eq!(said["answer"]["accepted"], false, "{said}");

  // Opened by the platform for the company, it stands in the order and reserves.
  open_organisation(&app, boss, company).await;
  let (_, said) = reserve(61).await;
  assert_eq!(said["answer"]["accepted"], true, "{said}");
}

#[tokio::test]
async fn a_unit_s_usage_sums_each_member_s_month_by_source_and_leaves_other_units_out() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let beside = org(&scratch, "company-b", None).await;
  let first = person(&scratch, "tester-a", company).await;
  let second = person(&scratch, "tester-b", company).await;
  let month = bmo_web_server::supply::period(bmo_web_server::now_ms());

  for (user, unit, source, credits) in [
    (first, company, "organisation", 100_i64),
    (first, company, "organisation", 50),
    (first, company, "personal", 0),
    (second, company, "organisation", 30),
    (second, beside, "organisation", 70),
  ] {
    scratch
      .run(
        r#"INSERT INTO "supply_costs" ("run", "user_id", "org_id", "source", "credits", "cost_micros", "settled_at", "period")
           VALUES ('job-1-1', $1, $2, $3, $4, 0, 1, $5)"#,
        vec![user.into(), unit.into(), source.into(), credits.into(), month.clone().into()],
      )
      .await;
  }

  let (status, said) =
    asked(&app, Method::GET, &format!("/supply/org/{company}"), None, Some(boss), "administrator").await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(
    said["usage"],
    json!([
      { "user": first.to_string(), "source": "organisation", "credits": 150 },
      { "user": first.to_string(), "source": "personal", "credits": 0 },
      { "user": second.to_string(), "source": "organisation", "credits": 30 },
    ]),
    "{said}"
  );
}

#[tokio::test]
async fn a_credit_allowance_on_the_chain_closes_organisation_supply_once_the_month_reaches_it() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  // The administrator writes the company's links as its head, which the company made him.
  head(&scratch, company, boss).await;
  let team = org(&scratch, "team-a", Some(company)).await;
  let tester = person(&scratch, "tester", team).await;
  let other = person(&scratch, "other", team).await;
  open_organisation(&app, boss, company).await;
  let org_credits = |said: &Value| source(said, "organisation").clone();

  // Nothing set on the chain: the allowance is unlimited and closes nothing, whatever the month's spend.
  for user in [tester, other] {
    scratch
      .run(
        r#"INSERT INTO "supply_costs" ("run", "user_id", "org_id", "source", "credits", "cost_micros", "settled_at", "period")
           VALUES ('job-1-1', $1, $2, 'organisation', 150, 100_000, 1, to_char(now(), 'YYYY-MM'))"#,
        vec![user.into(), company.into()],
      )
      .await;
  }
  let (_, said) = asked(&app, Method::GET, "/supply/me", None, Some(tester), "member").await;
  assert_eq!(org_credits(&said)["allowed"], true, "{said}");

  // The company allows 1000 a month, and a rule holds the tester alone to 100: the month's 150 closes their
  // organisation supply, named by the organisation, and leaves the other person's standing.
  let (status, said) = asked(
    &app,
    Method::PUT,
    &format!("/chain/kinds/supply.credit-allowance/links/unit:{company}/value"),
    Some(json!({ "value": 1000 })),
    Some(boss),
    "administrator",
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let (status, said) = asked(
    &app,
    Method::PUT,
    &format!("/chain/kinds/supply.credit-allowance/links/unit:{company}/rules"),
    Some(json!({ "rules": [{ "who": format!("person:{tester}"), "value": 100 }] })),
    Some(boss),
    "administrator",
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{said}");

  let (_, said) = asked(&app, Method::GET, "/supply/me", None, Some(tester), "member").await;
  assert_eq!(org_credits(&said)["allowed"], false, "{said}");
  assert_eq!(org_credits(&said)["reason"], "blocked-by-organisation", "{said}");
  let (_, said) = asked(&app, Method::GET, "/supply/me", None, Some(other), "member").await;
  assert_eq!(org_credits(&said)["allowed"], true, "{said}");

  // An allowance set on the other person's own link, the smallest on their chain, is the administrator's word.
  asked(
    &app,
    Method::PUT,
    &format!("/chain/kinds/supply.credit-allowance/links/person:{other}/value"),
    Some(json!({ "value": 120 })),
    Some(boss),
    "administrator",
  )
  .await;
  let (_, said) = asked(&app, Method::GET, "/supply/me", None, Some(other), "member").await;
  assert_eq!(org_credits(&said)["allowed"], false, "{said}");
  assert_eq!(org_credits(&said)["reason"], "blocked-by-administrator", "{said}");
}

// ---- the hook against sumida's reservations ----

#[tokio::test]
async fn enforce_off_refuses_nothing_while_every_cost_still_stands() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;
  open_organisation(&app, boss, company).await;

  // The organisation keeps no wallet, yet with nothing enforced the order names both sources and a reservation is
  // accepted at the full size.
  let (status, said) = hook(&app, json!({ "op": "order", "run": "job-1-1", "account": tester, "provider": "anthropic", "model": "m", "kind": "job" })).await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(order(&said), ["personal", "organisation"], "{said}");

  let (status, said) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-1-1", "step": 1, "account": tester, "source": "organisation", "key": "job-1-1:1:reserve" }),
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["answer"]["accepted"], true, "{said}");
  assert_eq!(said["answer"]["amountUsd"], 200.0 / 1500.0, "{said}");
  let reservation = said["answer"]["reservation"].as_str().unwrap().to_owned();

  // No sumida hold stands: the reservation is the service's alone.
  assert_eq!(scratch.count(r#"SELECT COUNT(*) FROM "credit_reservations""#, vec![]).await, 0);

  // The capture settles: the cost row stands, and the wallet was never drawn on.
  let (status, said) = hook(
    &app,
    json!({ "op": "capture", "run": "job-1-1", "step": 2, "account": tester, "source": "organisation", "reservation": reservation, "costUsd": 0.1, "key": "job-1-1:2:capture" }),
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["answer"]["taken"], true, "{said}");
  assert_eq!(wallet(&scratch, "organization", company).await, (0, 0, 0));
  assert_eq!(
    scratch
      .count(
        r#"SELECT COUNT(*) FROM "supply_costs" WHERE "source" = 'organisation' AND credits = 150"#,
        vec![]
      )
      .await,
    1
  );
}

#[tokio::test]
async fn the_same_key_twice_moves_nothing() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;
  credit(&scratch, "organization", company, 1000).await;
  enforce(&scratch, true).await;
  open_organisation(&app, boss, company).await;

  let (_, first) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-7-1", "step": 1, "account": tester, "source": "organisation", "key": "job-7-1:1:reserve" }),
  )
  .await;
  let (balance, held, _) = wallet(&scratch, "organization", company).await;
  assert_eq!(held, 200, "the hold took one reservation unit");

  // The same key answered again: the same reservation, the same amount, the wallet unmoved.
  let (_, again) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-7-1", "step": 1, "account": tester, "source": "organisation", "key": "job-7-1:1:reserve" }),
  )
  .await;

  assert_eq!(again["answer"]["reservation"], first["answer"]["reservation"], "{again}");
  assert_eq!(again["answer"]["amountUsd"], 200.0 / 1500.0, "{again}");
  assert_eq!(wallet(&scratch, "organization", company).await, (balance, held, 0));
  assert_eq!(scratch.count(r#"SELECT COUNT(*) FROM "credit_reservations""#, vec![]).await, 1);
}

#[tokio::test]
async fn a_wallet_hold_reserves_extends_captures_and_releases_against_sumida() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;
  credit(&scratch, "organization", company, 1000).await;
  enforce(&scratch, true).await;
  open_organisation(&app, boss, company).await;

  let (_, said) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-10-1", "step": 1, "account": tester, "source": "organisation", "key": "job-10-1:1:reserve" }),
  )
  .await;
  let reservation = said["answer"]["reservation"].as_str().unwrap().to_owned();
  assert_eq!(wallet(&scratch, "organization", company).await.1, 200);

  // Extended: one unit more, the whole answered.
  let (_, said) = hook(
    &app,
    json!({ "op": "extend", "run": "job-10-1", "step": 2, "account": tester, "source": "organisation", "reservation": reservation, "spentUsd": 0.1, "key": "job-10-1:2:extend" }),
  )
  .await;
  assert_eq!(said["answer"]["accepted"], true, "{said}");
  assert_eq!(said["answer"]["amountUsd"], 400.0 / 1500.0, "{said}");
  assert_eq!(wallet(&scratch, "organization", company).await.1, 400);

  // Captured at half the hold: what it held is spent and the rest freed.
  let (balance_before, _, _) = wallet(&scratch, "organization", company).await;
  let (status, said) = hook(
    &app,
    json!({ "op": "capture", "run": "job-10-1", "step": 3, "account": tester, "source": "organisation", "reservation": reservation, "costUsd": 0.1, "key": "job-10-1:3:capture" }),
  )
  .await;
  let (balance, held, debt) = wallet(&scratch, "organization", company).await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["answer"]["taken"], true, "{said}");
  assert_eq!((held, debt), (0, 0), "the hold is gone and nothing stands owed");
  assert_eq!(balance_before - balance, 150, "150 credits of cost were spent");

  // A second reservation, released: the balance returns whole.
  let (_, said) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-10-1", "step": 4, "account": tester, "source": "organisation", "key": "job-10-1:4:reserve" }),
  )
  .await;
  let held_reservation = said["answer"]["reservation"].as_str().unwrap().to_owned();
  let (status, said) = hook(
    &app,
    json!({ "op": "release", "run": "job-10-1", "step": 5, "account": tester, "source": "organisation", "reservation": held_reservation, "key": "job-10-1:5:release" }),
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["answer"]["taken"], true, "{said}");
  assert_eq!(wallet(&scratch, "organization", company).await, (balance, 0, 0));
}

// "Organisation supply is reserved through the hook as a platform source is": no policy names it, its cost counts
// as organisation credits — recorded alone where the organisation keeps no wallet, held against the wallet where it
// does — and once the month's organisation-credit spend reaches the person's allowance it is refused.
/// Organisation supply opened for one company by the platform's rule naming it, as the administrator opens it.
async fn open_organisation(app: &Router, boss: i32, company: i32) {
  let (status, said) = asked(
    app,
    Method::PUT,
    "/chain/kinds/supply.organisation/links/platform/rules",
    Some(json!({ "rules": [{ "who": format!("unit:{company}"), "value": true }] })),
    Some(boss),
    "administrator",
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
}

// "Organisation supply ... the resolution places `organisation` in the order after `personal`": closed until the
// platform opens it for the company, closed again by a unit below, and named in the person's view with who closed it.
#[tokio::test]
async fn organisation_supply_is_placed_in_the_order_where_the_platform_opens_it_and_no_unit_closes_it() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  // The administrator writes the company's links as its head, which the company made him.
  head(&scratch, company, boss).await;
  let team = org(&scratch, "team-a", Some(company)).await;
  let tester = person(&scratch, "tester", team).await;
  let ask = json!({ "op": "order", "run": "job-70-1", "account": tester, "provider": "p", "model": "m", "kind": "job" });

  let (_, said) = hook(&app, ask.clone()).await;
  assert!(!order(&said).contains(&"organisation".to_owned()), "{said}");
  let (_, view) = asked(&app, Method::GET, "/supply/me", None, Some(tester), "member").await;
  let standing = |view: &Value| source(view, "organisation").clone();
  assert_eq!(standing(&view)["reason"], "blocked-by-administrator", "{view}");

  open_organisation(&app, boss, company).await;
  let (_, said) = hook(&app, ask.clone()).await;
  assert_eq!(order(&said), vec!["personal", "organisation"], "{said}");
  let (_, view) = asked(&app, Method::GET, "/supply/me", None, Some(tester), "member").await;
  assert_eq!(standing(&view)["allowed"], true, "{view}");

  // The team closes it: out of the order, closed by the organisation.
  let (status, said) = asked(
    &app,
    Method::PUT,
    &format!("/chain/kinds/supply.organisation/links/unit:{team}/value"),
    Some(json!({ "value": false })),
    Some(boss),
    "administrator",
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let (_, said) = hook(&app, ask).await;
  assert_eq!(order(&said), vec!["personal"], "{said}");
  let (_, view) = asked(&app, Method::GET, "/supply/me", None, Some(tester), "member").await;
  assert_eq!(standing(&view)["reason"], "blocked-by-organisation", "{view}");
}

#[tokio::test]
async fn organisation_supply_counts_as_organisation_credits_and_is_recorded_alone_where_no_wallet_stands() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  // The administrator writes the company's links as its head, which the company made him.
  head(&scratch, company, boss).await;
  let tester = person(&scratch, "tester", company).await;
  enforce(&scratch, true).await;
  open_organisation(&app, boss, company).await;

  // No wallet: accepted, no hold opened, and its cost recorded under the organisation's own supply.
  let (_, said) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-60-1", "step": 1, "account": tester, "source": "organisation", "key": "job-60-1:1:reserve" }),
  )
  .await;
  assert_eq!(said["answer"]["accepted"], true, "{said}");
  let reservation = said["answer"]["reservation"].as_str().unwrap().to_owned();
  assert_eq!(
    scratch
      .count(
        r#"SELECT COUNT(*) FROM "supply_reservations" WHERE "id" = $1 AND "sumida_reference" IS NULL"#,
        vec![reservation.clone().into()]
      )
      .await,
    1
  );
  let (_, said) = hook(
    &app,
    json!({ "op": "capture", "run": "job-60-1", "step": 2, "account": tester, "source": "organisation", "reservation": reservation, "costUsd": 0.1, "key": "job-60-1:2:capture" }),
  )
  .await;
  assert_eq!(said["answer"]["taken"], true, "{said}");
  assert_eq!(
    scratch
      .count(
        r#"SELECT COUNT(*) FROM "supply_costs" WHERE "user_id" = $1 AND "source" = 'organisation'"#,
        vec![tester.into()]
      )
      .await,
    1
  );
  let (_, said) = asked(&app, Method::GET, "/supply/me", None, Some(tester), "member").await;
  assert!(
    said["usage"].as_array().unwrap().iter().any(|row| row["source"] == "organisation"),
    "{said}"
  );

  // A wallet stands: held against it as organisation credits are.
  credit(&scratch, "organization", company, 1000).await;
  let (_, said) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-61-1", "step": 1, "account": tester, "source": "organisation", "key": "job-61-1:1:reserve" }),
  )
  .await;
  assert_eq!(said["answer"]["accepted"], true, "{said}");
  assert_eq!(wallet(&scratch, "organization", company).await.1, 200);

  // The month's 150 reaches an allowance of 100: refused.
  let (status, said) = asked(
    &app,
    Method::PUT,
    &format!("/chain/kinds/supply.credit-allowance/links/unit:{company}/value"),
    Some(json!({ "value": 100 })),
    Some(boss),
    "administrator",
  )
  .await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let (_, said) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-62-1", "step": 1, "account": tester, "source": "organisation", "key": "job-62-1:1:reserve" }),
  )
  .await;
  assert_eq!(said["answer"]["accepted"], false, "{said}");
}

#[tokio::test]
async fn a_capture_may_run_into_debt_of_one_reservation_unit_and_no_further() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;
  credit(&scratch, "organization", company, 300).await;
  enforce(&scratch, true).await;
  open_organisation(&app, boss, company).await;

  let (_, said) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-20-1", "step": 1, "account": tester, "source": "organisation", "key": "job-20-1:1:reserve" }),
  )
  .await;
  let reservation = said["answer"]["reservation"].as_str().unwrap().to_owned();

  // 400 credits were spent against a hold of 200 with a balance of 300: 100 of debt, within the unit.
  let (status, said) = hook(
    &app,
    json!({ "op": "capture", "run": "job-20-1", "step": 2, "account": tester, "source": "organisation", "reservation": reservation, "costUsd": 400.0 / 1500.0, "key": "job-20-1:2:capture" }),
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  let (_, _, debt) = wallet(&scratch, "organization", company).await;
  assert_eq!(debt, 100, "{said}");

  // Past the unit the source will not go: captured to the ceiling, the overage recorded and charged nowhere.
  let (_, said) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-21-1", "step": 1, "account": tester, "source": "organisation", "key": "job-21-1:1:reserve" }),
  )
  .await;
  assert_eq!(said["answer"]["accepted"], false, "{said}");
}

#[tokio::test]
async fn personal_supply_reserves_nothing_and_records_its_cost_alone() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;
  enforce(&scratch, true).await;

  let (status, said) = hook(
    &app,
    json!({ "op": "reserve", "run": "job-50-1", "step": 1, "account": tester, "source": "personal", "key": "job-50-1:1:reserve" }),
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["answer"]["accepted"], true, "{said}");
  let reservation = said["answer"]["reservation"].as_str().unwrap().to_owned();

  let (status, said) = hook(
    &app,
    json!({ "op": "capture", "run": "job-50-1", "step": 2, "account": tester, "source": "personal", "reservation": reservation, "costUsd": 0.2, "key": "job-50-1:2:capture" }),
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["answer"]["taken"], true, "{said}");
  // Its cost stands, and its credits are nought: nobody paid in the platform's money.
  assert_eq!(
    scratch.count(r#"SELECT COUNT(*) FROM "supply_costs" WHERE "source" = 'personal' AND "credits" = 0 AND "cost_micros" = 200000"#, vec![]).await,
    1
  );
  assert_eq!(
    scratch.count(r#"SELECT COUNT(*) FROM "credit_reservations" WHERE TRUE"#, vec![]).await,
    0
  );
}

// ---- the permissions ----

#[tokio::test]
async fn each_relation_opens_its_own_part_of_a_unit_and_nothing_more() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let member = person(&scratch, "plain-member", company).await;
  let credit_keeper = person(&scratch, "credit-keeper", company).await;
  let plan_keeper = person(&scratch, "plan-keeper", company).await;
  relation(&scratch, "credit_manager", credit_keeper, company).await;
  relation(&scratch, "subscription_manager", plan_keeper, company).await;

  // A plain member opens nothing, and a subscription manager no more than a member.
  for key in [member, plan_keeper] {
    let (status, said) =
      asked(&app, Method::GET, &format!("/supply/org/{company}"), None, Some(key), "member").await;

    assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
  }

  // The credit manager reads the credits.
  let (_, said) = asked(
    &app,
    Method::GET,
    &format!("/supply/org/{company}"),
    None,
    Some(credit_keeper),
    "member",
  )
  .await;
  assert!(said.get("wallet").is_some(), "{said}");

  // A head opens them, as `manager` implies every scope on the unit.
  relation(&scratch, "manager", member, company).await;
  let (status, said) =
    asked(&app, Method::GET, &format!("/supply/org/{company}"), None, Some(member), "member").await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert!(said.get("wallet").is_some(), "{said}");

  // A head of a unit above reaches down, and one beside it does not.
  let beside = org(&scratch, "company-b", None).await;
  let above_head = person(&scratch, "above-head", company).await;
  relation(&scratch, "manager", above_head, company).await;
  let (status, said) =
    asked(&app, Method::GET, &format!("/supply/org/{beside}"), None, Some(above_head), "member").await;

  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");

  // The platform administrator opens everything, and nothing platform-wide opens on a unit's manager.
  let (status, said) =
    asked(&app, Method::GET, "/supply/platform", None, Some(credit_keeper), "member").await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
  let (status, said) =
    asked(&app, Method::GET, "/supply/platform", None, Some(boss), "administrator").await;
  assert_eq!(status, StatusCode::OK, "{said}");
}

#[tokio::test]
async fn the_units_read_names_each_company_whose_credits_the_reader_holds() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let beside = org(&scratch, "company-b", None).await;
  let team = org(&scratch, "team-a", Some(company)).await;
  let member = person(&scratch, "plain-member", company).await;
  let credit_keeper = person(&scratch, "credit-keeper", company).await;
  let plan_keeper = person(&scratch, "plan-keeper", company).await;
  let head = person(&scratch, "head", company).await;
  let team_head = person(&scratch, "team-head", team).await;
  relation(&scratch, "credit_manager", credit_keeper, company).await;
  relation(&scratch, "subscription_manager", plan_keeper, company).await;
  relation(&scratch, "manager", head, company).await;
  relation(&scratch, "manager", team_head, team).await;
  let units = |key: i32, role: &'static str| {
    let app = app.clone();

    async move {
      let (status, said) = asked(&app, Method::GET, "/supply/units", None, Some(key), role).await;

      assert_eq!(status, StatusCode::OK, "{said}");
      said["units"]
        .as_array()
        .unwrap()
        .iter()
        .map(|unit| (unit["id"].as_i64().unwrap(), unit["credits"] == true))
        .collect::<Vec<_>>()
    }
  };
  let (company, beside) = (i64::from(company), i64::from(beside));

  assert_eq!(units(credit_keeper, "member").await, [(company, true)]);
  assert_eq!(units(head, "member").await, [(company, true)]);
  // A unit below a company is no company: a head below holds the company's listing for their own unit's credits,
  // and a member or a subscription manager holds no company's supply.
  assert_eq!(units(team_head, "member").await, [(company, true)]);
  assert_eq!(units(member, "member").await, []);
  assert_eq!(units(plan_keeper, "member").await, []);
  let every = units(boss, "administrator").await;
  assert!(every.contains(&(company, true)) && every.contains(&(beside, true)), "{every:?}");
}

#[tokio::test]
async fn granting_credits_follows_the_wallet_s_own_gate() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let keeper = person(&scratch, "keeper", company).await;
  let member = person(&scratch, "member-a", company).await;
  relation(&scratch, "credit_manager", keeper, company).await;

  // An organisation's credit manager grants into its wallet.
  let (status, said) = asked(
    &app,
    Method::POST,
    &format!("/supply/org/{company}/credits"),
    Some(json!({ "amount": 100, "words": "the month's opening" })),
    Some(keeper),
    "member",
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["balance"], 100, "{said}");

  // A plain member may not, and neither may anyone grant into a person's wallet from below.
  let (status, said) = asked(
    &app,
    Method::POST,
    &format!("/supply/org/{company}/credits"),
    Some(json!({ "amount": 100 })),
    Some(member),
    "member",
  )
  .await;

  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");

  // A person's own wallet is the administrator's to fill.
  let (status, said) = asked(
    &app,
    Method::POST,
    "/supply/credits",
    Some(json!({ "ownerKind": "user", "ownerId": member, "amount": 50 })),
    Some(boss),
    "administrator",
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(wallet(&scratch, "personal", member).await.0, 50);

  let (status, said) = asked(
    &app,
    Method::POST,
    "/supply/credits",
    Some(json!({ "ownerKind": "user", "ownerId": member, "amount": 50 })),
    Some(keeper),
    "member",
  )
  .await;

  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");

  // Both grants stand in the audit, each named by its doer.
  let (_, said) =
    asked(&app, Method::GET, "/supply/credits/audit?limit=10", None, Some(boss), "administrator").await;

  assert!(
    said["entries"].as_array().unwrap().iter().any(|entry| entry["kind"] == "grant"),
    "{said}"
  );
  let by = boss.to_string();

  assert!(
    said["entries"]
      .as_array()
      .unwrap()
      .iter()
      .any(|entry| entry["by"].as_str() == Some(by.as_str())),
    "{said}"
  );
}

#[tokio::test]
async fn a_person_s_supply_is_read_by_their_unit_s_credit_manager_and_an_administrator_everywhere() {
  ready();
  let mut scratch = fresh().await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;
  let keeper = person(&scratch, "keeper", company).await;
  relation(&scratch, "credit_manager", keeper, company).await;
  let beside = org(&scratch, "company-b", None).await;
  let other = person(&scratch, "other", beside).await;
  scratch.service.agency = std::sync::Arc::new(Roads(vec!["deepseek".to_owned()]));
  let app = app(&scratch).await;
  let read = |user: i32, key: i32, role: &'static str| {
    let app = app.clone();

    async move { asked(&app, Method::GET, &format!("/supply/user/{user}"), None, Some(key), role).await }
  };

  // The credit manager reads a person of their unit: the order their runs walk.
  let (status, said) = read(tester, keeper, "member").await;
  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["order"], json!(["personal", "stop"]), "{said}");

  // Not a person of another unit, nor a plain member anyone.
  let (status, said) = read(other, keeper, "member").await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");
  let (status, said) = read(keeper, tester, "member").await;
  assert_eq!(status, StatusCode::FORBIDDEN, "{said}");

  // The administrator reads any person.
  let (status, said) = read(other, boss, "administrator").await;
  assert_eq!(status, StatusCode::OK, "{said}");
}

#[tokio::test]
async fn the_person_s_own_view_names_which_providers_their_supply_serves() {
  ready();
  let mut scratch = fresh().await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;

  // The roads come from the agency, stood here as a stand-in before the app is built.
  scratch.service.agency = std::sync::Arc::new(Roads(vec!["codex".to_owned(), "deepseek".to_owned()]));
  let serving = app(&scratch).await;

  let (status, said) = asked(
    &serving,
    Method::GET,
    &format!("/supply/user/{tester}"),
    None,
    Some(boss),
    "administrator",
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(said["providers"], json!(["codex", "deepseek"]), "{said}");

  // The read is refused, saying so, where no agency is named at all.
  scratch.service.agency = std::sync::Arc::new(bmo_web_server::agency::NoAgency);
  let mute = app(&scratch).await;
  let (status, said) =
    asked(&mute, Method::GET, &format!("/supply/user/{tester}"), None, Some(boss), "administrator").await;

  assert_eq!(status, StatusCode::SERVICE_UNAVAILABLE, "{said}");
  assert_eq!(said["code"], "no-agency", "{said}");
}

/// A stand-in agency answering one person's roads.
struct Roads(Vec<String>);

#[async_trait::async_trait]
impl bmo_web_server::agency::Agency for Roads {
  async fn register_supply(&self, _url: &str, _token: &str) -> Result<(), bmo_web_server::Refusal> {
    Ok(())
  }

  async fn supply_roads(&self, _user: &str) -> Result<Vec<String>, bmo_web_server::Refusal> {
    Ok(self.0.clone())
  }
}

// ---- the platform row, the plans and the ledger ----

#[tokio::test]
async fn the_platform_s_money_settings_carry_the_seeded_defaults_until_the_administrator_moves_them() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;

  let (status, said) =
    asked(&app, Method::GET, "/supply/platform", None, Some(boss), "administrator").await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert_eq!(
    said,
    json!({ "creditsPerDollar": 1500, "reservationCredits": 200, "enforce": false }),
    "the money settings alone: {said}"
  );

  // A conversion rate of nought is refused, and every change stands audited.
  let (status, said) = asked(
    &app,
    Method::PUT,
    "/supply/platform",
    Some(json!({ "creditsPerDollar": 0 })),
    Some(boss),
    "administrator",
  )
  .await;

  assert_eq!(status, StatusCode::BAD_REQUEST, "{said}");

  asked(
    &app,
    Method::PUT,
    "/supply/platform",
    Some(json!({ "creditsPerDollar": 1000, "enforce": true })),
    Some(boss),
    "administrator",
  )
  .await;
  let (_, said) = asked(&app, Method::GET, "/supply/platform", None, Some(boss), "administrator").await;

  assert_eq!(said["creditsPerDollar"], 1000, "{said}");
  assert_eq!(said["enforce"], true, "{said}");

  let (_, said) =
    asked(&app, Method::GET, "/supply/credits/audit?limit=10", None, Some(boss), "administrator").await;
  assert!(
    said["entries"].as_array().unwrap().iter().any(|entry| entry["kind"] == "settings"),
    "{said}"
  );
}

#[tokio::test]
async fn the_ledger_answers_newest_first_and_paged() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;

  // A grant through the route stands in the ledger with its words.
  asked(
    &app,
    Method::POST,
    &format!("/supply/org/{company}/credits"),
    Some(json!({ "amount": 250, "words": "opening" })),
    Some(boss),
    "administrator",
  )
  .await;
  let (status, said) =
    asked(&app, Method::GET, "/supply/credits/ledger?limit=10", None, Some(boss), "administrator").await;

  assert_eq!(status, StatusCode::OK, "{said}");
  let entries = said["entries"].as_array().unwrap();
  assert!(entries.iter().any(|entry| entry["kind"] == "grant" && entry["amount"] == 250), "{said}");
  assert!(
    entries
      .windows(2)
      .all(|pair| pair[0]["id"].as_i64().unwrap() > pair[1]["id"].as_i64().unwrap()),
    "newest first: {said}"
  );

  // The second page asks after the first's last entry and holds older rows alone.
  let last = entries.last().unwrap()["id"].as_i64().unwrap();
  let (status, said) = asked(
    &app,
    Method::GET,
    &format!("/supply/credits/ledger?after={last}&limit=10"),
    None,
    Some(boss),
    "administrator",
  )
  .await;

  assert_eq!(status, StatusCode::OK, "{said}");
  assert!(
    said["entries"]
      .as_array()
      .unwrap()
      .iter()
      .all(|entry| entry["id"].as_i64().unwrap() < last),
    "{said}"
  );
}

#[tokio::test]
async fn a_cost_records_the_period_it_falls_in() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;

  scratch
    .run(
      r#"INSERT INTO "supply_costs" ("run", "user_id", "org_id", "source", "credits", "cost_micros", "settled_at", "period")
         VALUES ('job-1-1', $1, $2, 'personal', 0, 50, 1, to_char(now(), 'YYYY-MM'))"#,
      vec![tester.into(), company.into()],
    )
    .await;
  let (_, said) = asked(&app, Method::GET, "/supply/me", None, Some(tester), "member").await;
  let row = said["usage"]
    .as_array()
    .unwrap()
    .iter()
    .find(|row| row["source"] == "personal")
    .expect("personal cost stands");

  assert_eq!(row["costMicros"], 50, "{said}");
}

// ---- an organisation's plans ----

// ---- the agency's captured asks ----

/// The asks the agency posts as a person's run starts, captured from its own test of the same contract (the
/// agency's `docs/api.md`, 「Hook points」): its run named by its supply key, a string.
fn captured_asks() -> Vec<Value> {
  serde_json::from_str(include_str!("fixtures/agency-supply-asks.json"))
    .expect("the captured asks are JSON")
}

#[tokio::test]
async fn the_agency_s_captured_order_and_reserve_asks_are_answered() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  let tester = person(&scratch, "tester", company).await;
  // The captured run reserves its organisation's supply, which the platform opens for the person's company.
  open_organisation(&app, boss, company).await;

  let asks = captured_asks();
  let run = asks[0]["ask"]["run"].clone();

  for captured in asks {
    // The account is the test's own person; every other field goes as the agency sent it.
    let mut ask = captured["ask"].clone();
    ask["account"] = json!(tester);

    let (status, said) = asked(
      &app,
      Method::POST,
      "/supply/hook",
      Some(json!({ "point": captured["point"], "ask": ask })),
      None,
      "administrator",
    )
    .await;

    assert_eq!(status, StatusCode::OK, "{} was refused: {said}", ask["op"]);

    match ask["op"].as_str().unwrap() {
      "order" => assert_eq!(order(&said), ["personal", "organisation"], "{said}"),
      _ => assert_eq!(said["answer"]["accepted"], true, "{said}"),
    }
  }

  assert_eq!(
    scratch
      .count(
        r#"SELECT COUNT(*) FROM "supply_reservations" WHERE "run" = $1"#,
        vec![run.as_str().unwrap().into()]
      )
      .await,
    1,
    "the reservation is kept under the agency's run key"
  );
}

// ---- the personal-account rule (「The personal-account rule」) ----

/// The reader's view of their own supply.
async fn view_of(app: &Router, user: i32) -> Value {
  let (status, said) = asked(app, Method::GET, "/supply/me", None, Some(user), "member").await;

  assert_eq!(status, StatusCode::OK, "{said}");
  said
}

/// The personal-account rule's value written at a link.
async fn accounts_rule(app: &Router, boss: i32, link: &str, value: Value) -> (StatusCode, Value) {
  asked(
    app,
    Method::PUT,
    &format!("/chain/kinds/supply.accounts/links/{link}/value"),
    Some(json!({ "value": value })),
    Some(boss),
    "administrator",
  )
  .await
}

/// The personal-account rule's delegation written at a link.
async fn accounts_delegation(app: &Router, boss: i32, link: &str, delegation: &str) -> (StatusCode, Value) {
  asked(
    app,
    Method::PUT,
    &format!("/chain/kinds/supply.accounts/links/{link}/delegation"),
    Some(json!({ "delegation": delegation })),
    Some(boss),
    "administrator",
  )
  .await
}

// 「The personal-account rule」: it alone opens or closes personal supply. Allowed, forbidden or personal only, said
// at a link that locks the rule, stands for a person below whatever a link under the lock says, and each closed
// source names the link that closed it.
#[tokio::test]
async fn the_personal_account_rule_alone_opens_or_closes_personal_supply_under_a_lock() {
  ready();
  let scratch = fresh().await;
  let app = app(&scratch).await;
  let boss = boss(&scratch).await;
  let company = org(&scratch, "company-a", None).await;
  head(&scratch, company, boss).await;
  let team = org(&scratch, "team-a", Some(company)).await;
  let tester = person(&scratch, "tester", team).await;
  open_organisation(&app, boss, company).await;
  let ask = json!({ "op": "order", "run": "job-71-1", "account": tester, "provider": "p", "model": "m", "kind": "job" });

  let (_, said) = hook(&app, ask.clone()).await;
  assert_eq!(order(&said), vec!["personal", "organisation"], "{said}");

  // The team, under every lock below, forbids both; the lock leaves its word unread.
  let (status, said) = accounts_rule(&app, boss, &format!("unit:{team}"), json!([])).await;
  assert_eq!(status, StatusCode::OK, "{said}");

  for (lock, by) in [
    ("platform".to_owned(), "blocked-by-administrator"),
    (format!("unit:{company}"), "blocked-by-organisation"),
  ] {
    let (status, said) = accounts_delegation(&app, boss, &lock, "lock").await;
    assert_eq!(status, StatusCode::OK, "{said}");

    for (value, sources, closed) in [
      (json!(["personal", "shared"]), vec!["personal", "organisation"], vec![]),
      (json!(["shared"]), vec!["organisation"], vec!["personal"]),
      (json!(["personal"]), vec!["personal"], vec!["organisation"]),
    ] {
      let (status, said) = accounts_rule(&app, boss, &lock, value.clone()).await;
      assert_eq!(status, StatusCode::OK, "{said}");
      let (_, said) = hook(&app, ask.clone()).await;
      assert_eq!(order(&said), sources, "{lock} {value}: {said}");
      let view = view_of(&app, tester).await;
      for key in closed {
        assert_eq!(source(&view, key)["reason"], by, "{lock} {value} {key}: {view}");
      }
    }

    let (status, said) = accounts_delegation(&app, boss, &lock, "inherit").await;
    assert_eq!(status, StatusCode::OK, "{said}");
    accounts_rule(&app, boss, &lock, json!(["personal", "shared"])).await;
  }

  // Under the company's lock the team's write is refused.
  let (status, said) = accounts_delegation(&app, boss, &format!("unit:{company}"), "lock").await;
  assert_eq!(status, StatusCode::OK, "{said}");
  let (status, said) = accounts_rule(&app, boss, &format!("unit:{team}"), json!(["shared"])).await;
  assert_eq!((status, said["code"].as_str()), (StatusCode::CONFLICT, Some("locked")), "{said}");
}

/// A kind as supply declared it while a person's runs could go out on the platform's own sources, with one link.
async fn retired_kind(scratch: &Scratch, key: &str, levels: Vec<bmo_web_client::ChainLevel>, value: &str) {
  let kind = bmo_web_client::ChainKind {
    key: key.to_owned(),
    declared_by: bmo_web_server::UNIT.to_owned(),
    description: "A kind supply no longer reads.".to_owned(),
    shape: bmo_web_client::ChainShape::Json,
    choices: vec![],
    mode: bmo_web_client::ChainMode::Nearest,
    default: None,
    rules: false,
    levels,
    unit_permission: "manage_credit".to_owned(),
    person_writer: bmo_web_client::ChainPersonWriter::Heads,
    person_raises: false,
    titles: Default::default(),
  };

  bmo_web_server::chain::declare(scratch.db(), &kind).await.unwrap();
  scratch
    .run(
      r#"INSERT INTO "chain_links" ("kind", "link", "value", "set_at") VALUES ($1, 'platform', $2::text::jsonb, 0)"#,
      vec![key.into(), value.into()],
    )
    .await;
}

/// How many kinds, links and rules stand under a key.
async fn standing_under(scratch: &Scratch, key: &str) -> i64 {
  bmo_web_server::one(
    scratch.db(),
    r#"SELECT (SELECT COUNT(*) FROM "chain_kinds" WHERE "key" = $1)
            + (SELECT COUNT(*) FROM "chain_links" WHERE "kind" = $1)
            + (SELECT COUNT(*) FROM "chain_rules" WHERE "kind" = $1) AS "rows""#,
    vec![key.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get("", "rows")
  .unwrap()
}

// 「The sources」: the kinds the supply policies and a person's own setting stood as are taken away as the service
// stands, each with its links, while every other supply kind stays; a second run takes nothing.
#[tokio::test]
async fn the_supply_kinds_no_source_is_left_for_are_taken_away_with_their_links() {
  let scratch = fresh().await;

  retired_kind(
    &scratch,
    "supply.policy",
    vec![bmo_web_client::ChainLevel::Platform],
    r#"{"allowed": ["personal", "global"], "order": ["personal", "global", "stop"]}"#,
  )
  .await;
  retired_kind(
    &scratch,
    "supply.own",
    vec![bmo_web_client::ChainLevel::Platform],
    r#"{"off": ["global"]}"#,
  )
  .await;
  assert_eq!(standing_under(&scratch, "supply.policy").await, 2);

  for _ in 0..2 {
    bmo_web_server::supply::retire_kinds(scratch.db()).await.unwrap();

    for key in ["supply.policy", "supply.own"] {
      assert_eq!(standing_under(&scratch, key).await, 0, "{key}");
    }
    for key in ["supply.accounts", "supply.organisation", "supply.credit-allowance"] {
      assert_eq!(standing_under(&scratch, key).await, 1, "{key} stays declared");
    }
  }
}
