//! The rooms each account left (docs/accounts.md, 「The tables」): its way up makes `web_room_leaves`, its way down
//! drops it.

use sea_orm_migration::prelude::*;

pub const NAME: &str = "m20261208_000013_room_leaves";

/// The way up, as the tests lay it on a database by hand.
pub const UP: &str = include_str!("room_leaves.sql");

/// The way down.
pub const DOWN: &str = include_str!("room_leaves.down.sql");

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
