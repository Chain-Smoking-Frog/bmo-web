//! A node added by an install code (docs/accounts.md, 「A node added by an install code」): the account itself or
//! the administrator asks for an install, whose lines carry the code alone; the script the code fetches carries the
//! machine's credential under a name that is the account's; the code closes once the hub holds the machine or its
//! day passes; and the proof and the settle mark the install's way to the account's node. The agent verb's line is
//! made in the name of the session's account alone.

use std::sync::{Arc, Mutex};

use crate::support::{Scratch, console_hash, ready};
use axum::Router;
use axum::body::Body;
use axum::http::{Method, Request, StatusCode, header};
use bmo_web_client::MachineRevoked;
use bmo_web_server::Refusal;
use bmo_web_server::data_move::{MoveAsk, run_move};
use bmo_web_server::designed::declare_own;
use bmo_web_server::nodes::{AttachedAgent, NodeHub, Nodes};
use bmo_web_server::routes::in_force;
use bmo_web_server::users::set_sign_in;
use bmo_web_server::verbs::VerbsEnv;
use bmo_web_server::verbs::node_install;
use bmo_web_server::verbs::tool::{Handed, answer};
use http_body_util::BodyExt;
use serde_json::{Value, json};
use tower::ServiceExt;

const TOKEN: &str = "the server's token";
const CONSOLE: &str = "https://console.invalid/base";

#[derive(Default)]
struct StandInHub(Mutex<Vec<AttachedAgent>>);

#[async_trait::async_trait]
impl NodeHub for StandInHub {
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
  hub: Arc<StandInHub>,
  scratch: Scratch,
  administrator: i32,
  member: i32,
  other: i32,
}

async fn stood() -> Stood {
  ready();
  let scratch = Scratch::new().await;

  scratch.console_account("boss", &console_hash("the password")).await;
  let moved = run_move(scratch.db(), MoveAsk::default()).await.unwrap();
  let member = set_sign_in(scratch.db(), "member-a", "the password", false).await.unwrap().user;
  let other = set_sign_in(scratch.db(), "member-b", "the password", false).await.unwrap().user;
  let hub = Arc::new(StandInHub::default());
  let nodes = Nodes {
    hub: hub.clone(),
    hub_url: "wss://hub.invalid".into(),
    install_base: "https://install.invalid/agent".into(),
    agent_key: "agent-key".into(),
    stream_ports: vec![22, 47201],
  };
  let app = in_force(scratch.service.clone().with_nodes(nodes), TOKEN.into()).await.unwrap();

  Stood {
    app,
    hub,
    scratch,
    administrator: moved.administrator.expect("the move made an administrator"),
    member,
    other,
  }
}

async fn asked(
  app: &Router,
  method: Method,
  path: &str,
  body: Option<Value>,
  login: Option<(i32, &str)>,
) -> (StatusCode, String) {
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

  (status, String::from_utf8(bytes.to_vec()).unwrap())
}

async fn json_of(
  app: &Router,
  method: Method,
  path: &str,
  body: Option<Value>,
  login: Option<(i32, &str)>,
) -> (StatusCode, Value) {
  let (status, text) = asked(app, method, path, body, login).await;

  (status, if text.is_empty() { Value::Null } else { serde_json::from_str(&text).unwrap() })
}

async fn made(stood: &Stood, user: i32) -> Value {
  let (status, install) = json_of(
    &stood.app,
    Method::POST,
    &format!("/users/{user}/node-installs"),
    Some(json!({ "console": CONSOLE })),
    Some((user, "member")),
  )
  .await;

  assert_eq!(status, StatusCode::CREATED, "{install}");
  install
}

