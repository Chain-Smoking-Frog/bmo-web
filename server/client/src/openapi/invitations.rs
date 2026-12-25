//! The routes that bring a person or a machine in: invitations, node installs and desktop pairing.

use super::*;

pub(super) fn add(document: &mut Document) {
  add!(
    document,
    "POST",
    "/invites",
    "makeInvite",
    "Invitations",
    "An invitation made into a unit: by the administrator, or by a head for their unit or one below, never a head's.",
    params: vec![owner_key()],
    body: Some(json!(document.generator.subschema_for::<InviteAsk>())),
    answers: vec![(201, json_answer::<Invite>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/invites",
    "invites",
    "Invitations",
    "The open invitations the login made and those whose account waits for its machine, or every such one for the administrator.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Invites>(&mut document.generator))],
    codes: vec!["forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/invites/units",
    "inviteUnits",
    "Invitations",
    "The units the login may invite into.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<InviteUnits>(&mut document.generator))],
    codes: vec!["forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/invites/{token}",
    "dropInvite",
    "Invitations",
    "An invitation taken back by whoever made it, or the administrator.",
    params: vec![string_path("token"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/invites/{token}",
    "invite",
    "Invitations",
    "An invitation as its link shows it to a person with no account.",
    params: vec![string_path("token")],
    body: None,
    answers: vec![(200, json_answer::<InviteView>(&mut document.generator))],
    codes: vec!["not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/invites/{token}/accept",
    "acceptInvite",
    "Invitations",
    "An invitation accepted: a disabled account in its unit, bound to its machine, with the machine's install.",
    params: vec![string_path("token")],
    body: Some(json!(document.generator.subschema_for::<AcceptAsk>())),
    answers: vec![(201, json_answer::<Accepted>(&mut document.generator))],
    codes: vec!["bad-request", "weak-password", "not-found", "invite-closed", "name-taken", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/invites/{token}/connection",
    "inviteConnection",
    "Invitations",
    "The connection of the account an invitation made, while it waits for its machine, as the acceptance answered it.",
    params: vec![string_path("token")],
    body: None,
    answers: vec![(200, json_answer::<Accepted>(&mut document.generator))],
    codes: vec!["not-found", "invite-open", "account-active", "left", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/invites/{token}/renewal",
    "renewInvite",
    "Invitations",
    "An open invitation, or one whose account waits for its machine, given a fresh token by its maker or the administrator, its old link opening nothing.",
    params: vec![string_path("token"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Invite>(&mut document.generator))],
    codes: vec!["forbidden", "not-found", "account-active", "left", "invite-closed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/invites/{token}/proof",
    "proveInvite",
    "Invitations",
    "Whether the invited account's machine is attached; attached, the account is enabled.",
    params: vec![string_path("token")],
    body: None,
    answers: vec![(200, json_answer::<Proof>(&mut document.generator))],
    codes: vec!["not-found", "invite-open", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/invites/{token}/share",
    "askInviteShare",
    "Invitations",
    "The invitation's waiting account asks to share a machine another agent holds; bound at once where the asking browser's account is bound to it.",
    params: vec![string_path("token")],
    body: Some(json!(document.generator.subschema_for::<ShareAsk>())),
    answers: vec![(200, json_answer::<ShareAnswer>(&mut document.generator))],
    codes: vec!["bad-request", "not-found", "no-machine", "invite-open", "account-active", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/invites/{token}/share",
    "inviteShare",
    "Invitations",
    "The invitation's account's ask to share a machine, as it stands.",
    params: vec![string_path("token")],
    body: None,
    answers: vec![(200, json_answer::<ShareAskState>(&mut document.generator))],
    codes: vec!["not-found", "invite-open", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/machine-shares",
    "machineShares",
    "Invitations",
    "The asks to share a machine the reader may decide, oldest first.",
    params: vec![owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ShareAsks>(&mut document.generator))],
    codes: vec!["forbidden", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/machine-shares/{user}/approve",
    "approveMachineShare",
    "Invitations",
    "An ask to share a machine approved: every binding of the machine declared shared and the asking account bound to it shared.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<ShareAnswer>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/machine-shares/{user}/refuse",
    "refuseMachineShare",
    "Invitations",
    "An ask to share a machine refused.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/node",
    "userNode",
    "Invitations",
    "The machine an account is bound to under the name the hub knows it by, and whether the hub holds it.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<UserNode>(&mut document.generator))],
    codes: vec!["bad-request", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/node",
    "rebindNode",
    "Invitations",
    "An account bound to another machine by the administrator: the one named, or a fresh name, with its install.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<NodeBinding>())),
    answers: vec![(200, json_answer::<Rebound>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "left", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/users/{user}/node",
    "unbindNode",
    "Invitations",
    "An account bound to no machine any more, by the administrator or by the account itself.",
    params: vec![string_path("user"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/node-folds",
    "nodeFolds",
    "Invitations",
    "The rows of the accounts' machines kept from before agency's records alone held which nodes an account stands on, not folded into those records yet, oldest first.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<NodeFolds>(&mut document.generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/node-folds/{id}",
    "foldNode",
    "Invitations",
    "A kept row recorded as folded into agency's records, with what came of it; the row itself stays.",
    params: vec![string_path("id")],
    body: Some(json!(document.generator.subschema_for::<NodeFolded>())),
    answers: vec![(204, no_answer())],
    codes: vec!["bad-request", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/machines/{agent}/revoke",
    "revokeMachine",
    "Invitations",
    "A machine name bound to no account revoked at the hub, so the machine under it is told to leave.",
    params: vec![string_path("agent")],
    body: None,
    answers: vec![(200, json_answer::<MachineRevoked>(&mut document.generator))],
    codes: vec!["bad-request", "node-taken", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/users/{user}/node/proof",
    "proveNode",
    "Invitations",
    "The account's machine as the hub holds it now; held, the moment is recorded as its proof.",
    params: vec![string_path("user")],
    body: None,
    answers: vec![(200, json_answer::<UserNode>(&mut document.generator))],
    codes: vec!["bad-request", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/users/{user}/node-installs",
    "makeNodeInstall",
    "Node installs",
    "A node install asked by the account itself or the administrator: a fresh machine name, an install code open for a day, and the one-line installs that fetch the machine's script from the console by the code.",
    params: vec![string_path("user"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<NodeInstallAsk>())),
    answers: vec![(201, json_answer::<NodeInstall>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "left", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/users/{user}/node-installs/{agent}",
    "nodeInstall",
    "Node installs",
    "One node install of the account as it stands, read by the account itself or the administrator.",
    params: vec![string_path("user"), string_path("agent"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<NodeInstallState>(&mut document.generator))],
    codes: vec!["bad-request", "forbidden", "not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/desktop-machines/proof",
    "proveDesktopMachines",
    "Desktop pairing",
    "Every paired PC whose machine the hub holds marked attached; answered with the paired PCs not yet set as their account's node.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<DesktopMachinesPending>(&mut document.generator))],
    codes: vec!["no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/desktop-machines/{agent}/settled",
    "settleDesktopMachine",
    "Desktop pairing",
    "An attached paired PC marked settled, its machine set as its account's node and shown by its computer name.",
    params: vec![string_path("agent")],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/node-installs/proof",
    "proveNodeInstalls",
    "Node installs",
    "Every open node install whose machine the hub holds marked attached, closing its code; answered with the installs still open or attached and not settled.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<NodeInstallsPending>(&mut document.generator))],
    codes: vec!["no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/node-installs/{agent}/settled",
    "settleNodeInstall",
    "Node installs",
    "An attached node install marked settled, once its machine is set in agency as the account's node.",
    params: vec![string_path("agent")],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["not-found", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/node-install-scripts/{code}/{script}",
    "nodeInstallScript",
    "Node installs",
    "The script an install line fetches by its open code, `install.sh` or `install.ps1`, as plain text: the deployment's agent install handed the machine's hub, credential and name.",
    params: vec![string_path("code"), string_path("script")],
    body: None,
    answers: vec![(200, Some(json!({ "text/plain": { "schema": { "type": "string" } } })))],
    codes: vec!["not-found", "install-closed", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/desktop/pairings",
    "askPairing",
    "Desktop pairing",
    "A desktop pairing asked with no sign-in, the body naming the PC the app runs on where the app names it: the id the app keeps, the code the console approves it by, when it closes.",
    params: vec![real_ip()],
    body: Some(json!(document.generator.subschema_for::<PairingAsk>())),
    answers: vec![(201, json_answer::<PairingMade>(&mut document.generator))],
    codes: vec!["too-many-pairings", "no-hub", "unauthorized", "not-in-force", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/desktop/pairings/{pairing}",
    "readPairing",
    "Desktop pairing",
    "A desktop pairing read by the app: waiting, or once approved its machine and credential, answered once.",
    params: vec![string_path("pairing")],
    body: None,
    answers: vec![(200, json_answer::<PairingCredential>(&mut document.generator)), (202, no_answer())],
    codes: vec!["not-found", "pairing-closed", "no-hub", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/desktop/pairings/code/{code}/approve",
    "approvePairing",
    "Desktop pairing",
    "A desktop pairing approved for the signed-in person's account: the machine name the PC its app named attaches under, or the account's bound machine, bound afresh where it has none.",
    params: vec![string_path("code"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<PairingApproved>(&mut document.generator))],
    codes: vec!["forbidden", "not-found", "pairing-closed", "left", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/invites/{token}/pairings/{code}/approve",
    "approveInvitePairing",
    "Desktop pairing",
    "A desktop pairing approved with the invitation that made the account, while that account waits for its machine.",
    params: vec![string_path("token"), string_path("code")],
    body: None,
    answers: vec![(200, json_answer::<PairingApproved>(&mut document.generator))],
    codes: vec!["not-found", "invite-open", "account-active", "pairing-closed", "left", "no-hub", "upstream-failed", "unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
}
