create table if not exists public.user_app_state (
  user_id uuid not null references auth.users (id) on delete cascade,
  storage_key text not null check (storage_key like 'canvas-biblico-%'),
  value text,
  updated_at timestamptz not null default now(),
  primary key (user_id, storage_key)
);

alter table public.user_app_state enable row level security;

grant select, insert, update, delete on public.user_app_state to authenticated;

create policy "Users can read their own app state"
  on public.user_app_state for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "Users can insert their own app state"
  on public.user_app_state for insert to authenticated
  with check ((select auth.uid()) = user_id);

create policy "Users can update their own app state"
  on public.user_app_state for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

create policy "Users can delete their own app state"
  on public.user_app_state for delete to authenticated
  using ((select auth.uid()) = user_id);

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'user_app_state'
     ) then
    alter publication supabase_realtime add table public.user_app_state;
  end if;
end
$$;
