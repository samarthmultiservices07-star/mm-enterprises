create table if not exists user_preferences (
  user_id text primary key references "user"(id) on delete cascade,
  theme text not null default 'LIGHT' check (theme in ('LIGHT', 'DARK', 'DARK_GREEN')),
  updated_at timestamptz not null default now()
);
