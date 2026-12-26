-- After applying: insert the SHA-256 hex of your own SCANCLEAR_DB_TOKEN into scanclear_private.server_token.
create schema if not exists scanclear_private;
revoke all on schema scanclear_private from public, anon, authenticated;
create table scanclear_private.server_token (id int primary key default 1 check (id = 1), token_hash text not null);

create table public.visitors (visitor_id uuid primary key, created_at timestamptz not null default now(), updated_at timestamptz not null default now(), meta jsonb not null default '{}');
create index visitors_updated_idx on public.visitors(updated_at);

create table public.requests (visitor_id uuid not null references public.visitors on delete cascade, id text not null, created_at timestamptz not null, label text, member_id text, patient_alias text, payer_id text, cpt text, icd10 text, service_date timestamptz, setting text, urgency text, note_text text check (char_length(note_text) <= 3000), note_date timestamptz, therapy_days int, red_flag text, implant text, egfr numeric, status text check (status in ('DRAFT','READY','NEEDS_FIX','ESCALATED','SUBMITTED','APPROVED','DENIED','APPEALED')), received_at timestamptz, due_at timestamptz, is_synthetic boolean not null default true, corrects_id text, user_submitted boolean not null default false, primary key (visitor_id, id));
create table public.payers (visitor_id uuid not null references public.visitors on delete cascade, id text not null, created_at timestamptz not null, name text, type text, standard_hours int, expedited_hours int, cms_rule_applies boolean, primary key (visitor_id, id));
create table public.coverage (visitor_id uuid not null references public.visitors on delete cascade, id text not null, created_at timestamptz not null, member_id text, payer_id text, start_date timestamptz, end_date timestamptz, primary key (visitor_id, id));
create table public.documents (visitor_id uuid not null references public.visitors on delete cascade, id text not null, created_at timestamptz not null, request_id text, type text, present boolean, date timestamptz, primary key (visitor_id, id));
create table public.rules (visitor_id uuid not null references public.visitors on delete cascade, id text not null, created_at timestamptz not null, code text, title text, condition text, outcome text, risk_points int, threshold numeric, unit text, version int, source text, active boolean, regions jsonb, safety boolean, primary key (visitor_id, id));
create table public.decisions (visitor_id uuid not null references public.visitors on delete cascade, id text not null, created_at timestamptz not null, request_id text, agent text, engine text check (engine in ('ai','rules')), output_json jsonb, rule_codes jsonb, risk int, confidence numeric, human_action text, human_reason text, primary key (visitor_id, id));
create table public.denials (visitor_id uuid not null references public.visitors on delete cascade, id text not null, created_at timestamptz not null, request_id text, reason text, letter_deadline timestamptz, suggested_path text, path_reason text, draft text, handled text, primary key (visitor_id, id));
create table public.audit_log (visitor_id uuid not null references public.visitors on delete cascade, id text not null, created_at timestamptz not null, seq int not null, actor_role text, action text, entity text, entity_id text, before text, after text, time text, prev_hash text, hash text, primary key (visitor_id, id));
create table public.eval_cases (visitor_id uuid not null references public.visitors on delete cascade, id text not null, created_at timestamptz not null, request_id text, expected_decision text, expected_risk int, expected_rules jsonb, actual text, passed boolean, run_at timestamptz, source text, accepted boolean, primary key (visitor_id, id));

do $$ declare t text; begin
  foreach t in array array['visitors','requests','payers','coverage','documents','rules','decisions','denials','audit_log','eval_cases'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
  end loop;
end $$;

create function scanclear_private.block_update() returns trigger language plpgsql set search_path = '' as $$ begin raise exception 'audit_log is append-only'; end $$;
create trigger audit_append_only before update on public.audit_log for each row execute function scanclear_private.block_update();

create function scanclear_private.check_token(p_token text) returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_token is null or not exists (select 1 from scanclear_private.server_token where token_hash = encode(sha256(convert_to(p_token, 'utf8')), 'hex')) then
    raise exception 'not allowed' using errcode = '42501';
  end if;
end $$;

create function public.sc_save(p_token text, p_visitor uuid, p_payload jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare t text; v jsonb := jsonb_build_object('visitor_id', p_visitor);
begin
  perform scanclear_private.check_token(p_token);
  if octet_length(p_payload::text) > 1500000 then raise exception 'payload too large'; end if;
  delete from public.visitors where updated_at < now() - interval '30 days';
  insert into public.visitors(visitor_id, meta) values (p_visitor, coalesce(p_payload->'meta', '{}'))
    on conflict (visitor_id) do update set meta = excluded.meta, updated_at = now();
  foreach t in array array['requests','payers','coverage','documents','rules','decisions','denials','eval_cases'] loop
    execute format('delete from public.%I where visitor_id = $1', t) using p_visitor;
    execute format('insert into public.%I select (jsonb_populate_record(null::public.%I, x || $1)).* from jsonb_array_elements($2) x', t, t)
      using v, coalesce(p_payload->t, '[]'::jsonb);
  end loop;
  insert into public.audit_log select (jsonb_populate_record(null::public.audit_log, x || v)).* from jsonb_array_elements(coalesce(p_payload->'audit_log', '[]'::jsonb)) x
    on conflict (visitor_id, id) do nothing;
end $$;

create function public.sc_load(p_token text, p_visitor uuid) returns jsonb language plpgsql security definer set search_path = '' as $$
declare t text; rows jsonb; res jsonb;
begin
  perform scanclear_private.check_token(p_token);
  select jsonb_build_object('meta', meta) into res from public.visitors where visitor_id = p_visitor;
  if res is null then return null; end if;
  foreach t in array array['requests','payers','coverage','documents','rules','decisions','denials','audit_log','eval_cases'] loop
    execute format('select coalesce(jsonb_agg(to_jsonb(x) - ''visitor_id''), ''[]''::jsonb) from public.%I x where visitor_id = $1', t) into rows using p_visitor;
    res := res || jsonb_build_object(t, rows);
  end loop;
  return res;
end $$;

create function public.sc_delete(p_token text, p_visitor uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform scanclear_private.check_token(p_token);
  delete from public.visitors where visitor_id = p_visitor;
end $$;
revoke all on function scanclear_private.check_token(text), scanclear_private.block_update() from public, anon, authenticated;
revoke all on function public.sc_save(text,uuid,jsonb), public.sc_load(text,uuid), public.sc_delete(text,uuid) from public, authenticated;
grant execute on function public.sc_save(text,uuid,jsonb), public.sc_load(text,uuid), public.sc_delete(text,uuid) to anon;
