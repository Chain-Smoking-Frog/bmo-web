//! The console's supply routes (docs/boundary.md, 「Supply」): the reader's own view, a unit's credits, a person's
//! view for an administrator, the platform's money settings, grants and the two ledgers.
//! Every route carries the server's bearer token like the rest of the service's own, names its caller in
//! `Owner-Key`, and is refused by the permission of docs/accounts.md 「Supply」: only sumida's existing
//! organisation relations stand behind it.

use axum::Json;
use axum::Router;
use axum::extract::{Path, Query, State};
use axum::http::HeaderMap;
use axum::routing::{get, post};
use bmo_web_client::{
  SupplyAuditPage, SupplyCreditAsk, SupplyGrantAsk, SupplyGranted, SupplyLedgerEntry, SupplyLedgerPage,
  SupplyMemberUsageRow, SupplyOrgView, SupplyPlatform, SupplyUnitReach, SupplyUnits, SupplyUsageRow,
  SupplyUserView, SupplyView, SupplyWallet,
};
use sea_orm::ConnectionTrait;
use sumida::api::service::membership::credit::{CreditService, dto::GrantCredit};

use super::{
  Resolution, Source, audit, holds_credit, home_unit, platform_settings, resolve, session, set_platform,
  wallet,
};
use crate::readers::{Reader, reader};
use crate::routes::{Answer, Body, user_in};
use crate::{Refusal, Service, ids};

/// The supply routes, mounted with the service's own.
pub fn routes() -> Router<Service> {
  Router::new()
    .route("/supply/hook", post(super::hook::ask))
    .route("/supply/me", get(me_read))
    .route("/supply/org/{unit}", get(org_read))
    .route("/supply/org/{unit}/credits", post(org_credits))
    .route("/supply/units", get(units_read))
    .route("/supply/user/{user}", get(user_read))
    .route("/supply/platform", get(platform_read).put(platform_write))
    .route("/supply/credits", post(credits_grant))
    .route("/supply/credits/ledger", get(ledger_read))
    .route("/supply/credits/audit", get(audit_read))
}

// ---- the caller ----

/// The signed-in user a supply call is made for.
async fn caller(service: &Service, headers: &HeaderMap) -> Result<Reader, Refusal> {
  reader(&service.db, headers).await
}

/// The caller the route refuses unless they are a platform administrator: everything platform-wide is
/// theirs (docs/accounts.md, 「Supply」).
async fn administrator(service: &Service, headers: &HeaderMap) -> Result<Reader, Refusal> {
  let who = caller(service, headers).await?;

  if !who.administrator {
    return Err(Refusal::forbidden("the platform's supply is an administrator's"));
  }

  Ok(who)
}

// ---- the reader's own supply ----

/// `GET /supply/me`: the reader's own view (docs/boundary.md, 「Supply」).
async fn me_read(State(service): State<Service>, headers: HeaderMap) -> Answer<SupplyView> {
  let who = caller(&service, &headers).await?;
  let resolved = resolve(&service.db, i64::from(who.user)).await?;

  Ok(Json(view(&service, &resolved).await?))
}

// The answer both of the reader's routes give.
async fn view(service: &Service, resolved: &Resolution) -> Result<SupplyView, Refusal> {
  let user = user_of(resolved);
  let usage = super::usage(&service.db, user).await?;

  Ok(SupplyView {
    order: keys(&resolved.order),
    sources: sources(resolved),
    usage: usage
      .iter()
      .map(|(source, credits, micros)| SupplyUsageRow {
        source: source.key().to_owned(),
        credits: *credits,
        cost_micros: *micros,
      })
      .collect(),
  })
}

// The user a resolution names.
fn user_of(resolved: &Resolution) -> i64 {
  resolved.user
}

fn keys(order: &[Source]) -> Vec<String> {
  order.iter().map(|source| source.key().to_owned()).collect()
}

// Every source's standing, `stop` last.
fn sources(resolved: &Resolution) -> Vec<bmo_web_client::SupplySourceState> {
  super::ALL
    .into_iter()
    .map(|source| {
      let state = resolved.of(source);

      bmo_web_client::SupplySourceState {
        source: source.key().to_owned(),
        allowed: state.allowed,
        reason: state.closed_by.map(|closed| closed.code().to_owned()),
      }
    })
    .collect()
}

