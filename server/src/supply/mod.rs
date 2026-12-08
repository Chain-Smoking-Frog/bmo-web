//! Supply: who pays for a run, and on whose credential it goes out (docs/accounts.md, 「Supply」). The
//! service resolves the order a person's runs take from the delegation chain, answers the agency's hook from
//! it, and settles what a run costs against the source that paid — an organisation's credit wallet as
//! sumida's hold. The agency is the one consumer of an order; the console reads and changes the same rows through
//! the routes beside this one.
//!
//! A source key is `personal`, a person's own credential, or `organisation`, their organisation's; `stop` names
//! the end of an order and is never a source. No source is the platform's: what the whole platform shares is a
//! unit at the top of the chain supplying everyone under it. This service alone decides which of them a person's
//! runs may take: the agency walks the order the hook answers and shapes it no further. The keys are this
//! service's own data: nothing here names a unit, an agent or a person.

pub mod hook;
pub mod plans;
pub mod routes;

use std::collections::BTreeMap;

use bmo_web_client::{ChainKind, ChainLevel, ChainMode, ChainPersonWriter, ChainShape};
use sea_orm::{ConnectionTrait, TransactionTrait};
use serde_json::json;
use sumida::api::authz::Authz;

use crate::chain::{self, Link, Subject};
use crate::users::user_subject;
use crate::{Refusal, one, run};

/// The membership action every supply ask is metered under: the plan's amount quota, the quota ledger and
/// the credit cost all stand on it.
pub const ACTION: &str = "supply";

/// Every source key as a person's view lists them, `stop` last.
pub const ALL: [Source; 3] = [Source::Personal, Source::Organisation, Source::Stop];

/// Who pays for a run, and on whose credential it goes out.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Source {
  /// The person's own credential, paid to the provider.
  Personal,
  /// The person's organisation's own credential, its usage counted as organisation credits: opened by the
  /// delegation chain's `supply.organisation` and placed after their own (「Organisation supply」).
  Organisation,
  /// Nothing left; always last in every order, never answered to the agency.
  Stop,
}

impl Source {
  /// The key as it stands in code, in every stored list and on the wire.
  pub fn key(self) -> &'static str {
    match self {
      Source::Personal => "personal",
      Source::Organisation => "organisation",
      Source::Stop => "stop",
    }
  }

  pub fn parse(key: &str) -> Option<Self> {
    match key {
      "personal" => Some(Source::Personal),
      "organisation" => Some(Source::Organisation),
      "stop" => Some(Source::Stop),
      _ => None,
    }
  }

  /// Whether the source is one a run goes out on; `stop` is nothing left.
  pub fn payable(self) -> bool {
    !matches!(self, Source::Stop)
  }
}

/// Which layer closed a source: the organisation forbade it, or an administrator withheld it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Closed {
  BlockedByOrganisation,
  BlockedByAdministrator,
}

impl Closed {
  pub fn code(self) -> &'static str {
    match self {
      Closed::BlockedByOrganisation => "blocked-by-organisation",
      Closed::BlockedByAdministrator => "blocked-by-administrator",
    }
  }
}

/// One source's standing in a resolution: whether the reader may use it, and which layer closed it where
/// they may not.
#[derive(Debug, Clone, Copy)]
pub struct Standing {
  pub allowed: bool,
  pub closed_by: Option<Closed>,
}

/// The platform's money settings: the conversion of a US-dollar cost into credits, the size of one
/// reservation, and whether an exhausted source refuses a run.
pub struct PlatformSettings {
  pub credits_per_dollar: i64,
  pub reservation_credits: i64,
  pub enforce: bool,
}

impl PlatformSettings {
  /// What a US-dollar cost is in credits.
  pub fn credits(&self, usd: f64) -> i64 {
    (usd * self.credits_per_dollar as f64).round().max(0.0) as i64
  }

  /// What a count of credits is in US dollars.
  pub fn dollars(&self, credits: i64) -> f64 {
    credits as f64 / self.credits_per_dollar as f64
  }
}

/// The resolved order of one person, and the standing of every source (docs/accounts.md, 「Supply」).
pub struct Resolution {
  /// The order as resolved, `stop` last.
  pub order: Vec<Source>,
  pub standing: BTreeMap<&'static str, Standing>,
  /// The person the order was resolved for.
  pub user: i64,
}

/// How `stop` stands in every resolution: always there, last, and no setting moves it.
const STOP: Standing = Standing {
  allowed: true,
  closed_by: None,
};

