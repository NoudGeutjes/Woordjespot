-- =====================================================================
-- Woordjespot – database-opzet voor Supabase
-- Plak dit hele bestand in Supabase → SQL Editor → New query → Run.
-- Je kunt het later opnieuw draaien: bestaande gegevens blijven staan.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- tabellen ----------
create table if not exists public.families (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'Ons gezin',
  join_code   text not null unique,          -- voor de telefoons van de kinderen
  parent_code text not null unique,          -- voor een tweede ouder
  settings    jsonb not null default '{"dailyCap":150,"team":{"enabled":true,"goal":800,"prize":"Samen naar de film","spent":0}}',
  created_at  timestamptz not null default now()
);

-- pincode staat apart en is voor niemand rechtstreeks leesbaar
create table if not exists public.family_secrets (
  family_id uuid primary key references public.families on delete cascade,
  pin_hash  text not null
);

create table if not exists public.members (
  user_id    uuid primary key references auth.users on delete cascade,
  family_id  uuid not null references public.families on delete cascade,
  role       text not null check (role in ('parent','device')),
  created_at timestamptz not null default now()
);

create table if not exists public.kids (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families on delete cascade,
  name       text not null,
  color      int  not null default 0,
  avatar     text not null default '🙂',
  photo      text,
  langs      text[] not null default '{en}',
  goal       int  not null default 300,
  prize      text not null default 'Zak pepernoten',
  sort       int  not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.lists (
  id         uuid primary key default gen_random_uuid(),
  family_id  uuid not null references public.families on delete cascade,
  kid_id     uuid references public.kids on delete cascade,   -- leeg = voor alle kinderen
  lang       text not null,
  title      text not null,
  words      jsonb not null default '[]',
  active     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.progress (
  kid_id     uuid primary key references public.kids on delete cascade,
  family_id  uuid not null references public.families on delete cascade,
  data       jsonb not null default '{}',
  admin_rev  int  not null default 0,
  updated_at timestamptz not null default now()
);

create index if not exists kids_family_idx  on public.kids(family_id);
create index if not exists lists_family_idx on public.lists(family_id);
create index if not exists members_family_idx on public.members(family_id);

-- ---------- hulpfuncties ----------
create or replace function public.my_family() returns uuid
language sql stable security definer set search_path = public as $$
  select family_id from public.members where user_id = auth.uid()
$$;

create or replace function public.is_parent() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.members where user_id = auth.uid() and role = 'parent')
$$;

create or replace function public.rand_code(n int) returns text
language plpgsql volatile set search_path = public as $$
declare
  alphabet text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  out text := '';
  b bytea := extensions.gen_random_bytes(n);
begin
  for i in 0..n-1 loop
    out := out || substr(alphabet, (get_byte(b, i) % 32) + 1, 1);
  end loop;
  return out;
end $$;

-- ---------- beveiliging (Row Level Security) ----------
alter table public.families       enable row level security;
alter table public.family_secrets enable row level security;  -- geen policies: alleen via functies
alter table public.members        enable row level security;
alter table public.kids           enable row level security;
alter table public.lists          enable row level security;
alter table public.progress       enable row level security;

drop policy if exists fam_read   on public.families;
drop policy if exists fam_update on public.families;
create policy fam_read   on public.families for select using (id = public.my_family());
create policy fam_update on public.families for update using (id = public.my_family() and public.is_parent())
  with check (id = public.my_family() and public.is_parent());

drop policy if exists mem_read   on public.members;
drop policy if exists mem_delete on public.members;
create policy mem_read   on public.members for select using (family_id = public.my_family());
create policy mem_delete on public.members for delete using (family_id = public.my_family() and (public.is_parent() or user_id = auth.uid()));

drop policy if exists kids_read  on public.kids;
drop policy if exists kids_write on public.kids;
create policy kids_read  on public.kids for select using (family_id = public.my_family());
create policy kids_write on public.kids for all using (family_id = public.my_family() and public.is_parent())
  with check (family_id = public.my_family() and public.is_parent());

drop policy if exists lists_read  on public.lists;
drop policy if exists lists_write on public.lists;
create policy lists_read  on public.lists for select using (family_id = public.my_family());
create policy lists_write on public.lists for all using (family_id = public.my_family() and public.is_parent())
  with check (family_id = public.my_family() and public.is_parent()
              and (kid_id is null or exists (select 1 from public.kids k where k.id = kid_id and k.family_id = public.my_family())));

drop policy if exists prog_read on public.progress;
create policy prog_read on public.progress for select using (family_id = public.my_family());
-- schrijven in progress gaat alleen via de functies hieronder

-- ---------- functies die de app aanroept ----------

-- Ouder maakt een nieuw gezin
create or replace function public.create_family(p_name text, p_pin text) returns uuid
language plpgsql security definer set search_path = public as $$
declare fid uuid;
begin
  if auth.uid() is null or coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
    raise exception 'Log eerst in als ouder';
  end if;
  if exists (select 1 from public.members where user_id = auth.uid()) then
    raise exception 'Je hoort al bij een gezin';
  end if;
  if p_pin !~ '^\d{4,8}$' then raise exception 'Pincode moet 4 tot 8 cijfers zijn'; end if;
  insert into public.families(name, join_code, parent_code)
    values (left(coalesce(nullif(trim(p_name), ''), 'Ons gezin'), 40), public.rand_code(6), public.rand_code(8))
    returning id into fid;
  insert into public.family_secrets(family_id, pin_hash) values (fid, extensions.crypt(p_pin, extensions.gen_salt('bf')));
  insert into public.members(user_id, family_id, role) values (auth.uid(), fid, 'parent');
  return fid;
end $$;

-- Telefoon van een kind (of tweede ouder) sluit zich aan met een code
create or replace function public.join_family(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare fid uuid; r text; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if auth.uid() is null then raise exception 'Niet ingelogd'; end if;
  select id into fid from public.families where join_code = c;
  if fid is not null then r := 'device';
  else
    select id into fid from public.families where parent_code = c;
    if fid is null then raise exception 'Deze code klopt niet'; end if;
    if coalesce((auth.jwt()->>'is_anonymous')::boolean, false) then
      raise exception 'Dit is een oudercode. Log in als ouder om hem te gebruiken.';
    end if;
    r := 'parent';
  end if;
  insert into public.members(user_id, family_id, role) values (auth.uid(), fid, r)
    on conflict (user_id) do update set family_id = excluded.family_id, role = excluded.role;
  return r;
end $$;

-- Punten opslaan na het oefenen
create or replace function public.save_progress(p_kid uuid, p_data jsonb, p_rev int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); cur public.progress;
begin
  if fid is null or not exists (select 1 from public.kids where id = p_kid and family_id = fid) then
    raise exception 'Onbekend kind';
  end if;
  if jsonb_typeof(p_data) <> 'object' or length(p_data::text) > 200000 then raise exception 'Ongeldige gegevens'; end if;
  select * into cur from public.progress where kid_id = p_kid for update;
  if found and cur.admin_rev > coalesce(p_rev, 0) then
    return jsonb_build_object('ok', false, 'data', cur.data, 'rev', cur.admin_rev);
  end if;
  p_data := jsonb_set(p_data, '{points}', to_jsonb(greatest(0, coalesce((p_data->>'points')::int, 0))));
  p_data := jsonb_set(p_data, '{claims}', coalesce(cur.data->'claims', '[]'::jsonb));  -- prijzen alleen via claim_prize
  insert into public.progress(kid_id, family_id, data, admin_rev, updated_at)
    values (p_kid, fid, p_data, coalesce(cur.admin_rev, 0), now())
    on conflict (kid_id) do update set data = excluded.data, updated_at = now();
  return jsonb_build_object('ok', true, 'rev', coalesce(cur.admin_rev, 0));
end $$;

-- Ouder zet punten/voortgang van een kind (aanpassen, op 0, overzetten)
create or replace function public.parent_set_progress(p_kid uuid, p_data jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); newrev int;
begin
  if not public.is_parent() or not exists (select 1 from public.kids where id = p_kid and family_id = fid) then
    raise exception 'Alleen voor ouders';
  end if;
  insert into public.progress(kid_id, family_id, data, admin_rev)
    values (p_kid, fid, p_data, 1)
    on conflict (kid_id) do update set data = excluded.data, admin_rev = public.progress.admin_rev + 1, updated_at = now()
    returning admin_rev into newrev;
  return newrev;
end $$;

create or replace function public.pin_ok(fid uuid, p_pin text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.family_secrets s where s.family_id = fid and s.pin_hash = extensions.crypt(coalesce(p_pin, ''), s.pin_hash))
$$;
revoke execute on function public.pin_ok(uuid, text) from public, anon, authenticated;

-- Prijs geven: een ouder mag altijd, op de telefoon van een kind is de pincode nodig
create or replace function public.claim_prize(p_kid uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); k public.kids; cur public.progress; pts int;
begin
  select * into k from public.kids where id = p_kid and family_id = fid;
  if not found then raise exception 'Onbekend kind'; end if;
  if not public.is_parent() and not public.pin_ok(fid, p_pin) then raise exception 'PIN'; end if;
  select * into cur from public.progress where kid_id = p_kid for update;
  pts := coalesce((cur.data->>'points')::int, 0);
  if pts < k.goal then raise exception 'Nog niet genoeg punten'; end if;
  update public.progress set
    data = jsonb_set(jsonb_set(data, '{points}', to_jsonb(pts - k.goal)), '{claims}',
           coalesce(data->'claims', '[]'::jsonb) || jsonb_build_array(jsonb_build_object('at', to_char(now() at time zone 'Europe/Amsterdam', 'YYYY-MM-DD'), 'prize', k.prize, 'goal', k.goal))),
    admin_rev = admin_rev + 1, updated_at = now()
  where kid_id = p_kid;
  return jsonb_build_object('prize', k.prize);
end $$;

create or replace function public.claim_team(p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); s jsonb; earned int; spent int; goal int;
begin
  if fid is null then raise exception 'Geen gezin'; end if;
  if not public.is_parent() and not public.pin_ok(fid, p_pin) then raise exception 'PIN'; end if;
  select settings into s from public.families where id = fid for update;
  select coalesce(sum(coalesce((p.data->>'teamEarned')::int, 0)), 0) into earned
    from public.progress p join public.kids k on k.id = p.kid_id where k.family_id = fid;
  spent := coalesce((s#>>'{team,spent}')::int, 0);
  goal  := coalesce((s#>>'{team,goal}')::int, 800);
  if earned - spent < goal then raise exception 'De samen-pot is nog niet vol'; end if;
  update public.families set settings = jsonb_set(settings, '{team,spent}', to_jsonb(spent + goal)) where id = fid;
  return jsonb_build_object('prize', s#>>'{team,prize}');
end $$;

create or replace function public.reset_team() returns void
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); earned int;
begin
  if not public.is_parent() then raise exception 'Alleen voor ouders'; end if;
  select coalesce(sum(coalesce((p.data->>'teamEarned')::int, 0)), 0) into earned
    from public.progress p join public.kids k on k.id = p.kid_id where k.family_id = fid;
  update public.families set settings = jsonb_set(settings, '{team,spent}', to_jsonb(earned)) where id = fid;
end $$;

create or replace function public.set_pin(p_pin text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then raise exception 'Alleen voor ouders'; end if;
  if p_pin !~ '^\d{4,8}$' then raise exception 'Pincode moet 4 tot 8 cijfers zijn'; end if;
  update public.family_secrets set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')) where family_id = public.my_family();
end $$;

-- Kind kiest zelf een foto als plaatje
create or replace function public.set_kid_photo(p_kid uuid, p_photo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_photo is not null and (length(p_photo) > 60000 or p_photo !~ '^data:image/(jpeg|png|webp);base64,') then
    raise exception 'Deze foto is te groot';
  end if;
  update public.kids set photo = p_photo where id = p_kid and family_id = public.my_family();
  if not found then raise exception 'Onbekend kind'; end if;
end $$;

-- Nieuwe codes maken (als een code bij de verkeerde persoon terecht is gekomen)
create or replace function public.new_codes() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then raise exception 'Alleen voor ouders'; end if;
  update public.families set join_code = public.rand_code(6), parent_code = public.rand_code(8) where id = public.my_family();
end $$;

-- Zelf een gezinscode kiezen (6-10 letters/cijfers; uniek over alle gezinnen)
create or replace function public.set_join_code(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if not public.is_parent() then raise exception 'Alleen voor ouders'; end if;
  if length(c) < 6 or length(c) > 10 then raise exception 'Kies een code van 6 tot 10 letters of cijfers'; end if;
  if exists (select 1 from public.families
             where (join_code = c or parent_code = c) and id <> public.my_family()) then
    raise exception 'Deze code is al in gebruik. Kies een andere.';
  end if;
  if exists (select 1 from public.families where parent_code = c and id = public.my_family()) then
    raise exception 'Kies een andere code dan je oudercode';
  end if;
  update public.families set join_code = c where id = public.my_family();
  return c;
end $$;

grant execute on function public.create_family(text, text), public.join_family(text), public.save_progress(uuid, jsonb, int),
  public.parent_set_progress(uuid, jsonb), public.claim_prize(uuid, text), public.claim_team(text), public.reset_team(),
  public.set_pin(text), public.set_kid_photo(uuid, text), public.new_codes(), public.set_join_code(text), public.my_family(), public.is_parent()
  to authenticated;
revoke execute on function public.rand_code(int) from public, anon, authenticated;
