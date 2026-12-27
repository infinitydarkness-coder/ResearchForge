-- User-owned workspace snapshots are editable and never attest to a provider result.
create function public.rf_touch() returns trigger language plpgsql set search_path='' as $$
begin new.updated_at=now(); return new; end $$;

create table public.profiles (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 0 check (revision >= 0),
  preferences jsonb not null default '{}' check (jsonb_typeof(preferences)='object')
);
create table public.research_projects (
  owner_id uuid references auth.users(id) on delete cascade,
  id uuid default gen_random_uuid(),
  name text not null check(length(name) between 1 and 200),
  primary key(owner_id,id)
);
create table public.research_sessions (
  owner_id uuid references auth.users(id) on delete cascade,
  id uuid, project_id uuid,
  snapshot jsonb not null check(jsonb_typeof(snapshot)='object' and snapshot ? 'id' and snapshot->>'id'=id::text),
  primary key(owner_id,id),
  foreign key(owner_id,project_id) references public.research_projects(owner_id,id) on delete cascade
);
create index sessions_project on public.research_sessions(owner_id,project_id);

do $$
declare t text;
begin
  foreach t in array array['research_jobs','sources','evidence','claims','citations','research_gaps','contradictions','graph_nodes','graph_edges','reports','usage_logs'] loop
    execute format('create table public.%I (
      owner_id uuid, session_id uuid, id text check(length(id) between 1 and 200),
      payload jsonb not null check(jsonb_typeof(payload)=''object''),
      primary key(owner_id,session_id,id),
      foreign key(owner_id,session_id) references public.research_sessions(owner_id,id) on delete cascade
    )',t);
  end loop;
  foreach t in array array['profiles','research_projects','research_sessions','research_jobs','sources','evidence','claims','citations','research_gaps','contradictions','graph_nodes','graph_edges','reports','usage_logs'] loop
    execute format('alter table public.%I add created_at timestamptz not null default now(), add updated_at timestamptz not null default now()',t);
    execute format('create trigger touch before update on public.%I for each row execute function public.rf_touch()',t);
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public,anon,authenticated',t);
    execute format('grant select,insert,update,delete on public.%I to authenticated',t);
    execute format('create policy own_rows on public.%I to authenticated using ((select auth.uid())=owner_id) with check ((select auth.uid())=owner_id)',t);
  end loop;
end $$;
-- Usage telemetry cannot be submitted by clients or used to adjust spend limits.
revoke insert,update,delete on public.usage_logs from authenticated;

create function public.rf_read() returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('revision',coalesce(p.revision,0),'preferences',coalesce(p.preferences,'{}'),
    'sessions',coalesce((select jsonb_agg(snapshot order by snapshot->'time' desc,id) from public.research_sessions where owner_id=u.uid and project_id is null),'[]'))
  from (select auth.uid() uid) u left join public.profiles p on p.owner_id=u.uid
$$;
create function public.rf_save(expected bigint, sessions jsonb, preferences jsonb)
returns bigint language plpgsql security invoker set search_path='' as $$
declare who uuid:=auth.uid(); v bigint;
begin
  if who is null or sessions is null or jsonb_typeof(sessions)<>'array' or jsonb_array_length(sessions)>100
    or octet_length(sessions::text)+octet_length(preferences::text)>10000000 then
    raise exception 'invalid_workspace';
  end if;
  insert into public.profiles(owner_id) values(who) on conflict do nothing;
  update public.profiles set revision=revision+1,preferences=rf_save.preferences
    where owner_id=who and revision=expected returning revision into v;
  if not found then raise exception 'stale_workspace'; end if;
  delete from public.research_sessions s where owner_id=who and project_id is null
    and not exists(select from jsonb_array_elements(sessions) j where j->>'id'=s.id::text);
  insert into public.research_sessions as s(owner_id,id,snapshot)
    select who,(j->>'id')::uuid,j from jsonb_array_elements(sessions) j
    on conflict(owner_id,id) do update set snapshot=excluded.snapshot where s.project_id is null and s.snapshot is distinct from excluded.snapshot;
  return v;
end $$;
revoke execute on function public.rf_save(bigint,jsonb,jsonb),public.rf_read(),public.rf_touch() from public,anon;
grant execute on function public.rf_save(bigint,jsonb,jsonb),public.rf_read() to authenticated;