#[tokio::test]
async fn an_install_line_carries_its_code_alone_and_its_script_the_accounts_machine() {
  let stood = stood().await;
  let install = made(&stood, stood.member).await;
  let code = install["code"].as_str().unwrap();
  let agent = install["agent"].as_str().unwrap();

  // The machine's name is the account's, and the lines fetch the script from the console by the code.
  assert!(agent.starts_with(&format!("u{}-", stood.member)), "{agent}");
  assert_eq!(code.len(), 48);
  assert_eq!(
    install["install"]["linux"],
    format!("curl -fsSL '{CONSOLE}/api/node-installs/{code}/install.sh' | bash")
  );
  assert_eq!(
    install["install"]["windows"],
    format!("powershell -c \"irm '{CONSOLE}/api/node-installs/{code}/install.ps1' | iex\"")
  );
  assert!(!install.to_string().contains("agent-key"));

  // The script carries the hub, the machine's name and a credential made for it, and is kept by nothing.
  let (status, script) =
    asked(&stood.app, Method::GET, &format!("/node-install-scripts/{code}/install.sh"), None, None).await;
  assert_eq!(status, StatusCode::OK, "{script}");
  assert!(
    script.contains("curl -fsSL 'https://install.invalid/agent/install.sh' | bash -s --"),
    "{script}"
  );
  assert!(script.contains(&format!("--agent-name '{agent}'")), "{script}");
  assert!(script.contains(&format!("--secret '{agent}.")), "{script}");
  assert!(script.contains("--stream-ports '22,47201'"), "{script}");
  let (status, script) = asked(
    &stood.app,
    Method::GET,
    &format!("/node-install-scripts/{code}/install.ps1"),
    None,
    None,
  )
  .await;
  assert_eq!(status, StatusCode::OK);
  assert!(script.contains(&format!("-AgentName '{agent}'")), "{script}");
  let (status, _) =
    asked(&stood.app, Method::GET, &format!("/node-install-scripts/{code}/other.sh"), None, None).await;
  assert_eq!(status, StatusCode::NOT_FOUND);
  let (status, _) =
    asked(&stood.app, Method::GET, "/node-install-scripts/00ff/install.sh", None, None).await;
  assert_eq!(status, StatusCode::NOT_FOUND);

  // An address a line could not carry as it stands is refused.
  let (status, _) = json_of(
    &stood.app,
    Method::POST,
    &format!("/users/{}/node-installs", stood.member),
    Some(json!({ "console": "https://console.invalid/$(id)" })),
    Some((stood.member, "member")),
  )
  .await;
  assert_eq!(status, StatusCode::BAD_REQUEST);
}

#[tokio::test]
async fn an_install_keeps_the_name_it_was_asked_to_carry_one_line_of_at_most_48_characters() {
  let stood = stood().await;
  let path = format!("/users/{}/node-installs", stood.member);
  let login = Some((stood.member, "member"));
  let (status, install) = json_of(
    &stood.app,
    Method::POST,
    &path,
    Some(json!({ "console": CONSOLE, "label": "  Desk PC  " })),
    login,
  )
  .await;
  assert_eq!(status, StatusCode::CREATED, "{install}");
  let agent = install["agent"].as_str().unwrap();

  // The name rides with the install, trimmed, to the poll of it and to the proof the console settles by.
  let (status, state) = json_of(&stood.app, Method::GET, &format!("{path}/{agent}"), None, login).await;
  assert_eq!(status, StatusCode::OK, "{state}");
  assert_eq!(state["label"], "Desk PC");
  let (_, pending) = json_of(&stood.app, Method::POST, "/node-installs/proof", None, None).await;
  assert_eq!(pending["items"][0]["label"], "Desk PC");

  // An install asked with no name, or a blank one, carries none.
  let bare = made(&stood, stood.member).await;
  let (_, state) = json_of(
    &stood.app,
    Method::GET,
    &format!("{path}/{}", bare["agent"].as_str().unwrap()),
    None,
    login,
  )
  .await;
  assert!(state.get("label").is_none(), "{state}");
  let (status, blank) = json_of(
    &stood.app,
    Method::POST,
    &path,
    Some(json!({ "console": CONSOLE, "label": "   " })),
    login,
  )
  .await;
  assert_eq!(status, StatusCode::CREATED, "{blank}");

  // A name of two lines, or past the longest, is refused; the longest is counted in UTF-16 units, as the node service
  // counts a label, so 24 of a character of two units fit and 25 do not.
  for label in ["Desk\nPC".to_owned(), "x".repeat(49), "😀".repeat(25)] {
    let (status, _) = json_of(
      &stood.app,
      Method::POST,
      &path,
      Some(json!({ "console": CONSOLE, "label": label })),
      login,
    )
    .await;
    assert_eq!(status, StatusCode::BAD_REQUEST, "{label}");
  }
  let (status, _) = json_of(
    &stood.app,
    Method::POST,
    &path,
    Some(json!({ "console": CONSOLE, "label": "x".repeat(48) })),
    login,
  )
  .await;
  assert_eq!(status, StatusCode::CREATED);
  let (status, _) = json_of(
    &stood.app,
    Method::POST,
    &path,
    Some(json!({ "console": CONSOLE, "label": "😀".repeat(24) })),
    login,
  )
  .await;
  assert_eq!(status, StatusCode::CREATED);
}

