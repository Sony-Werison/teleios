-- Histórico de alterações do que é compartilhado: quem mudou, quando e o quê.
--
-- O próprio banco escreve o histórico, a cada gravação em shared_records. Assim o autor é
-- sempre a conta que gravou, e versões antigas do app também ficam registradas.

create table if not exists public.shared_history (
  id bigint generated always as identity primary key,
  owner_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  record_id text not null,
  -- Agrupadores que davam acesso ao registro antes e depois da mudança.
  parents text[] not null default '{}',
  title text not null default '',
  actor_id uuid references auth.users (id) on delete set null,
  actor_name text not null default '',
  action text not null check (action in ('shared', 'created', 'edited', 'deleted', 'restored')),
  -- [{p: caminho, in: nome do item de dentro, o: antes, n: depois, ...}]
  changes jsonb not null default '[]',
  -- Horário da edição no aparelho, quando ela só chegou depois (feita sem internet).
  made_at timestamptz,
  started_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shared_history_record_idx on public.shared_history (owner_id, kind, record_id, id desc);
create index if not exists shared_history_owner_idx on public.shared_history (owner_id, updated_at desc);

-- Só as funções abaixo leem e escrevem.
alter table public.shared_history enable row level security;
revoke all on public.shared_history from anon, authenticated;

-- Vazio de qualquer forma é a mesma coisa: campo ausente, texto vazio ou lista sem itens.
create or replace function public.history_value(p_value jsonb)
returns jsonb language sql immutable set search_path = '' as $$
  select case when p_value in ('null', '""', '[]', '{}', 'false') then null else p_value end
$$;

create or replace function public.history_is_list(p_value jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select case when jsonb_typeof(p_value) = 'array' then not exists (
    select 1 from jsonb_array_elements(p_value) e where jsonb_typeof(e) <> 'object' or coalesce(e ->> 'id', '') = '') else false end
$$;

-- Valor em um caminho; '#id' escolhe o item de uma lista.
create or replace function public.history_at(p_value jsonb, p_path text[])
returns jsonb language plpgsql immutable set search_path = '' as $$
declare v_step text;
begin
  foreach v_step in array p_path loop
    if jsonb_typeof(p_value) = 'array' then
      select e into p_value from jsonb_array_elements(p_value) e where '#' || (e ->> 'id') = v_step limit 1;
      if not found then return null; end if;
    else p_value := p_value -> v_step; end if;
  end loop;
  return p_value;
end $$;

-- O que mudou entre duas versões, campo a campo.
create or replace function public.history_changes(p_old jsonb, p_new jsonb, p_path text[] default '{}', p_in text default null)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_out jsonb := '[]';
  v_old jsonb := public.history_value(p_old);
  v_new jsonb := public.history_value(p_new);
  v_head jsonb := jsonb_strip_nulls(jsonb_build_object('p', to_jsonb(p_path), 'in', p_in));
  v_key text; v_a jsonb; v_b jsonb;
begin
  if v_old is not distinct from v_new then return v_out; end if;
  -- Desenhos, diagramas e capas: basta saber que mudaram.
  if p_path[cardinality(p_path)] ~* 'handwriting|diagram|coverurl' then
    return jsonb_build_array(v_head || '{"big": true}');
  end if;
  if cardinality(p_path) < 12 then
    -- Um item novo de uma lista fica inteiro; os outros agrupamentos são sempre abertos.
    if jsonb_typeof(coalesce(v_old, v_new)) = 'object' and jsonb_typeof(coalesce(v_new, v_old)) = 'object'
      and ((v_old is not null and v_new is not null) or cardinality(p_path) = 0 or not starts_with(p_path[cardinality(p_path)], '#')) then
      for v_key in select jsonb_object_keys(coalesce(v_old, '{}') || coalesce(v_new, '{}')) loop
        -- Datas automáticas, cópias do mesmo texto e ajustes que o app faz sozinho.
        continue when v_key ~ '(updatedAt|UpdatedAt|createdAt)$' or v_key like 'fieldContext\_%' or v_key in ('sermonOutlineText', 'structureSnapshot', 'structureProfileId', 'genreSelectionOverrides', 'sectionPassageContexts', 'position', 'amazonUrl');
        -- Ao abrir um sermão, o app numera o formato das passagens, deduz o gênero e copia respostas para cada passagem.
        continue when v_key in ('version', 'activeId') and p_path[cardinality(p_path)] = 'passages';
        continue when v_key like '%::%' and public.history_value(v_old -> v_key) is null
          and (v_key like 'form\_genre::%' or v_new -> v_key = v_new -> split_part(v_key, '::', 1));
        v_out := v_out || public.history_changes(v_old -> v_key, v_new -> v_key, p_path || v_key, p_in);
      end loop;
      return v_out;
    end if;
    if public.history_is_list(coalesce(v_old, '[]')) and public.history_is_list(coalesce(v_new, '[]')) then
      for v_key, v_a, v_b in
        select coalesce(a.e ->> 'id', b.e ->> 'id'), a.e, b.e
        from jsonb_array_elements(coalesce(v_old, '[]')) with ordinality a(e, at)
        full join jsonb_array_elements(coalesce(v_new, '[]')) with ordinality b(e, at) on a.e ->> 'id' = b.e ->> 'id'
        order by coalesce(b.at, a.at)
      loop
        v_out := v_out || public.history_changes(v_a, v_b, p_path || ('#' || v_key),
          left(coalesce(nullif(v_b ->> 'title', ''), nullif(v_b ->> 'name', ''), v_a ->> 'title', v_a ->> 'name', p_in), 200));
      end loop;
      if v_out = '[]' then v_out := jsonb_build_array(v_head || '{"order": true}'); end if;
      return v_out;
    end if;
  end if;
  if coalesce(octet_length(v_old::text), 0) > 40000 or coalesce(octet_length(v_new::text), 0) > 40000 then
    return jsonb_build_array(v_head || '{"big": true}');
  end if;
  return jsonb_build_array(v_head || jsonb_build_object('o', v_old, 'n', v_new));
end $$;

-- Soma uma mudança às que a mesma pessoa fez há pouco no mesmo registro.
create or replace function public.history_merge(p_before jsonb, p_step jsonb, p_value jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare
  v_out jsonb := p_before; v_change jsonb; v_same jsonb; v_at int; v_parent int; v_path text[];
begin
  for v_change in select * from jsonb_array_elements(p_step) loop
    v_path := array(select jsonb_array_elements_text(v_change -> 'p'));
    -- Dentro de algo que ela mesma acabou de acrescentar: vale o texto de agora.
    select i - 1 into v_parent from jsonb_array_elements(v_out) with ordinality t(c, i)
      where c ? 'n' and c -> 'o' = 'null' and jsonb_array_length(c -> 'p') < cardinality(v_path)
        and c -> 'p' = to_jsonb(v_path[1:jsonb_array_length(c -> 'p')]) limit 1;
    if v_parent is not null then
      v_same := public.history_at(p_value, array(select jsonb_array_elements_text(v_out -> v_parent -> 'p')));
      v_out := jsonb_set(v_out, array[v_parent::text, 'n'], coalesce(v_same, 'null'));
      continue;
    end if;
    select i - 1, c into v_at, v_same from jsonb_array_elements(v_out) with ordinality t(c, i) where c -> 'p' = v_change -> 'p' limit 1;
    -- Retirado por inteiro: as mudanças de dentro dele deixam de importar.
    if v_change -> 'n' = 'null' then
      v_out := coalesce((select jsonb_agg(c order by i) from jsonb_array_elements(v_out) with ordinality t(c, i)
        where not (jsonb_array_length(c -> 'p') > cardinality(v_path) and (array(select jsonb_array_elements_text(c -> 'p')))[1:cardinality(v_path)] = v_path)), '[]');
      select i - 1 into v_at from jsonb_array_elements(v_out) with ordinality t(c, i) where c -> 'p' = v_change -> 'p' limit 1;
    end if;
    if v_at is null then
      if jsonb_array_length(v_out) < 200 then v_out := v_out || jsonb_build_array(v_change);
      elsif not v_out @> '[{"more": true}]' then v_out := v_out || '[{"p": [], "more": true}]'; end if;
    elsif v_change ? 'n' and v_same ? 'n' then
      if v_same -> 'o' = v_change -> 'n' then v_out := v_out - v_at; -- voltou ao que era
      else
        -- mixed: outra pessoa mexeu no mesmo campo no meio, e o texto final é dos dois.
        v_out := jsonb_set(v_out, array[v_at::text], v_same || jsonb_build_object('n', v_change -> 'n')
          || case when v_same -> 'n' <> v_change -> 'o' then '{"mixed": true}'::jsonb else '{}' end);
      end if;
    else v_out := jsonb_set(v_out, array[v_at::text], v_change);
    end if;
  end loop;
  return v_out;
end $$;

create or replace function public.log_shared_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_old jsonb; v_parents text[] := new.parents; v_action text; v_changes jsonb := '[]'; v_made timestamptz;
  v_last public.shared_history; v_name text; v_stamp text; v_value jsonb := new.value; v_title text;
begin
  if tg_op = 'INSERT' then
    if new.deleted then return null; end if;
    v_action := case when new.updated_by = new.owner_id then 'shared' else 'created' end;
  else
    v_old := old.value;
    -- Uma mudança que leva o registro para outro lugar só aparece para quem via os dois.
    v_parents := array(select p from unnest(old.parents) p where p = any (new.parents));
    v_action := case when new.deleted and not old.deleted then 'deleted' when old.deleted and not new.deleted then 'restored' else 'edited' end;
  end if;
  v_title := left(coalesce(nullif(coalesce(v_value, v_old) ->> 'title', ''), coalesce(v_value, v_old) ->> 'name', ''), 300);

  if v_action = 'edited' then
    -- Uma falha ao comparar não impede a gravação nem esconde quem gravou.
    begin
      v_changes := public.history_changes(v_old, v_value);
      if v_changes = '[]' then return null; end if;
    exception when others then v_changes := '[{"p": [], "more": true}]';
    end;
    v_stamp := coalesce(v_value ->> 'updatedAt', v_value #>> '{content,updatedAt}');
    if v_stamp is distinct from coalesce(v_old ->> 'updatedAt', v_old #>> '{content,updatedAt}') then
      begin
        v_made := v_stamp::timestamptz;
        if v_made > now() - interval '5 minutes' then v_made := null; end if;
      exception when others then v_made := null;
      end;
    end if;
    -- Quem escreve sem parar gera uma entrada só, mesmo com outra pessoa editando ao mesmo tempo.
    select * into v_last from public.shared_history h
      where h.owner_id = new.owner_id and h.kind = new.kind and h.record_id = new.record_id and h.actor_id = new.updated_by
      order by h.id desc limit 1;
    if v_last.action = 'edited' and v_last.updated_at > now() - interval '10 minutes' and v_last.started_at > now() - interval '1 hour'
      and (v_last.made_at is null) = (v_made is null) then
      begin
        v_changes := public.history_merge(v_last.changes, v_changes, v_value);
      exception when others then v_changes := v_last.changes || '[{"p": [], "more": true}]';
      end;
      if v_changes = '[]' then delete from public.shared_history where id = v_last.id;
      else
        update public.shared_history set changes = v_changes, title = v_title, updated_at = now(),
          parents = array(select p from unnest(v_last.parents) p where p = any (v_parents))
        where id = v_last.id;
      end if;
      return null;
    end if;
  end if;

  select left(coalesce(nullif(trim(u.raw_user_meta_data ->> 'full_name'), ''), nullif(trim(u.raw_user_meta_data ->> 'name'), ''), split_part(u.email, '@', 1)), 120)
    into v_name from auth.users u where u.id = new.updated_by;
  insert into public.shared_history (owner_id, kind, record_id, parents, title, actor_id, actor_name, action, changes, made_at)
  values (new.owner_id, new.kind, new.record_id, v_parents, v_title, new.updated_by, coalesce(v_name, ''), v_action, v_changes, v_made);
  -- Ficam as 100 entradas mais novas de cada registro.
  delete from public.shared_history h where h.owner_id = new.owner_id and h.kind = new.kind and h.record_id = new.record_id
    and h.id <= (select o.id from public.shared_history o where o.owner_id = new.owner_id and o.kind = new.kind and o.record_id = new.record_id order by o.id desc offset 100 limit 1);
  return null;
end $$;

drop trigger if exists log_shared_change on public.shared_records;
create trigger log_shared_change after insert or update on public.shared_records
  for each row execute function public.log_shared_change();

-- O dono vê tudo. Quem recebeu vê o que aconteceu desde o convite, no que o convite alcança:
-- o que o dono apagou antes de compartilhar continua só dele.
-- Sem p_record, traz a atividade recente de tudo; com um caderno, categoria ou pessoa, inclui o que há dentro.
create or replace function public.read_shared_history(
  p_owner uuid default null, p_kind text default null, p_record text default null,
  p_before timestamptz default null, p_before_id bigint default null, p_limit int default 30)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(q) order by q.updated_at desc, q.id desc), '[]') from (
    select h.id, h.owner_id, h.kind, h.record_id, h.title, h.actor_id, h.actor_name, h.action, h.changes, h.made_at, h.updated_at
    from public.shared_history h
    where (h.owner_id = (select auth.uid()) or exists (
        select 1 from public.content_shares s
        where s.owner_id = h.owner_id and s.kind = h.kind and s.invitee_id = (select auth.uid()) and s.status = 'accepted'
          and s.created_at <= h.started_at
          and (s.item_id = '' or s.item_id = h.record_id or s.item_id = any (h.parents))))
      and (p_owner is null or h.owner_id = p_owner) and (p_kind is null or h.kind = p_kind)
      and (case when p_record is null then h.action <> 'shared' else h.record_id = p_record or p_record = any (h.parents) end)
      and (p_before is null or (h.updated_at, h.id) < (p_before, coalesce(p_before_id, 0)))
    order by h.updated_at desc, h.id desc
    limit least(greatest(coalesce(p_limit, 30), 1), 100)
  ) q
$$;

revoke all on function public.history_value(jsonb) from public, anon, authenticated;
revoke all on function public.history_is_list(jsonb) from public, anon, authenticated;
revoke all on function public.history_at(jsonb, text[]) from public, anon, authenticated;
revoke all on function public.history_changes(jsonb, jsonb, text[], text) from public, anon, authenticated;
revoke all on function public.history_merge(jsonb, jsonb, jsonb) from public, anon, authenticated;
revoke all on function public.log_shared_change() from public, anon, authenticated;
revoke all on function public.read_shared_history(uuid, text, text, timestamptz, bigint, int) from public, anon;
grant execute on function public.read_shared_history(uuid, text, text, timestamptz, bigint, int) to authenticated;
