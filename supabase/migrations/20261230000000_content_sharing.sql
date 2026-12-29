-- Compartilhamento de sermões, cadernos, planos, livros e oração.
--
-- user_app_state continua privada. O dono publica em shared_records apenas o
-- que compartilhou; quem recebe só lê ou altera o que um convite aceito cobre.

create table if not exists public.content_shares (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  owner_name text not null default '',
  owner_email text not null default '',
  kind text not null check (kind in ('sermon', 'notebook', 'plan', 'book', 'prayer')),
  -- Vazio compartilha tudo daquele tipo, inclusive o que for criado depois.
  item_id text not null default '' check (length(item_id) <= 300),
  title text not null default '' check (length(title) <= 300),
  invitee_email text not null check (invitee_email = lower(invitee_email) and length(invitee_email) <= 320),
  invitee_id uuid references auth.users (id) on delete cascade,
  invitee_name text not null default '',
  role text not null default 'view' check (role in ('view', 'edit')),
  status text not null default 'pending' check (status in ('pending', 'accepted')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (owner_id, kind, item_id, invitee_email)
);

create index if not exists content_shares_invitee_idx on public.content_shares (invitee_id);
create index if not exists content_shares_email_idx on public.content_shares (invitee_email);

create table if not exists public.shared_records (
  -- Os avisos de exclusão chegam a todos só com a chave primária, então ela não revela nada.
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('sermon', 'notebook', 'plan', 'book', 'prayer')),
  record_id text not null check (length(record_id) between 1 and 400),
  -- Agrupadores que também dão acesso: caderno, categoria ou pessoa.
  parents text[] not null default '{}',
  value jsonb,
  deleted boolean not null default false,
  rev bigint not null default 1,
  updated_at timestamptz not null default now(),
  updated_by uuid,
  client text not null default '',
  unique (owner_id, kind, record_id)
);

alter table public.content_shares enable row level security;
alter table public.shared_records enable row level security;

-- Toda escrita passa pelas funções abaixo.
revoke all on public.content_shares from anon, authenticated;
revoke all on public.shared_records from anon, authenticated;
grant select on public.content_shares to authenticated;
grant select on public.shared_records to authenticated;

-- E-mail confirmado de quem chama. Um cadastro sem confirmação não recebe convites.
create or replace function public.sharing_my_email()
returns text language sql stable security definer set search_path = '' as $$
  select lower(u.email) from auth.users u
  where u.id = (select auth.uid()) and u.email_confirmed_at is not null
$$;

-- Papel de quem chama sobre um registro: 'owner', 'edit', 'view' ou nulo.
create or replace function public.sharing_role(p_owner uuid, p_kind text, p_record text, p_parents text[])
returns text language sql stable security definer set search_path = '' as $$
  select case when p_owner = (select auth.uid()) then 'owner' else (
    select s.role from public.content_shares s
    where s.owner_id = p_owner and s.kind = p_kind
      and s.invitee_id = (select auth.uid()) and s.status = 'accepted'
      and (s.item_id = '' or s.item_id = p_record or s.item_id = any (p_parents))
    order by (s.role = 'edit') desc limit 1
  ) end
$$;

drop policy if exists "Participants can read shares" on public.content_shares;
create policy "Participants can read shares"
  on public.content_shares for select to authenticated
  using (
    owner_id = (select auth.uid())
    or invitee_id = (select auth.uid())
    or (status = 'pending' and invitee_email = (select public.sharing_my_email()))
  );

drop policy if exists "Participants can read shared records" on public.shared_records;
create policy "Participants can read shared records"
  on public.shared_records for select to authenticated
  using (public.sharing_role(owner_id, kind, record_id, parents) is not null);

create or replace function public.share_content(p_kind text, p_item text, p_title text, p_email text, p_role text)
returns public.content_shares language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_email text := lower(trim(coalesce(p_email, '')));
  v_user record;
  v_row public.content_shares;