// ---- an organisation's supply ----

/// Whether the reader holds the policy and credits of the company or of any unit under it, so a unit's credit
/// manager or head below the company finds the company's tree and their unit's supply in it.
async fn holds_credit_within<C: ConnectionTrait>(db: &C, user: i64, company: i64) -> Result<bool, Refusal> {
  let units = crate::all(
    db,
    r#"SELECT "descendant_id"::bigint AS "unit" FROM "org_closure" WHERE "ancestor_id" = $1 ORDER BY "depth""#,
    vec![(company as i32).into()],
  )
  .await?;

  for row in &units {
    if holds_credit(db, user, row.try_get::<i64>("", "unit")?).await? {
      return Ok(true);
    }
  }

  Ok(false)
}

/// `GET /supply/units`: the companies whose credits the reader holds, by sumida's own relations on the company; every
/// company for a platform administrator.
async fn units_read(State(service): State<Service>, headers: HeaderMap) -> Answer<SupplyUnits> {
  let who = caller(&service, &headers).await?;
  let user = i64::from(who.user);
  let rows = crate::all(
    &service.db,
    r#"SELECT "id", "name" FROM "organizations" WHERE "parent_id" IS NULL ORDER BY "id""#,
    vec![],
  )
  .await?;
  let mut units = Vec::new();

  for row in &rows {
    let id = i64::from(row.try_get::<i32>("", "id")?);
    let credits = who.administrator || holds_credit_within(&service.db, user, id).await?;

    if credits {
      units.push(SupplyUnitReach {
        id,
        name: row.try_get("", "name")?,
        credits,
      });
    }
  }

  Ok(Json(SupplyUnits { units }))
}

/// `GET /supply/org/{unit}`: the unit's wallet and this month's usage per member, its credit manager's.
async fn org_read(
  State(service): State<Service>,
  headers: HeaderMap,
  Path(unit): Path<String>,
) -> Answer<SupplyOrgView> {
  let unit = unit_of(&unit)?;
  let who = caller(&service, &headers).await?;
  let credits = who.administrator || holds_credit(&service.db, i64::from(who.user), unit).await?;

  if !credits {
    return Err(Refusal::forbidden("the unit's supply is its credit manager's"));
  }

  let wallet = match wallet(&service.db, "organization", unit).await? {
    Some(wallet) => SupplyWallet {
      balance: wallet.balance,
      reserved: wallet.reserved,
      debt: wallet.debt,
    },
    None => SupplyWallet {
      balance: 0,
      reserved: 0,
      debt: 0,
    },
  };

  Ok(Json(SupplyOrgView {
    unit,
    wallet: Some(wallet),
    usage: member_usage(&service.db, unit).await?,
  }))
}

/// `POST /supply/org/{unit}/credits`: credits into the unit's wallet.
async fn org_credits(
  State(service): State<Service>,
  headers: HeaderMap,
  Path(unit): Path<String>,
  Body(ask): Body<SupplyGrantAsk>,
) -> Answer<SupplyGranted> {
  let unit = unit_of(&unit)?;
  let who = may_manage(&service, &headers, unit).await?;

  grant(
    &service,
    &who,
    sumida::entity::membership::OwnerKind::Organization,
    unit,
    &ask.amount,
    ask.words.as_deref(),
  )
  .await
}

// The caller, refused where neither the unit's credit manager nor its head (nor a platform administrator)
// stands behind the call.
async fn may_manage(service: &Service, headers: &HeaderMap, unit: i64) -> Result<Reader, Refusal> {
  let who = caller(service, headers).await?;

  if !who.administrator && !holds_credit(&service.db, i64::from(who.user), unit).await? {
    return Err(Refusal::forbidden(
      "the unit's supply policy and credits are its credit manager's or its head's",
    ));
  }

  Ok(who)
}

