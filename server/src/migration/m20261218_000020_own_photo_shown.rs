//! Each account that turned its own photo on (docs/accounts.md, 「The tables」): its way up makes
//! `web_own_photo_shown` and drops `web_own_photo_hidden`, its way down does the reverse.

use sea_orm_migration::prelude::*;

pub const NAME: &str = "m20261218_000020_own_photo_shown";

/// The way up, as the tests lay it on a database by hand.
pub const UP: &str = include_str!("own_photo_shown.sql");

/// The way down.
pub const DOWN: &str = include_str!("own_photo_shown.down.sql");

pub struct Migration;

impl MigrationName for Migration {
  fn name(&self) -> &str {
    NAME
  }
}

#[async_trait::async_trait]
impl MigrationTrait for Migration {
  async fn up(&self, manager: &SchemaManager) -> Result<(), DbErr> {
    manager.get_connection().execute_unprepared(UP).await?;

    Ok(())
  }

  async fn down(&self, manager: &SchemaManager) -> Result<(), DbErr> {
    manager.get_connection().execute_unprepared(DOWN).await?;

    Ok(())
  }
}