begin
  if v_uid is null then raise exception 'Entre na sua conta para compartilhar.' using errcode = '42501'; end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Informe um e-mail válido.' using errcode = '22023';
  end if;
  select u.email, u.raw_user_meta_data as meta into v_user from auth.users u where u.id = v_uid;
  if v_email = lower(v_user.email) then
    raise exception 'Este é o seu próprio e-mail.' using errcode = '22023';
  end if;
  if (select count(*) from public.content_shares where owner_id = v_uid) >= 500 then
    raise exception 'Você chegou ao limite de 500 compartilhamentos.' using errcode = '22023';
  end if;
  insert into public.content_shares as s (owner_id, owner_name, owner_email, kind, item_id, title, invitee_email, role)
  values (
    v_uid,
    left(coalesce(nullif(trim(v_user.meta ->> 'full_name'), ''), nullif(trim(v_user.meta ->> 'name'), ''), split_part(v_user.email, '@', 1)), 120),
    lower(v_user.email), p_kind, coalesce(p_item, ''), left(coalesce(p_title, ''), 300), v_email, p_role
  )
  on conflict (owner_id, kind, item_id, invitee_email)
  do update set role = excluded.role, title = excluded.title, owner_name = excluded.owner_name, updated_at = now()
  returning * into v_row;
  return v_row;
end $$;

-- O dono muda a permissão, o título ou o item (quando um caderno é renomeado).
create or replace function public.update_share(p_id uuid, p_role text default null, p_title text default null, p_item text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.content_shares set
    role = coalesce(p_role, role), title = coalesce(left(p_title, 300), title),
    -- Um item não pode virar "tudo" sem um novo convite.
    item_id = case when item_id <> '' then coalesce(nullif(p_item, ''), item_id) else item_id end,
    updated_at = now()
  where id = p_id and owner_id = auth.uid();
  return found;
end $$;

create or replace function public.accept_share(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare v_name text;
begin
  select left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), nullif(trim(u.raw_user_meta_data ->> 'name'), ''), split_part(u.email, '@', 1)), 120)
    into v_name from auth.users u where u.id = auth.uid();
  update public.content_shares set status = 'accepted', invitee_id = auth.uid(), invitee_name = coalesce(v_name, ''), updated_at = now()
  where id = p_id and status = 'pending' and invitee_email = public.sharing_my_email();
  return found;
end $$;

