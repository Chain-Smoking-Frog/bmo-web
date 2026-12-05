//! One call for each route of the account service's fixed API (`docs/boundary.md`).

use reqwest::{Client, Method, RequestBuilder, StatusCode, Url};
use serde::Serialize;
use serde::de::DeserializeOwned;

use crate::chain::{ChainEntry, ChainKind, ChainResolution, ChainResolveAsk, ChainValueAsk};
use crate::organisation::{MemoryWriters, OrgMemoryUnits, TreeEditAsk, UnitSubtree, UnitTree};
use crate::removal::{AccountRemoval, RemovalAsk, Removals, Removed, UnitRemoval};
use crate::security::SignInAsk;
use crate::supply::*;
use crate::types::*;
use crate::wire::{Answer, ClientFailure};

/// The header a call names the role of the login it is made for in, as the console hands it on.
pub const OWNER_ROLE: &str = "owner-role";

/// The header a call names the user of the login it is made for in, as the console hands it on: the id written
/// as a decimal number.
pub const OWNER_KEY: &str = "owner-key";

/// The header a write of a `json` kind's value names the unit that declared the kind in, the unit that judged the
/// value (`docs/accounts.md`, 「A setting kind」).
pub const DECLARED_BY: &str = "declared-by";

/// The account service at one base address, called with one bearer token.
#[derive(Debug, Clone)]
pub struct AccountClient {
  http: Client,
  base: Url,
  token: String,
}

impl AccountClient {
  /// The service whose routes stand at `base`, called with `token`; an error where the address does not read.
  pub fn new(base: &str, token: impl Into<String>) -> Result<Self, String> {
    let base = Url::parse(base).map_err(|why| format!("{base} is no address: {why}"))?;
    if base.cannot_be_a_base() {
      return Err(format!("{base} is no base address"));
    }

    // The road is the base's: the account service's socket where one answers beside the port of its
    // address on this machine, the address itself everywhere else.
    let http = bmo_app_transport::apply(Client::builder(), base.as_str())
      .build()
      .expect("a client with no TLS always builds");
    Ok(Self {
      http,
      base,
      token: token.into(),
    })
  }

  /// The same service called through another HTTP client, such as one with a timeout of its own.
  pub fn with_http(mut self, http: Client) -> Self {
    self.http = http;
    self
  }

  fn url(&self, segments: &[&str]) -> Url {
    let mut url = self.base.clone();
    {
      let mut path = url.path_segments_mut().expect("the base address takes segments");
      path.pop_if_empty();
      path.extend(segments);
    }
    url
  }

  fn request(&self, method: Method, segments: &[&str]) -> RequestBuilder {
    self.http.request(method, self.url(segments)).bearer_auth(&self.token)
  }

  fn session(&self, method: Method, segments: &[&str], cookie: &str) -> RequestBuilder {
    self.http.request(method, self.url(segments)).header(reqwest::header::COOKIE, cookie)
  }

  async fn answered<T: DeserializeOwned>(request: RequestBuilder) -> Answer<T> {
    let answer = Self::sent(request).await?;
    let bytes = answer.bytes().await.map_err(|why| ClientFailure::Unreadable(why.to_string()))?;
    serde_json::from_slice(&bytes).map_err(|why| ClientFailure::Unreadable(why.to_string()))
  }

  async fn sent(request: RequestBuilder) -> Answer<reqwest::Response> {
    let answer = request.send().await.map_err(|why| ClientFailure::Unreachable(why.to_string()))?;
    let status = answer.status();
    if status.is_success() {
      return Ok(answer);
    }
    let body = answer.bytes().await.unwrap_or_default();

    Err(ClientFailure::Answered {
      status: status.as_u16(),
      answer: serde_json::from_slice(&body).ok(),
    })
  }

  async fn nothing(request: RequestBuilder) -> Answer<()> {
    let answer = Self::sent(request).await?;

    match answer.status() {
      StatusCode::NO_CONTENT => Ok(()),
      status => Err(ClientFailure::Unreadable(format!("{status} where 204 was due"))),
    }
  }

  fn get<Q: Serialize>(&self, segments: &[&str], query: &Q) -> RequestBuilder {
    self.request(Method::GET, segments).query(query)
  }

  fn send<B: Serialize>(&self, method: Method, segments: &[&str], body: &B) -> RequestBuilder {
    self.request(method, segments).json(body)
  }

  /// `GET /health`.
  pub async fn health(&self) -> Answer<Health> {
    Self::answered(self.request(Method::GET, &["health"])).await
  }