impl Resolution {
  /// The standing of one source: every payable source's as the layers left it, and `stop`'s, which nothing
  /// changes. A written key is read here safely, whatever it names.
  pub fn of(&self, source: Source) -> Standing {
    self.standing.get(source.key()).copied().unwrap_or(STOP)
  }

  /// The order as the hook answers it: the payable sources in their order, `stop` left out.
  pub fn answer(&self) -> Vec<Source> {
    self.order.iter().copied().filter(|source| source.payable()).collect()
  }
}

/// The kind a person's credit allowance stands as: the organisation credits they may spend in a calendar month,
/// `unlimited` where nothing narrows it, set for a person, a group or a unit by rules at any link.
pub fn allowance_kind() -> ChainKind {
  ChainKind {
    key: "supply.credit-allowance".to_owned(),
    declared_by: crate::UNIT.to_owned(),
    description: "The organisation credits one person may spend in a calendar month.".to_owned(),
    shape: ChainShape::Amount,
    choices: vec![],
    mode: ChainMode::Narrowing,
    default: Some(json!(crate::chain::UNLIMITED)),
    rules: true,
    levels: vec![ChainLevel::Platform, ChainLevel::Unit, ChainLevel::Person],
    unit_permission: CREDIT.to_owned(),
    person_writer: ChainPersonWriter::Heads,
    person_raises: false,
    titles: Default::default(),
  }
}

/// The kind whether organisation supply stands open is kept as (「Organisation supply」): a flag narrowing down the
/// chain, off until the platform's own link opens it for a person — by its value, or a rule naming them, their
/// group or a unit on their path — and closed by any link below.
pub fn organisation_kind() -> ChainKind {
  ChainKind {
    key: ORGANISATION_KIND.to_owned(),
    declared_by: crate::UNIT.to_owned(),
    description: "Whether a person here may run on their organisation's own supply, the keys and Claude accounts a \
                  unit registers. Off until the platform turns it on for a company, by a rule naming it at the \
                  platform's link; a link below only turns it off."
      .to_owned(),
    shape: ChainShape::Flag,
    choices: vec![],
    mode: ChainMode::Narrowing,
    default: Some(json!(false)),
    rules: true,
    levels: vec![ChainLevel::Platform, ChainLevel::Unit],
    unit_permission: crate::units::HEADS.to_owned(),
    person_writer: ChainPersonWriter::Heads,
    person_raises: false,
    titles: Default::default(),
  }
}

/// The key of the kind organisation supply is opened by.
pub const ORGANISATION_KIND: &str = "supply.organisation";

/// The kinds supply kept on the delegation chain while a person's runs could go out on the platform's own sources:
/// the policy of each layer and a person's own setting, which no source is left for (「The sources」).
const RETIRED_KINDS: [&str; 2] = ["supply.policy", "supply.own"];