// This month's cost of every member of the unit, by source: what stands settled under the unit's wallet.
async fn member_usage<C: ConnectionTrait>(db: &C, unit: i64) -> Result<Vec<SupplyMemberUsageRow>, Refusal> {
  let rows = crate::all(
    db,
    r#"SELECT "user_id", "source", SUM("credits")::bigint AS "credits"
       FROM "supply_costs"
       WHERE "org_id" = $1 AND "period" = $2
       GROUP BY "user_id", "source"
       ORDER BY "user_id", "source""#,
    vec![unit.into(), super::period(crate::now_ms()).into()],
  )
  .await?;
  let mut out = Vec::new();

  // `supply_costs` keeps the user as a bigint; the id it holds is sumida's, which is an int4.
  for row in &rows {
    out.push(SupplyMemberUsageRow {
      user: ids::shown(row.try_get::<i64>("", "user_id")? as i32),
      source: row.try_get("", "source")?,
      credits: row.try_get("", "credits")?,
    });
  }

  Ok(out)
}

// ---- a person's policy, an administrator's read ----

/// `GET /supply/user/{user}`: the roads the person's personal supply serves, and their resolved order.
async fn user_read(
  State(service): State<Service>,
  headers: HeaderMap,
  Path(user): Path<String>,
) -> Answer<SupplyUserView> {
  let user = i64::from(user_in(&user)?);
  let who = caller(&service, &headers).await?;
  let unit = home_unit(&service.db, user).await?;

  if !who.administrator && !holds_credit(&service.db, i64::from(who.user), unit).await? {
    return Err(Refusal::forbidden(
      "a person's supply is the credit manager's of the unit they stand in",
    ));
  }

  let resolved = resolve(&service.db, user).await?;

  Ok(Json(bmo_web_client::SupplyUserView {
    user: ids::shown(user as i32),
    order: keys(&resolved.order),
    providers: service.agency.supply_roads(&user.to_string()).await?,
  }))
}

// ---- the platform ----

/// `GET /supply/platform`.
async fn platform_read(State(service): State<Service>, headers: HeaderMap) -> Answer<SupplyPlatform> {
  administrator(&service, &headers).await?;

  Ok(Json(platform_view(&service.db).await?))
}

async fn platform_view<C: ConnectionTrait>(db: &C) -> Result<SupplyPlatform, Refusal> {
  let settings = platform_settings(db).await?;

  Ok(SupplyPlatform {
    credits_per_dollar: settings.credits_per_dollar,
    reservation_credits: settings.reservation_credits,
    enforce: settings.enforce,
  })
}

/// `PUT /supply/platform`: any of the platform's money settings changed.
async fn platform_write(
  State(service): State<Service>,
  headers: HeaderMap,
  Body(ask): Body<bmo_web_client::SupplyPlatformAsk>,
) -> Answer<SupplyPlatform> {
  let who = administrator(&service, &headers).await?;

  set_platform(&service.db, i64::from(who.user), &ask).await?;
  Ok(Json(platform_view(&service.db).await?))
}

fn unit_of(unit: &str) -> Result<i64, Refusal> {
  unit.parse::<i64>().map_err(|_| Refusal::bad(format!("`{unit}` is no unit's id")))
}

// ---- grants, the ledger and the audit ----

/// `POST /supply/credits`: credits into anyone's wallet, the platform administrator's act.
async fn credits_grant(
  State(service): State<Service>,
  headers: HeaderMap,
  Body(ask): Body<SupplyCreditAsk>,
) -> Answer<SupplyGranted> {
  let who = administrator(&service, &headers).await?;
  let kind = match ask.owner_kind.as_str() {
    "user" => sumida::entity::membership::OwnerKind::Personal,
    "organisation" | "organization" => sumida::entity::membership::OwnerKind::Organization,
    other => return Err(Refusal::bad(format!("`{other}` is no owner kind"))),
  };

  grant(&service, &who, kind, ask.owner_id, &ask.amount, ask.words.as_deref()).await
}

// A grant, judged twice over: by the standing the route names, and by sumida's own gate — a personal wallet
// is an administrator's alone, and an organisation's its credit manager's or its head's.
async fn grant(
  service: &Service,
  who: &Reader,
  kind: sumida::entity::membership::OwnerKind,
  owner: i64,
  amount: &i64,
  words: Option<&str>,
) -> Answer<SupplyGranted> {
  if *amount <= 0 {
    return Err(Refusal::bad("a grant is a number of one or more"));
  }

  let session = session(service, who.user).await?;
  let result = CreditService::new(service.clone(), session)
    .grant(GrantCredit {
      owner_kind: kind.clone(),
      owner_id: Some(owner as i32),
      amount: *amount,
      plan_code: None,
      expiry_at: None,
      reference_code: words.map(str::to_owned),
      idempotency_key: None,
    })
    .await?;

  audit(
    &service.db,
    i64::from(who.user),
    "grant",
    &format!("{} {owner}", super::hook::kind_text(&kind)),
    &format!("{amount} granted, balance {}", result.balance),
  )
  .await?;

  Ok(Json(SupplyGranted {
    balance: result.balance,
    debt: result.debt,
  }))
}

