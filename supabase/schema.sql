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
  parent_code text not null unique,          -- niet meer in gebruik (oudercode vervallen in versie 16); twee ouders delen één account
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
  role       text not null check (role in ('parent','device','kid')),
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

-- eigen code per kind: een telefoon met deze code oefent alleen voor dat kind
create table if not exists public.kid_codes (
  kid_id    uuid primary key references public.kids on delete cascade,
  family_id uuid not null references public.families on delete cascade,
  code      text not null unique
);

-- telefoon van een kind kan aan één kind vastzitten (role 'kid')
alter table public.members add column if not exists kid_id uuid references public.kids on delete cascade;
alter table public.members drop constraint if exists members_role_check;
alter table public.members add constraint members_role_check check (role in ('parent','device','kid'));
alter table public.members add column if not exists device_name text;   -- bijv. "iPhone · Safari" (door de telefoon zelf gemeld)
alter table public.members add column if not exists label text;         -- naam die een ouder aan de telefoon geeft
alter table public.members add column if not exists last_seen timestamptz;

-- Geheime code per kind (sinds versie 25): 4 cijfers, het kind kiest hem zelf de eerste keer.
-- Een telefoon of tablet met de gezinscode moet die code invullen voordat hij voor dat kind kan oefenen.
-- Een ouder kan de code wissen (Beheer → Kinderen); dan kiest het kind een nieuwe.
create table if not exists public.kid_pins (
  kid_id       uuid primary key references public.kids on delete cascade,
  family_id    uuid not null references public.families on delete cascade,
  pin_hash     text not null,
  fails        int not null default 0,
  locked_until timestamptz
);
-- kinderen waarvoor deze telefoon (gezinscode) nu open staat, na het invullen van hun code
alter table public.members add column if not exists unlocked uuid[] not null default '{}';

-- pincode raden tegengaan: na 5 foute pogingen 15 minuten geen prijs claimen
alter table public.family_secrets add column if not exists pin_fails int not null default 0;
alter table public.family_secrets add column if not exists pin_locked_until timestamptz;

-- gezin uitgezet door de beheerder (leeg = actief): de ouder en alle kindertelefoons kunnen dan niets meer
alter table public.families add column if not exists disabled_at timestamptz;
-- stand van team.spent toen de laatste "samen-pot vol"-mail ging (los van settings, zodat Opslaan in Beheer hem niet overschrijft)
alter table public.families add column if not exists goal_mail_spent int;

-- wekelijkse reservekopie per gezin (alleen leesbaar voor de beheerder, niet via de app)
create table if not exists public.backups (
  id        bigserial primary key,
  family_id uuid not null references public.families on delete cascade,
  taken_at  timestamptz not null default now(),
  data      jsonb not null
);

create index if not exists kids_family_idx  on public.kids(family_id);
create index if not exists lists_family_idx on public.lists(family_id);
create index if not exists members_family_idx on public.members(family_id);
create index if not exists lists_kid_idx on public.lists(kid_id);
create index if not exists members_kid_idx on public.members(kid_id);
create index if not exists kid_codes_family_idx on public.kid_codes(family_id);
create index if not exists progress_family_idx on public.progress(family_id);
create index if not exists backups_family_idx on public.backups(family_id, taken_at);

-- ---------- hulpfuncties ----------
-- Een uitgezet gezin (families.disabled_at) telt niet: dan is er voor de ouder en de kindertelefoons
-- geen gezin, en blokkeren alle regels en functies hieronder vanzelf.
create or replace function public.my_family() returns uuid
language sql stable security definer set search_path = public as $$
  select m.family_id from public.members m join public.families f on f.id = m.family_id
  where m.user_id = auth.uid() and f.disabled_at is null
$$;

create or replace function public.is_parent() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.members m join public.families f on f.id = m.family_id
                where m.user_id = auth.uid() and m.role = 'parent' and f.disabled_at is null)
$$;

create or replace function public.my_kid() returns uuid
language sql stable security definer set search_path = public as $$
  select m.kid_id from public.members m join public.families f on f.id = m.family_id
  where m.user_id = auth.uid() and f.disabled_at is null
$$;

-- Mag deze telefoon voor dit kind oefenen? Ouder: altijd. Telefoon met een (oude) eigen code: alleen dat kind.
-- Telefoon met de gezinscode: alle kinderen van het eigen gezin (de geheime code per kind is vervallen in versie 37;
-- kid_unlock, kid_lock, kids_with_pin en reset_kid_pin blijven bestaan voor oudere app-versies, maar zijn niet meer nodig).
create or replace function public.can_practice(p_kid uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.members m join public.families f on f.id = m.family_id
                 where m.user_id = auth.uid() and f.disabled_at is null
                   and (m.role = 'parent' or m.kid_id = p_kid
                        or (m.role = 'device' and exists (select 1 from public.kids k where k.id = p_kid and k.family_id = m.family_id))))
$$;

-- Zodat de app een nette melding kan tonen: 'disabled' als het gezin van dit account is uitgezet
create or replace function public.my_status() returns text
language sql stable security definer set search_path = public as $$
  select case when exists (select 1 from public.members m join public.families f on f.id = m.family_id
                           where m.user_id = auth.uid() and f.disabled_at is not null) then 'disabled' else 'ok' end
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

-- code die nog nergens in gebruik is (gezinscode, oudercode of code van een kind)
create or replace function public.fresh_code(n int) returns text
language plpgsql volatile security definer set search_path = public as $$
declare c text;
begin
  loop
    c := public.rand_code(n);
    exit when not exists (select 1 from public.families where join_code = c or parent_code = c)
          and not exists (select 1 from public.kid_codes where code = c);
  end loop;
  return c;
end $$;

-- nieuw kind krijgt meteen een eigen code
create or replace function public.kid_code_trigger() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.kid_codes(kid_id, family_id, code) values (new.id, new.family_id, public.fresh_code(6))
    on conflict (kid_id) do nothing;
  return new;
end $$;
drop trigger if exists kids_code on public.kids;
create trigger kids_code after insert on public.kids for each row execute function public.kid_code_trigger();

-- kinderen die er al zijn een code geven
do $$ declare r record; begin
  for r in select k.id, k.family_id from public.kids k left join public.kid_codes c on c.kid_id = k.id where c.kid_id is null loop
    insert into public.kid_codes(kid_id, family_id, code) values (r.id, r.family_id, public.fresh_code(6));
  end loop;