  /// `PUT /chain/kinds/{key}`: a setting kind declared by the unit that uses it.
  pub async fn declare_chain_kind(&self, kind: &ChainKind) -> Answer<ChainKind> {
    Self::answered(self.send(Method::PUT, &["chain", "kinds", &kind.key], kind)).await
  }

  /// `GET /chain/kinds/{key}/resolve`: a setting resolved for a person or a unit.
  pub async fn resolve_chain(&self, key: &str, ask: &ChainResolveAsk) -> Answer<ChainResolution> {
    Self::answered(self.get(&["chain", "kinds", key, "resolve"], ask)).await
  }

  /// `PUT /chain/kinds/{key}/links/{link}/value`: a link's value written in the name of the login `owner` acts
  /// for, by the unit `declared_by` names, which judged a `json` kind's value itself.
  pub async fn put_chain_value(
    &self,
    key: &str,
    link: &str,
    ask: &ChainValueAsk,
    owner: &str,
    declared_by: &str,
  ) -> Answer<ChainEntry> {
    Self::answered(
      self
        .send(Method::PUT, &["chain", "kinds", key, "links", link, "value"], ask)
        .header(OWNER_KEY, owner)
        .header(DECLARED_BY, declared_by),
    )
    .await
  }

  /// `GET /accounts/model`.
  pub async fn model_state(&self) -> Answer<ModelState> {
    Self::answered(self.request(Method::GET, &["accounts", "model"])).await
  }

  /// `GET /accounts/administrator`.
  pub async fn administrator(&self) -> Answer<Administrator> {
    Self::answered(self.request(Method::GET, &["accounts", "administrator"])).await
  }

  /// `POST /accounts/move`.
  pub async fn move_accounts(&self, ask: &MoveAsk) -> Answer<Moved> {
    Self::answered(self.send(Method::POST, &["accounts", "move"], ask)).await
  }

  /// `GET /watching`: the rooms the console has open now.
  pub async fn watching(&self) -> Answer<Watching> {
    Self::answered(self.request(Method::GET, &["watching"])).await
  }

  /// `PUT /watching`: the rooms the console has open now.
  pub async fn put_watching(&self, ask: &WatchingAsk) -> Answer<Watching> {
    Self::answered(self.send(Method::PUT, &["watching"], ask)).await
  }

  /// `POST /room-moves`: a room's rows made another room's.
  pub async fn move_room(&self, moving: &RoomMove) -> Answer<RoomMoved> {
    Self::answered(self.send(Method::POST, &["room-moves"], moving)).await
  }

  /// `GET /senders/{sender}/user`.
  pub async fn sender_user(&self, sender: i64) -> Answer<SenderUser> {
    Self::answered(self.request(Method::GET, &["senders", &sender.to_string(), "user"])).await
  }

  /// `POST /senders/users`: the senders among `senders` linked to a user, and whether each may sign in.
  pub async fn sender_links(&self, senders: &[i64]) -> Answer<SenderLinks> {
    let ask = SendersAsk {
      senders: senders.to_vec(),
    };

    Self::answered(self.send(Method::POST, &["senders", "users"], &ask)).await
  }

  /// `POST /users/senders`.
  pub async fn users_senders(&self, users: &[i32]) -> Answer<UsersSenders> {
    let ask = UsersAsk {
      users: users.to_vec(),
    };

    Self::answered(self.send(Method::POST, &["users", "senders"], &ask)).await
  }

  /// `GET /users/{user}`.
  pub async fn user(&self, user: &str) -> Answer<UserView> {
    Self::answered(self.request(Method::GET, &["users", user])).await
  }

  /// `GET /users/{user}/senders`.
  pub async fn user_senders(&self, user: &str) -> Answer<Senders> {
    Self::answered(self.request(Method::GET, &["users", user, "senders"])).await
  }