/// `GET /supply/credits/ledger`: the wallet ledger of this service's database, newest first, paged.
async fn ledger_read(
  State(service): State<Service>,
  headers: HeaderMap,
  Query(page): Query<Page>,
) -> Answer<SupplyLedgerPage> {
  administrator(&service, &headers).await?;
  let after = page.after.unwrap_or(i64::MAX);
  let limit = bound(page.limit);

  let rows = crate::all(
    &service.db,
    r#"SELECT t."id", t."created_at", w."owner_kind", w."owner_id", t."kind", t."amount", t."debt_change",
              t."balance_after", t."reference_code"
         FROM "credit_transactions" t
         JOIN "credit_wallets" w ON w."id" = t."wallet_id"
        WHERE t."id" < $1
        ORDER BY t."id" DESC
        LIMIT $2"#,
    vec![after.into(), limit.into()],
  )
  .await?;
  let mut entries = Vec::new();
  let mut next = None;

  for row in &rows {
    entries.push(SupplyLedgerEntry {
      id: row.try_get("", "id")?,
      at: epoch_ms(row, "created_at")?,
      owner_kind: row.try_get::<String>("", "owner_kind")?,
      owner_id: row.try_get::<i32>("", "owner_id")? as i64,
      kind: row.try_get("", "kind")?,
      amount: row.try_get("", "amount")?,
      debt_change: row.try_get("", "debt_change")?,
      balance_after: row.try_get("", "balance_after")?,
      words: row.try_get::<Option<String>>("", "reference_code")?,
    });
    next = Some(entries.last().expect("one entry just went in").id.to_string());
  }

  let next = (entries.len() as i64 == limit).then_some(next).flatten();

  Ok(Json(SupplyLedgerPage { entries, next }))
}

/// `GET /supply/credits/audit`: the supply audit, newest first, paged.
async fn audit_read(
  State(service): State<Service>,
  headers: HeaderMap,
  Query(page): Query<Page>,
) -> Answer<SupplyAuditPage> {
  administrator(&service, &headers).await?;
  let after = page.after.unwrap_or(i64::MAX);
  let limit = bound(page.limit);

  let rows = crate::all(
    &service.db,
    r#"SELECT a."id", a."at", a."by", a."kind", a."subject", a."detail",
              COALESCE(NULLIF(u."full_name", ''), u."username") AS "by_name"
         FROM "supply_audit" a
         LEFT JOIN "users" u ON u."id" = a."by"
        WHERE a."id" < $1
        ORDER BY a."id" DESC
        LIMIT $2"#,
    vec![after.into(), limit.into()],
  )
  .await?;
  let mut entries = Vec::new();
  let mut next = None;

  for row in &rows {
    entries.push(bmo_web_client::SupplyAuditEntry {
      id: row.try_get("", "id")?,
      at: row.try_get("", "at")?,
      by: ids::shown(row.try_get::<i64>("", "by")? as i32),
      by_name: row.try_get::<Option<String>>("", "by_name").ok().flatten().unwrap_or_default(),
      kind: row.try_get("", "kind")?,
      subject: row.try_get("", "subject")?,
      detail: row.try_get("", "detail")?,
    });
    next = Some(entries.last().expect("one entry just went in").id.to_string());
  }

  let next = (entries.len() as i64 == limit).then_some(next).flatten();

  Ok(Json(SupplyAuditPage { entries, next }))
}

#[derive(serde::Deserialize)]
struct Page {
  after: Option<i64>,
  limit: Option<i64>,
}

fn bound(limit: Option<i64>) -> i64 {
  limit.unwrap_or(50).clamp(1, 200)
}

// A timestamp column of sumida's ledger, read as epoch milliseconds.
fn epoch_ms(row: &sea_orm::QueryResult, column: &str) -> Result<i64, Refusal> {
  let at: chrono::DateTime<chrono::Utc> = row.try_get("", column)?;

  Ok(at.timestamp_millis())
}