end $$;

-- ---------- beveiliging (Row Level Security) ----------
alter table public.families       enable row level security;
alter table public.family_secrets enable row level security;  -- geen policies: alleen via functies
alter table public.members        enable row level security;
alter table public.kids           enable row level security;
alter table public.lists          enable row level security;
alter table public.progress       enable row level security;
alter table public.kid_codes      enable row level security;  -- geen policies: alleen via functies
alter table public.backups        enable row level security;  -- geen policies: niet via de app
alter table public.kid_pins       enable row level security;  -- geen policies: alleen via functies
revoke all on public.family_secrets, public.kid_codes, public.backups, public.kid_pins from anon, authenticated;

-- codes in families zijn niet rechtstreeks leesbaar (anders kan een kind de gezinscode
-- of oudercode opzoeken); ouders halen ze op via family_codes()
revoke select on public.families from anon, authenticated;
grant select (id, name, settings, created_at) on public.families to authenticated;

drop policy if exists fam_read   on public.families;
drop policy if exists fam_update on public.families;
create policy fam_read   on public.families for select using (id = public.my_family());
create policy fam_update on public.families for update using (id = public.my_family() and public.is_parent())
  with check (id = public.my_family() and public.is_parent());

drop policy if exists mem_read   on public.members;
drop policy if exists mem_delete on public.members;
create policy mem_read   on public.members for select using (family_id = public.my_family());
create policy mem_delete on public.members for delete using (family_id = public.my_family() and (public.is_parent() or user_id = (select auth.uid())));

-- lezen mag het hele gezin; schrijven alleen ouders (aparte policies per actie, sneller dan één "for all")
drop policy if exists kids_read   on public.kids;
drop policy if exists kids_write  on public.kids;
drop policy if exists kids_insert on public.kids;
drop policy if exists kids_update on public.kids;
drop policy if exists kids_delete on public.kids;
create policy kids_read   on public.kids for select using (family_id = public.my_family());
create policy kids_insert on public.kids for insert with check (family_id = public.my_family() and public.is_parent());
create policy kids_update on public.kids for update using (family_id = public.my_family() and public.is_parent())
  with check (family_id = public.my_family() and public.is_parent());
create policy kids_delete on public.kids for delete using (family_id = public.my_family() and public.is_parent());

drop policy if exists lists_read   on public.lists;
drop policy if exists lists_write  on public.lists;
drop policy if exists lists_insert on public.lists;
drop policy if exists lists_update on public.lists;
drop policy if exists lists_delete on public.lists;
create policy lists_read   on public.lists for select using (family_id = public.my_family());
create policy lists_insert on public.lists for insert with check (family_id = public.my_family() and public.is_parent()
  and (kid_id is null or exists (select 1 from public.kids k where k.id = kid_id and k.family_id = public.my_family())));
create policy lists_update on public.lists for update using (family_id = public.my_family() and public.is_parent())
  with check (family_id = public.my_family() and public.is_parent()
              and (kid_id is null or exists (select 1 from public.kids k where k.id = kid_id and k.family_id = public.my_family())));
create policy lists_delete on public.lists for delete using (family_id = public.my_family() and public.is_parent());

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

