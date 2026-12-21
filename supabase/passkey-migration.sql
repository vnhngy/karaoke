-- Admin-Anmeldung über Sitzungen (statt Passwort im Browser zu speichern) + Passkeys
create table if not exists public.karapro_admin_sess (h text primary key, exp timestamptz not null, created_at timestamptz not null default now());
create table if not exists public.karapro_passkeys (id text primary key, pub text not null, counter bigint not null default 0, name text not null default 'Passkey', created_at timestamptz not null default now(), last_used timestamptz);
create table if not exists public.karapro_pk_chal (ch text primary key, kind text not null, at timestamptz not null default now());
alter table public.karapro_admin_sess enable row level security;
alter table public.karapro_passkeys enable row level security;
alter table public.karapro_pk_chal enable row level security;
revoke all on public.karapro_admin_sess, public.karapro_passkeys, public.karapro_pk_chal from anon, authenticated;

create or replace function public.karapro_tok_hash(t text) returns text language sql immutable set search_path = public, extensions as $$
  select encode(extensions.digest(t, 'sha256'), 'hex') $$;
revoke all on function public.karapro_tok_hash(text) from public, anon, authenticated;

-- Sitzung gültig? (kt1.… = Sitzung aus Passwort- oder Passkey-Anmeldung)
create or replace function public.karapro_sess_ok(t text) returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(t, '') like 'kt1.%' and exists (select 1 from public.karapro_admin_sess s where s.h = public.karapro_tok_hash(t) and s.exp > now()) $$;
revoke all on function public.karapro_sess_ok(text) from public, anon, authenticated;

create or replace function public.karapro_admin_ok(pw text)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare h text; hd json; v_ip text;
begin
  if coalesce(pw, '') like 'kt1.%' then
    if public.karapro_sess_ok(pw) then return 'ok'; end if;
    return 'abgelaufen';
  end if;
  begin hd := nullif(current_setting('request.headers', true), '')::json; exception when others then hd := null; end;
  v_ip := md5(coalesce(hd->>'cf-connecting-ip', split_part(coalesce(hd->>'x-forwarded-for', ''), ',', 1), ''));
  delete from public.karapro_admin_fail where at < now() - interval '15 minutes';
  if (select count(*) from public.karapro_admin_fail f where f.ip = v_ip) >= 10
     or (select count(*) from public.karapro_admin_fail) >= 300 then return 'gesperrt'; end if;
  select pw_hash into h from public.karapro_admin where id = 1;
  if h is null or pw is null or crypt(pw, h) <> h then
    insert into public.karapro_admin_fail(at, ip) values (now(), v_ip);
    return 'falsch';
  end if;
  return 'ok';
end $$;
revoke all on function public.karapro_admin_ok(text) from public, anon, authenticated;

create or replace function public.karapro_admin(pw text, action text, k text default null, person text default null, on_ boolean default null, newpw text default null)
returns json language plpgsql security definer set search_path = public, extensions as $$
declare s text := public.karapro_admin_ok(pw); nk text; tok text;
begin
  if s <> 'ok' then return json_build_object('error', s); end if;
  if action = 'login' then
    -- Passwort gegen eine Sitzung tauschen: der Browser merkt sich nur noch die Sitzung, nie das Passwort
    tok := 'kt1.' || translate(encode(gen_random_bytes(32), 'base64'), '+/=', '-_');
    delete from public.karapro_admin_sess where exp < now();
    insert into public.karapro_admin_sess(h, exp) values (public.karapro_tok_hash(tok), now() + case when coalesce(on_, false) then interval '30 days' else interval '12 hours' end);
    return json_build_object('ok', true, 'token', tok);
  elsif action = 'logout' then
    delete from public.karapro_admin_sess where h = public.karapro_tok_hash(pw);
    return json_build_object('ok', true);
  elsif action = 'create' then
    if coalesce(trim(person), '') = '' then return json_build_object('error', 'name'); end if;
    nk := public.karapro_new_key(left(trim(person), 40));
    return json_build_object('ok', true, 'key', nk);
  elsif action = 'pw' then
    if coalesce(pw, '') like 'kt1.%' then return json_build_object('error', 'falsch'); end if;   -- nur mit echtem Passwort
    if newpw is null or length(newpw) < 8 then return json_build_object('error', 'kurz'); end if;
    update public.karapro_admin set pw_hash = crypt(newpw, gen_salt('bf', 10)) where id = 1;
    delete from public.karapro_admin_sess;   -- alle Geräte abmelden
    return json_build_object('ok', true);
  elsif action = 'pklist' then
    return json_build_object('ok', true, 'passkeys', coalesce((select json_agg(json_build_object('id', id, 'name', name, 'created_at', created_at, 'last_used', last_used) order by created_at) from public.karapro_passkeys), '[]'::json));
  elsif action = 'pkdel' then
    delete from public.karapro_passkeys where id = k;
    return json_build_object('ok', true);
  elsif action = 'set' then
    update public.karapro_keys set active = on_ where key = k;
  elsif action = 'unbind' then
    update public.karapro_keys set device = null, bound_at = null where key = k;
  elsif action = 'delete' then
    delete from public.karapro_keys where key = k;
  elsif action = 'link' then
    if coalesce(person, '') = '' or person = k then update public.karapro_keys set link = null where key = k;
    elsif exists (select 1 from public.karapro_keys where key = person and link is null) then
      update public.karapro_keys set link = person where key = k;
      update public.karapro_keys set link = null where link = k;
    else return json_build_object('error', 'link'); end if;
  elsif action <> 'list' then
    return json_build_object('error', 'action');
  end if;
  return json_build_object('ok', true, 'keys', coalesce((select json_agg(json_build_object('key', key, 'name', name, 'active', active, 'created_at', created_at, 'last_used', last_used, 'bound', device is not null, 'bound_at', bound_at, 'multi', multi, 'link', link) order by created_at desc) from public.karapro_keys), '[]'::json));
