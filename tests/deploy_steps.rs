//! Checks on the deploy steps the declaration names (docs/boundary.md, 「Settings」): the `secrets-settings`
//! step is tried whole against a scratch home and data root, with and without an install record, with the
//! store's own settings, with a section that already stands, and where the store stands and the pair
//! cannot be written. Only what the running step alone can show is checked here: its exit, what it says,
//! and what the settings file comes to.

use std::fs;
use std::os::unix::fs::PermissionsExt;
use std::path::{Path, PathBuf};
use std::process::Command;

use tempfile::TempDir;

/// The repository's root, the folder above the server's crate.
fn root() -> &'static Path {
  Path::new(env!("CARGO_MANIFEST_DIR"))
    .parent()
    .expect("the server's crate stands in the repository")
}

/// The command the declaration gives the named step, read out of its triple-quoted block. The declaration is
/// this repository's own file, written in one shape: a step is a `[[deploy.step]]` table whose `id` line is
/// followed by a `command` holding a `'''` block.
fn declared_step(id: &str) -> String {
  let text = fs::read_to_string(root().join("testbed.toml")).expect("the declaration stands at the root");
  let lines: Vec<&str> = text.lines().collect();

  let at = lines
    .iter()
    .position(|line| line.trim() == format!("id = \"{id}\""))
    .unwrap_or_else(|| panic!("the declaration names no step {id}"));

  let mut start = None;
  for (offset, line) in lines[at..].iter().enumerate() {
    if line.trim() == "command = '''" {
      start = Some(at + offset + 1);
      break;
    }

    assert!(!(offset > 0 && line.trim().starts_with("[[")), "step {id} closes before its command");
  }

  let start = start.unwrap_or_else(|| panic!("step {id} declares no command block"));
  let end = start
    + lines[start..]
      .iter()
      .position(|line| *line == "'''")
      .unwrap_or_else(|| panic!("step {id} leaves its command block open"));

  lines[start..end].join("\n") + "\n"
}

/// A scratch machine the step runs on: its own home, the shared data root under it, and the store unit's
/// own data root beside it. Nothing of the real machine reaches the run: the process environment is
/// cleared and only what the deployment itself would hand is given.
struct Scratch {
  home: TempDir,
}

impl Scratch {
  fn new() -> Self {
    Self {
      home: TempDir::new().expect("a scratch home"),
    }
  }

  /// The shared data root under the scratch home, where the web service's settings stand.
  fn data(&self) -> PathBuf {
    self.home.path().join(".local/share/bmo/data")
  }

  fn env_dir(&self) -> PathBuf {
    self.data().join("env")
  }

  fn settings(&self) -> PathBuf {
    self.env_dir().join("web.toml")
  }

  /// The store unit's own settings file, the one place that says where it stands.
  fn secret_settings(&self) -> PathBuf {
    self.home.path().join(".local/share/bmo-secret/data/settings.toml")
  }

  fn put(&self, path: &Path, text: &str) {
    fs::create_dir_all(path.parent().expect("a file stands in a folder")).expect("the scratch folder");
    fs::write(path, text).expect("the scratch file");
  }

  /// The server's settings as a deployment leaves them: two sections, no `[secrets]` yet unless named.
  fn put_web_toml(&self, path: &Path, secrets: Option<(&str, &str)>) {
    let mut text = String::from(
      "[server]\nlisten = \"127.0.0.1:3010\"\n\n[database]\nurl = \"postgres://localhost/web-test\"\n",
    );

    if let Some((base, token)) = secrets {
      text.push_str(&format!("\n[secrets]\nbase = \"{base}\"\ntoken = \"{token}\"\n"));
    }

    self.put(path, &text);
  }

  fn put_bearer(&self, dir: &Path) {
    self.put(&dir.join("secret.token"), "bearer-not-real-4496\n");
  }

  fn put_secret_listen(&self, address: &str) {
    self.put(&self.secret_settings(), &format!("listen = \"{address}\"\ndir = \"somewhere\"\n"));
  }

  fn put_ports_record(&self, port: u16) {
    self.put(&self.data().join("install/ports.json"), &format!("{{\"secret.server\": {port}}}\n"));
  }

  /// A `systemctl` standing first on the path, answering as asked for the store unit's install.
  fn put_systemctl(&self, enabled: bool) -> PathBuf {
    let dir = self.home.path().join("bin");

    fs::create_dir_all(&dir).expect("the scratch bin");

    let fake = dir.join("systemctl");
    fs::write(&fake, format!("#!/bin/sh\nexit {}\n", if enabled { 0 } else { 3 }))
      .expect("the fake systemctl");
    fs::set_permissions(&fake, fs::Permissions::from_mode(0o755)).expect("the fake systemctl runs");

    dir
  }