-- Telefoon van een kind sluit zich aan met de gezinscode.
-- De oudercode is vervallen (versie 16): twee ouders gebruiken hetzelfde account.
-- Sinds versie 25 kan aansluiten niet meer met de eigen code van een kind (kid_codes): elk kind kiest
-- een geheime code die op het toestel wordt gevraagd. Telefoons die al met zo'n code meedoen, blijven werken.
create or replace function public.join_family(p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare fid uuid; kid uuid; r text; c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if auth.uid() is null then raise exception 'Niet ingelogd'; end if;
  select id into fid from public.families where join_code = c;
  if fid is not null then r := 'device';
  else
    raise exception 'Deze code klopt niet. Vul de gezinscode in.';
  end if;
  if exists (select 1 from public.families where id = fid and disabled_at is not null) then
    raise exception 'Dit gezin is uitgezet. Vraag je ouder om contact op te nemen met Woordjespot.';
  end if;
  insert into public.members(user_id, family_id, role, kid_id) values (auth.uid(), fid, r, kid)
    on conflict (user_id) do update set family_id = excluded.family_id, role = excluded.role, kid_id = excluded.kid_id;
  return r;
end $$;

-- Punten opslaan na het oefenen (sinds versie 15).
-- De telefoon stuurt alleen wat er sinds de vorige keer bij of af is gegaan (p_delta, over p_n antwoorden)
-- en de woorden die veranderd zijn. De server telt op, zodat twee toestellen elkaars punten niet
-- overschrijven, en de server bewaakt het dagmaximum (datum volgens Nederlandse tijd).
-- Sinds versie 23 ook de oefentijd (p_secs, hooguit 90 seconden per antwoord): totaal in data.time,
-- per dag in data.timeDays (de laatste 35 dagen), te zien bij Beheer → Kinderen.
drop function if exists public.save_answers(uuid, int, int, jsonb, int);
create or replace function public.save_answers(p_kid uuid, p_delta int, p_n int, p_words jsonb, p_best int, p_secs int default 0) returns jsonb
language plpgsql security definer set search_path = public as $$
declare
  fid uuid := public.my_family(); cur public.progress; d jsonb;
  dag text := to_char(now() at time zone 'Europe/Amsterdam', 'YYYY-MM-DD');
  cap int; pts int; e int; delta int; real int; n int; secs int; days jsonb;
  k public.kids; nclaims int; kid_mail boolean := false; te0 int;
begin
  if fid is null or not exists (select 1 from public.kids where id = p_kid and family_id = fid) then
    raise exception 'Onbekend kind';
  end if;
  if public.my_kid() is not null and public.my_kid() <> p_kid then raise exception 'Je kunt alleen voor jezelf oefenen'; end if;
  if not public.can_practice(p_kid) then raise exception 'Vul eerst je code in'; end if;
  if p_words is not null and (jsonb_typeof(p_words) <> 'object' or length(p_words::text) > 50000) then
    raise exception 'Ongeldige gegevens';
  end if;
  -- per antwoord hooguit 35 punten erbij (Typen 10, dubbel 20, +15 bonus) en 2 eraf
  n := least(greatest(coalesce(p_n, 1), 1), 50);
  delta := greatest(least(coalesce(p_delta, 0), 35 * n), -2 * n);
  secs := greatest(0, least(coalesce(p_secs, 0), 90 * n));

  insert into public.progress(kid_id, family_id, data) values (p_kid, fid, '{}') on conflict (kid_id) do nothing;
  select * into cur from public.progress where kid_id = p_kid for update;
  d := coalesce(cur.data, '{}'::jsonb);
  select coalesce((settings->>'dailyCap')::int, 150) into cap from public.families where id = fid;
  pts := greatest(0, coalesce((d->>'points')::int, 0));
  e := case when d#>>'{day,d}' = dag then greatest(0, coalesce((d#>>'{day,e}')::int, 0)) else 0 end;

  if delta > 0 and cap > 0 then delta := least(delta, greatest(0, cap - e)); end if;
  real := greatest(-pts, delta);
  -- netto dagteller: punten die eraf gaan, mag je dezelfde dag terugverdienen
  e := greatest(0, e + real);
  -- oefentijd per dag, alleen de laatste 35 dagen bewaren
  select coalesce(jsonb_object_agg(key, value), '{}'::jsonb) into days
    from jsonb_each(case when jsonb_typeof(d->'timeDays') = 'object' then d->'timeDays' else '{}'::jsonb end)
    where key > to_char((now() at time zone 'Europe/Amsterdam')::date - 35, 'YYYY-MM-DD');
  days := days || jsonb_build_object(dag, coalesce((days->>dag)::int, 0) + secs);

  d := d || jsonb_build_object(
    'points',     pts + real,
    'total',      coalesce((d->>'total')::int, 0) + greatest(real, 0),
    'teamEarned', greatest(0, coalesce((d->>'teamEarned')::int, 0) + real),
    'bestStreak', greatest(coalesce((d->>'bestStreak')::int, 0), least(coalesce(p_best, 0), 1000)),
    'day',        jsonb_build_object('d', dag, 'e', e),
    'time',       coalesce((d->>'time')::int, 0) + secs,
    'timeDays',   days,
    'words',      coalesce(d->'words', '{}'::jsonb) || coalesce(p_words, '{}'::jsonb));
  if length(d::text) > 300000 then raise exception 'Te veel gegevens opgeslagen'; end if;

  -- doel gehaald? Eén mail per keer dat de pot vol raakt (goalMailed = aantal geclaimde prijzen op dat moment)
  te0 := greatest(0, coalesce((cur.data->>'teamEarned')::int, 0));
  select * into k from public.kids where id = p_kid;
  nclaims := coalesce(jsonb_array_length(case when jsonb_typeof(d->'claims') = 'array' then d->'claims' end), 0);
  if real > 0 and pts < k.goal and pts + real >= k.goal and coalesce((d->>'goalMailed')::int, -1) <> nclaims then
    d := d || jsonb_build_object('goalMailed', nclaims);
    kid_mail := true;
  end if;

  update public.progress set data = d, updated_at = now() where kid_id = p_kid;

  -- mailen mag het opslaan van punten nooit tegenhouden
  begin
  if kid_mail then
    perform public.send_family_mail(fid, '🎉 ' || k.name || ' heeft het puntendoel gehaald!',
      '<p><b>' || public.html_esc(k.name) || '</b> heeft <b>' || k.goal || ' punten</b> bij elkaar geoefend en heeft het doel gehaald.</p>'
      || '<p>Prijs: <b>' || public.html_esc(k.prize) || '</b></p>'
      || '<p>De prijs claimen gaat in Woordjespot, met de pincode.</p>');
  end if;
  exception when others then null;
  end;
  begin
    if real > 0 then perform public.team_goal_check(fid, (d->>'teamEarned')::int - te0); end if;
  exception when others then null;
  end;
  return jsonb_build_object('points', d->'points', 'total', d->'total', 'teamEarned', d->'teamEarned',
    'bestStreak', d->'bestStreak', 'day', d->'day', 'time', d->'time', 'timeDays', d->'timeDays', 'rev', cur.admin_rev, 'added', real);
end $$;

-- Oude manier van opslaan (app tot en met versie 14): wordt omgezet naar save_answers,
-- zodat ook een telefoon die nog niet bijgewerkt is niet meer punten kan opslaan dan mag.
create or replace function public.save_progress(p_kid uuid, p_data jsonb, p_rev int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare old int; r jsonb;
begin
  if jsonb_typeof(p_data) <> 'object' then raise exception 'Ongeldige gegevens'; end if;
  select coalesce((data->>'points')::int, 0) into old from public.progress where kid_id = p_kid;
  r := public.save_answers(p_kid, coalesce((p_data->>'points')::int, 0) - coalesce(old, 0), 1,
         case when jsonb_typeof(p_data->'words') = 'object' and length((p_data->'words')::text) <= 50000 then p_data->'words' end,
         coalesce((p_data->>'bestStreak')::int, 0));
  return jsonb_build_object('ok', true, 'rev', r->'rev');
end $$;

-- Ouder past punten aan: erbij/eraf ('add') of op een getal zetten ('set'; op 0 zet ook de dagteller op 0).
-- Dit telt niet mee voor de samen-pot; alleen geoefende punten gaan in de samen-pot.
create or replace function public.parent_points(p_kid uuid, p_mode text, p_value int) returns jsonb
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); d jsonb; pts int; rev int;
begin
  if not public.is_parent() or not exists (select 1 from public.kids where id = p_kid and family_id = fid) then
    raise exception 'Alleen voor ouders';
  end if;
  if p_mode not in ('add', 'set') then raise exception 'Onbekende actie'; end if;
  insert into public.progress(kid_id, family_id, data) values (p_kid, fid, '{}') on conflict (kid_id) do nothing;
  select data into d from public.progress where kid_id = p_kid for update;
  pts := greatest(0, least(1000000, case when p_mode = 'add' then coalesce((d->>'points')::int, 0) + coalesce(p_value, 0) else coalesce(p_value, 0) end));
  d := jsonb_set(d, '{points}', to_jsonb(pts));
  if p_mode = 'set' and pts = 0 then d := jsonb_set(d, '{day}', '{"d":"","e":0}'::jsonb); end if;
  update public.progress set data = d, admin_rev = admin_rev + 1, updated_at = now() where kid_id = p_kid
    returning admin_rev into rev;
  return jsonb_build_object('data', d, 'rev', rev);
end $$;

-- Ouder zet de hele voortgang van een kind (wordt door de app niet meer gebruikt, blijft voor noodgevallen)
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

-- Pincode proberen met blokkade: 'ok', 'bad' of 'locked'. Geeft een antwoord in plaats van een fout,
-- zodat de teller van foute pogingen bewaard blijft (een fout zou alles terugdraaien).
create or replace function public.pin_try(fid uuid, p_pin text) returns text
language plpgsql security definer set search_path = public as $$
declare s public.family_secrets;
begin
  select * into s from public.family_secrets where family_id = fid for update;
  if not found then return 'bad'; end if;
  if s.pin_locked_until is not null and s.pin_locked_until > now() then return 'locked'; end if;
  if s.pin_hash = extensions.crypt(coalesce(p_pin, ''), s.pin_hash) then
    update public.family_secrets set pin_fails = 0, pin_locked_until = null where family_id = fid;
    return 'ok';
  end if;
  if s.pin_fails + 1 >= 5 then
    update public.family_secrets set pin_fails = 0, pin_locked_until = now() + interval '15 minutes' where family_id = fid;
    return 'locked';
  end if;
  update public.family_secrets set pin_fails = s.pin_fails + 1 where family_id = fid;
  return 'bad';
end $$;
revoke execute on function public.pin_try(uuid, text) from public, anon, authenticated;

create or replace function public.pin_error(r text) returns jsonb
language sql immutable set search_path = public as $$
  select jsonb_build_object('error', case when r = 'locked'
    then 'Te vaak een foute pincode. Over 15 minuten kun je het opnieuw proberen.' else 'PIN' end)
$$;

-- Prijs geven: een ouder mag altijd, op de telefoon van een kind is de pincode nodig
create or replace function public.claim_prize(p_kid uuid, p_pin text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); k public.kids; cur public.progress; pts int; r text;
begin
  select * into k from public.kids where id = p_kid and family_id = fid;
  if not found then raise exception 'Onbekend kind'; end if;
  if public.my_kid() is not null and public.my_kid() <> p_kid then raise exception 'Je kunt alleen je eigen prijs claimen'; end if;
  if not public.can_practice(p_kid) then raise exception 'Vul eerst je code in'; end if;
  if not public.is_parent() then
    r := public.pin_try(fid, p_pin);
    if r <> 'ok' then return public.pin_error(r); end if;
  end if;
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
declare fid uuid := public.my_family(); s jsonb; earned int; spent int; goal int; r text;
begin
  if fid is null then raise exception 'Geen gezin'; end if;
  if not public.is_parent() then
    r := public.pin_try(fid, p_pin);
    if r <> 'ok' then return public.pin_error(r); end if;
  end if;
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
  update public.family_secrets set pin_hash = extensions.crypt(p_pin, extensions.gen_salt('bf')), pin_fails = 0, pin_locked_until = null
    where family_id = public.my_family();
end $$;

-- Kind kiest zelf een foto als plaatje
create or replace function public.set_kid_photo(p_kid uuid, p_photo text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if p_photo is not null and (length(p_photo) > 60000 or p_photo !~ '^data:image/(jpeg|png|webp);base64,') then
    raise exception 'Deze foto is te groot';
  end if;
  if public.my_kid() is not null and public.my_kid() <> p_kid then raise exception 'Je kunt alleen je eigen foto kiezen'; end if;
  if not public.can_practice(p_kid) then raise exception 'Vul eerst je code in'; end if;
  update public.kids set photo = p_photo where id = p_kid and family_id = public.my_family();
  if not found then raise exception 'Onbekend kind'; end if;
end $$;

-- Nieuwe codes maken (als een code bij de verkeerde persoon terecht is gekomen)
create or replace function public.new_codes() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then raise exception 'Alleen voor ouders'; end if;
  update public.families set join_code = public.fresh_code(6), parent_code = public.fresh_code(8) where id = public.my_family();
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
  if exists (select 1 from public.kid_codes where code = c) then
    raise exception 'Deze code is al in gebruik. Kies een andere.';
  end if;
  update public.families set join_code = c where id = public.my_family();
  return c;
end $$;

-- Codes ophalen (alleen ouders): gezinscode en de code van elk kind
create or replace function public.family_codes() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare fid uuid := public.my_family();
begin
  if not public.is_parent() then raise exception 'Alleen voor ouders'; end if;
  return (select jsonb_build_object('join_code', f.join_code,
            'kids', coalesce((select jsonb_object_agg(kc.kid_id, kc.code) from public.kid_codes kc where kc.family_id = fid), '{}'::jsonb))
          from public.families f where f.id = fid);
end $$;

-- Nieuwe code voor één kind; telefoons met de oude code van dat kind worden afgemeld
create or replace function public.new_kid_code(p_kid uuid) returns text
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); c text;
begin
  if not public.is_parent() or not exists (select 1 from public.kids where id = p_kid and family_id = fid) then
    raise exception 'Alleen voor ouders';
  end if;
  c := public.fresh_code(6);
  insert into public.kid_codes(kid_id, family_id, code) values (p_kid, fid, c)
    on conflict (kid_id) do update set code = excluded.code;
  delete from public.members where kid_id = p_kid and role = 'kid';
  return c;
end $$;

-- Zelf een code kiezen voor een kind: het kind zelf (op de eigen telefoon) of een ouder
create or replace function public.set_kid_code(p_kid uuid, p_code text) returns text
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); c text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if fid is null or not exists (select 1 from public.kids where id = p_kid and family_id = fid) then raise exception 'Onbekend kind'; end if;
  if not public.is_parent() and coalesce(public.my_kid() = p_kid, false) = false then raise exception 'Je kunt alleen je eigen code kiezen'; end if;
  if length(c) < 6 or length(c) > 10 then raise exception 'Kies een code van 6 tot 10 letters of cijfers'; end if;
  if exists (select 1 from public.families where join_code = c or parent_code = c)
     or exists (select 1 from public.kid_codes where code = c and kid_id <> p_kid) then
    raise exception 'Deze code is al in gebruik. Kies een andere.';
  end if;
  insert into public.kid_codes(kid_id, family_id, code) values (p_kid, fid, c)
    on conflict (kid_id) do update set code = excluded.code;
  return c;