end $$;

-- Nur für die Edge Function (service_role)
create or replace function public.karapro_pk_admin_ok(pw text) returns text language sql security definer set search_path = public as $$
  select case when public.karapro_sess_ok(pw) then 'ok' else 'falsch' end $$;
create or replace function public.karapro_pk_list_ids() returns text[] language sql security definer set search_path = public as $$
  select coalesce(array_agg(id), '{}') from public.karapro_passkeys $$;
create or replace function public.karapro_pk_add_challenge(ch text, kind text) returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from public.karapro_pk_chal c where c.at < now() - interval '5 minutes';
  if (select count(*) from public.karapro_pk_chal) >= 300 then return false; end if;
  insert into public.karapro_pk_chal(ch, kind) values (left(karapro_pk_add_challenge.ch, 200), karapro_pk_add_challenge.kind) on conflict do nothing;
  return true;
end $$;
create or replace function public.karapro_pk_take_challenge(ch text, kind text) returns boolean language plpgsql security definer set search_path = public as $$
declare n int;
begin
  delete from public.karapro_pk_chal c where c.ch = karapro_pk_take_challenge.ch and c.kind = karapro_pk_take_challenge.kind and c.at > now() - interval '5 minutes';
  get diagnostics n = row_count;
  return n > 0;
end $$;
create or replace function public.karapro_pk_save(cid text, pub text, cnt bigint, nm text) returns boolean language sql security definer set search_path = public as $$
  insert into public.karapro_passkeys(id, pub, counter, name) values (cid, pub, coalesce(cnt, 0), coalesce(nullif(trim(nm), ''), 'Passkey'))
  on conflict (id) do update set pub = excluded.pub, counter = excluded.counter, name = excluded.name returning true $$;
create or replace function public.karapro_pk_get(cid text) returns json language sql stable security definer set search_path = public as $$
  select json_build_object('id', id, 'pub', pub, 'counter', counter, 'name', name) from public.karapro_passkeys where id = cid $$;
create or replace function public.karapro_pk_use(cid text, cnt bigint) returns boolean language sql security definer set search_path = public as $$
  update public.karapro_passkeys set counter = greatest(counter, coalesce(cnt, 0)), last_used = now() where id = cid returning true $$;
create or replace function public.karapro_pk_add_session(h text, days float8) returns boolean language plpgsql security definer set search_path = public as $$
begin
  delete from public.karapro_admin_sess s where s.exp < now();
  insert into public.karapro_admin_sess(h, exp) values (karapro_pk_add_session.h, now() + make_interval(secs => least(greatest(days, 0.01), 30) * 86400));
  return true;
end $$;
do $$ declare f text; begin
  foreach f in array array['karapro_pk_admin_ok(text)','karapro_pk_list_ids()','karapro_pk_add_challenge(text,text)','karapro_pk_take_challenge(text,text)','karapro_pk_save(text,text,bigint,text)','karapro_pk_get(text)','karapro_pk_use(text,bigint)','karapro_pk_add_session(text,float8)'] loop
    execute 'revoke all on function public.' || f || ' from public, anon, authenticated';
    execute 'grant execute on function public.' || f || ' to service_role';
  end loop;
end $$;
