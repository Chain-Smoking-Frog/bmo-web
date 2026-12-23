//! The secret store's routes and the kinds its form asks a value in.

use super::*;

pub(super) fn add(document: &mut Document) {
  add!(
    document,
    "GET",
    "/users/{user}/secrets",
    "secrets",
    "Secret store",
    "Every secret the user's own space holds, by its name, with its size and when it last changed; never a value. Asked by that user alone.",
    params: vec![string_path("user"), own_space(), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Secrets>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/users/{user}/secrets/{name}",
    "putSecret",
    "Secret store",
    "Writes a value under a name in the user's own space, atomically and with mode 600, keeping the value it replaces as <name>.previous; the value is text, or base64 where encoding says so; answers the name, its size and its time alone. Asked by that user alone.",
    params: vec![string_path("user"), string_path("name"), own_space(), owner_key()],
    body: Some(json!(document.generator.subschema_for::<SecretAsk>())),
    answers: vec![(200, json_answer::<Secret>(&mut document.generator)), (201, json_answer::<Secret>(&mut document.generator))],
    codes: vec!["bad-request", "bad-name", "bad-value", "empty-value", "unauthorized", "forbidden", "not-found", "secret-exists", "not-a-file", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/users/{user}/secrets/{name}",
    "deleteSecret",
    "Secret store",
    "Moves a secret's file in the user's own space to <name>.previous. Asked by that user alone.",
    params: vec![string_path("user"), string_path("name"), own_space(), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-name", "unauthorized", "forbidden", "not-found", "not-a-file", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/units/{unit}/secrets",
    "unitSecrets",
    "Secret store",
    "Every secret an organisation unit's space holds, by its name, with its size and when it last changed; never a value. Asked by a head of the unit while no lock above it withholds its secret.kinds link; a platform administrator only as such a head.",
    params: vec![string_path("unit"), owner_key()],
    body: None,
    answers: vec![(200, json_answer::<Secrets>(&mut document.generator))],
    codes: vec!["bad-request", "unauthorized", "forbidden", "not-found", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/units/{unit}/secrets/{name}",
    "putUnitSecret",
    "Secret store",
    "Writes a value under a name in an organisation unit's space, as a person's is written. Asked by a head of the unit while no lock above it withholds its secret.kinds link; a platform administrator only as such a head.",
    params: vec![string_path("unit"), string_path("name"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<SecretAsk>())),
    answers: vec![(200, json_answer::<Secret>(&mut document.generator)), (201, json_answer::<Secret>(&mut document.generator))],
    codes: vec!["bad-request", "bad-name", "bad-value", "empty-value", "unauthorized", "forbidden", "not-found", "secret-exists", "not-a-file", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/units/{unit}/secrets/{name}",
    "deleteUnitSecret",
    "Secret store",
    "Moves a secret's file in an organisation unit's space to <name>.previous. Asked by a head of the unit while no lock above it withholds its secret.kinds link; a platform administrator only as such a head.",
    params: vec![string_path("unit"), string_path("name"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["bad-name", "unauthorized", "forbidden", "not-found", "not-a-file", "no-secret-store", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "GET",
    "/secret-kinds",
    "secretKinds",
    "Secret kinds",
    "Every secret kind, the shapes every person's secret form asks a value in, in the order they were added; read by any caller.",
    params: vec![],
    body: None,
    answers: vec![(200, json_answer::<SecretKinds>(&mut document.generator))],
    codes: vec!["unauthorized", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "POST",
    "/secret-kinds",
    "addSecretKind",
    "Secret kinds",
    "Adds a secret kind after the ones that stand; answers the kind as kept.",
    params: vec![owner_key()],
    body: Some(json!(document.generator.subschema_for::<SecretKind>())),
    answers: vec![(201, json_answer::<SecretKind>(&mut document.generator))],
    codes: vec!["bad-request", "bad-kind", "unauthorized", "forbidden", "kind-exists", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "PUT",
    "/secret-kinds/{key}",
    "putSecretKind",
    "Secret kinds",
    "Changes a secret kind in its place, its key the path's; answers the kind as kept.",
    params: vec![string_path("key"), owner_key()],
    body: Some(json!(document.generator.subschema_for::<SecretKind>())),
    answers: vec![(200, json_answer::<SecretKind>(&mut document.generator))],
    codes: vec!["bad-request", "bad-kind", "unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
  add!(
    document,
    "DELETE",
    "/secret-kinds/{key}",
    "deleteSecretKind",
    "Secret kinds",
    "Removes a secret kind; no secret written in its shape is touched.",
    params: vec![string_path("key"), owner_key()],
    body: None,
    answers: vec![(204, no_answer())],
    codes: vec!["unauthorized", "forbidden", "not-found", "not-in-force", "database", "failed"],
    refusal: Refusal::Wire,
    security: bearer()
  );
}
