//! Desktop pairing (docs/accounts.md, 「Desktop pairing」): a pairing asked with no sign-in, read as waiting, approved
//! for the signed-in person's account and read once with that machine's credential; a person bound to none given a
//! fresh binding; each PC of one account given a machine name of its own and settled once the hub holds it; an
//! expired pairing closed; a waiting account enabled by the sign-in that connects its PC; and no pairing answering a
//! credential for any machine but the approving person's. The pairings read a clock of the test's own, so nothing
//! waits on the real one.

use std::sync::atomic::{AtomicI64, Ordering};
use std::sync::{Arc, Mutex};

use crate::support::{Scratch, console_hash, found_whole_by_the_secret_shape, ready};
use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bmo_web_client::MachineRevoked;
use bmo_web_server::Refusal;
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::nodes::{AttachedAgent, NodeHub, Nodes};
use bmo_web_server::one;
use bmo_web_server::pairings::{LIFETIME_MS, PER_ADDRESS};
use bmo_web_server::routes::in_force;
use bmo_web_server::users::set_sign_in;
use hmac::{Hmac, Mac};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

const TOKEN: &str = "the server's token";
const AGENT_KEY: &str = "agent-key";
const START: i64 = 1_800_000_000_000;

/// A stand-in hub: the agents it holds are the ones the test sets.
#[derive(Clone, Default)]
struct Hub(Arc<Mutex<Vec<AttachedAgent>>>);

impl Hub {
  fn hold(&self, name: &str, version: &str) {
    self.0.lock().unwrap().push(AttachedAgent {
      name: name.to_owned(),
      version: version.to_owned(),
    });
  }
}

#[async_trait::async_trait]
impl NodeHub for Hub {
  async fn attached(&self) -> Result<Vec<AttachedAgent>, Refusal> {
    Ok(self.0.lock().unwrap().clone())
  }

  async fn revoke(&self, agent: &str) -> Result<MachineRevoked, Refusal> {
    Ok(MachineRevoked {
      agent: agent.to_owned(),
      left: false,
    })
  }
}

struct Stood {
  app: Router,
  hub: Hub,
  clock: Arc<AtomicI64>,
  scratch: Scratch,
  /// A person whose account is bound to the machine `u<bound>`.
  bound: i32,
  /// A person whose account is bound to no machine.
  unbound: i32,
}

async fn stood() -> Stood {
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  run_move(scratch.db(), MoveAsk::default()).await.unwrap();
  let bound = set_sign_in(scratch.db(), "bound-a", "the password", false).await.unwrap().user;
  let unbound = set_sign_in(scratch.db(), "unbound-a", "the password", false).await.unwrap().user;

  scratch
    .run(
      r#"INSERT INTO "user_nodes" ("user_id", "agent") VALUES ($1::bigint, $2)"#,
      vec![bound.into(), format!("u{bound}").into()],
    )
    .await;
  let clock = Arc::new(AtomicI64::new(START));
  let read = clock.clone();
  let hub = Hub::default();
  let nodes = Nodes {
    hub: Arc::new(hub.clone()),
    hub_url: "wss://hub.invalid".into(),
    install_base: "https://install.invalid/jake".into(),
    agent_key: AGENT_KEY.into(),
    stream_ports: Vec::new(),
  };
  let service = scratch
    .service
    .clone()
    .with_nodes(nodes)
    .pairing_by(Arc::new(move || read.load(Ordering::Relaxed)));
  let app = in_force(service, TOKEN.into()).await.unwrap();

  Stood {
    app,
    hub,
    clock,
    scratch,
    bound,
    unbound,
  }
}

impl Stood {
  fn pass(&self, ms: i64) {
    self.clock.fetch_add(ms, Ordering::Relaxed);
  }

  async fn asked(
    &self,
    method: Method,
    path: &str,
    reader: Option<i32>,
    address: &str,
  ) -> (StatusCode, Value) {
    self.sent(method, path, reader, address, None).await
  }