  /// The step run against this scratch: its script written into the home, its environment only what the
  /// deployment hands. `data_root` stands in for the `BMO_DATA_DIR` the deployment names; with none the
  /// step takes the data root under the home. `path_first` goes ahead of the suite's path.
  fn run(&self, data_root: Option<&Path>, path_first: Option<&Path>) -> (i32, String) {
    let script = self.home.path().join("secrets-settings.sh");
    fs::write(&script, declared_step("secrets-settings")).expect("the step script");

    let base_path = std::env::var_os("PATH").expect("the suite runs on a path");
    let path = match path_first {
      Some(first) => format!("{}:{}", first.display(), base_path.to_string_lossy()),
      None => base_path.to_string_lossy().into_owned(),
    };

    let mut command = Command::new("sh");
    command
      .arg(&script)
      .env_clear()
      .current_dir(self.home.path())
      .env("HOME", self.home.path())
      .env("PATH", path)
      .env("LC_ALL", "C");

    if let Some(data) = data_root {
      command.env("BMO_DATA_DIR", data);
    }

    let out = command.output().expect("the step runs");

    (
      out.status.code().expect("the step ends by a code"),
      format!("{}{}", String::from_utf8_lossy(&out.stdout), String::from_utf8_lossy(&out.stderr)),
    )
  }

  fn web_toml(&self) -> String {
    fs::read_to_string(self.settings()).expect("the settings stand")
  }
}

/// How many `[secrets]` tables the settings file declares. Two of them is no TOML at all.
fn secrets_headers(text: &str) -> usize {
  text.lines().filter(|line| line.trim() == "[secrets]").count()
}

/// The pair the step is asked to hold, as it writes it: one header, the address and the minted bearer.
fn assert_canonical_pair(text: &str, base: &str) {
  assert_eq!(secrets_headers(text), 1, "the file holds exactly one [secrets] section: {text}");
  assert!(text.contains(&format!("base = \"{base}\"")), "the address follows the store: {text}");
  assert!(text.contains("token = \"bearer-not-real-4496\""), "the minted bearer stands: {text}");
}

/// Where the store's own settings name it, on a machine that holds no install record: the section
/// follows the store, the file's other sections stay, and the step says it wrote.
#[test]
fn the_section_follows_the_stores_own_settings() {
  let scratch = Scratch::new();

  scratch.put_web_toml(&scratch.settings(), None);
  scratch.put_bearer(&scratch.env_dir());
  scratch.put_secret_listen("127.0.0.1:3277");

  let (code, said) = scratch.run(None, None);

  assert_eq!(code, 0, "the step ends said: {said}");
  assert!(said.contains("http://127.0.0.1:3277"), "the step says where the store answers: {said}");

  let text = scratch.web_toml();
  assert_canonical_pair(&text, "http://127.0.0.1:3277");
  assert!(
    text.contains("[server]") && text.contains("[database]"),
    "the other sections stay: {text}"
  );
  assert!(!said.contains("bearer-not-real-4496"), "the bearer is never said: {said}");
}

/// A machine installed by the installer, whose record names the port while no store settings file
/// stands to be read: the record answers.
#[test]
fn the_install_record_answers_where_the_store_settings_do_not_stand() {
  let scratch = Scratch::new();

  scratch.put_web_toml(&scratch.settings(), None);
  scratch.put_bearer(&scratch.env_dir());
  scratch.put_ports_record(3999);

  let (code, said) = scratch.run(None, None);

  assert_eq!(code, 0, "the step ends said: {said}");
  assert_canonical_pair(&scratch.web_toml(), "http://127.0.0.1:3999");
}

/// Both records stand and disagree: the store's own settings are where it really stands, and the
/// section follows them rather than the older install record.
#[test]
fn the_stores_own_settings_answer_before_the_install_record() {
  let scratch = Scratch::new();

  scratch.put_web_toml(&scratch.settings(), Some(("http://127.0.0.1:3999", "bearer-not-real-4496")));
  scratch.put_bearer(&scratch.env_dir());
  scratch.put_secret_listen("127.0.0.1:3277");
  scratch.put_ports_record(3999);

  let (code, said) = scratch.run(None, None);

  assert_eq!(code, 0, "the step ends said: {said}");
  assert_canonical_pair(&scratch.web_toml(), "http://127.0.0.1:3277");
}

/// Neither record stands and the store's unit is installed: the standard address.
#[test]
fn the_standard_address_where_the_store_unit_is_installed_and_nothing_else_stands() {
  let scratch = Scratch::new();

  scratch.put_web_toml(&scratch.settings(), None);
  scratch.put_bearer(&scratch.env_dir());

  let bin = scratch.put_systemctl(true);
  let (code, said) = scratch.run(None, Some(&bin));

  assert_eq!(code, 0, "the step ends said: {said}");
  assert_canonical_pair(&scratch.web_toml(), "http://127.0.0.1:3242");
}

