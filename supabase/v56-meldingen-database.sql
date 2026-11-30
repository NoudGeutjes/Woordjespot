-- Woordjespot v56: meldingen op de telefoon. Alleen de wijzigingen ten opzichte van v54 (zelfde inhoud als in schema.sql).
-- Herhaald te draaien.

create or replace function public.lists_bump_rev() returns trigger language plpgsql set search_path = public as $$
begin
  -- v56: alleen de meldingskolommen (push_due, push_sent) veranderd? Dan geen nieuwe rev, anders ziet een open lijsteditor een conflict.
  if (to_jsonb(new) - 'rev' - 'push_due' - 'push_sent') = (to_jsonb(old) - 'rev' - 'push_due' - 'push_sent') then
    new.rev := old.rev; return new;
  end if;
  new.rev := coalesce(old.rev, 0) + 1;
  return new;
end $$;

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
    -- v56: ook een melding op de telefoon (los van de mail-instelling)
    begin
      perform public.push_family(fid, 'goal', '🎉 ' || k.name || ' heeft het puntendoel gehaald!',
        'Prijs: ' || k.prize || '. Claimen gaat in Woordjespot met de pincode.', array[p_kid], 'goal-' || p_kid);
    exception when others then null;
    end;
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
  begin
    perform public.push_family(p_family, 'goal', '🎉 De samen-pot is vol!',
      'Samen-prijs: ' || coalesce(f.settings#>>'{team,prize}', 'de samen-prijs') || '. Claimen gaat in Woordjespot met de pincode.', null, 'team');
  exception when others then null;
  end;
  select string_agg(public.html_esc(name), ', ' order by sort, created_at) into names from public.kids where family_id = p_family;
  perform public.send_family_mail(p_family, '🎉 De samen-pot is vol!',
    '<p>Samen hebben jullie <b>' || goal || ' punten</b> geoefend: de samen-pot is vol (' || names || ').</p>'
    || '<p>Samen-prijs: <b>' || public.html_esc(coalesce(f.settings#>>'{team,prize}', 'de samen-prijs')) || '</b></p>'
    || '<p>De samen-prijs claimen gaat in Woordjespot, met de pincode.</p>');
end $$;



-- ---------- meldingen op de telefoon (v56) ----------
-- Ouders en kindertelefoons kunnen per toestel meldingen aanzetten (Beheer → Instellingen of onderaan het startscherm).
-- Soorten: goal (doel of samen-pot gehaald), done (kind klaar met oefenen), list (nieuwe woordenlijst), remind (dagelijkse herinnering).
-- Ouders: goal, done, remind. Kindertelefoons: list, remind. prefs.kids = voor welke kinderen (leeg = allemaal).
-- Versturen gaat via de Edge Function `meldingen` (supabase/functions/meldingen): de database stuurt met pg_net een lijst
-- berichten plus een geheim; de functie versleutelt en verstuurt ze (Web Push, VAPID) en ruimt verlopen abonnementen op.
-- De VAPID-sleutels maakt de functie zelf aan bij de eerste keer (actie "init") en bewaart ze in push_keys.
-- Een mislukte melding houdt nooit iets anders tegen.
create table if not exists public.push_subs (
  endpoint   text primary key,
  user_id    uuid not null references auth.users on delete cascade,
  family_id  uuid not null references public.families on delete cascade,
  p256dh     text not null,
  auth       text not null,
  prefs      jsonb not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists push_subs_family_idx on public.push_subs(family_id);
create table if not exists public.push_keys (
  id          int primary key default 1 check (id = 1),
  public_key  text,
  private_key text,
  secret      text not null default encode(extensions.gen_random_bytes(24), 'hex'),
  fn_url      text
);
insert into public.push_keys(id) values (1) on conflict do nothing;
create table if not exists public.push_log (
  id         bigserial primary key,
  at         timestamptz not null default now(),
  kind       text,
  family_id  uuid,
  n          int,
  request_id bigint,
  note       text
);
create table if not exists public.push_done (
  kid_id uuid primary key references public.kids on delete cascade,
  at     timestamptz not null default now()
);
alter table public.push_subs enable row level security;   -- geen policies: alleen via functies
alter table public.push_keys enable row level security;
alter table public.push_log  enable row level security;
alter table public.push_done enable row level security;
-- nieuwe woordenlijst: melding pas als de lijst een poosje niet meer veranderd is (automatisch opslaan begint al bij de eerste woordjes)
alter table public.lists add column if not exists push_due  timestamptz;
alter table public.lists add column if not exists push_sent timestamptz;

create or replace function public.lists_push_due() returns trigger language plpgsql set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    new.push_sent := null;
    new.push_due := now() + interval '10 minutes';
  elsif old.push_sent is null and old.push_due is not null and new.push_sent is null
        and (new.words is distinct from old.words or new.title is distinct from old.title or new.kid_ids is distinct from old.kid_ids) then
    new.push_due := greatest(old.push_due, now() + interval '5 minutes');
  end if;
  return new;
end $$;
drop trigger if exists lists_push on public.lists;
create trigger lists_push before insert or update on public.lists for each row execute function public.lists_push_due();

-- Openbare sleutel voor de app (null = nog niet aangemaakt; de app vraagt de Edge Function dan om "init")
create or replace function public.push_public_key() returns text
language sql stable security definer set search_path = public as $$ select public_key from public.push_keys where id = 1 $$;

-- Alleen voor de Edge Function (service role)
create or replace function public.push_keys_get() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object('public_key', public_key, 'private_key', private_key, 'secret', secret, 'fn_url', fn_url) from public.push_keys where id = 1
$$;
create or replace function public.push_keys_init(p_public text, p_private text, p_url text) returns jsonb
language plpgsql security definer set search_path = public as $$
begin
  update public.push_keys set public_key = coalesce(public_key, p_public), private_key = coalesce(private_key, p_private),
    fn_url = coalesce(nullif(p_url, ''), fn_url) where id = 1 and (public_key is null or fn_url is distinct from p_url);
  return public.push_keys_get();
end $$;
create or replace function public.push_gone(p_endpoints text[]) returns void
language sql security definer set search_path = public as $$ delete from public.push_subs where endpoint = any(p_endpoints) $$;

-- Een telefoon zet meldingen aan of past ze aan. Wat niet bij de rol past, valt weg.
create or replace function public.push_save(p_endpoint text, p_p256dh text, p_auth text, p_prefs jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); par boolean := public.is_parent(); pr jsonb; v_kids jsonb; h int;
begin
  if fid is null then raise exception 'Doe eerst mee met een gezin'; end if;
  if coalesce(p_endpoint, '') !~ '^https://' or length(p_endpoint) > 1000 or coalesce(p_p256dh, '') = '' or coalesce(p_auth, '') = ''
     or length(p_p256dh) > 200 or length(p_auth) > 100 then raise exception 'Ongeldig abonnement'; end if;
  if p_prefs is null or jsonb_typeof(p_prefs) <> 'object' then p_prefs := '{}'; end if;
  select coalesce(jsonb_agg(to_jsonb(k.id)), '[]'::jsonb) into v_kids from public.kids k
    where k.family_id = fid and jsonb_typeof(p_prefs->'kids') = 'array' and (p_prefs->'kids') ? k.id::text;
  h := least(greatest(coalesce((p_prefs->>'hour')::int, 18), 7), 21);
  pr := jsonb_build_object(
    'goal',   par and coalesce((p_prefs->>'goal')::boolean, false),
    'done',   par and coalesce((p_prefs->>'done')::boolean, false),
    'list',   not par and coalesce((p_prefs->>'list')::boolean, false),
    'remind', coalesce((p_prefs->>'remind')::boolean, false),
    'hour',   h,
    'kids',   v_kids);
  -- een ander account op dezelfde telefoon neemt het abonnement over
  insert into public.push_subs(endpoint, user_id, family_id, p256dh, auth, prefs)
    values (p_endpoint, auth.uid(), fid, p_p256dh, p_auth, pr)
    on conflict (endpoint) do update set user_id = excluded.user_id, family_id = excluded.family_id,
      p256dh = excluded.p256dh, auth = excluded.auth, prefs = excluded.prefs, updated_at = now();
  return pr;
end $$;

create or replace function public.push_mine(p_endpoint text) returns jsonb
language sql stable security definer set search_path = public as $$
  select prefs from public.push_subs where endpoint = p_endpoint and user_id = auth.uid()
$$;
create or replace function public.push_remove(p_endpoint text) returns void
language sql security definer set search_path = public as $$
  delete from public.push_subs where endpoint = p_endpoint and user_id = auth.uid()
$$;

-- Berichten naar de Edge Function sturen. p_msgs: [{endpoint, p256dh, auth, title, body, url, tag}]
create or replace function public.push_dispatch(p_kind text, p_family uuid, p_msgs jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare k public.push_keys; rid bigint; n int := coalesce(jsonb_array_length(p_msgs), 0);
begin
  if n = 0 then return; end if;
  select * into k from public.push_keys where id = 1;
  if coalesce(k.fn_url, '') = '' or k.public_key is null then
    insert into public.push_log(kind, family_id, n, note) values (p_kind, p_family, n, 'Niet verstuurd: Edge Function nog niet klaargezet');
    return;
  end if;
  select net.http_post(url := k.fn_url, body := jsonb_build_object('action', 'send', 'messages', p_msgs),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-push-secret', k.secret),
    timeout_milliseconds := 15000) into rid;
  insert into public.push_log(kind, family_id, n, request_id) values (p_kind, p_family, n, rid);
exception when others then
  begin insert into public.push_log(kind, family_id, n, note) values (p_kind, p_family, n, 'Fout: ' || left(sqlerrm, 200)); exception when others then null; end;
end $$;

-- Melding aan alle toestellen in een gezin die deze soort aan hebben. p_kids: over welke kinderen het gaat (null = gezin als geheel).
-- Alleen toestellen die nog in het gezin zitten (ontkoppeld of uitgelogd = geen meldingen meer).
create or replace function public.push_family(p_family uuid, p_kind text, p_title text, p_body text, p_kids uuid[] default null, p_tag text default null, p_url text default './') returns void
language plpgsql security definer set search_path = public as $$
declare msgs jsonb;
begin
  if not exists (select 1 from public.families where id = p_family and disabled_at is null) then return; end if;
  select coalesce(jsonb_agg(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
           'title', left(p_title, 120), 'body', left(p_body, 240), 'url', p_url, 'tag', p_tag)), '[]'::jsonb) into msgs
    from public.push_subs s join public.members m on m.user_id = s.user_id and m.family_id = s.family_id
    where s.family_id = p_family and coalesce((s.prefs->>p_kind)::boolean, false)
      and (case when p_kind in ('goal', 'done') then m.role = 'parent' when p_kind = 'list' then m.role <> 'parent' else true end)
      and (p_kids is null or coalesce(jsonb_array_length(s.prefs->'kids'), 0) = 0
           or exists (select 1 from unnest(p_kids) x where (s.prefs->'kids') ? x::text));
  perform public.push_dispatch(p_kind, p_family, msgs);
end $$;

-- Kind is klaar met een ronde: melding aan de ouders (hooguit één per kind per 2 minuten)
create or replace function public.practice_done(p_kid uuid, p_n int, p_good int, p_pts int, p_mode text, p_lang text) returns void
language plpgsql security definer set search_path = public as $$
declare fid uuid := public.my_family(); k public.kids; vak text; mode text; body text;
begin
  if fid is null or not public.can_practice(p_kid) then return; end if;
  select * into k from public.kids where id = p_kid and family_id = fid;
  if k is null then return; end if;
  if exists (select 1 from public.push_done where kid_id = p_kid and at > now() - interval '2 minutes') then return; end if;
  insert into public.push_done(kid_id, at) values (p_kid, now()) on conflict (kid_id) do update set at = now();
  vak := case p_lang when 'en' then 'Engels' when 'fr' then 'Frans' when 'de' then 'Duits' when 'es' then 'Spaans'
                     when 'la' then 'Latijn' when 'gr' then 'Grieks' when 'nl' then 'Nederlands' else null end;
  mode := case p_mode when 'flash' then 'Flitsen' when 'mc' then 'Kiezen' when 'type' then 'Typen' else null end;
  body := concat_ws(' · ', vak, mode,
    least(greatest(coalesce(p_good, 0), 0), 500) || ' van ' || least(greatest(coalesce(p_n, 0), 0), 500) || ' meteen goed',
    case when coalesce(p_pts, 0) >= 0 then '+' else '' end || least(greatest(coalesce(p_pts, 0), -1000), 10000) || ' punten');
  perform public.push_family(fid, 'done', '✅ ' || k.name || ' is klaar met oefenen', body, array[p_kid], 'done-' || p_kid);
exception when others then null;
end $$;

-- Testmelding naar dit toestel
create or replace function public.push_test(p_endpoint text) returns void
language plpgsql security definer set search_path = public as $$
declare s public.push_subs;
begin
  select * into s from public.push_subs where endpoint = p_endpoint and user_id = auth.uid();
  if s is null then raise exception 'Zet eerst een melding aan'; end if;
  perform public.push_dispatch('test', s.family_id, jsonb_build_array(jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh,
    'auth', s.auth, 'title', '🔔 Testmelding', 'body', 'Meldingen van Woordjespot werken op deze telefoon.', 'url', './', 'tag', 'test')));
end $$;

-- Elke 5 minuten: nieuwe woordenlijsten die klaar zijn (10 minuten na aanmaken, 5 minuten na de laatste wijziging)
create or replace function public.push_lists_due() returns int
language plpgsql security definer set search_path = public as $$
declare l record; v_kids uuid[]; names text; n int := 0; cnt int;
begin
  for l in select * from public.lists where push_sent is null and push_due is not null and push_due <= now() order by push_due limit 200 loop
    update public.lists set push_sent = now() where id = l.id;
    cnt := case when jsonb_typeof(l.words) = 'array' then jsonb_array_length(l.words) else 0 end;
    if not l.active or cnt = 0 then continue; end if;
    v_kids := case when coalesce(array_length(l.kid_ids, 1), 0) > 0 then l.kid_ids when l.kid_id is not null then array[l.kid_id] else null end;
    select string_agg(name, ' en ' order by sort, created_at) into names from public.kids
      where family_id = l.family_id and (v_kids is null or id = any(v_kids));
    begin
      perform public.push_family(l.family_id, 'list', '📚 Nieuwe woordjes: ' || l.title,
        coalesce('Voor ' || names || ' · ', '') || cnt || ' woordjes. Tik om te oefenen.', v_kids, 'list-' || l.id);
      n := n + 1;
    exception when others then null;
    end;
  end loop;
  return n;
end $$;

-- Elk uur: herinnering voor kinderen die vandaag nog niet geoefend hebben (op het uur dat het toestel koos, Nederlandse tijd)
create or replace function public.push_remind() returns int
language plpgsql security definer set search_path = public as $$
declare s record; h int := extract(hour from now() at time zone 'Europe/Amsterdam')::int;
  dag text := to_char(now() at time zone 'Europe/Amsterdam', 'YYYY-MM-DD'); names text; cnt int; msgs jsonb := '[]'; fam uuid;
begin
  for s in select ps.*, m.role from public.push_subs ps join public.members m on m.user_id = ps.user_id and m.family_id = ps.family_id
           join public.families f on f.id = ps.family_id and f.disabled_at is null
           where coalesce((ps.prefs->>'remind')::boolean, false) and coalesce((ps.prefs->>'hour')::int, 18) = h loop
    select string_agg(k.name, ' en ' order by k.sort, k.created_at), count(*) into names, cnt
      from public.kids k left join public.progress p on p.kid_id = k.id
      where k.family_id = s.family_id
        and (coalesce(jsonb_array_length(s.prefs->'kids'), 0) = 0 or (s.prefs->'kids') ? k.id::text)
        and coalesce((p.data#>>array['timeDays', dag])::int, 0) = 0 and coalesce(p.data#>>'{day,d}', '') <> dag
        and exists (select 1 from public.lists l where l.family_id = k.family_id and l.active and jsonb_array_length(l.words) > 0
                      and (coalesce(array_length(l.kid_ids, 1), 0) = 0 and (l.kid_id is null or l.kid_id = k.id) or k.id = any(l.kid_ids)));
    if coalesce(cnt, 0) = 0 then continue; end if;
    msgs := msgs || jsonb_build_object('endpoint', s.endpoint, 'p256dh', s.p256dh, 'auth', s.auth,
      'title', '✏️ Tijd voor je woordjes!',
      'body', names || case when cnt = 1 then ' heeft' else ' hebben' end || ' vandaag nog niet geoefend.',
      'url', './', 'tag', 'remind');
    fam := s.family_id;
  end loop;
  perform public.push_dispatch('remind', case when jsonb_array_length(msgs) = 1 then fam end, msgs);
  delete from public.push_log where at < now() - interval '60 days';
  return jsonb_array_length(msgs);
end $$;

do $$ begin
  perform cron.unschedule(jobid) from cron.job where jobname in ('woordjespot-push-lijsten', 'woordjespot-push-herinnering');
  perform cron.schedule('woordjespot-push-lijsten', '*/5 * * * *', 'select public.push_lists_due()');
  perform cron.schedule('woordjespot-push-herinnering', '1 * * * *', 'select public.push_remind()');
end $$;


-- rechten (zoals in schema.sql)
revoke execute on function public.push_public_key(), public.push_save(text, text, text, jsonb), public.push_mine(text), public.push_remove(text),
  public.push_test(text), public.practice_done(uuid, int, int, int, text, text), public.push_keys_get(), public.push_keys_init(text, text, text),
  public.push_gone(text[]), public.lists_push_due(), public.push_dispatch(text, uuid, jsonb), public.push_family(uuid, text, text, text, uuid[], text, text),
  public.push_lists_due(), public.push_remind(), public.lists_bump_rev() from public, anon;
grant execute on function public.push_public_key(), public.push_save(text, text, text, jsonb), public.push_mine(text), public.push_remove(text),
  public.push_test(text), public.practice_done(uuid, int, int, int, text, text) to authenticated;
revoke execute on function public.push_keys_get(), public.push_keys_init(text, text, text), public.push_gone(text[]) from authenticated;
grant execute on function public.push_keys_get(), public.push_keys_init(text, text, text), public.push_gone(text[]) to service_role;
revoke execute on function public.lists_push_due(), public.push_dispatch(text, uuid, jsonb), public.push_family(uuid, text, text, text, uuid[], text, text),
  public.push_lists_due(), public.push_remind(), public.team_goal_check(uuid, int) from public, anon, authenticated;
grant execute on function public.save_answers(uuid, int, int, jsonb, int, int) to authenticated;
revoke execute on function public.save_answers(uuid, int, int, jsonb, int, int) from public, anon;