  async fn sent(
    &self,
    method: Method,
    path: &str,
    reader: Option<i32>,
    address: &str,
    body: Option<Value>,
  ) -> (StatusCode, Value) {
    let mut request = Request::builder()
      .method(method)
      .uri(path)
      .header("x-real-ip", address)
      .header(header::AUTHORIZATION, format!("Bearer {TOKEN}"));

    if let Some(user) = reader {
      request = request.header("owner-key", user.to_string());
    }

    let body = match body {
      Some(body) => {
        request = request.header(header::CONTENT_TYPE, "application/json");
        Body::from(body.to_string())
      }
      None => Body::empty(),
    };
    let answer = self.app.clone().oneshot(request.body(body).unwrap()).await.unwrap();
    let status = answer.status();
    let bytes = answer.into_body().collect().await.unwrap().to_bytes();

    (
      status,
      if bytes.is_empty() { Value::Null } else { serde_json::from_slice(&bytes).unwrap() },
    )
  }

  /// A pairing asked from one address: its id and its code.
  async fn paired(&self) -> (String, String) {
    let (status, made) = self.asked(Method::POST, "/desktop/pairings", None, "192.0.2.1").await;

    assert_eq!(status, StatusCode::CREATED, "{made}");
    (made["pairing"].as_str().unwrap().to_owned(), made["code"].as_str().unwrap().to_owned())
  }

  /// A pairing asked by an app that names its PC: its id and its code.
  async fn paired_on(&self, fingerprint: &str, computer: &str) -> (String, String) {
    let (status, made) = self
      .sent(
        Method::POST,
        "/desktop/pairings",
        None,
        "192.0.2.1",
        Some(json!({ "machine": fingerprint, "computer": computer })),
      )
      .await;

    assert_eq!(status, StatusCode::CREATED, "{made}");
    (made["pairing"].as_str().unwrap().to_owned(), made["code"].as_str().unwrap().to_owned())
  }

  async fn read(&self, pairing: &str) -> (StatusCode, Value) {
    self
      .asked(Method::GET, &format!("/desktop/pairings/{pairing}"), None, "192.0.2.1")
      .await
  }

  async fn approve(&self, code: &str, reader: i32) -> (StatusCode, Value) {
    self
      .asked(
        Method::POST,
        &format!("/desktop/pairings/code/{code}/approve"),
        Some(reader),
        "192.0.2.9",
      )
      .await
  }

  async fn machine_of(&self, user: i32) -> Option<String> {
    one(
      self.scratch.db(),
      r#"SELECT "agent" FROM "user_nodes" WHERE "user_id" = $1::bigint"#,
      vec![user.into()],
    )
    .await
    .unwrap()
    .map(|row| row.try_get::<String>("", "agent").unwrap())
  }
}

/// The credential jake's hub accepts for a machine: its name, a dot, and HMAC-SHA256 over the name keyed by the
/// hub's agent key, in lowercase hex.
fn verified(credential: &str, machine: &str) -> bool {
  let Some((name, hex)) = credential.split_once('.') else {
    return false;
  };
  let mut mac = Hmac::<sha2::Sha256>::new_from_slice(AGENT_KEY.as_bytes()).unwrap();

  mac.update(name.as_bytes());
  let expected: String = mac.finalize().into_bytes().iter().map(|byte| format!("{byte:02x}")).collect();

  name == machine && hex == expected
}