/// Nothing of the store stands on the machine: the step does nothing, says so, and the settings
/// file gains no section.
#[test]
fn nothing_is_written_and_said_where_no_store_stands() {
  let scratch = Scratch::new();

  scratch.put_web_toml(&scratch.settings(), None);
  scratch.put_bearer(&scratch.env_dir());

  let bin = scratch.put_systemctl(false);
  let (code, said) = scratch.run(None, Some(&bin));

  assert_eq!(code, 0, "doing nothing ends well: {said}");
  assert!(said.contains("no secret store stands"), "the step says what it did not do: {said}");
  assert_eq!(secrets_headers(&scratch.web_toml()), 0, "the file gains no section");
}

/// The pair already stands exactly as the step would write it: the file is left byte for byte as it
/// stood and the step says so.
#[test]
fn a_section_that_already_stands_is_left_as_it_stands() {
  let scratch = Scratch::new();

  scratch.put_web_toml(&scratch.settings(), Some(("http://127.0.0.1:3277", "bearer-not-real-4496")));
  scratch.put_bearer(&scratch.env_dir());
  scratch.put_secret_listen("127.0.0.1:3277");

  let before = scratch.web_toml();
  let (code, said) = scratch.run(None, None);

  assert_eq!(code, 0, "the step ends said: {said}");
  assert!(said.contains("already stands"), "the step says the section stands: {said}");
  assert_eq!(scratch.web_toml(), before, "the file is not touched");
}

/// A section naming another place is followed to the store's, and the old bearer goes with it; a
/// doubled section, which no reader of the file could parse, comes to one.
#[test]
fn a_stale_section_follows_the_store() {
  let scratch = Scratch::new();

  scratch.put_web_toml(&scratch.settings(), Some(("file:///tmp/old-store", "an-outdated-bearer")));
  scratch.put_bearer(&scratch.env_dir());
  scratch.put_secret_listen("127.0.0.1:3277");

  let (code, said) = scratch.run(None, None);

  assert_eq!(code, 0, "the step ends said: {said}");

  let text = scratch.web_toml();
  assert_canonical_pair(&text, "http://127.0.0.1:3277");
  assert!(
    !text.contains("an-outdated-bearer") && !text.contains("old-store"),
    "the stale pair is gone: {text}"
  );

  scratch.put(&scratch.settings(), &format!("{}\n[secrets]\n", text));

  let (code, said) = scratch.run(None, None);

  assert_eq!(code, 0, "the step ends said: {said}");
  assert_eq!(secrets_headers(&scratch.web_toml()), 1, "a doubled section comes to one");
}

/// The store stands and the pair could not be written: no bearer minted, and no settings file to
/// write into. Each fails the deployment naming its reason.
#[test]
fn the_step_fails_where_the_store_stands_and_the_pair_cannot_be_written() {
  let scratch = Scratch::new();

  scratch.put_web_toml(&scratch.settings(), None);
  scratch.put_secret_listen("127.0.0.1:3277");

  let (code, said) = scratch.run(None, None);
  assert_eq!(code, 1, "no bearer fails the step: {said}");
  assert!(said.contains("no bearer was minted"), "the reason is named: {said}");

  scratch.put_bearer(&scratch.env_dir());
  fs::remove_file(scratch.settings()).expect("the settings aside");

  let (code, said) = scratch.run(None, None);
  assert_eq!(code, 1, "no settings file fails the step: {said}");
  assert!(said.contains("could not be written"), "the reason is named: {said}");
}

/// The data root the deployment names by `BMO_DATA_DIR` is the one written to; a copy standing under
/// the home alone is left as it is.
#[test]
fn the_data_root_the_deployment_names_is_the_one_written() {
  let scratch = Scratch::new();

  let named = scratch.home.path().join("elsewhere");
  scratch.put_web_toml(&named.join("env/web.toml"), None);
  scratch.put_bearer(&named.join("env"));
  scratch.put_web_toml(&scratch.settings(), None);
  scratch.put_bearer(&scratch.env_dir());
  scratch.put_secret_listen("127.0.0.1:3277");

  let (code, said) = scratch.run(Some(&named), None);

  assert_eq!(code, 0, "the step ends said: {said}");

  let text = fs::read_to_string(named.join("env/web.toml")).expect("the named settings");
  assert_canonical_pair(&text, "http://127.0.0.1:3277");
  assert_eq!(secrets_headers(&scratch.web_toml()), 0, "the home's own copy is left alone");
}