/// Every retired kind taken away, with its links and its rules — one the baseline seeded with no kind declared among
/// them — so the chain reads and shows none of it; a second run takes nothing.
pub async fn retire_kinds<C: ConnectionTrait + TransactionTrait>(db: &C) -> Result<(), Refusal> {
  let txn = db.begin().await?;

  for key in RETIRED_KINDS {
    for table in ["chain_rules", "chain_links"] {
      run(&txn, &format!(r#"DELETE FROM "{table}" WHERE "kind" = $1"#), vec![key.into()]).await?;
    }
    run(&txn, r#"DELETE FROM "chain_kinds" WHERE "key" = $1"#, vec![key.into()]).await?;
  }
  txn.commit().await?;

  Ok(())
}

/// The key of the personal-account rule (「The personal-account rule」).
pub const ACCOUNTS_KIND: &str = "supply.accounts";

/// The personal-account rule's choice of the person's own accounts and keys.
pub const OWN_ACCOUNTS: &str = "personal";

/// The personal-account rule's choice of every account and key supplied to the person: their organisation's and the
/// platform's.
pub const SHARED_ACCOUNTS: &str = "shared";

/// The kind the personal-account rule stands as (「The personal-account rule」): the accounts a person's runs may go
/// out on, their own (`personal`), those supplied to them (`shared`), or both, narrowing down the chain from the
/// platform through every unit, with rules, and a lock keeping the links below from narrowing it further.
pub fn accounts_kind() -> ChainKind {
  ChainKind {
    key: ACCOUNTS_KIND.to_owned(),
    declared_by: crate::UNIT.to_owned(),
    description:
      "Which accounts a person here may run on: their own, those their organisation and the platform \
                  supply, or both. Each link narrows what the links above allow."
        .to_owned(),
    shape: ChainShape::Keys,
    choices: vec![OWN_ACCOUNTS.to_owned(), SHARED_ACCOUNTS.to_owned()],
    mode: ChainMode::Narrowing,
    default: Some(json!([OWN_ACCOUNTS, SHARED_ACCOUNTS])),
    rules: true,
    levels: vec![ChainLevel::Platform, ChainLevel::Unit],
    unit_permission: CREDIT.to_owned(),
    person_writer: ChainPersonWriter::Heads,
    person_raises: false,
    titles: Default::default(),
  }
}

/// What the personal-account rule closes for a person: their own accounts, and every supplied one, each with the
/// layer that closed it — the platform's link the administrator, a unit's the organisation.
pub async fn accounts_closed<C: ConnectionTrait>(
  db: &C,
  user: i64,
) -> Result<(Option<Closed>, Option<Closed>), Refusal> {
  let (_, resolved) = chain::resolve(db, &accounts_kind(), Subject::Person(user as i32)).await?;
  let closer = |choice: &str| {
    resolved
      .layers
      .iter()
      .find(|layer| {
        !layer
          .value
          .as_array()
          .is_some_and(|keys| keys.iter().any(|key| key.as_str() == Some(choice)))
      })
      .map(|layer| match layer.link {
        Link::Platform => Closed::BlockedByAdministrator,
        _ => Closed::BlockedByOrganisation,
      })
  };

  Ok((closer(OWN_ACCOUNTS), closer(SHARED_ACCOUNTS)))
}

/// The sumida organisation permission a unit's supply is kept under: its credit manager's and its heads'.
const CREDIT: &str = "manage_credit";

/// The platform's money settings, as they stand.
pub async fn platform_settings(db: &impl ConnectionTrait) -> Result<PlatformSettings, Refusal> {
  let row = one(
    db,
    r#"SELECT "credits_per_dollar", "reservation_credits", "enforce"
       FROM "supply_settings" WHERE "id" = 1"#,
    vec![],
  )
  .await?
  .expect("the migration seeds the platform settings");

  Ok(PlatformSettings {
    credits_per_dollar: row.try_get("", "credits_per_dollar")?,
    reservation_credits: row.try_get("", "reservation_credits")?,
    enforce: row.try_get("", "enforce")?,
  })
}

/// A person's credit allowance as the chain resolves it, and whether the person's own link set the smallest; none
/// where it is unlimited.
pub async fn credit_allowance<C: ConnectionTrait>(
  db: &C,
  user: i64,
) -> Result<Option<(i64, bool)>, Refusal> {
  let (_, resolved) = chain::resolve(db, &allowance_kind(), Subject::Person(user as i32)).await?;
  let Some(allowance) = resolved.value.as_ref().and_then(serde_json::Value::as_i64) else {
    return Ok(None);
  };
  let by_person = resolved
    .layers
    .iter()
    .any(|layer| layer.link == Link::Person(user as i32) && layer.value.as_i64() == Some(allowance));

  Ok(Some((allowance, by_person)))
}

/// Whether organisation supply stands open for a person: the platform's own word opens it for them and no link
/// below closes it.
pub async fn organisation_open<C: ConnectionTrait>(db: &C, user: i64) -> Result<(bool, bool), Refusal> {
  let (_, resolved) = chain::resolve(db, &organisation_kind(), Subject::Person(user as i32)).await?;
  let offered = resolved
    .layers
    .iter()
    .any(|layer| layer.link == Link::Platform && layer.value == json!(true));

  Ok((offered, offered && resolved.value == Some(json!(true))))
}

/// A credit wallet as it stands: balance, what live holds keep, and what is owed.
pub async fn wallet<C: ConnectionTrait>(
  db: &C,
  owner_kind: &str,
  owner_id: i64,
) -> Result<Option<Wallet>, Refusal> {
  let row = one(
    db,
    r#"SELECT w."id", w."balance", w."debt",
              COALESCE((SELECT SUM(r."amount")::bigint FROM "credit_reservations" r
                         WHERE r."wallet_id" = w."id" AND r."status" = 'held'
                           AND (r."expires_at" IS NULL OR r."expires_at" > now())), 0) AS "held"
         FROM "credit_wallets" w WHERE w."owner_kind" = $1 AND w."owner_id" = $2"#,
    vec![owner_kind.into(), (owner_id as i32).into()],
  )
  .await?;

  Ok(match row {
    Some(row) => Some(Wallet {
      id: row.try_get("", "id")?,
      balance: row.try_get("", "balance")?,
      reserved: row.try_get("", "held")?,
      debt: row.try_get("", "debt")?,
    }),
    None => None,
  })
}

/// A credit wallet as it stands.
#[derive(Debug, Clone, Copy)]
pub struct Wallet {
  pub id: i32,
  pub balance: i64,
  pub reserved: i64,
  pub debt: i64,
}

impl Wallet {
  /// What the wallet can spend now.
  pub fn spendable(&self) -> i64 {
    (self.balance - self.reserved - self.debt).max(0)
  }

  /// When the first live hold ends and part of the balance frees again, if a hold stands.
  pub async fn reopens_at<C: ConnectionTrait>(&self, db: &C) -> Result<Option<i64>, Refusal> {
    Ok(
      one(
        db,
        r#"SELECT EXTRACT(EPOCH FROM MIN("expires_at")) * 1000 AS "reopens"
           FROM "credit_reservations"
           WHERE "wallet_id" = $1 AND "status" = 'held' AND "expires_at" > now()"#,
        vec![self.id.into()],
      )
      .await?
      .and_then(|row| row.try_get::<Option<f64>>("", "reopens").ok().flatten())
      .map(|reopens| reopens as i64),
    )
  }
}

/// The calendar month a moment falls in, as `supply_costs` keeps it.
pub fn period(at: i64) -> String {
  let (days, _) = (at.div_euclid(86_400_000), at.rem_euclid(86_400_000));
  let (year, month, _) = civil_from_days(days);

  format!("{year:04}-{month:02}")
}

/// The civil date of a count of days since the epoch (Howard Hinnant's `civil_from_days`).
fn civil_from_days(days: i64) -> (i64, u32, u32) {
  let z = days + 719_468;
  let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
  let doe = z - era * 146_097;
  let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
  let y = yoe + era * 400;
  let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
  let mp = (5 * doy + 2) / 153;
  let d = doy - (153 * mp + 2) / 5 + 1;
  let m = if mp < 10 { mp + 3 } else { mp - 9 };

  (if m <= 2 { y + 1 } else { y }, m as u32, d as u32)
}

/// What one person has spent per source this calendar month: credits and US-dollar cost in millionths.
pub async fn usage<C: ConnectionTrait>(db: &C, user: i64) -> Result<Vec<(Source, i64, i64)>, Refusal> {
  let rows = crate::all(
    db,
    r#"SELECT "source", SUM("credits")::bigint AS "credits", SUM("cost_micros")::bigint AS "micros"
       FROM "supply_costs" WHERE "user_id" = $1 AND "period" = $2
       GROUP BY "source" ORDER BY "source""#,
    vec![user.into(), period(crate::now_ms()).into()],
  )
  .await?;
  let mut out = Vec::new();

  // A cost settled on a source this service no longer holds is history alone, counted in no source's usage.
  for row in &rows {
    let Some(source) =
      Source::parse(&row.try_get::<String>("", "source")?).filter(|source| source.payable())
    else {
      continue;
    };

    out.push((source, row.try_get("", "credits")?, row.try_get("", "micros")?));
  }

  Ok(out)
}

/// What one source has cost a person this calendar month, in credits.
pub async fn spent<C: ConnectionTrait>(db: &C, user: i64, source: Source) -> Result<i64, Refusal> {
  Ok(
    one(
      db,
      r#"SELECT COALESCE(SUM("credits")::bigint, 0) AS "spent" FROM "supply_costs"
         WHERE "user_id" = $1 AND "source" = $2 AND "period" = $3"#,
      vec![user.into(), source.key().into(), period(crate::now_ms()).into()],
    )
    .await?
    .map(|row| row.try_get::<i64>("", "spent"))
    .transpose()?
    .unwrap_or(0),
  )
}

/// A person's own organisation, as sumida keeps it on the user row.
pub async fn home_unit<C: ConnectionTrait>(db: &C, user: i64) -> Result<i64, Refusal> {
  Ok(
    one(
      db,
      r#"SELECT "organization_id" AS "unit" FROM "users" WHERE "id" = $1"#,
      vec![(user as i32).into()],
    )
    .await?
    .ok_or_else(|| Refusal::absent(format!("no user {user}")))?
    .try_get::<i32>("", "unit")? as i64,
  )
}

/// The resolved order of one person, and the standing of each source (docs/accounts.md, 「Supply」): their own
/// supply first unless the personal-account rule closes it, then their organisation's where the chain opens it,
/// the rule does not close the accounts supplied to them and their credit allowance is not spent.
pub async fn resolve<C: ConnectionTrait>(db: &C, user: i64) -> Result<Resolution, Refusal> {
  let (own_closed, shared_closed) = accounts_closed(db, user).await?;
  let mut standing = BTreeMap::new();
  let mut order = Vec::new();

  standing.insert(
    Source::Personal.key(),
    Standing {
      allowed: own_closed.is_none(),
      closed_by: own_closed,
    },
  );
  if own_closed.is_none() {
    order.push(Source::Personal);
  }

  // Organisation supply: open where the platform opens it for the person and no unit below closes it. The
  // personal-account rule closing every supplied account closes it too.
  let (offered, open) = organisation_open(db, user).await?;
  let open = open && shared_closed.is_none();

  standing.insert(
    Source::Organisation.key(),
    Standing {
      allowed: open,
      closed_by: match (offered, open, shared_closed) {
        (_, true, _) => None,
        (true, false, Some(by)) => Some(by),
        (true, false, None) => Some(Closed::BlockedByOrganisation),
        (false, _, _) => Some(Closed::BlockedByAdministrator),
      },
    },
  );
  if open {
    order.push(Source::Organisation);
  }

  // The person's credit allowance on the chain closes organisation supply, whose cost counts as organisation
  // credits, once the month's spend reaches it.
  if let Some((allowance, by_person)) = credit_allowance(db, user).await?
    && spent(db, user, Source::Organisation).await? >= allowance
  {
    let by = if by_person { Closed::BlockedByAdministrator } else { Closed::BlockedByOrganisation };

    close(&mut order, &mut standing, Source::Organisation, by);
  }

  Ok(Resolution {
    order: order_with_stop(&order),
    standing,
    user,
  })
}

// A source closed: out of the order and of the allowed list, with the layer named — once, so a later layer
// closing it too never overnames the first.
fn close(
  order: &mut Vec<Source>,
  standing: &mut BTreeMap<&'static str, Standing>,
  source: Source,
  by: Closed,
) {
  order.retain(|held| *held != source);

  let state = standing.get_mut(source.key()).expect("every payable source is read");

  if state.allowed {
    *state = Standing {
      allowed: false,
      closed_by: Some(by),
    };
  }
}

/// Every order stands with `stop` last.
pub fn order_with_stop(order: &[Source]) -> Vec<Source> {
  let mut out: Vec<Source> = order.iter().copied().filter(|source| source.payable()).collect();

  out.push(Source::Stop);
  out
}

/// The platform's money settings changed, whole or in part, by a platform administrator.
pub async fn set_platform(
  db: &(impl ConnectionTrait + TransactionTrait),
  actor: i64,
  ask: &bmo_web_client::SupplyPlatformAsk,
) -> Result<(), Refusal> {
  if ask.credits_per_dollar.is_some_and(|rate| rate <= 0)
    || ask.reservation_credits.is_some_and(|size| size <= 0)
  {
    return Err(Refusal::bad("the conversion rate and the reservation size are numbers of one or more"));
  }
  if ask.credits_per_dollar.is_none() && ask.reservation_credits.is_none() && ask.enforce.is_none() {
    return Ok(());
  }

  let txn = db.begin().await?;

  run(
    &txn,
    r#"UPDATE "supply_settings"
           SET "credits_per_dollar" = COALESCE($1, "credits_per_dollar"),
               "reservation_credits" = COALESCE($2, "reservation_credits"),
               "enforce" = COALESCE($3, "enforce"),
               "updated_at" = $4, "updated_by" = $5
         WHERE "id" = 1"#,
    vec![
      ask.credits_per_dollar.into(),
      ask.reservation_credits.into(),
      ask.enforce.into(),
      crate::now_ms().into(),
      actor.into(),
    ],
  )
  .await?;
  audit(
    &txn,
    actor,
    "settings",
    "platform",
    &format!(
      "creditsPerDollar {}, reservationCredits {}, enforce {}",
      ask.credits_per_dollar.map_or("kept".to_owned(), |rate| rate.to_string()),
      ask.reservation_credits.map_or("kept".to_owned(), |size| size.to_string()),
      ask.enforce.map_or("kept".to_owned(), |enforce| enforce.to_string()),
    ),
  )
  .await?;
  txn.commit().await?;

  Ok(())
}

/// The membership services read the acting person from a session; the console named them in `Owner-Key`,
/// and the session is stood from the user row and their standing here, never from a cookie.
pub(crate) async fn session(
  service: &crate::Service,
  user: i32,
) -> Result<sumida::infra::session::UserSession, Refusal> {
  use sumida::infra::session::{UserEnvironment, UserProfile, UserSession, UserState};

  let row = one(
    &service.db,
    r#"SELECT "username", COALESCE("full_name", '') AS "full_name", "organization_id", "role_id",
              o."name" AS "org_name", r."name" AS "role_name"
         FROM "users" u
         JOIN "organizations" o ON o."id" = u."organization_id"
         JOIN "roles" r ON r."id" = u."role_id"
        WHERE u."id" = $1"#,
    vec![user.into()],
  )
  .await?
  .ok_or_else(|| Refusal::forbidden("the call names no user of this deployment"))?;
  let administrator = Authz::is_superuser(&user_subject(&service.db, user).await?, &service.db).await?;

  Ok(UserSession {
    inner: tower_sessions::Session::new(
      None,
      std::sync::Arc::new(tower_sessions::MemoryStore::default()),
      None,
    ),
    profile: UserProfile {
      id: user,
      username: row.try_get("", "username")?,
      full_name: row.try_get("", "full_name")?,
      organization: sumida::infra::session::UserOrganization {
        id: row.try_get("", "organization_id")?,
        name: row.try_get("", "org_name")?,
      },
      role: sumida::infra::session::UserRole {
        id: row.try_get("", "role_id")?,
        name: row.try_get("", "role_name")?,
      },
      is_admin: administrator,
      is_authorized: true,
      api_key: None,
      first_seen_at: chrono::Utc::now(),
      last_seen_at: chrono::Utc::now(),
      expiry: None,
    },
    env: UserEnvironment::default(),
    state: UserState::default(),
  })
}

/// One audited supply act: who did it, of what kind, to what subject, and the words beside it.
pub async fn audit<C: ConnectionTrait>(
  db: &C,
  by: i64,
  kind: &str,
  subject: &str,
  detail: &str,
) -> Result<(), Refusal> {
  run(
    db,
    r#"INSERT INTO "supply_audit" ("at", "by", "kind", "subject", "detail") VALUES ($1, $2, $3, $4, $5)"#,
    vec![crate::now_ms().into(), by.into(), kind.into(), subject.into(), detail.into()],
  )
  .await?;

  Ok(())
}

/// Whether a user may change and read what an organisation's `credit_manager` or `manager` may, by sumida's
/// `manage_credit` — a head of a unit above reaches down as `manage` does, and a platform administrator is
/// checked by the caller as one.
pub async fn holds_credit<C: ConnectionTrait>(db: &C, user: i64, unit: i64) -> Result<bool, Refusal> {
  Ok(
    Authz::check("organization", unit as i32, "manage_credit", &user_subject(db, user as i32).await?, db)
      .await
      .is_ok_and(|held| held),
  )
}

/// Whether a user may read and change an organisation's plan, by sumida's `manage_subscription`.
pub async fn holds_subscription<C: ConnectionTrait>(db: &C, user: i64, unit: i64) -> Result<bool, Refusal> {
  Ok(
    Authz::check(
      "organization",
      unit as i32,
      "manage_subscription",
      &user_subject(db, user as i32).await?,
      db,
    )
    .await
    .is_ok_and(|held| held),
  )
}

/// A settled cost written: the run, who paid, which source, what it cost in credits and in US dollars, and
/// the month it falls in.
pub(crate) async fn record_cost<C: ConnectionTrait>(
  db: &C,
  run_id: &str,
  user: i64,
  org: i64,
  source: Source,
  credits: i64,
  cost_micros: i64,
) -> Result<(), Refusal> {
  let now = crate::now_ms();

  run(
    db,
    r#"INSERT INTO "supply_costs"
         ("run", "user_id", "org_id", "source", "credits", "cost_micros", "settled_at", "period")
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)"#,
    vec![
      run_id.into(),
      user.into(),
      org.into(),
      source.key().into(),
      credits.into(),
      cost_micros.into(),
      now.into(),
      period(now).into(),
    ],
  )
  .await?;

  Ok(())
}
