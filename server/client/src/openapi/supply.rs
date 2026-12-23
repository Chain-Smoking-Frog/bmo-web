//! The routes of the supply the agency asks who pays for.

use super::*;

pub(super) fn add(document: &mut Document) {
  add!(
    document,
    "POST",
    "/supply/hook",
    "supplyHook",
    "Supply",
    "The agency's supply ask, answered under `answer`: the order, or a reservation taken, extended, captured or released.",
    params: vec![],
    body: Some(json!(document.generator.subschema_for::<SupplyHookAsk>())),
    answers: vec![(200, json_answer::<SupplyHookAnswer>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/supply/me",
    "supplyMe",
    "Supply",
    "The reader's own supply: the resolved order, each source's standing and the layer that closed it, and this month's usage.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyView>(&mut document.generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/supply/org/{unit}",
    "supplyOrg",
    "Supply",
    "A unit's supply: its plan, its wallet and this month's usage per member, each read by the hand that may read it.",
    params: vec![integer_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyOrgView>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/supply/units",
    "supplyUnits",
    "Supply",
    "The companies whose supply the reader holds a part of, each saying whether they hold its credits and whether they hold its plan; every company for a platform administrator.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyUnits>(&mut document.generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/supply/org/{unit}/credits",
    "grantSupplyOrgCredits",
    "Supply",
    "Credits into a unit's wallet, answered the wallet as it stands after.",
    params: vec![integer_path("unit"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<SupplyGrantAsk>())),
    answers: vec![(200, json_answer::<SupplyGranted>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "database", "upstream-failed", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/supply/user/{user}",
    "supplyUser",
    "Supply",
    "A person's supply as an administrator reads it: the roads their personal supply serves, and their resolved order.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyUserView>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "no-agency", "upstream-failed", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/supply/platform",
    "supplyPlatform",
    "Supply",
    "The platform's money settings: the credits a US dollar is, the size of one reservation, and whether a spent source refuses a run.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<SupplyPlatform>(&mut document.generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/supply/platform",
    "setSupplyPlatform",
    "Supply",
    "Any of the platform's money settings changed.",
    params: vec![owner_key()],
    body: Some(json!(document.generator.subschema_for::<SupplyPlatformAsk>())),
    answers: vec![(200, json_answer::<SupplyPlatform>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/supply/credits",
    "grantSupplyCredits",
    "Supply",
    "Credits into anyone's wallet, the platform administrator's act, answered the wallet as it stands after.",
    params: vec![owner_key()],
    body: Some(json!(document.generator.subschema_for::<SupplyCreditAsk>())),
    answers: vec![(200, json_answer::<SupplyGranted>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-in-force", "database", "upstream-failed", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/supply/credits/ledger",
    "supplyLedger",
    "Supply",
    "The membership wallet ledger, newest first, paged.",
    params: vec![owner_key(), parameter("after", "integer", false), parameter("limit", "integer", false)],
    body: None,
    answers: vec![(200, json_answer::<SupplyLedgerPage>(&mut document.generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/supply/credits/audit",
    "supplyAudit",
    "Supply",
    "Every supply act an outsider must be able to name, newest first, paged.",
    params: vec![owner_key(), parameter("after", "integer", false), parameter("limit", "integer", false)],
    body: None,
    answers: vec![(200, json_answer::<SupplyAuditPage>(&mut document.generator))],
    codes: vec!["forbidden", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
}