  /// `GET /users/search`, asked as the login `key` acts for in `role`.
  pub async fn search_people(&self, q: &str, key: &str, role: &str) -> Answer<People> {
    Self::answered(
      self
        .request(Method::GET, &["users", "search"])
        .query(&[("q", q)])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /users/members`, asked as the login `key` acts for in `role`.
  pub async fn members(&self, key: &str, role: &str) -> Answer<Members> {
    Self::answered(
      self
        .request(Method::GET, &["users", "members"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /users/{user}/person`, asked as the login `key` acts for in `role`.
  pub async fn person(&self, user: &str, key: &str, role: &str) -> Answer<Person> {
    Self::answered(
      self
        .request(Method::GET, &["users", user, "person"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /people/companies`, asked as the login `key` acts for.
  pub async fn roster_companies(&self, key: &str) -> Answer<RosterCompanies> {
    Self::answered(self.request(Method::GET, &["people", "companies"]).header(OWNER_KEY, key)).await
  }

  /// `GET /people`: one page of the people roster, asked as the login `key` acts for.
  pub async fn roster(&self, ask: &RosterAsk, key: &str) -> Answer<RosterPage> {
    Self::answered(self.get(&["people"], ask).header(OWNER_KEY, key)).await
  }

  /// `GET /people/{user}`: one person of the people roster, asked as the login `key` acts for.
  pub async fn roster_person(&self, user: &str, key: &str) -> Answer<RosterDetail> {
    Self::answered(self.request(Method::GET, &["people", user]).header(OWNER_KEY, key)).await
  }

  /// `GET /users`, asked as the login `key` acts for in `role`.
  pub async fn users(&self, key: &str, role: &str) -> Answer<UserList> {
    Self::answered(self.request(Method::GET, &["users"]).header(OWNER_KEY, key).header(OWNER_ROLE, role))
      .await
  }

  /// `GET /users/{user}/sections`, asked as the login `key` acts for in `role`.
  pub async fn user_sections(&self, user: &str, key: &str, role: &str) -> Answer<Sections> {
    Self::answered(
      self
        .request(Method::GET, &["users", user, "sections"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /users/{user}/sections`, asked as the login `key` acts for in `role`.
  pub async fn set_user_sections(
    &self,
    user: &str,
    ask: &Sections,
    key: &str,
    role: &str,
  ) -> Answer<Sections> {
    Self::answered(
      self
        .send(Method::PUT, &["users", user, "sections"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /users/{user}/password`.
  pub async fn change_password(&self, user: &str, ask: &PasswordAsk) -> Answer<()> {
    Self::nothing(self.send(Method::POST, &["users", user, "password"], ask)).await
  }

  /// `POST /users/{user}/name`.
  pub async fn rename_user(&self, user: &str, ask: &NameAsk) -> Answer<()> {
    Self::nothing(self.send(Method::POST, &["users", user, "name"], ask)).await
  }

  /// `GET /users/{user}/profile`, asked as the login `key` acts for in `role`.
  pub async fn profile(&self, user: &str, key: &str, role: &str) -> Answer<UserProfile> {
    Self::answered(
      self
        .request(Method::GET, &["users", user, "profile"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /users/{user}/profile`, asked as the login `key` acts for in `role`.
  pub async fn set_profile(
    &self,
    user: &str,
    profile: &ProfileAsk,
    key: &str,
    role: &str,
  ) -> Answer<UserProfile> {
    Self::answered(
      self
        .send(Method::POST, &["users", user, "profile"], profile)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /checks/unit`.
  pub async fn check_unit(&self, ask: &UnitCheckAsk) -> Answer<CheckAnswer> {
    Self::answered(self.send(Method::POST, &["checks", "unit"], ask)).await
  }

  /// `POST /checks/org-memory`.
  pub async fn check_org_memory(&self, ask: &UnitCheckAsk) -> Answer<CheckAnswer> {
    Self::answered(self.send(Method::POST, &["checks", "org-memory"], ask)).await
  }

  /// `POST /checks/entry`.
  pub async fn check_entry(&self, ask: &EntryCheckAsk) -> Answer<CheckAnswer> {
    Self::answered(self.send(Method::POST, &["checks", "entry"], ask)).await
  }

  /// `PUT /users/{user}/senders/{sender}`, asked by the user `by`.
  pub async fn link_sender(&self, user: &str, sender: i64, by: &str) -> Answer<()> {
    Self::nothing(
      self
        .request(Method::PUT, &["users", user, "senders", &sender.to_string()])
        .header(OWNER_KEY, by),
    )
    .await
  }

  /// `GET /users/{user}/unit`.
  pub async fn user_unit(&self, user: &str) -> Answer<UserUnit> {
    Self::answered(self.request(Method::GET, &["users", user, "unit"])).await
  }

  /// `GET /units/{unit}`.
  pub async fn unit(&self, unit: i64) -> Answer<Unit> {
    Self::answered(self.request(Method::GET, &["units", &unit.to_string()])).await
  }

  /// `GET /units/{unit}/picture`: the bytes of a unit's own picture and their type, as its reference's address
  /// names it.
  pub async fn unit_picture(&self, unit: i64) -> Answer<KeptPicture> {
    let answer = Self::sent(self.request(Method::GET, &["units", &unit.to_string(), "picture"])).await?;
    let kind = answer
      .headers()
      .get(reqwest::header::CONTENT_TYPE)
      .and_then(|kind| kind.to_str().ok())
      .unwrap_or("application/octet-stream")
      .to_owned();
    let bytes = answer.bytes().await.map_err(|why| ClientFailure::Unreadable(why.to_string()))?;

    Ok(KeptPicture {
      bytes: bytes.to_vec(),
      kind,
    })
  }

  /// `GET /units/{unit}/subtree`, read for the login `key`.
  pub async fn unit_subtree(&self, unit: i64, key: &str) -> Answer<UnitSubtree> {
    Self::answered(
      self
        .request(Method::GET, &["units", &unit.to_string(), "subtree"])
        .header(OWNER_KEY, key),
    )
    .await
  }

  /// `GET /units/{unit}/memory-writers`, read for the login `key`.
  pub async fn memory_writers(&self, unit: i64, key: &str) -> Answer<MemoryWriters> {
    Self::answered(
      self
        .request(Method::GET, &["units", &unit.to_string(), "memory-writers"])
        .header(OWNER_KEY, key),
    )
    .await
  }

  /// `PUT /units/{unit}/memory-writers/{user}`, given by the login `key`.
  pub async fn grant_memory_write(&self, unit: i64, user: &str, key: &str) -> Answer<()> {
    Self::nothing(
      self
        .request(Method::PUT, &["units", &unit.to_string(), "memory-writers", user])
        .header(OWNER_KEY, key),
    )
    .await
  }

  /// `DELETE /units/{unit}/memory-writers/{user}`, taken by the login `key`.
  pub async fn take_memory_write(&self, unit: i64, user: &str, key: &str) -> Answer<()> {
    Self::nothing(
      self
        .request(Method::DELETE, &["units", &unit.to_string(), "memory-writers", user])
        .header(OWNER_KEY, key),
    )
    .await
  }

  /// `GET /org-memory/units`, asked as the login `key` acts for in `role`.
  pub async fn org_memory_units(&self, key: &str, role: &str) -> Answer<OrgMemoryUnits> {
    Self::answered(
      self
        .request(Method::GET, &["org-memory", "units"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /units`, asked as the login `key` acts for in `role`.
  pub async fn units(&self, key: &str, role: &str) -> Answer<Units> {
    Self::answered(self.request(Method::GET, &["units"]).header(OWNER_KEY, key).header(OWNER_ROLE, role))
      .await
  }

  /// `POST /units`, asked as the login `key` acts for in `role`.
  pub async fn make_unit(&self, ask: &NewUnit, key: &str, role: &str) -> Answer<Unit> {
    Self::answered(self.send(Method::POST, &["units"], ask).header(OWNER_KEY, key).header(OWNER_ROLE, role))
      .await
  }

  /// `PATCH /units/{unit}`, asked as the login `key` acts for in `role`.
  pub async fn change_unit(&self, unit: i64, ask: &UnitChange, key: &str, role: &str) -> Answer<Unit> {
    Self::answered(
      self
        .send(Method::PATCH, &["units", &unit.to_string()], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /units/tree?company=`, read for the login `key` in `role`.
  pub async fn unit_tree(&self, company: i64, key: &str, role: &str) -> Answer<UnitTree> {
    Self::answered(
      self
        .request(Method::GET, &["units", "tree"])
        .query(&[("company", company)])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /units/{unit}/tree-edit`, asked as the login `key` acts for in `role`.
  pub async fn set_tree_edit(&self, unit: i64, open: bool, key: &str, role: &str) -> Answer<()> {
    Self::nothing(
      self
        .send(Method::PUT, &["units", &unit.to_string(), "tree-edit"], &TreeEditAsk { open })
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /users/{user}/leave`, asked as the login `key` acts for in `role`.
  pub async fn mark_left(&self, user: &str, key: &str, role: &str) -> Answer<()> {
    Self::nothing(
      self
        .request(Method::POST, &["users", user, "leave"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /users/{user}/removal`, asked as the platform administrator `key`.
  pub async fn account_removal(&self, user: &str, key: &str) -> Answer<AccountRemoval> {
    Self::answered(
      self
        .request(Method::GET, &["users", user, "removal"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, "administrator"),
    )
    .await
  }

  /// `DELETE /users/{user}`, asked as the platform administrator `key`.
  pub async fn remove_account(&self, user: &str, ask: &RemovalAsk, key: &str) -> Answer<Removed> {
    Self::answered(
      self
        .send(Method::DELETE, &["users", user], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, "administrator"),
    )
    .await
  }

  /// `GET /units/{unit}/removal`, asked as the platform administrator `key`.
  pub async fn unit_removal(&self, unit: i64, key: &str) -> Answer<UnitRemoval> {
    Self::answered(
      self
        .request(Method::GET, &["units", &unit.to_string(), "removal"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, "administrator"),
    )
    .await
  }

  /// `DELETE /units/{unit}`, asked as the platform administrator `key`.
  pub async fn remove_unit(&self, unit: i64, ask: &RemovalAsk, key: &str) -> Answer<Removed> {
    Self::answered(
      self
        .send(Method::DELETE, &["units", &unit.to_string()], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, "administrator"),
    )
    .await
  }

  /// `GET /removals`, asked as the platform administrator `key`.
  pub async fn removals(&self, key: &str) -> Answer<Removals> {
    Self::answered(
      self
        .request(Method::GET, &["removals"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, "administrator"),
    )
    .await
  }

  /// `PUT /units/{unit}/heads/{user}` where `head`, else `DELETE`, asked as the login `key` acts for in `role`.
  pub async fn set_head(&self, unit: i64, user: &str, head: bool, key: &str, role: &str) -> Answer<()> {
    let method = if head { Method::PUT } else { Method::DELETE };

    Self::nothing(
      self
        .request(method, &["units", &unit.to_string(), "heads", user])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /units/{unit}/members`, asked as the login `key` acts for in `role`.
  pub async fn move_people(&self, unit: i64, ask: &PeopleMove, key: &str, role: &str) -> Answer<Unit> {
    Self::answered(
      self
        .send(Method::POST, &["units", &unit.to_string(), "members"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /users/{user}/unit`, asked as the login `key` acts for in `role`.
  pub async fn place_user(
    &self,
    user: &str,
    ask: &UnitPlacement,
    key: &str,
    role: &str,
  ) -> Answer<UserUnit> {
    Self::answered(
      self
        .send(Method::PUT, &["users", user, "unit"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /invites`, asked as the login `key` acts for in `role`.
  pub async fn make_invite(&self, ask: &InviteAsk, key: &str, role: &str) -> Answer<Invite> {
    Self::answered(
      self
        .send(Method::POST, &["invites"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /invites`, asked as the login `key` acts for in `role`.
  pub async fn invites(&self, key: &str, role: &str) -> Answer<Invites> {
    Self::answered(self.request(Method::GET, &["invites"]).header(OWNER_KEY, key).header(OWNER_ROLE, role))
      .await
  }

  /// `GET /invites/{token}`.
  pub async fn invite(&self, token: &str) -> Answer<InviteView> {
    Self::answered(self.request(Method::GET, &["invites", token])).await
  }

  /// `POST /invites/{token}/accept`.
  pub async fn accept_invite(&self, token: &str, ask: &AcceptAsk) -> Answer<Accepted> {
    Self::answered(self.send(Method::POST, &["invites", token, "accept"], ask)).await
  }

  /// `POST /invites/{token}/proof`.
  pub async fn prove_invite(&self, token: &str) -> Answer<Proof> {
    Self::answered(self.send(Method::POST, &["invites", token, "proof"], &serde_json::json!({}))).await
  }

  /// `GET /users/{user}/node`.
  pub async fn user_node(&self, user: &str) -> Answer<UserNode> {
    Self::answered(self.request(Method::GET, &["users", user, "node"])).await
  }

  /// `PUT /users/{user}/node`, asked as the login `key` acts for in `role`.
  pub async fn rebind_node(&self, user: &str, ask: &NodeBinding, key: &str, role: &str) -> Answer<Rebound> {
    Self::answered(
      self
        .send(Method::PUT, &["users", user, "node"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /users/{user}/node/co-owned`, asked as the login `key` acts for in `role`.
  pub async fn co_own_node(
    &self,
    user: &str,
    ask: &NodeCoOwning,
    key: &str,
    role: &str,
  ) -> Answer<UserNode> {
    Self::answered(
      self
        .send(Method::PUT, &["users", user, "node", "co-owned"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `DELETE /users/{user}/node`, asked as the login `key` acts for in `role`.
  pub async fn unbind_node(&self, user: &str, key: &str, role: &str) -> Answer<()> {
    Self::nothing(
      self
        .request(Method::DELETE, &["users", user, "node"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /users/{user}/nodes/{agent}`, asked as the login `key` acts for in `role`.
  pub async fn designate_node(&self, user: &str, agent: &str, key: &str, role: &str) -> Answer<UserNode> {
    Self::answered(
      self
        .send(Method::PUT, &["users", user, "nodes", agent], &serde_json::json!({}))
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `DELETE /users/{user}/nodes/{agent}`, asked as the login `key` acts for in `role`.
  pub async fn undesignate_node(&self, user: &str, agent: &str, key: &str, role: &str) -> Answer<()> {
    Self::nothing(
      self
        .request(Method::DELETE, &["users", user, "nodes", agent])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /users/{user}/nodes/{agent}/default`, asked as the login `key` acts for in `role`.
  pub async fn mark_default_node(
    &self,
    user: &str,
    agent: &str,
    key: &str,
    role: &str,
  ) -> Answer<UserNode> {
    Self::answered(
      self
        .send(Method::PUT, &["users", user, "nodes", agent, "default"], &serde_json::json!({}))
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `DELETE /users/{user}/nodes/{agent}/default`, asked as the login `key` acts for in `role`.
  pub async fn unmark_default_node(
    &self,
    user: &str,
    agent: &str,
    key: &str,
    role: &str,
  ) -> Answer<UserNode> {
    Self::answered(
      self
        .request(Method::DELETE, &["users", user, "nodes", agent, "default"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /machines/{agent}/revoke`.
  pub async fn revoke_machine(&self, agent: &str) -> Answer<MachineRevoked> {
    Self::answered(self.send(Method::POST, &["machines", agent, "revoke"], &serde_json::json!({}))).await
  }

  /// `POST /users/{user}/node/proof`.
  pub async fn prove_node(&self, user: &str) -> Answer<UserNode> {
    Self::answered(self.send(Method::POST, &["users", user, "node", "proof"], &serde_json::json!({}))).await
  }

  /// `POST /phones`.
  pub async fn make_phone_key(&self, user: &str) -> Answer<PhoneMade> {
    Self::answered(self.send(
      Method::POST,
      &["phones"],
      &PhoneAsk {
        user: user.to_owned(),
      },
    ))
    .await
  }

  /// `POST /phones/adopt`.
  pub async fn adopt_phone(&self, token: &str, user: &str) -> Answer<PhoneAdopted> {
    let ask = PhoneAdoptAsk {
      token: token.to_owned(),
      user: user.to_owned(),
    };

    Self::answered(self.send(Method::POST, &["phones", "adopt"], &ask)).await
  }

  /// `POST /phones/who`.
  pub async fn phone_holder(&self, key: &str) -> Answer<PhoneHolder> {
    let ask = PhoneWhoAsk {
      key: key.to_owned(),
    };

    Self::answered(self.send(Method::POST, &["phones", "who"], &ask)).await
  }

  /// `DELETE /phones/{hash}`.
  pub async fn delete_phone_key(&self, hash: &str) -> Answer<()> {
    Self::nothing(self.request(Method::DELETE, &["phones", hash])).await
  }

  /// `GET /users/{user}/secrets`, asked by `user`, the user the console's login is, in their own space.
  pub async fn secrets(&self, user: &str) -> Answer<Secrets> {
    Self::answered(self.request(Method::GET, &["users", user, "secrets"]).header(OWNER_KEY, user)).await
  }

  /// `PUT /users/{user}/secrets/{name}`, asked by `user` in their own space.
  pub async fn put_secret(&self, user: &str, name: &str, ask: &SecretAsk) -> Answer<Secret> {
    Self::answered(self.send(Method::PUT, &["users", user, "secrets", name], ask).header(OWNER_KEY, user))
      .await
  }

  /// `DELETE /users/{user}/secrets/{name}`, asked by `user` in their own space.
  pub async fn delete_secret(&self, user: &str, name: &str) -> Answer<()> {
    Self::nothing(self.request(Method::DELETE, &["users", user, "secrets", name]).header(OWNER_KEY, user))
      .await
  }

  /// `GET /secret-kinds`.
  pub async fn secret_kinds(&self) -> Answer<SecretKinds> {
    Self::answered(self.request(Method::GET, &["secret-kinds"])).await
  }

  /// `POST /secret-kinds`, asked in `role`.
  pub async fn add_secret_kind(&self, kind: &SecretKind, role: &str) -> Answer<SecretKind> {
    Self::answered(self.send(Method::POST, &["secret-kinds"], kind).header(OWNER_ROLE, role)).await
  }

  /// `PUT /secret-kinds/{key}`, the kind's own key the path's, asked in `role`.
  pub async fn put_secret_kind(&self, kind: &SecretKind, role: &str) -> Answer<SecretKind> {
    Self::answered(self.send(Method::PUT, &["secret-kinds", &kind.key], kind).header(OWNER_ROLE, role))
      .await
  }

  /// `DELETE /secret-kinds/{key}`, asked in `role`.
  pub async fn delete_secret_kind(&self, key: &str, role: &str) -> Answer<()> {
    Self::nothing(self.request(Method::DELETE, &["secret-kinds", key]).header(OWNER_ROLE, role)).await
  }

  /// `POST /words/render`.
  pub async fn render_line(&self, ask: &RenderAsk) -> Answer<Rendered> {
    Self::answered(self.send(Method::POST, &["words", "render"], ask)).await
  }

  /// `POST /supply/hook`: the agency's ask, answered under `answer`.
  pub async fn supply_hook(&self, ask: &SupplyHookAsk) -> Answer<SupplyHookAnswer> {
    Self::answered(self.send(Method::POST, &["supply", "hook"], ask)).await
  }

  /// `GET /supply/me`, asked for the login `key`.
  pub async fn supply_me(&self, key: &str) -> Answer<SupplyView> {
    Self::answered(self.request(Method::GET, &["supply", "me"]).header(OWNER_KEY, key)).await
  }

  /// `PUT /supply/me`, the reader's own setting written whole.
  pub async fn set_supply_me(&self, key: &str, ask: &SupplySettingAsk) -> Answer<SupplyView> {
    Self::answered(self.send(Method::PUT, &["supply", "me"], ask).header(OWNER_KEY, key)).await
  }

  /// `GET /supply/units`, the companies whose supply the reader holds a part of.
  pub async fn supply_units(&self, key: &str, role: &str) -> Answer<SupplyUnits> {
    Self::answered(
      self
        .request(Method::GET, &["supply", "units"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /supply/org/{unit}`, read by the unit's credit manager or subscription manager.
  pub async fn supply_org(&self, unit: i64, key: &str, role: &str) -> Answer<SupplyOrgView> {
    Self::answered(
      self
        .request(Method::GET, &["supply", "org", &unit.to_string()])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /supply/org/{unit}`.
  pub async fn set_supply_org(
    &self,
    unit: i64,
    key: &str,
    role: &str,
    ask: &SupplyPolicyAsk,
  ) -> Answer<SupplyOrgView> {
    Self::answered(
      self
        .send(Method::PUT, &["supply", "org", &unit.to_string()], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `DELETE /supply/org/{unit}`: the policy taken away, the unit inheriting again.
  pub async fn clear_supply_org(&self, unit: i64, key: &str, role: &str) -> Answer<SupplyOrgView> {
    Self::answered(
      self
        .request(Method::DELETE, &["supply", "org", &unit.to_string()])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /supply/org/{unit}/plans`.
  pub async fn supply_org_plans(&self, unit: i64, key: &str, role: &str) -> Answer<SupplyOrgPlans> {
    Self::answered(
      self
        .request(Method::GET, &["supply", "org", &unit.to_string(), "plans"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /supply/org/{unit}/plans/exposed`.
  pub async fn set_supply_org_exposed(
    &self,
    unit: i64,
    key: &str,
    role: &str,
    ask: &SupplyExposedAsk,
  ) -> Answer<SupplyOrgPlans> {
    Self::answered(
      self
        .send(Method::PUT, &["supply", "org", &unit.to_string(), "plans", "exposed"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /supply/org/{unit}/plans/applied`.
  pub async fn set_supply_org_applied(
    &self,
    unit: i64,
    key: &str,
    role: &str,
    ask: &SupplyAppliedAsk,
  ) -> Answer<SupplyOrgPlans> {
    Self::answered(
      self
        .send(Method::PUT, &["supply", "org", &unit.to_string(), "plans", "applied"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /supply/org/{unit}/credits`.
  pub async fn grant_org_credits(
    &self,
    unit: i64,
    key: &str,
    role: &str,
    ask: &SupplyGrantAsk,
  ) -> Answer<SupplyGranted> {
    Self::answered(
      self
        .send(Method::POST, &["supply", "org", &unit.to_string(), "credits"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /supply/user/{user}`.
  pub async fn supply_user(&self, user: &str, key: &str, role: &str) -> Answer<SupplyUserView> {
    Self::answered(
      self
        .request(Method::GET, &["supply", "user", user])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /supply/user/{user}`.
  pub async fn set_supply_user(
    &self,
    user: &str,
    key: &str,
    role: &str,
    ask: &SupplyPolicyAsk,
  ) -> Answer<SupplyUserView> {
    Self::answered(
      self
        .send(Method::PUT, &["supply", "user", user], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `DELETE /supply/user/{user}`.
  pub async fn clear_supply_user(&self, user: &str, key: &str, role: &str) -> Answer<SupplyUserView> {
    Self::answered(
      self
        .request(Method::DELETE, &["supply", "user", user])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /supply/platform`.
  pub async fn supply_platform(&self, key: &str, role: &str) -> Answer<SupplyPlatform> {
    Self::answered(
      self
        .request(Method::GET, &["supply", "platform"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PUT /supply/platform`.
  pub async fn set_supply_platform(
    &self,
    key: &str,
    role: &str,
    ask: &SupplyPlatformAsk,
  ) -> Answer<SupplyPlatform> {
    Self::answered(
      self
        .send(Method::PUT, &["supply", "platform"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /supply/plans`.
  pub async fn supply_plans(&self, key: &str, role: &str) -> Answer<SupplyPlans> {
    Self::answered(
      self
        .request(Method::GET, &["supply", "plans"])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /supply/plans`.
  pub async fn add_supply_plan(&self, key: &str, role: &str, ask: &SupplyPlanAsk) -> Answer<SupplyPlan> {
    Self::answered(
      self
        .send(Method::POST, &["supply", "plans"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `PATCH /supply/plans/{plan}`.
  pub async fn change_supply_plan(
    &self,
    plan: i64,
    key: &str,
    role: &str,
    ask: &SupplyPlanPatch,
  ) -> Answer<SupplyPlan> {
    Self::answered(
      self
        .send(Method::PATCH, &["supply", "plans", &plan.to_string()], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `DELETE /supply/plans/{plan}`.
  pub async fn retire_supply_plan(&self, plan: i64, key: &str, role: &str) -> Answer<SupplyPlans> {
    Self::answered(
      self
        .request(Method::DELETE, &["supply", "plans", &plan.to_string()])
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `POST /supply/credits`.
  pub async fn grant_credits(&self, key: &str, role: &str, ask: &SupplyCreditAsk) -> Answer<SupplyGranted> {
    Self::answered(
      self
        .send(Method::POST, &["supply", "credits"], ask)
        .header(OWNER_KEY, key)
        .header(OWNER_ROLE, role),
    )
    .await
  }

  /// `GET /supply/credits/ledger`, newest first, after the place `after` names.
  pub async fn supply_ledger(
    &self,
    key: &str,
    role: &str,
    after: Option<i64>,
    limit: Option<i64>,
  ) -> Answer<SupplyLedgerPage> {
    let mut request = self
      .request(Method::GET, &["supply", "credits", "ledger"])
      .header(OWNER_KEY, key)
      .header(OWNER_ROLE, role);

    if let Some(after) = after {
      request = request.query(&[("after", after)]);
    }
    if let Some(limit) = limit {
      request = request.query(&[("limit", limit)]);
    }

    Self::answered(request).await
  }

  /// `GET /supply/credits/audit`, newest first, after the place `after` names.
  pub async fn supply_audit(
    &self,
    key: &str,
    role: &str,
    after: Option<i64>,
    limit: Option<i64>,
  ) -> Answer<SupplyAuditPage> {
    let mut request = self
      .request(Method::GET, &["supply", "credits", "audit"])
      .header(OWNER_KEY, key)
      .header(OWNER_ROLE, role);

    if let Some(after) = after {
      request = request.query(&[("after", after)]);
    }
    if let Some(limit) = limit {
      request = request.query(&[("limit", limit)]);
    }

    Self::answered(request).await
  }

  /// `POST /sign-ins`: the session's cookie as `name=value`, where the sign-in made one; an account asking a second
  /// factor answers with none, and its ticket is the console's to carry on.
  pub async fn sign_in(&self, ask: &SignInAsk) -> Answer<String> {
    let answer = Self::sent(self.send(Method::POST, &["sign-ins"], ask)).await?;
    let cookie = answer
      .headers()
      .get(reqwest::header::SET_COOKIE)
      .and_then(|value| value.to_str().ok())
      .and_then(|value| value.split(';').next())
      .map(str::trim)
      .filter(|cookie| !cookie.is_empty())
      .map(str::to_owned);

    cookie
      .ok_or_else(|| ClientFailure::Unreadable("the sign-in answered with no session cookie".to_owned()))
  }

  /// `DELETE /sumida/auth/session`.
  pub async fn sign_out(&self, cookie: &str) -> Answer<()> {
    Self::sent(self.session(Method::DELETE, &["sumida", "auth", "session"], cookie))
      .await
      .map(|_| ())
  }

  /// `GET /sumida/me`.
  pub async fn me(&self, cookie: &str) -> Answer<Session> {
    Self::answered(self.session(Method::GET, &["sumida", "me"], cookie)).await
  }
}
