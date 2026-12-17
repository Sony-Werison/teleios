create table if not exists public.shared_structure_profiles (
  id text primary key,
  author_id uuid not null references auth.users (id) on delete cascade,
  author_name text not null default '',
  name text not null,
  structure jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists shared_structure_profiles_updated_at_idx
  on public.shared_structure_profiles (updated_at desc);

alter table public.shared_structure_profiles enable row level security;

grant select on public.shared_structure_profiles to anon, authenticated;
grant insert, update, delete on public.shared_structure_profiles to authenticated;

create policy "Anyone can read shared structure profiles"
  on public.shared_structure_profiles for select to anon, authenticated
  using (true);

create policy "Authors can insert shared structure profiles"
  on public.shared_structure_profiles for insert to authenticated
  with check ((select auth.uid()) = author_id);

create policy "Authors can update their shared structure profiles"
  on public.shared_structure_profiles for update to authenticated
  using ((select auth.uid()) = author_id)
  with check ((select auth.uid()) = author_id);

create policy "Authors can delete their shared structure profiles"
  on public.shared_structure_profiles for delete to authenticated
  using ((select auth.uid()) = author_id);
