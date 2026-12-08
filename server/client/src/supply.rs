//! Every body the supply routes carry (`docs/boundary.md`, 「Supply」; `docs/accounts.md`, 「Supply」): the
//! hook ask and its answer, the console's view of a person's supply, the policies of each layer, the
//! platform's settings and plans, and the two ledgers. A source key is `personal`, `organisation` or `stop`; a
//! policy's `order` holds `stop` last.

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};

/// One platform amount in US dollars, as the hook carries it.
pub type SupplyUsd = f64;

/// The ask posted to the supply hook: the point and the operation with its fields.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyHookAsk {
  pub point: String,
  pub ask: SupplyHookOp,
}

/// The ask of one hook operation. Each operation reads the fields it names; the rest stand absent.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyHookOp {
  pub op: String,
  /// The agency's supply key for the run: its kind, its number and the moment it chose its source.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub run: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub step: Option<i64>,
  /// The account the run stands under, as the digits of a user's id: handed as text or as a number.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub account: Option<serde_json::Value>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub provider: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub model: Option<String>,
  /// `job` or `turn`, for an order ask.
  #[serde(default, rename = "kind", skip_serializing_if = "Option::is_none")]
  pub run_kind: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub job: Option<serde_json::Value>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub supervisor: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub room: Option<i64>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub source: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub reservation: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub spent_usd: Option<SupplyUsd>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub cost_usd: Option<SupplyUsd>,
  /// The idempotency key `<run>:<step>:<op>`, taken once end to end.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub key: Option<String>,
}

/// The answer to a hook operation, under `answer`.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyHookAnswer {
  pub answer: SupplyHookReply,
}

/// What one hook operation answered.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyHookReply {
  /// The resolved order for an `order` ask, `stop` left out.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub sources: Option<Vec<String>>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub accepted: Option<bool>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub reservation: Option<String>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub amount_usd: Option<SupplyUsd>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub expires_at: Option<i64>,
  /// When a refused reservation may be asked again, where a moment is known.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub reopens_at: Option<i64>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub taken: Option<bool>,
}

/// One source as the reader's view stands it: whether it is open to them, and where it is not, which layer closed
/// it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplySourceState {
  pub source: String,
  pub allowed: bool,
  /// `blocked-by-organisation` or `blocked-by-administrator`.
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub reason: Option<String>,
}

/// What one source cost this month, per source.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyUsageRow {
  pub source: String,
  pub credits: i64,
  pub cost_micros: i64,
}

/// The reader's own supply view.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyView {
  pub order: Vec<String>,
  pub sources: Vec<SupplySourceState>,
  pub usage: Vec<SupplyUsageRow>,
}

/// What a credit wallet holds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyWallet {
  pub balance: i64,
  pub reserved: i64,
  pub debt: i64,
}

/// What one member of a unit cost this month, by source.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyMemberUsageRow {
  pub user: String,
  pub source: String,
  pub credits: i64,
}

/// A unit's supply view.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyOrgView {
  pub unit: i64,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub wallet: Option<SupplyWallet>,
  pub usage: Vec<SupplyMemberUsageRow>,
}

/// One company whose credits the reader holds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyUnitReach {
  pub id: i64,
  pub name: String,
  /// Whether the reader holds the company's credits: its credit manager or its head.
  pub credits: bool,
}

/// The companies whose credits the reader holds, every one for a platform administrator.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyUnits {
  pub units: Vec<SupplyUnitReach>,
}

/// A person's supply as an administrator reads it.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyUserView {
  pub user: String,
  pub order: Vec<String>,
  /// The roads the person's personal supply serves; never a credential, never a secret's value.
  pub providers: Vec<String>,
}

/// The platform's money settings: the credits a US dollar is, the size of one reservation, and whether a source
/// spent out refuses a run.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyPlatform {
  pub credits_per_dollar: i64,
  pub reservation_credits: i64,
  pub enforce: bool,
}

/// Any of the platform's money settings changed.
#[derive(Debug, Clone, PartialEq, Default, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyPlatformAsk {
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub credits_per_dollar: Option<i64>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub reservation_credits: Option<i64>,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub enforce: Option<bool>,
}

/// Credits granted to a unit's wallet.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyGrantAsk {
  pub amount: i64,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub words: Option<String>,
}

/// Credits granted to anyone.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyCreditAsk {
  /// `user` or `organisation`.
  pub owner_kind: String,
  pub owner_id: i64,
  pub amount: i64,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub words: Option<String>,
}

/// The wallet as it stands after a grant.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyGranted {
  pub balance: i64,
  pub debt: i64,
}

/// One entry of the credits ledger.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyLedgerEntry {
  pub id: i64,
  pub at: i64,
  pub owner_kind: String,
  pub owner_id: i64,
  /// The membership ledger kind: `grant`, `consume`, `reserve`, `capture` and the rest.
  pub kind: String,
  pub amount: i64,
  pub debt_change: i64,
  pub balance_after: i64,
  #[serde(default, skip_serializing_if = "Option::is_none")]
  pub words: Option<String>,
}

/// A page of the credits ledger, newest first.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SupplyLedgerPage {
  pub entries: Vec<SupplyLedgerEntry>,
  pub next: Option<String>,
}

/// One audited supply act.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
#[serde(rename_all = "camelCase")]
pub struct SupplyAuditEntry {
  pub id: i64,
  pub at: i64,
  pub by: String,
  pub by_name: String,
  /// `grant`, `policy`, `settings` or `plan`.
  pub kind: String,
  pub subject: String,
  pub detail: String,
}

/// A page of the audit, newest first.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize, JsonSchema)]
pub struct SupplyAuditPage {
  pub entries: Vec<SupplyAuditEntry>,
  pub next: Option<String>,
}
