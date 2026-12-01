//! The talk about an item (docs/accounts.md, 「The tables」): its way up makes `todo_talk`, the owner's words and the
//! chat agent's answers by the item's number; its way down drops it.

use sea_orm_migration::prelude::*;

pub const NAME: &str = "m20261201_000006_item_talk";

/// The way up, as the tests lay it on a database by hand.
pub const UP: &str = include_str!("item_talk.sql");

/// The way down.
pub const DOWN: &str = include_str!("item_talk.down.sql");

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