end $$;

-- Eigen code opvragen op de telefoon van een kind
create or replace function public.my_kid_code() returns text
language sql stable security definer set search_path = public as $$
  select code from public.kid_codes where kid_id = public.my_kid()
$$;

-- ---------- geheime code per kind (sinds versie 25) ----------
-- Welke kinderen hebben al een code gekozen? (zodat de app weet: "kies je code" of "vul je code in")
create or replace function public.kids_with_pin() returns uuid[]
language sql stable security definer set search_path = public as $$
  select coalesce(array_agg(kid_id), '{}') from public.kid_pins where family_id = public.my_family()
$$;

-- Kind tikt op de eigen naam en vult de code in (p_new = true: kiest voor het eerst een code).
-- Geeft {ok:true} of {error:...} terug in plaats van een fout, zodat de teller van foute pogingen bewaard blijft.
-- error 'NEW' = er is nog geen code (eerst kiezen), 'HAS' = er is al een code (invullen), 'CODE' = klopt niet.
create or replace function public.kid_unlock(p_kid uuid, p_code text, p_new boolean default false) returns jsonb
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); s public.kid_pins; m public.members;
begin
  if fid is null or not exists (select 1 from public.kids where id = p_kid and family_id = fid) then raise exception 'Onbekend kind'; end if;
  select * into m from public.members where user_id = auth.uid();
  if m.role = 'parent' or m.kid_id = p_kid then return jsonb_build_object('ok', true); end if;
  if m.kid_id is not null then raise exception 'Je kunt alleen voor jezelf oefenen'; end if;
  if coalesce(p_code, '') !~ '^\d{4}$' then return jsonb_build_object('error', 'Een code is 4 cijfers'); end if;
  select * into s from public.kid_pins where kid_id = p_kid for update;
  if not found then
    if not coalesce(p_new, false) then return jsonb_build_object('error', 'NEW'); end if;
    insert into public.kid_pins(kid_id, family_id, pin_hash) values (p_kid, fid, extensions.crypt(p_code, extensions.gen_salt('bf')))
      on conflict (kid_id) do nothing;
    if not found then return jsonb_build_object('error', 'HAS'); end if;
  else
    if coalesce(p_new, false) then return jsonb_build_object('error', 'HAS'); end if;
    if s.locked_until is not null and s.locked_until > now() then
      return jsonb_build_object('error', 'Te vaak een foute code. Over ' || greatest(1, ceil(extract(epoch from s.locked_until - now()) / 60))::int || ' minuten kun je het opnieuw proberen.');
    end if;
    if s.pin_hash <> extensions.crypt(p_code, s.pin_hash) then
      if s.fails + 1 >= 5 then
        update public.kid_pins set fails = 0, locked_until = now() + interval '15 minutes' where kid_id = p_kid;
        return jsonb_build_object('error', 'Te vaak een foute code. Over 15 minuten kun je het opnieuw proberen.');
      end if;
      update public.kid_pins set fails = s.fails + 1 where kid_id = p_kid;
      return jsonb_build_object('error', 'CODE');
    end if;
    update public.kid_pins set fails = 0, locked_until = null where kid_id = p_kid;
  end if;
  update public.members set unlocked = array(select distinct x from unnest(array_append(unlocked, p_kid)) x)
    where user_id = auth.uid();
  return jsonb_build_object('ok', true);