#[tokio::test]
async fn an_install_is_the_accounts_own_or_the_administrators() {
  let stood = stood().await;
  let path = format!("/users/{}/node-installs", stood.member);
  let body = Some(json!({ "console": CONSOLE }));

  let (status, _) =
    json_of(&stood.app, Method::POST, &path, body.clone(), Some((stood.other, "member"))).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, _) =
    json_of(&stood.app, Method::POST, &path, body, Some((stood.administrator, "administrator"))).await;
  assert_eq!(status, StatusCode::CREATED);

  let install = made(&stood, stood.member).await;
  let state = format!("/users/{}/node-installs/{}", stood.member, install["agent"].as_str().unwrap());
  let (status, _) = json_of(&stood.app, Method::GET, &state, None, Some((stood.other, "member"))).await;
  assert_eq!(status, StatusCode::FORBIDDEN);
  let (status, read) = json_of(&stood.app, Method::GET, &state, None, Some((stood.member, "member"))).await;
  assert_eq!(status, StatusCode::OK, "{read}");
  assert_eq!(read["user"], stood.member.to_string());
  assert!(read["attachedAt"].is_null());
}

#[tokio::test]
async fn the_code_closes_once_its_machine_attaches_and_the_install_waits_to_be_settled() {
  let stood = stood().await;
  let install = made(&stood, stood.member).await;
  let code = install["code"].as_str().unwrap();
  let agent = install["agent"].as_str().unwrap().to_owned();
  let script = format!("/node-install-scripts/{code}/install.sh");

  // Open and waiting while the hub holds no such machine.
  let (_, pending) = json_of(&stood.app, Method::POST, "/node-installs/proof", None, None).await;
  assert_eq!(pending["items"].as_array().unwrap().len(), 1, "{pending}");
  assert!(pending["items"][0]["attachedAt"].is_null());
  let (status, _) =
    json_of(&stood.app, Method::POST, &format!("/node-installs/{agent}/settled"), None, None).await;
  assert_eq!(status, StatusCode::NOT_FOUND);

  // Attached: the proof marks it so and its code closes.
  stood.hub.0.lock().unwrap().push(AttachedAgent {
    name: agent.clone(),
    version: "0.2.1".into(),
  });
  let (_, pending) = json_of(&stood.app, Method::POST, "/node-installs/proof", None, None).await;
  assert_eq!(pending["items"][0]["agent"], agent.as_str());
  assert!(pending["items"][0]["attachedAt"].is_number(), "{pending}");
  let (status, said) = json_of(&stood.app, Method::GET, &script, None, None).await;
  assert_eq!(status, StatusCode::GONE);
  assert_eq!(said["code"], "install-closed");

  // Settled once, and no longer pending.
  let (status, _) =
    json_of(&stood.app, Method::POST, &format!("/node-installs/{agent}/settled"), None, None).await;
  assert_eq!(status, StatusCode::NO_CONTENT);
  let (_, pending) = json_of(&stood.app, Method::POST, "/node-installs/proof", None, None).await;
  assert_eq!(pending["items"], json!([]));
  let (_, read) = json_of(
    &stood.app,
    Method::GET,
    &format!("/users/{}/node-installs/{agent}", stood.member),
    None,
    Some((stood.member, "member")),
  )
  .await;
  assert!(read["settledAt"].is_number(), "{read}");
}

