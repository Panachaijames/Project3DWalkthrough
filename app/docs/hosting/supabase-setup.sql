-- The walkthrough app's list of saved files (docs/hosting/SUPABASE-DESIGN.md section 3). Run once in the Supabase
-- dashboard: SQL editor, paste, Run. It makes one table and switches row level security on with no policy, so only the
-- server's secret key can read or write it (the publishable key gets nothing).
create table if not exists public.wt_files (
  path       text primary key,
  sha1       text not null check (sha1 ~ '^[0-9a-f]{40}$'),
  size       bigint not null check (size >= 0),
  parts      integer not null default 1 check (parts >= 1),
  updated_at timestamptz not null default now()
);

alter table public.wt_files enable row level security;

revoke all on table public.wt_files from anon, authenticated;