end $$;

-- Kind tikt op Terug: deze telefoon staat niet meer open voor dat kind (leeg = voor niemand)
create or replace function public.kid_lock(p_kid uuid default null) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.members set unlocked = case when p_kid is null then '{}' else array_remove(unlocked, p_kid) end
    where user_id = auth.uid();
end $$;

-- Ouder wist de code van een kind (vergeten of uitgelekt). Het kind kiest de volgende keer een nieuwe;
-- alle telefoons die nu voor dat kind open staan, gaan op slot.
create or replace function public.reset_kid_pin(p_kid uuid) returns void
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family();
begin
  if not public.is_parent() or not exists (select 1 from public.kids where id = p_kid and family_id = fid) then
    raise exception 'Alleen voor ouders';
  end if;
  delete from public.kid_pins where kid_id = p_kid;
  update public.members set unlocked = array_remove(unlocked, p_kid) where family_id = fid and p_kid = any(unlocked);
end $$;

-- Telefoon meldt zich: welk toestel het is en wanneer het voor het laatst gebruikt is
create or replace function public.hello_device(p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.members set device_name = left(nullif(trim(p_name), ''), 60), last_seen = now() where user_id = auth.uid();
end $$;

-- Overzicht van de telefoons van de kinderen (alleen ouders)
create or replace function public.family_devices() returns jsonb
language plpgsql stable security definer set search_path = public as $$
declare fid uuid := public.my_family();
begin
  if not public.is_parent() then raise exception 'Alleen voor ouders'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.user_id, 'role', m.role, 'kid_id', m.kid_id, 'device', m.device_name,
            'label', m.label, 'since', m.created_at, 'seen', m.last_seen, 'unlocked', m.unlocked) order by m.created_at)
          from public.members m where m.family_id = fid and m.role in ('device','kid')), '[]'::jsonb);
end $$;