#[tokio::test]
async fn a_pairing_approved_for_the_approvers_machine_is_read_once_with_its_credential() {
  ready();
  let stood = stood().await;
  let (pairing, code) = stood.paired().await;
  let machine = format!("u{}", stood.bound);

  assert_eq!(code.len(), 9, "{code}");
  assert_eq!(code.as_bytes()[4], b'-', "{code}");
  assert!(pairing.len() >= 64, "{pairing}");

  // Waiting, the app reads nothing yet; the code is approved in either case and without its dash.
  assert_eq!(stood.read(&pairing).await, (StatusCode::ACCEPTED, Value::Null));
  let (status, approved) = stood.approve(&code.replace('-', "").to_lowercase(), stood.bound).await;
  assert_eq!(status, StatusCode::OK, "{approved}");
  assert_eq!(approved["machine"], json!(machine));

  let (status, read) = stood.read(&pairing).await;
  assert_eq!(status, StatusCode::OK, "{read}");
  assert_eq!(read["user"], json!(stood.bound.to_string()));
  assert_eq!(read["node"], json!(machine));
  assert_eq!(read["hubUrl"], "wss://hub.invalid");
  assert!(verified(read["credential"].as_str().unwrap(), &machine), "{read}");
  assert!(!read.to_string().contains(AGENT_KEY), "{read}");

  // Answered once: the pairing is gone, and its code with it.
  assert_eq!(stood.read(&pairing).await.0, StatusCode::NOT_FOUND);
  assert_eq!(stood.approve(&code, stood.bound).await.0, StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn a_new_pairing_id_carries_the_mark_and_is_found_by_the_secret_shape_alone() {
  ready();
  let stood = stood().await;

  found_whole_by_the_secret_shape(&stood.paired().await.0);
}

#[tokio::test]
async fn a_person_bound_to_no_machine_is_given_a_fresh_binding() {
  ready();
  let stood = stood().await;
  let (pairing, code) = stood.paired().await;
  let (status, approved) = stood.approve(&code, stood.unbound).await;
  assert_eq!(status, StatusCode::OK, "{approved}");
  let machine = approved["machine"].as_str().unwrap().to_owned();
  assert!(machine.starts_with(&format!("u{}-", stood.unbound)), "{machine}");
  assert_eq!(stood.machine_of(stood.unbound).await, Some(machine.clone()));

  let (status, read) = stood.read(&pairing).await;
  assert_eq!(status, StatusCode::OK, "{read}");
  assert!(verified(read["credential"].as_str().unwrap(), &machine), "{read}");
}

#[tokio::test]
async fn an_expired_pairing_is_closed_and_then_forgotten() {
  ready();
  let stood = stood().await;

  // Unanswered for its ten minutes, a pairing expires, approved or not; an approved one unread gives nothing.
  let (expired, expired_code) = stood.paired().await;
  let (approved, approved_code) = stood.paired().await;
  assert_eq!(stood.approve(&approved_code, stood.bound).await.0, StatusCode::OK);
  stood.pass(LIFETIME_MS);
  for (status, said) in [stood.read(&expired).await, stood.approve(&expired_code, stood.bound).await] {
    assert_eq!((status, said["code"].clone()), (StatusCode::GONE, json!("pairing-closed")));
  }
  assert_eq!(stood.read(&approved).await.0, StatusCode::GONE);

  // Ten minutes past its close a pairing is forgotten.
  stood.pass(LIFETIME_MS);
  for pairing in [&expired, &approved] {
    assert_eq!(stood.read(pairing).await.0, StatusCode::NOT_FOUND);
  }
}

#[tokio::test]
async fn a_pairing_gives_no_credential_for_any_machine_but_the_approvers() {
  ready();
  let stood = stood().await;

  // A second approver is refused, and the first approver's machine is the one read.
  let (pairing, code) = stood.paired().await;
  assert_eq!(stood.approve(&code, stood.bound).await.0, StatusCode::OK);
  assert_eq!(stood.approve(&code, stood.unbound).await.0, StatusCode::GONE);
  assert_eq!(stood.machine_of(stood.unbound).await, None);
  let (_, read) = stood.read(&pairing).await;
  assert_eq!(read["node"], json!(format!("u{}", stood.bound)));

  // An approver bound to another machine before the read gets no credential, for either machine.
  let (pairing, code) = stood.paired().await;
  assert_eq!(stood.approve(&code, stood.bound).await.0, StatusCode::OK);
  stood
    .scratch
    .run(
      r#"UPDATE "user_nodes" SET "agent" = 'machine-b' WHERE "user_id" = $1::bigint"#,
      vec![stood.bound.into()],
    )
    .await;
  let (status, read) = stood.read(&pairing).await;
  assert_eq!((status, read.get("credential").cloned()), (StatusCode::GONE, None));
  assert_eq!(stood.read(&pairing).await.0, StatusCode::NOT_FOUND);

  // An approver marked left before the read gets none, and one who has left approves nothing.
  let (pairing, code) = stood.paired().await;
  assert_eq!(stood.approve(&code, stood.bound).await.0, StatusCode::OK);
  stood
    .scratch
    .run(
      r#"INSERT INTO "user_departures" ("user_id", "left_at", "left_by") VALUES ($1::bigint, 0, $1::bigint)"#,
      vec![stood.bound.into()],
    )
    .await;
  assert_eq!(stood.read(&pairing).await.0, StatusCode::GONE);
  let (_, code) = stood.paired().await;
  let (status, said) = stood.approve(&code, stood.bound).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::CONFLICT, json!("left")));

  // A call naming nobody approves nothing.
  let (status, _) = stood
    .asked(Method::POST, &format!("/desktop/pairings/code/{code}/approve"), None, "x")
    .await;
  assert_eq!(status, StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn an_address_is_refused_past_its_tenth_pairing_until_its_window_passes() {
  ready();
  let stood = stood().await;

  for _ in 0..PER_ADDRESS {
    assert_eq!(
      stood.asked(Method::POST, "/desktop/pairings", None, "198.51.100.7").await.0,
      StatusCode::CREATED
    );
  }
  let (status, said) = stood.asked(Method::POST, "/desktop/pairings", None, "198.51.100.7").await;
  assert_eq!(
    (status, said["code"].clone()),
    (StatusCode::TOO_MANY_REQUESTS, json!("too-many-pairings"))
  );
  assert_eq!(
    stood.asked(Method::POST, "/desktop/pairings", None, "198.51.100.8").await.0,
    StatusCode::CREATED
  );

  stood.pass(LIFETIME_MS);
  assert_eq!(
    stood.asked(Method::POST, "/desktop/pairings", None, "198.51.100.7").await.0,
    StatusCode::CREATED
  );
}

#[tokio::test]
async fn an_invitation_approves_a_pairing_for_its_account_only_while_that_account_waits_for_its_machine() {
  ready();
  let stood = stood().await;
  let machine = format!("u{}", stood.bound);
  let approve = |token: &'static str, code: String| {
    let stood = &stood;
    async move {
      stood
        .asked(Method::POST, &format!("/invites/{token}/pairings/{code}/approve"), None, "192.0.2.9")
        .await
    }
  };

  // The invitation the account `bound` was made by, accepted, the account not yet enabled; and one still open.
  stood
    .scratch
    .run(
      r#"INSERT INTO "user_invites" ("token", "unit_id", "head", "made_by", "created_at", "expires_at", "used_by", "used_at")
         VALUES ('accepted', 1, false, 0, 0, 9223372036854775807, $1::bigint, 1),
                ('unaccepted', 1, false, 0, 0, 9223372036854775807, NULL, NULL)"#,
      vec![stood.bound.into()],
    )
    .await;
  stood
    .scratch
    .run(
      r#"UPDATE "users" SET "is_enabled" = false WHERE "id" = $1::bigint"#,
      vec![stood.bound.into()],
    )
    .await;

  let (_, code) = stood.paired().await;
  let (status, refused) = approve("unaccepted", code.clone()).await;
  assert_eq!(
    (status, refused["code"].clone()),
    (StatusCode::CONFLICT, json!("invite-open")),
    "{refused}"
  );
  assert_eq!(approve("unknown", code.clone()).await.0, StatusCode::NOT_FOUND);

  // Approved with the invitation, the pairing is bound to the account's machine, and the app reads its credential.
  let (pairing, code) = stood.paired().await;
  let (status, approved) = approve("accepted", code.clone()).await;
  assert_eq!(status, StatusCode::OK, "{approved}");
  assert_eq!(approved["machine"], json!(machine));
  let (status, read) = stood.read(&pairing).await;
  assert_eq!(status, StatusCode::OK, "{read}");
  assert!(verified(read["credential"].as_str().unwrap(), &machine), "{read}");
  // A code once approved approves nothing again.
  let (status, closed) = approve("accepted", code).await;
  assert_eq!(status, StatusCode::NOT_FOUND, "{closed}");

  // Enabled by the administrator with its machine unproven, the account still waits: the link approves for it.
  stood
    .scratch
    .run(
      r#"UPDATE "users" SET "is_enabled" = true WHERE "id" = $1::bigint"#,
      vec![stood.bound.into()],
    )
    .await;
  let (_, code) = stood.paired().await;
  assert_eq!(approve("accepted", code).await.0, StatusCode::OK, "an unproven account still waits");

  // Once its machine is proven, the link approves nothing: its person signs in and approves there.
  stood
    .scratch
    .run(
      r#"UPDATE "user_nodes" SET "proven_at" = 1 WHERE "user_id" = $1::bigint"#,
      vec![stood.bound.into()],
    )
    .await;
  let (_, code) = stood.paired().await;
  let (status, refused) = approve("accepted", code.clone()).await;
  assert_eq!(
    (status, refused["code"].clone()),
    (StatusCode::CONFLICT, json!("account-active")),
    "{refused}"
  );
}

const PC_A: &str = "0a1b2c3d4e5f60718293a4b5c6d7e8f9";
const PC_B: &str = "f9e8d7c6b5a4938271605f4e3d2c1b0a";

/// The paired PCs the console is still to settle, as `(agent, computer, attached)`.
async fn unsettled(stood: &Stood) -> Vec<(String, Value, bool)> {
  let (status, pending) = stood.asked(Method::POST, "/desktop-machines/proof", None, "192.0.2.9").await;

  assert_eq!(status, StatusCode::OK, "{pending}");
  pending["items"]
    .as_array()
    .unwrap()
    .iter()
    .map(|one| {
      (
        one["agent"].as_str().unwrap().to_owned(),
        one.get("computer").cloned().unwrap_or(Value::Null),
        one.get("attachedAt").is_some(),
      )
    })
    .collect()
}

// Each PC an account's app is paired on attaches under a machine name of its own, so two PCs never take one name
// from each other: the account's first PC its bound machine, a later PC a fresh `u<user>-<tail>`, and a PC paired
// again the name it had (docs/accounts.md, 「Desktop pairing」).
#[tokio::test]
async fn each_pc_of_an_account_attaches_under_a_machine_name_of_its_own() {
  ready();
  let stood = stood().await;
  let bound = format!("u{}", stood.bound);

  let (pairing_a, code_a) = stood.paired_on(PC_A, "OFFICE-PC").await;
  let (status, approved) = stood.approve(&code_a, stood.bound).await;
  assert_eq!((status, approved["machine"].clone()), (StatusCode::OK, json!(bound)), "{approved}");

  let (pairing_b, code_b) = stood.paired_on(&PC_B.to_uppercase(), "  HOME-PC\n").await;
  let (status, approved) = stood.approve(&code_b, stood.bound).await;
  assert_eq!(status, StatusCode::OK, "{approved}");
  let second = approved["machine"].as_str().unwrap().to_owned();
  assert!(second.starts_with(&format!("{bound}-")), "{second}");

  // Each PC reads the credential of its own name, and the account stays bound to its first machine.
  for (pairing, machine) in [(&pairing_a, &bound), (&pairing_b, &second)] {
    let (status, read) = stood.read(pairing).await;
    assert_eq!((status, read["node"].clone()), (StatusCode::OK, json!(machine)), "{read}");
    assert!(verified(read["credential"].as_str().unwrap(), machine), "{read}");
  }
  assert_eq!(stood.machine_of(stood.bound).await, Some(bound.clone()));

  // Paired again, a PC is given the name it had, and the computer name it gives now.
  let (_, code) = stood.paired_on(PC_B, "HOME-PC-2").await;
  assert_eq!(stood.approve(&code, stood.bound).await.1["machine"], json!(second));

  // Another account's PC of the same fingerprint is that account's own.
  let (_, code) = stood.paired_on(PC_A, "OFFICE-PC").await;
  let other = stood.approve(&code, stood.unbound).await.1["machine"].as_str().unwrap().to_owned();
  assert!(other.starts_with(&format!("u{}-", stood.unbound)), "{other}");
  assert_eq!(stood.machine_of(stood.unbound).await, Some(other.clone()));

  // The console settles each PC once the hub holds it, by the computer name its app gave.
  assert_eq!(
    unsettled(&stood).await,
    vec![
      (bound.clone(), json!("OFFICE-PC"), false),
      (second.clone(), json!("HOME-PC-2"), false),
      (other.clone(), json!("OFFICE-PC"), false),
    ]
  );
  stood.hub.hold(&bound, "desktop-1.0.0");
  stood.hub.hold(&second, "desktop-1.0.0");
  let pending = unsettled(&stood).await;
  assert_eq!((pending[0].2, pending[1].2, pending[2].2), (true, true, false));
  let settled = stood
    .asked(Method::POST, &format!("/desktop-machines/{second}/settled"), None, "192.0.2.9")
    .await;
  assert_eq!(settled.0, StatusCode::NO_CONTENT, "{}", settled.1);
  let unattached = stood
    .asked(Method::POST, &format!("/desktop-machines/{other}/settled"), None, "192.0.2.9")
    .await;
  assert_eq!(unattached.0, StatusCode::NOT_FOUND, "{}", unattached.1);
  let left: Vec<String> = unsettled(&stood).await.into_iter().map(|(agent, _, _)| agent).collect();
  assert_eq!(left, vec![bound, other]);
}

// A PC whose machine name was revoked is given a fresh name at its next pairing, since the hub never lets a revoked
// name back.
#[tokio::test]
async fn a_pc_whose_name_was_revoked_pairs_under_a_fresh_name() {
  ready();
  let stood = stood().await;

  let (_, code) = stood.paired_on(PC_A, "OFFICE-PC").await;
  stood.approve(&code, stood.bound).await;
  let (_, code) = stood.paired_on(PC_B, "HOME-PC").await;
  let second = stood.approve(&code, stood.bound).await.1["machine"].as_str().unwrap().to_owned();

  let revoked = stood
    .asked(Method::POST, &format!("/machines/{second}/revoke"), None, "192.0.2.9")
    .await;
  assert_eq!(revoked.0, StatusCode::OK, "{}", revoked.1);

  let (_, code) = stood.paired_on(PC_B, "HOME-PC").await;
  let fresh = stood.approve(&code, stood.bound).await.1["machine"].as_str().unwrap().to_owned();
  assert!(fresh.starts_with(&format!("u{}-", stood.bound)) && fresh != second, "{fresh}");
}

// A bound machine an installed agent holds is left to it: the account's first PC is given a fresh name instead, and
// a fingerprint that is no hex is refused.
#[tokio::test]
async fn a_pc_never_takes_a_name_an_installed_agent_holds() {
  ready();
  let stood = stood().await;
  let bound = format!("u{}", stood.bound);

  stood.hub.hold(&bound, "1.0.0");
  let (_, code) = stood.paired_on(PC_A, "OFFICE-PC").await;
  let machine = stood.approve(&code, stood.bound).await.1["machine"].as_str().unwrap().to_owned();
  assert!(machine.starts_with(&format!("{bound}-")), "{machine}");

  let (status, said) = stood
    .sent(
      Method::POST,
      "/desktop/pairings",
      None,
      "192.0.2.1",
      Some(json!({ "machine": "not hex" })),
    )
    .await;
  assert_eq!(
    (status, said["code"].clone()),
    (StatusCode::BAD_REQUEST, json!("bad-request")),
    "{said}"
  );
}

// An account an invitation made that waits for its machine signs in on the desktop app all the same: the sign-in
// approves the app's pairing for it, and once the hub holds the machine the account is enabled and signed in. With
// no pairing it is refused as disabled.
#[tokio::test]
async fn a_waiting_account_is_enabled_by_the_sign_in_that_connects_its_pc() {
  ready();
  let stood = stood().await;
  let bound = format!("u{}", stood.bound);

  stood
    .scratch
    .run(
      r#"INSERT INTO "user_invites" ("token", "unit_id", "head", "made_by", "created_at", "expires_at", "used_by", "used_at")
         VALUES ('accepted', 1, false, 0, 0, 9223372036854775807, $1::bigint, 1)"#,
      vec![stood.bound.into()],
    )
    .await;
  stood
    .scratch
    .run(
      r#"UPDATE "users" SET "is_enabled" = false WHERE "id" = $1::bigint"#,
      vec![stood.bound.into()],
    )
    .await;
  let sign_in = |pairing: Option<String>| {
    let stood = &stood;
    async move {
      let mut ask = json!({ "login": "bound-a", "password": "the password" });

      if let Some(code) = pairing {
        ask["desktopPairing"] = json!(code);
      }
      stood.sent(Method::POST, "/sign-ins", None, "192.0.2.5", Some(ask)).await
    }
  };

  let (status, said) = sign_in(None).await;
  assert_eq!((status, said["code"].clone()), (StatusCode::FORBIDDEN, json!("account-disabled")));

  let (pairing, code) = stood.paired_on(PC_A, "OFFICE-PC").await;
  stood.hub.hold(&bound, "desktop-1.0.0");
  let (status, signed) = sign_in(Some(code)).await;
  assert_eq!((status, signed["outcome"].clone()), (StatusCode::OK, json!("signed-in")), "{signed}");
  let (status, read) = stood.read(&pairing).await;
  assert_eq!((status, read["node"].clone()), (StatusCode::OK, json!(bound)), "{read}");
  let enabled = one(
    stood.scratch.db(),
    r#"SELECT "is_enabled" FROM "users" WHERE "id" = $1::bigint"#,
    vec![stood.bound.into()],
  )
  .await
  .unwrap()
  .unwrap()
  .try_get::<bool>("", "is_enabled")
  .unwrap();
  assert!(enabled);
}