#[tokio::test]
async fn a_code_whose_day_passed_is_closed_and_no_longer_pending() {
  let stood = stood().await;
  let install = made(&stood, stood.member).await;
  let code = install["code"].as_str().unwrap();

  stood
    .scratch
    .run(
      r#"UPDATE "node_installs" SET "closes_at" = 1 WHERE "agent" = $1"#,
      vec![install["agent"].as_str().unwrap().into()],
    )
    .await;

  let (status, _) =
    asked(&stood.app, Method::GET, &format!("/node-install-scripts/{code}/install.sh"), None, None).await;
  assert_eq!(status, StatusCode::GONE);
  let (_, pending) = json_of(&stood.app, Method::POST, "/node-installs/proof", None, None).await;
  assert_eq!(pending["items"], json!([]));
}

#[tokio::test]
async fn the_agent_verb_makes_the_line_for_the_sessions_account_alone() {
  let stood = stood().await;
  let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
  let address = format!("http://{}", listener.local_addr().unwrap());
  let app = stood.app.clone();
  tokio::spawn(async move { axum::serve(listener, app).await });
  let env = VerbsEnv {
    address,
    token: TOKEN.into(),
    console: Some(CONSOLE.into()),
    agency_key: None,
  };

  let owner = stood.member.to_string();
  let install = node_install::install(&env, Some(&owner)).await.unwrap();
  assert!(install["agent"].as_str().unwrap().starts_with(&format!("u{owner}-")), "{install}");
  let said = node_install::said(&install);
  assert!(said.contains(install["install"]["linux"].as_str().unwrap()), "{said}");
  assert!(said.contains(install["install"]["windows"].as_str().unwrap()), "{said}");

  // A session standing for no person's account, and a deployment naming no console address, are refused.
  for owner in [None, Some(""), Some("unit:4")] {
    assert!(node_install::install(&env, owner).await.is_err());
  }
  let bare = VerbsEnv {
    console: None,
    ..env.clone()
  };
  assert!(node_install::install(&bare, Some(&owner)).await.is_err());

  // The tool asks the room's tools, not the account verbs' capability.
  let handed: Handed = serde_json::from_value(json!({
    "kind": "call", "entry": "bmo/node_install_command", "arguments": {},
    "session": { "capabilities": ["accounts.manage"], "ownerAccount": owner },
  }))
  .unwrap();
  let said = answer(handed).await;
  assert_eq!(said["isError"], true, "{said}");
  assert!(said["content"][0]["text"].as_str().unwrap().contains("room.tools"), "{said}");
}

#[test]
fn the_tools_manifest_declares_the_entry_as_the_code_answers_it() {
  let manifest: toml::Value = toml::from_str(
    &std::fs::read_to_string(concat!(env!("CARGO_MANIFEST_DIR"), "/../tools/node-install/tool.toml"))
      .unwrap(),
  )
  .unwrap();
  let entry = &manifest["entry"].as_array().unwrap()[0];

  assert_eq!(entry["name"].as_str(), Some(node_install::ENTRY));
  assert_eq!(
    entry["capabilities"].as_array().unwrap(),
    &vec![toml::Value::from(node_install::CAPABILITY)]
  );
}

#[tokio::test]
async fn the_agent_verb_makes_the_line_under_the_agency_s_key_with_no_token_the_server_takes() {
  let stood = stood().await;
  let known = tempfile::tempdir().unwrap();
  std::fs::write(known.path().join("agency.token"), "key of the agency\n").unwrap();
  let nodes = Nodes {
    hub: stood.hub.clone(),
    hub_url: "wss://hub.invalid".into(),
    install_base: "https://install.invalid/agent".into(),
    agent_key: "agent-key".into(),
    stream_ports: vec![],
  };
  let service = stood
    .scratch
    .service
    .clone()
    .with_nodes(nodes)
    .reading_identities(known.path().to_owned());
  declare_own(&service).await.expect("the service's own relations are written");
  let app = in_force(service, TOKEN.into()).await.unwrap();
  let listener = tokio::net::TcpListener::bind("127.0.0.1:0").await.unwrap();
  let address = format!("http://{}", listener.local_addr().unwrap());
  tokio::spawn(async move { axum::serve(listener, app).await });
  let env = VerbsEnv {
    address,
    token: "no token of the server's".into(),
    console: Some(CONSOLE.into()),
    agency_key: Some("key of the agency".into()),
  };

  let owner = stood.member.to_string();
  let install = node_install::install(&env, Some(&owner)).await.unwrap();

  assert!(install["agent"].as_str().unwrap().starts_with(&format!("u{owner}-")), "{install}");
}
