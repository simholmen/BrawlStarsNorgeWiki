-- supabase/migrations/052_leaderboard_screenshot_entries.sql
--
-- The players on each leaderboard screenshot (migration 051), typed in from the picture, for the
-- history page /topplister/historie/: who was #1 when, and who keeps showing up.
--
-- entries: [{ "rank": 1, "name": "Zimma", "trophies": 328, "club": "Alt for Norge", "tag": "#..." }]
-- rank and name always; trophies, club and tag when known. The page links names to players on the
-- site by name, or by tag when one is given.
--
-- SAFETY / RE-RUNNABILITY: add column if not exists; the two lists are only filled in where still empty.
-- HOW TO APPLY: npx supabase db push --remote

alter table public.leaderboard_screenshots
  add column if not exists entries jsonb not null default '[]'::jsonb;

alter table public.leaderboard_screenshots drop constraint if exists leaderboard_screenshots_entries_check;
alter table public.leaderboard_screenshots
  add constraint leaderboard_screenshots_entries_check
  check (jsonb_typeof(entries) = 'array' and jsonb_array_length(entries) <= 200);

update public.leaderboard_screenshots
   set entries = '[
     {"rank": 1, "name": "Zimma", "trophies": 328, "club": "Alt for Norge"},
     {"rank": 2, "name": "Baan", "trophies": 327, "club": "Canadian"},
     {"rank": 3, "name": "Falchen", "trophies": 237, "club": "Elite Gaming"},
     {"rank": 4, "name": "Daniel G", "trophies": 214},
     {"rank": 5, "name": "Mario1707", "trophies": 212, "club": "Nova eSports"},
     {"rank": 6, "name": "Sim", "trophies": 211, "club": "The Rum Ham YT"},
     {"rank": 7, "name": "Royal Chris", "trophies": 202, "club": "Brawl Stars TV"},
     {"rank": 8, "name": "Mia Khalifa", "trophies": 200, "club": "NOR - Legends"},
     {"rank": 9, "name": "Dartrow", "trophies": 196, "club": "PandaScheme"}
   ]'::jsonb
 where image_url = '/images/zimma_nr1_2017.jpg' and entries = '[]'::jsonb;

update public.leaderboard_screenshots
   set entries = '[
     {"rank": 1, "name": "MZ | Lobb", "trophies": 62474, "club": "Midnight Zephyr"},
     {"rank": 2, "name": "orlan", "trophies": 62447, "club": "es Killers™"},
     {"rank": 3, "name": "WaterFlame", "trophies": 61911, "club": "FollowMyTwitch"},
     {"rank": 4, "name": "The Lord Of Dab", "trophies": 60489, "club": "Lonely Gods"},
     {"rank": 5, "name": "Hippsi", "trophies": 58308, "club": "Mystic Norway"},
     {"rank": 6, "name": "Angus", "trophies": 58243, "club": "Midnight Zephyr"},
     {"rank": 7, "name": "Nussi", "trophies": 58151, "club": "Wild Sides"}
   ]'::jsonb
 where image_url = '/images/leaderboard/2023-08-05.jpg' and entries = '[]'::jsonb;

update public.leaderboard_screenshots
   set entries = '[
     {"rank": 1, "name": "Manber", "trophies": 9551, "club": "Unity Hispania"},
     {"rank": 2, "name": "Zimma", "trophies": 7509, "club": "Unity Scndnavia"},
     {"rank": 3, "name": "Admiral Aase", "trophies": 7403, "club": "Unity Scndnavia"},
     {"rank": 4, "name": "MusicMaster", "trophies": 7256, "club": "Unity Ash"},
     {"rank": 5, "name": "Sigurd H.S", "trophies": 6135, "club": "Orange Juice"},
     {"rank": 6, "name": "Jesper", "trophies": 5917, "club": "Unity Scndnavia"},
     {"rank": 7, "name": "frittern", "trophies": 5454, "club": "Unity Scndnavia"},
     {"rank": 8, "name": "Derpy Goblin", "trophies": 5390, "club": "Unity Scndnavia"},
     {"rank": 9, "name": "Daniel G", "trophies": 5190, "club": "Unity Titans"}
   ]'::jsonb
 where image_url like '%/8a09dd55-069f-4638-af74-8cc5bbace7d6.jpg' and entries = '[]'::jsonb;

update public.leaderboard_screenshots
   set entries = '[
     {"rank": 1, "name": "Cursed", "trophies": 18948},
     {"rank": 2, "name": "Emerl", "trophies": 17318, "club": "Apex"},
     {"rank": 3, "name": "You", "trophies": 17272, "club": "Stardust Gaming"},
     {"rank": 4, "name": "Derp", "trophies": 16723, "club": "Cactus Bandits"},
     {"rank": 5, "name": "Lil David", "trophies": 16629, "club": "Mystic"},
     {"rank": 6, "name": "Jon", "trophies": 16592, "club": "Midnight Zephyr"},
     {"rank": 7, "name": "Daniel G", "trophies": 16569},
     {"rank": 16, "name": "Zimma", "trophies": 15872, "club": "Team Clovers"}
   ]'::jsonb
 where image_url like '%/41a388ea-b959-46b6-a94d-582e8673a95e.jpg' and entries = '[]'::jsonb;
