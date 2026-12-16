-- What the Ladder page shows about a player, copied from Supabase with the player list.
alter table ladder_players
  add column icon_id      int,
  add column ingame_name  text,                            -- searchable on the page, when it differs from name
  add column on_ranked    boolean not null default false;  -- has a page on Ranked Stats
