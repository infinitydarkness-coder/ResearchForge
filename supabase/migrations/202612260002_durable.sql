-- Only the verified API worker can write collected records or estimated costs.
create schema if not exists rf_private;
revoke all on schema rf_private from public,anon;
grant usage on schema rf_private to authenticated;
create table rf_private.worker(singleton boolean primary key default true check(singleton), digest text not null);
revoke all on rf_private.worker from public,anon,authenticated;
alter table rf_private.worker enable row level security;
revoke insert, update, delete on public.research_jobs from authenticated;
alter table public.usage_logs drop constraint usage_logs_owner_id_session_id_fkey;
alter table public.usage_logs add foreign key(owner_id) references auth.users(id) on delete cascade;
create index usage_time on public.usage_logs(created_at);
create index jobs_time on public.research_jobs(owner_id,updated_at desc);
create index history_time on public.research_sessions(owner_id,updated_at desc);

create function rf_private.record_event(proof text, sid uuid, event text, item jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare who uuid:=auth.uid(); previous jsonb; total bigint; recent int;
begin
  if who is null or not exists(select from rf_private.worker where digest=encode(sha256(convert_to(proof,'UTF8')),'hex')) then
    raise exception 'denied' using errcode='42501';
  end if;
  if event='reserve' then
    perform pg_advisory_xact_lock(5177026);
    select coalesce(sum((payload->>'mills')::bigint),0),count(*) filter(where created_at>now()-interval '1 minute')
      into total,recent from public.usage_logs;
    if recent >= (item->>'rpm')::int then return '"rate_limited"'; end if;
    if (item->>'mills')::int<=0 or total+(item->>'mills')::int>(item->>'budget')::bigint then return '"budget_exceeded"'; end if;
    insert into public.usage_logs(owner_id,session_id,id,payload) values(who,sid,gen_random_uuid()::text,item-'budget'-'rpm');
  elsif event='job' then
    if item->>'id' is distinct from sid::text then raise exception 'invalid_job'; end if;
    if item->>'stage'='queued' then
      insert into public.research_sessions(owner_id,id,snapshot)
      values(who,sid,item||jsonb_build_object('answers','[]'::jsonb,'time',floor(extract(epoch from now())*1000)));
    end if;
    select payload into previous from public.research_jobs where owner_id=who and session_id=sid and id='current' for update;
    if previous->>'stage' in ('completed','failed','cancelled') then return previous; end if;
    insert into public.research_jobs as j(owner_id,session_id,id,payload) values(who,sid,'current',item)
      on conflict(owner_id,session_id,id) do update set payload=excluded.payload;
    update public.research_sessions set snapshot=snapshot||item where owner_id=who and id=sid;
    return item;
  else raise exception 'invalid_event'; end if;
  return '"ok"';
end $$;
revoke all on function rf_private.record_event(text,uuid,text,jsonb) from public,anon;
grant execute on function rf_private.record_event(text,uuid,text,jsonb) to authenticated;
create function public.rf_event(proof text,sid uuid,event text,item jsonb)
returns jsonb language sql security invoker set search_path='' as $$
  select rf_private.record_event(proof,sid,event,item)
$$;
revoke all on function public.rf_event(text,uuid,text,jsonb) from public,anon;
grant execute on function public.rf_event(text,uuid,text,jsonb) to authenticated;

create function public.rf_stats() returns jsonb language sql stable security invoker set search_path='' as $$
  select jsonb_build_object('requests',count(*),'mills',coalesce(sum((payload->>'mills')::bigint),0),
  'jobs',(select count(*) from public.research_jobs),'reports',(select count(*) from public.reports))
  from public.usage_logs
$$;
revoke all on function public.rf_stats() from public,anon;
grant execute on function public.rf_stats() to authenticated;

-- Index the editable snapshot for library queries. Never read it as a trusted job.
create function rf_private.index_snapshot() returns trigger language plpgsql security invoker set search_path='' as $$
declare r jsonb:=new.snapshot->'result'; u uuid:=new.owner_id; s uuid:=new.id; t text;
begin
  if tg_op='UPDATE' and old.snapshot->'result' is not distinct from r then return new; end if;
  foreach t in array array['sources','claims','evidence','citations','research_gaps','contradictions','graph_nodes','graph_edges'] loop
    execute format('delete from public.%I where owner_id=$1 and session_id=$2',t) using u,s;
  end loop;
  if jsonb_typeof(r) is distinct from 'object' then return new; end if;
  insert into public.sources(owner_id,session_id,id,payload)
    select u,s,x->>'id',x-'passages' from jsonb_array_elements(r->'sources') x;
  insert into public.evidence(owner_id,session_id,id,payload)
    select u,s,(x->>'id')||'.'||n,p||jsonb_build_object('source_id',x->'id') from jsonb_array_elements(r->'sources') x
    cross join lateral jsonb_array_elements(x->'passages') with ordinality a(p,n);
  insert into public.claims(owner_id,session_id,id,payload)
    select u,s,n::text,x from jsonb_array_elements(r->'findings') with ordinality a(x,n);
  insert into public.citations(owner_id,session_id,id,payload)
    select u,s,n||'.'||m,jsonb_build_object('finding',n,'source_id',v) from jsonb_array_elements(r->'findings') with ordinality a(x,n)
    cross join lateral jsonb_array_elements(x->'source_ids') with ordinality b(v,m);
  insert into public.research_gaps(owner_id,session_id,id,payload)
    select u,s,n::text,x from jsonb_array_elements(r->'candidate_gaps') with ordinality a(x,n);
  insert into public.contradictions(owner_id,session_id,id,payload)
    select u,s,n::text,x from jsonb_array_elements(coalesce(r->'conflicts','[]')||coalesce(r->'disagreements','[]')) with ordinality a(x,n);
  return new;
end $$;
create trigger index_record after insert or update of snapshot on public.research_sessions for each row execute function rf_private.index_snapshot();

create function public.rf_graph(sid uuid, document jsonb) returns void language plpgsql security invoker set search_path='' as $$
declare who uuid:=auth.uid();
begin
  if octet_length(document::text)>10000000 then raise exception 'oversized_graph';end if;
  delete from public.graph_edges where owner_id=who and session_id=sid;
  delete from public.graph_nodes where owner_id=who and session_id=sid;
  insert into public.graph_nodes(owner_id,session_id,id,payload) select who,sid,n->>'id',n from jsonb_array_elements(document->'nodes') n;
  insert into public.graph_edges(owner_id,session_id,id,payload) select who,sid,e->>'id',e from jsonb_array_elements(document->'edges') e;
end $$;
revoke all on function public.rf_graph(uuid,jsonb) from public,anon;
grant execute on function public.rf_graph(uuid,jsonb) to authenticated;

-- A save from another tab must not silently erase a newly queued job.
create function rf_private.guard_history() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if exists(select from public.research_jobs where owner_id=old.owner_id and session_id=old.id)
    and not coalesce((select (preferences->>'rf.removed')::jsonb ? old.id::text from public.profiles where owner_id=old.owner_id),false)
    then return null; end if;
  return old;
end $$;
create trigger guard_history before delete on public.research_sessions for each row execute function rf_private.guard_history();

create function rf_private.merge_job() returns trigger language plpgsql security invoker set search_path='' as $$
declare j jsonb;
begin
  select payload into j from public.research_jobs where owner_id=new.owner_id and session_id=new.id and id='current';
  if found then new.snapshot=new.snapshot||j; end if;
  return new;
end $$;
create trigger merge_job before update of snapshot on public.research_sessions for each row execute function rf_private.merge_job();
revoke execute on all functions in schema rf_private from public,anon;