-- Ouder geeft een telefoon een eigen naam
create or replace function public.set_device_label(p_user uuid, p_label text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then raise exception 'Alleen voor ouders'; end if;
  update public.members set label = left(nullif(trim(p_label), ''), 40)
    where user_id = p_user and family_id = public.my_family() and role in ('device','kid');
end $$;

-- Ouder ontkoppelt één telefoon
create or replace function public.remove_device(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_parent() then raise exception 'Alleen voor ouders'; end if;
  delete from public.members where user_id = p_user and family_id = public.my_family() and role in ('device','kid');
end $$;

-- ---------- reservekopie ----------
-- Elke week een kopie per gezin van de lijsten, kinderen en punten; de laatste 8 blijven bewaard.
-- Terugzetten gaat met de hand (vraag Claude), niet via de app.
create or replace function public.make_backups() returns int
language plpgsql security definer set search_path = public as $$
declare n int;
begin
  insert into public.backups(family_id, data)
  select f.id, jsonb_build_object(
    'family',   jsonb_build_object('name', f.name, 'settings', f.settings),
    'kids',     coalesce((select jsonb_agg(to_jsonb(k) - 'photo') from public.kids k where k.family_id = f.id), '[]'::jsonb),
    'lists',    coalesce((select jsonb_agg(to_jsonb(l)) from public.lists l where l.family_id = f.id), '[]'::jsonb),
    'progress', coalesce((select jsonb_agg(to_jsonb(p)) from public.progress p where p.family_id = f.id), '[]'::jsonb))
  from public.families f;
  get diagnostics n = row_count;
  delete from public.backups b where b.id in (
    select id from (select id, row_number() over (partition by family_id order by taken_at desc) rn from public.backups) x where x.rn > 8);
  return n;
end $$;

-- Klein "ben je er nog?"-signaal: een wekelijkse controle van buitenaf houdt het gratis project wakker
create or replace function public.ping() returns text
language sql stable set search_path = public as $$ select 'ok'::text $$;

create extension if not exists pg_cron;
do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'woordjespot-backup';
  perform cron.schedule('woordjespot-backup', '17 3 * * 0', 'select public.make_backups()');  -- zondagnacht
end $$;

-- ---------- beheer (woordjespot.nl/beheer) en meldingen per mail ----------
-- Alleen voor de beheerder van Woordjespot (tabel app_admins), niet voor gewone ouders.
-- Een beheerder toevoegen gaat met de hand, buiten dit bestand (zodat er geen e-mailadres in de openbare code staat):
--   insert into public.app_admins select id from auth.users where email = '...' on conflict do nothing;
-- Mail versturen gaat via Resend (resend.com). De sleutel staat in Supabase Vault en wordt ingevuld op de beheerpagina.

create extension if not exists pg_net;

create table if not exists public.app_admins (
  user_id uuid primary key references auth.users on delete cascade
);
create table if not exists public.app_settings (
  id        int primary key default 1 check (id = 1),
  notify_to text,                                                   -- naar wie de meldingen gaan
  mail_from text not null default 'Woordjespot <onboarding@resend.dev>',
  notify_on boolean not null default true
);
insert into public.app_settings(id) values (1) on conflict do nothing;
create table if not exists public.mail_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  subject    text,
  request_id bigint,
  note       text
);
alter table public.app_admins   enable row level security;  -- geen policies: alleen via functies
alter table public.app_settings enable row level security;
alter table public.mail_log     enable row level security;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists(select 1 from public.app_admins where user_id = auth.uid())
$$;

create or replace function public.html_esc(t text) returns text
language sql immutable set search_path = public as $$
  select replace(replace(replace(replace(coalesce(t, ''), '&', '&amp;'), '<', '&lt;'), '>', '&gt;'), '"', '&quot;')
$$;

-- Mail versturen (op de achtergrond via pg_net). Gaat er iets mis, dan nooit de aanmelding van een ouder blokkeren.
create or replace function public.send_mail(p_subject text, p_html text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.app_settings; k text; rid bigint;
begin
  select * into s from public.app_settings where id = 1;
  if s is null or not s.notify_on or coalesce(s.notify_to, '') = '' then return; end if;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if coalesce(k, '') = '' then
    insert into public.mail_log(subject, note) values (p_subject, 'Niet verstuurd: geen Resend-sleutel');
    return;
  end if;
  select net.http_post(
    url := 'https://api.resend.com/emails',
    body := jsonb_build_object('from', s.mail_from, 'to', jsonb_build_array(s.notify_to), 'subject', p_subject,
      'html', '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1d1b2e;max-width:520px">'
        || p_html || '<p style="color:#67647c;font-size:13px;margin-top:24px">Alle gezinnen en ouders: <a href="https://woordjespot.nl/beheer/" style="color:#b9561a">woordjespot.nl/beheer</a></p></div>'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    timeout_milliseconds := 10000) into rid;
  insert into public.mail_log(subject, request_id) values (p_subject, rid);
exception when others then
  begin insert into public.mail_log(subject, note) values (p_subject, 'Fout: ' || left(sqlerrm, 200)); exception when others then null; end;
end $$;

-- Melding: iemand maakt een ouderaccount aan (kindertelefoons zijn anoniem en tellen niet mee)
create or replace function public.notify_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(new.is_anonymous, false) or new.email is null then return new; end if;
  perform public.send_mail('Nieuw account bij Woordjespot: ' || new.email,
    '<p><b>' || public.html_esc(new.email) || '</b> heeft een ouderaccount aangemaakt.</p>'
    || '<p>Het account moet nog bevestigd worden via de mail die deze ouder krijgt. Daarna maakt de ouder een gezin aan.</p>');
  return new;
exception when others then return new;
end $$;

drop trigger if exists woordjespot_new_user on auth.users;
create trigger woordjespot_new_user after insert on auth.users
  for each row execute function public.notify_new_user();

-- Melding: een ouder maakt een gezin aan (of, bij oude gegevens, wordt tweede ouder)
create or replace function public.notify_new_parent() returns trigger
language plpgsql security definer set search_path = public as $$
declare f public.families; mail text; nparents int;
begin
  if new.role <> 'parent' or (tg_op = 'UPDATE' and old.role = 'parent' and old.family_id = new.family_id) then return new; end if;
  select * into f from public.families where id = new.family_id;
  select email into mail from auth.users where id = new.user_id;
  select count(*) into nparents from public.members where family_id = new.family_id and role = 'parent';
  if nparents <= 1 then
    perform public.send_mail('Nieuw gezin bij Woordjespot: ' || f.name,
      '<p><b>' || public.html_esc(mail) || '</b> heeft het gezin <b>' || public.html_esc(f.name) || '</b> aangemaakt.</p>');
  else
    perform public.send_mail('Tweede ouder bij ' || f.name,
      '<p><b>' || public.html_esc(mail) || '</b> doet nu als ouder mee in het gezin <b>' || public.html_esc(f.name) || '</b>.</p>');
  end if;
  return new;
exception when others then return new;
end $$;

drop trigger if exists woordjespot_new_parent on public.members;
create trigger woordjespot_new_parent after insert or update of role, family_id on public.members
  for each row execute function public.notify_new_parent();

-- Mail aan de ouder(s) van een gezin (doel gehaald, samen-pot vol). Via Resend, dezelfde sleutel en afzender
-- als de meldingen voor de beheerder. Staat de mail uit bij Beheer → Instellingen (settings.goalMail = false),
-- of staat het gezin uit, dan gaat er niets. Een mislukte mail houdt het opslaan van punten nooit tegen.
create or replace function public.send_family_mail(p_family uuid, p_subject text, p_html text) returns void
language plpgsql security definer set search_path = public as $$
declare f public.families; s public.app_settings; k text; tos jsonb; rid bigint;
begin
  select * into f from public.families where id = p_family;
  if f is null or f.disabled_at is not null or coalesce((f.settings->>'goalMail')::boolean, true) = false then return; end if;
  select coalesce(jsonb_agg(distinct u.email), '[]'::jsonb) into tos
    from public.members m join auth.users u on u.id = m.user_id
    where m.family_id = p_family and m.role = 'parent' and coalesce(u.email, '') <> '';
  if jsonb_array_length(tos) = 0 then return; end if;
  select * into s from public.app_settings where id = 1;
  select decrypted_secret into k from vault.decrypted_secrets where name = 'resend_api_key' limit 1;
  if coalesce(k, '') = '' then
    insert into public.mail_log(subject, note) values ('Doelmail ' || f.name, 'Niet verstuurd: geen Resend-sleutel');
    return;
  end if;
  select net.http_post(
    url := 'https://api.resend.com/emails',
    body := jsonb_build_object('from', coalesce(s.mail_from, 'Woordjespot <onboarding@resend.dev>'), 'to', tos, 'subject', p_subject,
      'html', '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1d1b2e;max-width:520px">'
        || p_html || '<p><a href="https://woordjespot.nl/" style="color:#b9561a">Open Woordjespot</a></p>'
        || '<p style="color:#67647c;font-size:13px;margin-top:24px">Je krijgt deze mail omdat je ouder bent in het gezin '
        || public.html_esc(f.name) || ' in Woordjespot. Geen mail meer? Zet het uit bij Beheer → Instellingen.</p></div>'),
    headers := jsonb_build_object('Authorization', 'Bearer ' || k, 'Content-Type', 'application/json'),
    timeout_milliseconds := 10000) into rid;
  insert into public.mail_log(subject, request_id) values ('Doelmail ' || f.name, rid);
exception when others then
  begin insert into public.mail_log(subject, note) values ('Doelmail', 'Fout: ' || left(sqlerrm, 200)); exception when others then null; end;
end $$;

-- Samen-pot net vol geraakt door p_added geoefende punten? Dan één mail (goal_mail_spent = team.spent op dat moment;
-- na het claimen of op 0 zetten verandert spent, zodat de volgende keer weer een mail gaat).
create or replace function public.team_goal_check(p_family uuid, p_added int) returns void
language plpgsql security definer set search_path = public as $$
declare f public.families; earned int; spent int; goal int; names text;
begin
  if coalesce(p_added, 0) <= 0 then return; end if;
  select * into f from public.families where id = p_family;
  if f is null or coalesce((f.settings#>>'{team,enabled}')::boolean, true) = false then return; end if;
  if (select count(*) from public.kids where family_id = p_family) < 2 then return; end if;
  select coalesce(sum(coalesce((p.data->>'teamEarned')::int, 0)), 0) into earned
    from public.progress p join public.kids k on k.id = p.kid_id where k.family_id = p_family;
  spent := coalesce((f.settings#>>'{team,spent}')::int, 0);
  goal  := coalesce((f.settings#>>'{team,goal}')::int, 800);
  if not (earned - p_added - spent < goal and earned - spent >= goal) then return; end if;
  -- vastzetten en opnieuw kijken, zodat twee kinderen die tegelijk oefenen niet twee mails geven
  select * into f from public.families where id = p_family for update;
  if f.goal_mail_spent is not distinct from spent then return; end if;
  update public.families set goal_mail_spent = spent where id = p_family;
  select string_agg(public.html_esc(name), ', ' order by sort, created_at) into names from public.kids where family_id = p_family;
  perform public.send_family_mail(p_family, '🎉 De samen-pot is vol!',
    '<p>Samen hebben jullie <b>' || goal || ' punten</b> geoefend: de samen-pot is vol (' || names || ').</p>'
    || '<p>Samen-prijs: <b>' || public.html_esc(coalesce(f.settings#>>'{team,prize}', 'de samen-prijs')) || '</b></p>'
    || '<p>De samen-prijs claimen gaat in Woordjespot, met de pincode.</p>');
end $$;

-- Overzicht voor de beheerpagina: alle ouderaccounts, gezinnen en de laatste meldingen
create or replace function public.admin_overview() returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor de beheerder'; end if;
  return jsonb_build_object(
    'accounts', coalesce((select jsonb_agg(jsonb_build_object(
        'id', u.id, 'email', u.email, 'created', u.created_at, 'confirmed', u.email_confirmed_at, 'last_login', u.last_sign_in_at,
        'family', f.name, 'family_id', f.id, 'role', m.role, 'disabled', f.disabled_at,
        'admin', exists(select 1 from public.app_admins a where a.user_id = u.id)) order by u.created_at desc)
      from auth.users u left join public.members m on m.user_id = u.id left join public.families f on f.id = m.family_id
      where not coalesce(u.is_anonymous, false)), '[]'::jsonb),
    'families', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'name', f.name, 'created', f.created_at, 'disabled', f.disabled_at,
        'parents', (select coalesce(jsonb_agg(u.email order by m.created_at), '[]'::jsonb) from public.members m join auth.users u on u.id = m.user_id
                    where m.family_id = f.id and m.role = 'parent'),
        'kids',    (select count(*) from public.kids k where k.family_id = f.id),
        'lists',   (select count(*) from public.lists l where l.family_id = f.id),
        'words',   (select coalesce(sum(jsonb_array_length(l.words)), 0) from public.lists l where l.family_id = f.id),
        'phones',  (select count(*) from public.members m where m.family_id = f.id and m.role in ('device','kid')),
        'points',  (select coalesce(sum((p.data->>'total')::numeric), 0) from public.progress p where p.family_id = f.id),
        -- oefentijd in seconden (sinds versie 23): totaal en de laatste 7 dagen (vandaag meegeteld)
        'time',    (select coalesce(sum((p.data->>'time')::numeric), 0) from public.progress p where p.family_id = f.id),
        'time7',   (select coalesce(sum(t.value::numeric), 0) from public.progress p,
                      jsonb_each_text(case when jsonb_typeof(p.data->'timeDays') = 'object' then p.data->'timeDays' else '{}'::jsonb end) t
                    where p.family_id = f.id and t.key > to_char((now() at time zone 'Europe/Amsterdam')::date - 7, 'YYYY-MM-DD')),
        'active',  greatest((select max(p.updated_at) from public.progress p where p.family_id = f.id),
                            (select max(m.last_seen) from public.members m where m.family_id = f.id)))
        order by f.created_at desc)
      from public.families f), '[]'::jsonb),
    'settings', (select jsonb_build_object('notify_to', s.notify_to, 'mail_from', s.mail_from, 'notify_on', s.notify_on,
        'has_key', exists(select 1 from vault.decrypted_secrets where name = 'resend_api_key' and coalesce(decrypted_secret, '') <> ''))
      from public.app_settings s where s.id = 1),
    'mails', coalesce((select jsonb_agg(x order by (x->>'at') desc) from (
        select jsonb_build_object('at', ml.at, 'subject', ml.subject, 'note', ml.note,
          'status', r.status_code, 'error', coalesce(r.error_msg, case when r.status_code >= 300 then left(r.content, 200) end)) x
        from public.mail_log ml left join net._http_response r on r.id = ml.request_id
        order by ml.at desc limit 10) q), '[]'::jsonb));
end $$;

-- Mailinstellingen opslaan (sleutel alleen als er een nieuwe is ingevuld)
create or replace function public.admin_set_mail(p_to text, p_from text, p_on boolean, p_key text) returns void
language plpgsql security definer set search_path = public as $$
declare sid uuid;
begin
  if not public.is_admin() then raise exception 'Alleen voor de beheerder'; end if;
  if coalesce(trim(p_to), '') <> '' and trim(p_to) !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Dat e-mailadres klopt niet'; end if;
  update public.app_settings set notify_to = nullif(trim(p_to), ''),
    mail_from = coalesce(nullif(trim(p_from), ''), 'Woordjespot <onboarding@resend.dev>'), notify_on = coalesce(p_on, true)
    where id = 1;
  if coalesce(trim(p_key), '') <> '' then
    select id into sid from vault.secrets where name = 'resend_api_key';
    if sid is null then perform vault.create_secret(trim(p_key), 'resend_api_key', 'Resend API-sleutel voor meldingen');
    else perform vault.update_secret(sid, trim(p_key)); end if;
  end if;
end $$;

create or replace function public.admin_test_mail() returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor de beheerder'; end if;
  perform public.send_mail('Testmail van Woordjespot',
    '<p>Het werkt! Vanaf nu krijg je hier een mail als een ouder een account of gezin aanmaakt.</p>');
end $$;

-- Gezin uit- of aanzetten. Uit = de ouder en alle kindertelefoons van dat gezin kunnen niets meer
-- (ze zien een melding); alle gegevens blijven bewaard. Aan = alles werkt weer zoals voorheen.
create or replace function public.admin_set_family_active(p_family uuid, p_active boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor de beheerder'; end if;
  update public.families set disabled_at = case when p_active then null else coalesce(disabled_at, now()) end
    where id = p_family;
  if not found then raise exception 'Dit gezin bestaat niet meer'; end if;
end $$;

-- Aanmelding (ouderaccount zonder gezin, bevestigd of niet) verwijderen.
-- Een account met een gezin kan hier niet weg: zet dat gezin dan uit.
create or replace function public.admin_delete_account(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Alleen voor de beheerder'; end if;
  if p_user = auth.uid() or exists (select 1 from public.app_admins where user_id = p_user) then
    raise exception 'Een beheerdersaccount kun je hier niet verwijderen';
  end if;
  if exists (select 1 from public.members where user_id = p_user and role = 'parent') then
    raise exception 'Dit account heeft een gezin. Zet het gezin uit in plaats van het account te verwijderen.';
  end if;
  delete from auth.users where id = p_user and not coalesce(is_anonymous, false);
  if not found then raise exception 'Dit account bestaat niet meer'; end if;
end $$;

-- ---------- rechten ----------
-- Alle functies eerst dicht voor iedereen, daarna alleen open wat de app nodig heeft.
do $$ declare f record; begin
  for f in select p.oid::regprocedure as sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.prokind = 'f' loop
    execute format('revoke execute on function %s from public, anon', f.sig);
  end loop;
end $$;
grant execute on function public.create_family(text, text), public.join_family(text), public.save_progress(uuid, jsonb, int),
  public.save_answers(uuid, int, int, jsonb, int, int), public.parent_points(uuid, text, int),
  public.parent_set_progress(uuid, jsonb), public.claim_prize(uuid, text), public.claim_team(text), public.reset_team(),
  public.set_pin(text), public.set_kid_photo(uuid, text), public.new_codes(), public.set_join_code(text), public.my_family(), public.is_parent(),
  public.my_kid(), public.family_codes(), public.new_kid_code(uuid), public.set_kid_code(uuid, text), public.my_kid_code(),
  public.hello_device(text), public.family_devices(), public.set_device_label(uuid, text), public.remove_device(uuid),
  public.pin_error(text), public.ping(), public.is_admin(), public.admin_overview(),
  public.admin_set_mail(text, text, boolean, text), public.admin_test_mail(), public.my_status(),
  public.admin_set_family_active(uuid, boolean), public.admin_delete_account(uuid),
  public.kids_with_pin(), public.kid_unlock(uuid, text, boolean), public.kid_lock(uuid), public.reset_kid_pin(uuid)
  to authenticated;
grant execute on function public.ping() to anon;
revoke execute on function public.rand_code(int), public.fresh_code(int), public.kid_code_trigger(),
  public.pin_ok(uuid, text), public.pin_try(uuid, text), public.make_backups(), public.can_practice(uuid),
  public.send_mail(text, text), public.notify_new_user(), public.notify_new_parent(),
  public.send_family_mail(uuid, text, text), public.team_goal_check(uuid, int) from public, anon, authenticated;