-- O dono revoga; quem recebeu recusa ou sai.
create or replace function public.remove_share(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  delete from public.content_shares
  where id = p_id and (owner_id = auth.uid() or invitee_id = auth.uid()
    or (status = 'pending' and invitee_email = public.sharing_my_email()));
  return found;
end $$;

-- Grava um registro se ninguém o alterou desde a revisão lida; senão devolve o atual.
create or replace function public.save_shared_record(
  p_owner uuid, p_kind text, p_record text, p_parents text[], p_value jsonb, p_rev bigint, p_deleted boolean, p_client text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_uid uuid := auth.uid();
  v_row public.shared_records;
  v_role text;
  v_covered boolean;
begin
  if v_uid is null then return jsonb_build_object('status', 'denied'); end if;
  if octet_length(p_value::text) > 8000000 then return jsonb_build_object('status', 'too_large'); end if;
  -- O registro de um caderno carrega o nome dele: assim um convite não alcança outro caderno.
  if p_kind = 'notebook' and (cardinality(p_parents) is distinct from 1 or not starts_with(p_record, p_parents[1] || '|')) then
    return jsonb_build_object('status', 'denied');
  end if;
  select * into v_row from public.shared_records
    where owner_id = p_owner and kind = p_kind and record_id = p_record for update;

  if v_row.owner_id is null then
    v_role := public.sharing_role(p_owner, p_kind, p_record, p_parents);
    if v_role is null then return jsonb_build_object('status', 'denied'); end if;
    if v_role <> 'owner' and (v_role <> 'edit' or p_kind not in ('prayer', 'notebook') or p_deleted
      or (p_kind = 'prayer' and not starts_with(p_record, 'i:'))) then
      return jsonb_build_object('status', 'denied');
    end if;
    if v_role = 'owner' then
      -- Só entra aqui o que tem ao menos um convite.
      select exists (select 1 from public.content_shares s where s.owner_id = v_uid and s.kind = p_kind
        and (s.item_id = '' or s.item_id = p_record or s.item_id = any (p_parents))) into v_covered;
      if not v_covered then return jsonb_build_object('status', 'denied'); end if;
    end if;
    insert into public.shared_records (owner_id, kind, record_id, parents, value, deleted, updated_by, client)
    values (p_owner, p_kind, p_record, coalesce(p_parents, '{}'), case when p_deleted then null else p_value end, p_deleted, v_uid, left(p_client, 64))
    on conflict do nothing returning * into v_row;
    if v_row.rev is not null then return jsonb_build_object('status', 'saved', 'rev', v_row.rev); end if;
    select * into v_row from public.shared_records
      where owner_id = p_owner and kind = p_kind and record_id = p_record for update;
  end if;

  v_role := public.sharing_role(p_owner, p_kind, p_record, v_row.parents);
  if v_role is null or v_role = 'view' then return jsonb_build_object('status', 'denied'); end if;
  if v_role = 'edit' then
    -- Quem colabora não exclui, não recupera excluídos nem leva o registro para fora do que recebeu.
    if p_deleted or public.sharing_role(p_owner, p_kind, p_record, p_parents) is distinct from 'edit' then
      return jsonb_build_object('status', 'denied');
    end if;
  end if;
  if v_row.rev <> p_rev or (v_row.deleted and v_role = 'edit') then
    return jsonb_build_object('status', 'conflict', 'rev', v_row.rev, 'value', v_row.value, 'deleted', v_row.deleted, 'parents', to_jsonb(v_row.parents));
  end if;
  update public.shared_records set
    parents = coalesce(p_parents, '{}'), value = case when p_deleted then null else p_value end, deleted = p_deleted,
    rev = v_row.rev + 1, updated_at = now(), updated_by = v_uid, client = left(p_client, 64)
  where owner_id = p_owner and kind = p_kind and record_id = p_record
  returning * into v_row;
  return jsonb_build_object('status', 'saved', 'rev', v_row.rev);
end $$;

-- Sem convites, a cópia compartilhada deixa de existir.
create or replace function public.prune_shared_records()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  delete from public.shared_records r
  where r.owner_id = old.owner_id and r.kind = old.kind and not exists (
    select 1 from public.content_shares s where s.owner_id = r.owner_id and s.kind = r.kind
      and (s.item_id = '' or s.item_id = r.record_id or s.item_id = any (r.parents)));
  return null;
end $$;

drop trigger if exists prune_shared_records on public.content_shares;
create trigger prune_shared_records after delete on public.content_shares
  for each row execute function public.prune_shared_records();

revoke all on function public.sharing_my_email() from public, anon;
revoke all on function public.sharing_role(uuid, text, text, text[]) from public, anon;
revoke all on function public.share_content(text, text, text, text, text) from public, anon;
revoke all on function public.update_share(uuid, text, text, text) from public, anon;
revoke all on function public.accept_share(uuid) from public, anon;
revoke all on function public.remove_share(uuid) from public, anon;
revoke all on function public.save_shared_record(uuid, text, text, text[], jsonb, bigint, boolean, text) from public, anon;
revoke all on function public.prune_shared_records() from public, anon, authenticated;
grant execute on function public.sharing_my_email() to authenticated;
grant execute on function public.sharing_role(uuid, text, text, text[]) to authenticated;
grant execute on function public.share_content(text, text, text, text, text) to authenticated;
grant execute on function public.update_share(uuid, text, text, text) to authenticated;
grant execute on function public.accept_share(uuid) to authenticated;
grant execute on function public.remove_share(uuid) to authenticated;
grant execute on function public.save_shared_record(uuid, text, text, text[], jsonb, bigint, boolean, text) to authenticated;

do $$
declare v_table text;
begin
  foreach v_table in array array['content_shares', 'shared_records'] loop
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = v_table) then
      execute format('alter publication supabase_realtime add table public.%I', v_table);
    end if;
  end loop;
end $$;
