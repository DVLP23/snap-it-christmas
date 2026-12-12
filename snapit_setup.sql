-- SNAP IT! Christmas Photo Bingo: Supabase setup. Paste ALL of this into SQL Editor and click Run.
--  SNAP IT! Christmas Photo Bingo  -  Supabase setup (Stage 1)
--  Dceno Innovations - Ideas Beyond Expectations
--
--  Paste this whole file into Supabase > SQL Editor > New query > Run.
--  It is safe to run again: it only adds what is missing and replaces
--  the functions with their latest version.
--
--  Security model
--  * Every table has Row Level Security turned on and NO direct policies,
--    so the browser cannot read or change tables directly.
--  * All reads and writes go through the snap_* functions below, which
--    check who is calling (host, player or TV screen) on the server.
--  * Official times (photo uploads, bingo submissions) come from the
--    database clock, never from the player's phone.
--  * Photos live in a PRIVATE storage bucket. Storage rules only let a
--    player add photos to their own folder, and only let people see the
--    photos they are allowed to see.

create extension if not exists pgcrypto;
set search_path = public, extensions;

-- ---------- tables ----------
create table if not exists public.sn_config (
  id int primary key default 1 check (id = 1),
  require_license boolean not null default false   -- true = only emails in sn_licenses can host
);
insert into public.sn_config (id) values (1) on conflict do nothing;

create table if not exists public.sn_licenses (
  email text primary key,
  note text,
  created_at timestamptz not null default now()
);

create table if not exists public.sn_events (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  host_id uuid not null,
  tv_key text not null default encode(gen_random_bytes(9), 'hex'),
  settings jsonb not null default '{}'::jsonb,
  status text not null default 'open' check (status in ('open','closed')),
  created_at timestamptz not null default now()
);

create table if not exists public.sn_players (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.sn_events(id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 40),
  team text,
  avatar_path text,
  user_id uuid,
  consent jsonb not null default '{}'::jsonb,
  removed boolean not null default false,
  created_at timestamptz not null default now(),
  seen_at timestamptz
);
create unique index if not exists sn_players_name on public.sn_players (event_id, lower(trim(name))) where not removed;
create index if not exists sn_players_user on public.sn_players (user_id);

create table if not exists public.sn_members (
  event_id uuid not null references public.sn_events(id) on delete cascade,
  user_id uuid not null,
  role text not null check (role in ('host','player','viewer')),
  player_id uuid references public.sn_players(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table if not exists public.sn_rounds (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.sn_events(id) on delete cascade,
  number int not null,
  title text,
  prize text,
  size int not null default 5 check (size between 3 and 6),
  pattern jsonb not null,                 -- {key,name,sets:[[cell,...],...]}
  free_space boolean not null default true,
  distribution text not null default 'random',
  mode text not null default 'classic',
  time_limit int,                          -- seconds, null = no limit
  auto_approve boolean not null default false,
  options jsonb not null default '{}'::jsonb,
  status text not null default 'draft' check (status in ('draft','released','live','paused','ended')),
  released_at timestamptz, started_at timestamptz, ended_at timestamptz,
  ends_at timestamptz, remaining int,      -- remaining = seconds left while paused
  winner_id uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.sn_cards (
  id uuid primary key default gen_random_uuid(),
  round_id uuid not null references public.sn_rounds(id) on delete cascade,
  player_id uuid not null references public.sn_players(id) on delete cascade,
  cells jsonb not null,                    -- [{id,t,i,free?}, ...] size*size
  created_at timestamptz not null default now(),
  unique (round_id, player_id)
);

create table if not exists public.sn_photos (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.sn_cards(id) on delete cascade,
  round_id uuid not null references public.sn_rounds(id) on delete cascade,
  player_id uuid not null references public.sn_players(id) on delete cascade,
  cell int not null,
  path text not null,
  hash text,
  taken_at timestamptz,                    -- from the phone, for information only
  uploaded_at timestamptz not null default now(),   -- official, database clock
  status text not null default 'ok' check (status in ('ok','approved','rejected')),
  note text,
  favorite boolean not null default false,
  unique (card_id, cell)
);

create table if not exists public.sn_submissions (
  id uuid primary key default gen_random_uuid(),
  seq bigserial,
  round_id uuid not null references public.sn_rounds(id) on delete cascade,
  player_id uuid not null references public.sn_players(id) on delete cascade,
  ref text not null unique,
  submitted_at timestamptz not null default clock_timestamp(),   -- official time
  card_path text,
  status text not null default 'pending' check (status in ('pending','approved','rejected','correction','withdrawn')),
  note text,
  reviewed_at timestamptz
);

create table if not exists public.sn_awards (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.sn_events(id) on delete cascade,
  round_id uuid references public.sn_rounds(id) on delete set null,
  player_id uuid not null references public.sn_players(id) on delete cascade,
  title text not null,
  prize text,
  created_at timestamptz not null default now()
);

-- a tiny row per event that changes whenever anything in the event changes;
-- devices listen to it in real time and then fetch the new state
create table if not exists public.sn_pulse (
  event_id uuid primary key references public.sn_events(id) on delete cascade,
  rev bigint not null default 0,
  kind text,
  at timestamptz not null default now()
);

alter table public.sn_config      enable row level security;
alter table public.sn_licenses    enable row level security;
alter table public.sn_events      enable row level security;
alter table public.sn_players     enable row level security;
alter table public.sn_members     enable row level security;
alter table public.sn_rounds      enable row level security;
alter table public.sn_cards       enable row level security;
alter table public.sn_photos      enable row level security;
alter table public.sn_submissions enable row level security;
alter table public.sn_awards      enable row level security;
alter table public.sn_pulse       enable row level security;

-- ---------- helpers ----------
create or replace function public.sn_role(e uuid) returns text
language sql stable security definer set search_path = public, extensions as $$
  select role from sn_members where event_id = e and user_id = auth.uid()
$$;

create or replace function public.sn_my_player(e uuid) returns uuid
language sql stable security definer set search_path = public, extensions as $$
  select player_id from sn_members where event_id = e and user_id = auth.uid() and role = 'player'
$$;

create or replace function public.sn_is_member(e uuid) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select exists (select 1 from sn_members where event_id = e and user_id = auth.uid())
$$;

-- realtime: members may see their event's pulse row
drop policy if exists sn_pulse_read on public.sn_pulse;
create policy sn_pulse_read on public.sn_pulse for select to authenticated using (public.sn_is_member(event_id));

create or replace function public.sn_bump(e uuid, k text default null) returns void
language sql security definer set search_path = public, extensions as $$
  insert into sn_pulse (event_id, rev, kind, at) values (e, 1, k, now())
  on conflict (event_id) do update set rev = sn_pulse.rev + 1, kind = excluded.kind, at = now()
$$;

create or replace function public.sn_setting(e uuid, k text, d boolean) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce((select (settings ->> k)::boolean from sn_events where id = e), d)
$$;

-- cells that count as done on a card: the free space plus every photo not rejected
create or replace function public.sn_done(c uuid) returns int[]
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(array_agg(distinct x), '{}') from (
    select (ord - 1)::int as x from sn_cards, jsonb_array_elements(cells) with ordinality as a(el, ord)
      where sn_cards.id = c and coalesce((el ->> 'free')::boolean, false)
    union
    select cell from sn_photos where card_id = c and status <> 'rejected'
  ) s
$$;

-- progress toward the round's pattern: the best of the pattern's allowed shapes
create or replace function public.sn_progress(c uuid, out done int, out need int, out complete boolean, out best int[])
language plpgsql stable security definer set search_path = public, extensions as $$
declare d int[]; p jsonb; s jsonb; cells int[]; n int; got int;
begin
  select public.sn_done(c) into d;
  select r.pattern into p from sn_cards k join sn_rounds r on r.id = k.round_id where k.id = c;
  done := 0; need := 1; complete := false; best := '{}';
  if p is null then return; end if;
  for s in select * from jsonb_array_elements(p -> 'sets') loop
    select array_agg(v::int) into cells from jsonb_array_elements_text(s) v;
    n := coalesce(array_length(cells, 1), 0);
    if n = 0 then continue; end if;
    select count(*) into got from unnest(cells) x where x = any(d);
    if best = '{}' or (got::float / n) > (done::float / need) or ((got::float / n) = (done::float / need) and n < need) then
      done := got; need := n; best := cells;
    end if;
    if got = n then complete := true; done := got; need := n; best := cells; exit; end if;
  end loop;
end $$;

create or replace function public.sn_code() returns text
language plpgsql as $$
declare a text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; c text;
begin
  loop
    c := '';
    for i in 1..6 loop c := c || substr(a, 1 + floor(random() * length(a))::int, 1); end loop;
    exit when not exists (select 1 from sn_events where code = c);
  end loop;
  return c;
end $$;

-- ---------- joining ----------
create or replace function public.snap_create_event(p_name text, p_settings jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); em text; e sn_events;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Please sign in with your email to host a game.' using errcode = 'P0001';
  end if;
  em := lower(auth.jwt() ->> 'email');
  if (select require_license from sn_config where id = 1) and not exists (select 1 from sn_licenses where lower(email) = em) then
    raise exception 'This email does not have a host licence yet.' using errcode = 'P0001';
  end if;
  insert into sn_events (code, name, host_id, settings)
    values (sn_code(), left(coalesce(nullif(trim(p_name), ''), 'Christmas Photo Bingo'), 60), uid,
            jsonb_build_object('leaderboard', true, 'gallery', true, 'register', true, 'sounds', true, 'snow', true,
                               'tv_photos', true, 'tv_ranks', true, 'dup_photos', false, 'quality', 'high', 'retention_days', 30) || coalesce(p_settings, '{}'))
    returning * into e;
  insert into sn_members (event_id, user_id, role) values (e.id, uid, 'host');
  perform sn_bump(e.id, 'event');
  return jsonb_build_object('id', e.id, 'code', e.code);
end $$;

create or replace function public.snap_host_events()
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', e.id, 'code', e.code, 'name', e.name, 'created_at', e.created_at,
     'players', (select count(*) from sn_players p where p.event_id = e.id and not p.removed)) order by e.created_at desc), '[]')
  from sn_events e join sn_members m on m.event_id = e.id and m.user_id = auth.uid() and m.role = 'host'
$$;

-- what someone sees before joining: the event name and the names the host already entered
create or replace function public.snap_lookup(p_code text)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('id', e.id, 'name', e.name, 'register', coalesce((e.settings ->> 'register')::boolean, true),
    'names', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name), '[]')
              from sn_players p where p.event_id = e.id and not p.removed and p.user_id is null))
  from sn_events e where e.code = upper(trim(p_code)) and e.status = 'open'
$$;

create or replace function public.snap_join(p_code text, p_name text, p_player uuid default null, p_consent jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); e sn_events; pl sn_players; m sn_members; nm text := trim(coalesce(p_name, ''));
begin
  if uid is null then raise exception 'Not signed in.' using errcode = 'P0001'; end if;
  select * into e from sn_events where code = upper(trim(p_code)) and status = 'open';
  if e.id is null then raise exception 'We could not find a game with that code.' using errcode = 'P0001'; end if;
  if coalesce((p_consent ->> 'host_view')::boolean, false) is false then
    raise exception 'Please agree to the photo terms to join.' using errcode = 'P0001'; end if;
  if coalesce((p_consent ->> 'minor')::boolean, false) and coalesce((p_consent ->> 'guardian')::boolean, false) is false then
    raise exception 'A parent or guardian needs to agree for players under 18.' using errcode = 'P0001'; end if;
  select * into m from sn_members where event_id = e.id and user_id = uid;
  if m.role = 'host' then raise exception 'You are the host of this game. Use a different device or browser to play.' using errcode = 'P0001'; end if;
  if m.role = 'player' then
    update sn_players set consent = p_consent, seen_at = now() where id = m.player_id returning * into pl;
    return jsonb_build_object('event_id', e.id, 'player_id', pl.id, 'name', pl.name);
  end if;
  if p_player is not null then
    update sn_players set user_id = uid, consent = p_consent, seen_at = now()
      where id = p_player and event_id = e.id and user_id is null and not removed returning * into pl;
    if pl.id is null then raise exception 'That name was just taken. Please pick another.' using errcode = 'P0001'; end if;
  else
    if not coalesce((e.settings ->> 'register')::boolean, true) then
      raise exception 'The host is not taking new names. Pick your name from the list.' using errcode = 'P0001'; end if;
    if length(nm) < 1 or length(nm) > 40 then raise exception 'Please enter your name.' using errcode = 'P0001'; end if;
    if exists (select 1 from sn_players where event_id = e.id and not removed and lower(trim(name)) = lower(nm)) then
      raise exception 'Someone already has that name. Add an initial, like "%".', nm || ' ' || 'B.' using errcode = 'P0001'; end if;
    insert into sn_players (event_id, name, user_id, consent, seen_at) values (e.id, nm, uid, p_consent, now()) returning * into pl;
  end if;
  if m.role = 'viewer' then delete from sn_members where event_id = e.id and user_id = uid; end if;
  insert into sn_members (event_id, user_id, role, player_id) values (e.id, uid, 'player', pl.id);
  perform sn_bump(e.id, 'players');
  return jsonb_build_object('event_id', e.id, 'player_id', pl.id, 'name', pl.name);
end $$;

create or replace function public.snap_join_tv(p_code text, p_key text)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); e sn_events;
begin
  select * into e from sn_events where code = upper(trim(p_code)) and tv_key = p_key;
  if e.id is null or uid is null then raise exception 'This TV link is not valid. Open TV mode again from the host dashboard.' using errcode = 'P0001'; end if;
  insert into sn_members (event_id, user_id, role) values (e.id, uid, 'viewer') on conflict do nothing;
  return jsonb_build_object('event_id', e.id);
end $$;

-- ---------- everything a device needs to draw its screens ----------
create or replace function public.snap_state(p_event uuid)
returns jsonb language plpgsql volatile security definer set search_path = public, extensions as $$
declare role text := sn_role(p_event); me uuid := sn_my_player(p_event); e sn_events; r sn_rounds;
  host boolean; lb boolean; gal boolean; tvp boolean; out jsonb; cur jsonb := null; mycard jsonb := null; rows jsonb;
begin
  if role is null then raise exception 'You are not part of this game.' using errcode = 'P0001'; end if;
  host := role = 'host';
  select * into e from sn_events where id = p_event;
  lb := host or (role = 'viewer' and coalesce((e.settings ->> 'tv_ranks')::boolean, true)) or (role = 'player' and coalesce((e.settings ->> 'leaderboard')::boolean, true));
  gal := host or coalesce((e.settings ->> 'gallery')::boolean, true);
  tvp := role <> 'viewer' or coalesce((e.settings ->> 'tv_photos')::boolean, true);
  select * into r from sn_rounds where event_id = p_event and status <> 'draft' order by number desc, created_at desc limit 1;

  if r.id is not null then
    cur := to_jsonb(r) - 'options' || jsonb_build_object('options', r.options);
    if role = 'player' then
      select jsonb_build_object('id', k.id, 'cells', k.cells,
        'photos', (select coalesce(jsonb_agg(jsonb_build_object('cell', ph.cell, 'path', ph.path, 'hash', ph.hash, 'status', ph.status, 'note', ph.note,
                   'uploaded_at', ph.uploaded_at, 'taken_at', ph.taken_at)), '[]') from sn_photos ph where ph.card_id = k.id),
        'progress', (select to_jsonb(x) from sn_progress(k.id) x))
      into mycard from sn_cards k where k.round_id = r.id and k.player_id = me;
    end if;
    if lb or role = 'player' then
      select coalesce(jsonb_agg(row order by (row ->> 'rank_key')), '[]') into rows from (
        select jsonb_build_object('player_id', p.id, 'name', p.name, 'team', p.team, 'avatar', p.avatar_path,
          'done', g.done, 'need', g.need, 'complete', g.complete,
          'photos', (select count(*) from sn_photos ph where ph.card_id = k.id and ph.status <> 'rejected'),
          'sub', (select s.status from sn_submissions s where s.round_id = r.id and s.player_id = p.id order by s.seq desc limit 1),
          'sub_at', (select s.submitted_at from sn_submissions s where s.round_id = r.id and s.player_id = p.id order by s.seq desc limit 1),
          'winner', r.winner_id = p.id,
          'rank_key', lpad((1000 - round(1000.0 * g.done / greatest(g.need, 1)))::text, 4, '0') || p.name) as row
        from sn_cards k join sn_players p on p.id = k.player_id and not p.removed, lateral sn_progress(k.id) g
        where k.round_id = r.id and (lb or p.id = me)) t;
      cur := cur || jsonb_build_object('board', rows);
    end if;
    -- approved photos for the TV / gallery strip
    if tvp then
      cur := cur || jsonb_build_object('approved', (select coalesce(jsonb_agg(jsonb_build_object('path', ph.path, 'name', p.name, 'cell', ph.cell,
              'text', (k.cells -> ph.cell) ->> 't') order by ph.uploaded_at desc), '[]')
        from sn_photos ph join sn_players p on p.id = ph.player_id join sn_cards k on k.id = ph.card_id
        where ph.round_id = r.id and ph.status <> 'rejected' and (host or coalesce((p.consent ->> 'share')::boolean, false))
          and (host or gal or role = 'viewer')
        limit 60));
    end if;
  end if;

  out := jsonb_build_object(
    'now', clock_timestamp(), 'role', role, 'me', me,
    'event', jsonb_build_object('id', e.id, 'code', e.code, 'name', e.name, 'status', e.status,
              'settings', e.settings) || case when host then jsonb_build_object('tv_key', e.tv_key) else '{}' end,
    'round', cur, 'card', mycard,
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'team', p.team, 'avatar', p.avatar_path,
                  'joined', p.user_id is not null) || case when host then jsonb_build_object('consent', p.consent, 'seen_at', p.seen_at) else '{}' end
                order by p.created_at), '[]') from sn_players p where p.event_id = p_event and not p.removed),
    'rounds', (select coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'number', x.number, 'title', x.title, 'prize', x.prize, 'status', x.status,
                  'pattern', x.pattern ->> 'name', 'size', x.size, 'winner', (select name from sn_players where id = x.winner_id),
                  'winner_id', x.winner_id, 'ended_at', x.ended_at) order by x.number), '[]') from sn_rounds x where x.event_id = p_event and (host or x.status <> 'draft')),
    'awards', (select coalesce(jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'prize', a.prize, 'name', p.name, 'player_id', p.id,
                  'round_id', a.round_id) order by a.created_at), '[]') from sn_awards a join sn_players p on p.id = a.player_id where a.event_id = p_event),
    'submissions', (select coalesce(jsonb_agg(jsonb_build_object('id', s.id, 'seq', s.seq, 'ref', s.ref, 'round_id', s.round_id, 'player_id', s.player_id,
                  'name', p.name, 'submitted_at', s.submitted_at, 'card_path', s.card_path, 'status', s.status, 'note', s.note, 'reviewed_at', s.reviewed_at)
                order by s.submitted_at, s.seq), '[]')
                from sn_submissions s join sn_players p on p.id = s.player_id join sn_rounds x on x.id = s.round_id
                where x.event_id = p_event and (host or s.player_id = me
                   or (s.status = 'approved' and coalesce((p.consent ->> 'share')::boolean, false))))
  );
  if host then
    select jsonb_build_object('id', x.id, 'number', x.number, 'title', x.title, 'prize', x.prize, 'size', x.size, 'pattern', x.pattern,
      'free_space', x.free_space, 'distribution', x.distribution, 'mode', x.mode, 'time_limit', x.time_limit, 'auto_approve', x.auto_approve, 'options', x.options)
      into cur from sn_rounds x where x.event_id = p_event and x.status = 'draft' order by x.created_at desc limit 1;
    out := out || jsonb_build_object('draft', cur);
  end if;
  if me is not null then update sn_players set seen_at = now() where id = me and (seen_at is null or seen_at < now() - interval '30 seconds'); end if;
  return out;
end $$;

-- full detail of one player's card (host review, or the player's own, or an approved winner)
create or replace function public.snap_card(p_round uuid, p_player uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare e uuid; role text; k sn_cards; ok boolean;
begin
  select event_id into e from sn_rounds where id = p_round;
  role := sn_role(e);
  if role is null then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  ok := role = 'host' or sn_my_player(e) = p_player
     or exists (select 1 from sn_submissions s join sn_players p on p.id = s.player_id where s.round_id = p_round and s.player_id = p_player
                and s.status = 'approved' and coalesce((p.consent ->> 'share')::boolean, false));
  if not ok then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  select * into k from sn_cards where round_id = p_round and player_id = p_player;
  return jsonb_build_object('id', k.id, 'cells', k.cells, 'progress', (select to_jsonb(x) from sn_progress(k.id) x),
    'photos', (select coalesce(jsonb_agg(jsonb_build_object('id', ph.id, 'cell', ph.cell, 'path', ph.path, 'status', ph.status, 'note', ph.note,
                 'uploaded_at', ph.uploaded_at, 'taken_at', ph.taken_at, 'hash', ph.hash)), '[]') from sn_photos ph where ph.card_id = k.id));
end $$;

-- the photo gallery: every round, filtered by what this person may see
create or replace function public.snap_gallery(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
declare role text := sn_role(p_event); me uuid := sn_my_player(p_event); host boolean;
begin
  if role is null then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  host := role = 'host';
  return (select coalesce(jsonb_agg(jsonb_build_object('id', ph.id, 'path', ph.path, 'player_id', p.id, 'name', p.name, 'team', p.team,
            'round', r.number, 'round_id', r.id, 'cell', ph.cell, 'text', (k.cells -> ph.cell) ->> 't', 'icon', (k.cells -> ph.cell) ->> 'i',
            'uploaded_at', ph.uploaded_at, 'favorite', ph.favorite, 'status', ph.status, 'winner', r.winner_id = p.id) order by r.number, ph.uploaded_at), '[]')
    from sn_photos ph join sn_players p on p.id = ph.player_id join sn_rounds r on r.id = ph.round_id join sn_cards k on k.id = ph.card_id
    where r.event_id = p_event and ph.status <> 'rejected'
      and (host or p.id = me or (coalesce((p.consent ->> 'share')::boolean, false)
           and (select coalesce((settings ->> 'gallery')::boolean, true) from sn_events where id = p_event))));
end $$;

-- ---------- player actions ----------
create or replace function public.snap_photo(p_round uuid, p_cell int, p_path text, p_hash text, p_taken timestamptz)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r sn_rounds; me uuid; k sn_cards; dup int; ph sn_photos;
begin
  select * into r from sn_rounds where id = p_round;
  me := sn_my_player(r.event_id);
  if me is null then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if r.status not in ('live') then raise exception 'Photos open when the host starts the round.' using errcode = 'P0001'; end if;
  if r.ends_at is not null and clock_timestamp() > r.ends_at then raise exception 'Time is up for this round.' using errcode = 'P0001'; end if;
  select * into k from sn_cards where round_id = p_round and player_id = me;
  if k.id is null or p_cell < 0 or p_cell >= jsonb_array_length(k.cells) then raise exception 'That square is not on your card.' using errcode = 'P0001'; end if;
  if coalesce(((k.cells -> p_cell) ->> 'free')::boolean, false) then raise exception 'That is the free space.' using errcode = 'P0001'; end if;
  if split_part(p_path, '/', 1) <> r.event_id::text or split_part(p_path, '/', 2) <> me::text then raise exception 'Bad photo path.' using errcode = 'P0001'; end if;
  if p_hash is not null and not sn_setting(r.event_id, 'dup_photos', false) then
    select count(*) into dup from sn_photos where card_id = k.id and cell <> p_cell and hash = p_hash and status <> 'rejected';
    if dup > 0 then raise exception 'You already used this photo on another square. Take a new one.' using errcode = 'P0001'; end if;
  end if;
  insert into sn_photos (card_id, round_id, player_id, cell, path, hash, taken_at)
    values (k.id, p_round, me, p_cell, p_path, p_hash, p_taken)
    on conflict (card_id, cell) do update set path = excluded.path, hash = excluded.hash, taken_at = excluded.taken_at,
      uploaded_at = now(), status = 'ok', note = null
    returning * into ph;
  perform sn_bump(r.event_id, 'photo');
  return jsonb_build_object('cell', ph.cell, 'path', ph.path, 'uploaded_at', ph.uploaded_at);
end $$;

create or replace function public.snap_photo_remove(p_round uuid, p_cell int)
returns text language plpgsql security definer set search_path = public, extensions as $$
declare r sn_rounds; me uuid; pth text;
begin
  select * into r from sn_rounds where id = p_round; me := sn_my_player(r.event_id);
  if me is null then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if r.status not in ('live','paused','released') then raise exception 'This round is over.' using errcode = 'P0001'; end if;
  delete from sn_photos ph using sn_cards k where k.id = ph.card_id and k.round_id = p_round and k.player_id = me and ph.cell = p_cell returning ph.path into pth;
  perform sn_bump(r.event_id, 'photo');
  return pth;
end $$;

create or replace function public.snap_submit(p_round uuid)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r sn_rounds; me uuid; k sn_cards; g record; s sn_submissions; t timestamptz := clock_timestamp(); refc text;
begin
  select * into r from sn_rounds where id = p_round for update;
  me := sn_my_player(r.event_id);
  if me is null then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if r.status <> 'live' then raise exception 'The round is not running right now.' using errcode = 'P0001'; end if;
  if r.ends_at is not null and t > r.ends_at then raise exception 'Time is up for this round.' using errcode = 'P0001'; end if;
  if exists (select 1 from sn_submissions where round_id = p_round and player_id = me and status = 'pending') then
    raise exception 'Your bingo is already waiting for the host.' using errcode = 'P0001'; end if;
  select * into k from sn_cards where round_id = p_round and player_id = me;
  select * into g from sn_progress(k.id);
  if not g.complete then raise exception 'Your card does not match the pattern yet.' using errcode = 'P0001'; end if;
  refc := 'SN-' || to_char(t at time zone 'UTC', 'MMDD') || '-' || upper(substr(encode(gen_random_bytes(4), 'hex'), 1, 6));
  insert into sn_submissions (round_id, player_id, ref, submitted_at) values (p_round, me, refc, t) returning * into s;
  -- automatic approval, only when the host turned it on: the first complete card wins
  if r.auto_approve and r.winner_id is null then
    update sn_submissions set status = 'approved', reviewed_at = clock_timestamp() where id = s.id;
    update sn_photos set status = 'approved' where card_id = k.id and status = 'ok';
    update sn_rounds set winner_id = me, status = 'ended', ended_at = clock_timestamp() where id = p_round;
    s.status := 'approved';
  end if;
  perform sn_bump(r.event_id, case when s.status = 'approved' then 'winner' else 'submission' end);
  return jsonb_build_object('id', s.id, 'ref', s.ref, 'submitted_at', s.submitted_at, 'status', s.status, 'cells', g.best);
end $$;

create or replace function public.snap_submission_image(p_sub uuid, p_path text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare s sn_submissions; e uuid;
begin
  select * into s from sn_submissions where id = p_sub;
  select event_id into e from sn_rounds where id = s.round_id;
  if sn_my_player(e) is distinct from s.player_id then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  if split_part(p_path, '/', 1) <> e::text or split_part(p_path, '/', 2) <> s.player_id::text then raise exception 'Bad path.' using errcode = 'P0001'; end if;
  update sn_submissions set card_path = p_path where id = p_sub;
  perform sn_bump(e, 'submission');
end $$;

create or replace function public.snap_avatar(p_event uuid, p_path text)
returns void language plpgsql security definer set search_path = public, extensions as $$
declare me uuid := sn_my_player(p_event);
begin
  if me is null or split_part(p_path, '/', 2) <> me::text then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  update sn_players set avatar_path = p_path where id = me; perform sn_bump(p_event, 'players');
end $$;

-- ---------- host actions ----------
create or replace function public.snap_host(p_event uuid, p_action text, a jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare r sn_rounds; pl sn_players; s sn_submissions; n int; res jsonb := '{}'; t timestamptz := clock_timestamp(); kv record;
begin
  if sn_role(p_event) is distinct from 'host' then raise exception 'Only the host can do that.' using errcode = 'P0001'; end if;

  case p_action
  when 'event' then
    update sn_events set name = coalesce(left(nullif(trim(a ->> 'name'), ''), 60), name),
      settings = settings || coalesce(a -> 'settings', '{}') where id = p_event;
  when 'add_player' then
    insert into sn_players (event_id, name, team) values (p_event, trim(a ->> 'name'), nullif(trim(a ->> 'team'), '')) returning * into pl;
    res := jsonb_build_object('id', pl.id);
  when 'edit_player' then
    update sn_players set name = coalesce(nullif(trim(a ->> 'name'), ''), name),
      team = case when a ? 'team' then nullif(trim(a ->> 'team'), '') else team end,
      avatar_path = case when a ? 'avatar' then a ->> 'avatar' else avatar_path end
      where id = (a ->> 'id')::uuid and event_id = p_event;
  when 'remove_player' then
    update sn_players set removed = true where id = (a ->> 'id')::uuid and event_id = p_event;
    delete from sn_members where event_id = p_event and player_id = (a ->> 'id')::uuid;
  when 'save_round' then   -- create or update the draft round
    select * into r from sn_rounds where event_id = p_event and status = 'draft' order by created_at desc limit 1;
    if r.id is null then
      insert into sn_rounds (event_id, number, pattern)
        values (p_event, coalesce((select max(number) from sn_rounds where event_id = p_event), 0) + 1, a -> 'pattern') returning * into r;
    end if;
    update sn_rounds set title = a ->> 'title', prize = a ->> 'prize', size = coalesce((a ->> 'size')::int, size),
      pattern = coalesce(a -> 'pattern', pattern), free_space = coalesce((a ->> 'free_space')::boolean, free_space),
      distribution = coalesce(a ->> 'distribution', distribution), mode = coalesce(a ->> 'mode', mode),
      time_limit = nullif((a ->> 'time_limit')::int, 0), auto_approve = coalesce((a ->> 'auto_approve')::boolean, false),
      options = coalesce(a -> 'options', options), number = coalesce((a ->> 'number')::int, number)
      where id = r.id;
    res := jsonb_build_object('id', r.id);
  when 'release' then      -- a: {round_id, cards: {player_id: cells}}
    select * into r from sn_rounds where id = (a ->> 'round_id')::uuid and event_id = p_event for update;
    if r.id is null or r.status <> 'draft' then raise exception 'Set up a new round first.' using errcode = 'P0001'; end if;
    update sn_rounds set status = 'ended', ended_at = coalesce(ended_at, t) where event_id = p_event and status in ('released','live','paused');
    for kv in select * from jsonb_each(a -> 'cards') loop
      if jsonb_array_length(kv.value) <> r.size * r.size then raise exception 'Card size mismatch.' using errcode = 'P0001'; end if;
      insert into sn_cards (round_id, player_id, cells)
        select r.id, p.id, kv.value from sn_players p where p.id = (kv.key)::uuid and p.event_id = p_event and not p.removed;
    end loop;
    update sn_rounds set status = 'released', released_at = t where id = r.id;
    res := jsonb_build_object('cards', (select count(*) from sn_cards where round_id = r.id));
  when 'add_cards' then    -- latecomers: cards for players who joined after release
    select * into r from sn_rounds where id = (a ->> 'round_id')::uuid and event_id = p_event;
    for kv in select * from jsonb_each(a -> 'cards') loop
      insert into sn_cards (round_id, player_id, cells)
        select r.id, p.id, kv.value from sn_players p where p.id = (kv.key)::uuid and p.event_id = p_event and not p.removed
        on conflict (round_id, player_id) do nothing;
    end loop;
  when 'start' then
    update sn_rounds set status = 'live', started_at = coalesce(started_at, t),
      ends_at = case when time_limit is not null then t + make_interval(secs => time_limit) end
      where event_id = p_event and id = (a ->> 'round_id')::uuid and status = 'released';
  when 'pause' then
    update sn_rounds set status = 'paused', remaining = case when ends_at is not null then greatest(0, extract(epoch from ends_at - t)::int) end, ends_at = null
      where event_id = p_event and id = (a ->> 'round_id')::uuid and status = 'live';
  when 'resume' then
    update sn_rounds set status = 'live', ends_at = case when remaining is not null then t + make_interval(secs => remaining) end, remaining = null
      where event_id = p_event and id = (a ->> 'round_id')::uuid and status = 'paused';
  when 'add_time' then
    update sn_rounds set ends_at = ends_at + make_interval(secs => (a ->> 'secs')::int) where id = (a ->> 'round_id')::uuid and event_id = p_event and ends_at is not null;
  when 'end' then
    update sn_rounds set status = 'ended', ended_at = t where event_id = p_event and id = (a ->> 'round_id')::uuid and status <> 'ended';
  when 'photo' then        -- a: {id, status ok|approved|rejected, note, favorite}
    update sn_photos ph set status = coalesce(a ->> 'status', ph.status), note = case when a ? 'note' then a ->> 'note' else ph.note end,
      favorite = coalesce((a ->> 'favorite')::boolean, ph.favorite)
      from sn_rounds x where x.id = ph.round_id and x.event_id = p_event and ph.id = (a ->> 'id')::uuid;
  when 'delete_photo' then
    delete from sn_photos ph using sn_rounds x where x.id = ph.round_id and x.event_id = p_event and ph.id = (a ->> 'id')::uuid;
  when 'review' then       -- a: {id, decision approve|reject|correction, note}
    select s2.* into s from sn_submissions s2 join sn_rounds x on x.id = s2.round_id where s2.id = (a ->> 'id')::uuid and x.event_id = p_event;
    if s.id is null then raise exception 'Submission not found.' using errcode = 'P0001'; end if;
    select * into r from sn_rounds where id = s.round_id for update;
    if a ->> 'decision' = 'approve' then
      if r.winner_id is not null and r.winner_id <> s.player_id and not coalesce((r.options ->> 'multi_winner')::boolean, false) then
        raise exception 'This round already has a winner.' using errcode = 'P0001'; end if;
      update sn_submissions set status = 'approved', note = a ->> 'note', reviewed_at = t where id = s.id;
      update sn_photos set status = 'approved' where round_id = r.id and player_id = s.player_id and status = 'ok';
      update sn_rounds set winner_id = coalesce(winner_id, s.player_id),
        status = case when coalesce((options ->> 'multi_winner')::boolean, false) then status else 'ended' end,
        ended_at = case when coalesce((options ->> 'multi_winner')::boolean, false) then ended_at else t end where id = r.id;
      perform sn_bump(p_event, 'winner');
      return jsonb_build_object('ok', true);
    else
      update sn_submissions set status = case when a ->> 'decision' = 'correction' then 'correction' else 'rejected' end,
        note = a ->> 'note', reviewed_at = t where id = s.id;
    end if;
  when 'award' then
    insert into sn_awards (event_id, round_id, player_id, title, prize)
      values (p_event, nullif(a ->> 'round_id', '')::uuid, (a ->> 'player_id')::uuid, a ->> 'title', nullif(a ->> 'prize', ''));
    perform sn_bump(p_event, 'award');
    return '{}';
  when 'remove_award' then
    delete from sn_awards where id = (a ->> 'id')::uuid and event_id = p_event;
  when 'announce' then
    perform sn_bump(p_event, 'announce:' || coalesce(a ->> 'what', ''));
    return '{}';
  when 'close' then
    update sn_events set status = 'closed' where id = p_event;
  when 'reopen' then
    update sn_events set status = 'open' where id = p_event;
  when 'new_tv_key' then
    update sn_events set tv_key = encode(gen_random_bytes(9), 'hex') where id = p_event;
    delete from sn_members where event_id = p_event and role = 'viewer';
  when 'delete_event' then
    delete from sn_events where id = p_event;
    return '{}';
  else
    raise exception 'Unknown action %', p_action using errcode = 'P0001';
  end case;
  perform sn_bump(p_event, p_action);
  return res;
end $$;

-- everything for the results export (host only)
create or replace function public.snap_export(p_event uuid)
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if sn_role(p_event) is distinct from 'host' then raise exception 'Only the host can export.' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'event', (select to_jsonb(e) - 'tv_key' - 'host_id' from sn_events e where id = p_event),
    'players', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'team', team, 'joined', user_id is not null, 'removed', removed)), '[]') from sn_players where event_id = p_event),
    'rounds', (select coalesce(jsonb_agg(jsonb_build_object('number', r.number, 'title', r.title, 'prize', r.prize, 'pattern', r.pattern ->> 'name', 'size', r.size,
        'status', r.status, 'started_at', r.started_at, 'ended_at', r.ended_at, 'winner', (select name from sn_players where id = r.winner_id),
        'cards', (select coalesce(jsonb_agg(jsonb_build_object('player', p.name, 'done', g.done, 'need', g.need, 'complete', g.complete,
                   'photos', (select count(*) from sn_photos ph where ph.card_id = k.id))), '[]')
                  from sn_cards k join sn_players p on p.id = k.player_id, lateral sn_progress(k.id) g where k.round_id = r.id)) order by r.number), '[]')
      from sn_rounds r where r.event_id = p_event),
    'submissions', (select coalesce(jsonb_agg(jsonb_build_object('round', r.number, 'player', p.name, 'ref', s.ref, 'submitted_at', s.submitted_at,
        'status', s.status, 'note', s.note, 'reviewed_at', s.reviewed_at) order by s.submitted_at, s.seq), '[]')
      from sn_submissions s join sn_rounds r on r.id = s.round_id join sn_players p on p.id = s.player_id where r.event_id = p_event),
    'awards', (select coalesce(jsonb_agg(jsonb_build_object('title', a.title, 'prize', a.prize, 'player', p.name)), '[]')
      from sn_awards a join sn_players p on p.id = a.player_id where a.event_id = p_event));
end $$;

-- ---------- who may call what ----------
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'snap\_%' or p.proname like 'sn\_%') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  revoke all on function public.sn_bump(uuid, text) from authenticated;
  revoke all on function public.sn_code() from authenticated;
end $$;
revoke all on public.sn_config, public.sn_licenses, public.sn_events, public.sn_players, public.sn_members, public.sn_rounds,
  public.sn_cards, public.sn_photos, public.sn_submissions, public.sn_awards from anon, authenticated;
revoke all on public.sn_pulse from anon;
grant select on public.sn_pulse to authenticated;

-- ---------- live updates ----------
do $$ begin
  if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'sn_pulse') then
    alter publication supabase_realtime add table public.sn_pulse;
  end if;
end $$;

-- ---------- private photo storage ----------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('snapit', 'snapit', false, 8388608, array['image/jpeg','image/png','image/webp'])
  on conflict (id) do update set public = false, file_size_limit = 8388608, allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- folders: <event id>/<player id>/<file>   (the host may also use <event id>/host/<file>)
create or replace function public.sn_can_write(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions as $$
declare e uuid; who text;
begin
  begin e := split_part(p_name, '/', 1)::uuid; exception when others then return false; end;
  who := split_part(p_name, '/', 2);
  if sn_role(e) = 'host' then return true; end if;
  return sn_my_player(e)::text = who and (select status from sn_events where id = e) = 'open';
end $$;

create or replace function public.sn_can_read(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions as $$
declare e uuid; role text; who text;
begin
  begin e := split_part(p_name, '/', 1)::uuid; exception when others then return false; end;
  role := sn_role(e); who := split_part(p_name, '/', 2);
  if role is null then return false; end if;
  if role = 'host' or sn_my_player(e)::text = who then return true; end if;
  -- profile pictures are visible to everyone in the event
  if exists (select 1 from sn_players where event_id = e and avatar_path = p_name) then return true; end if;
  -- other people's photos: only with that player's sharing permission
  return exists (select 1 from sn_photos ph join sn_players p on p.id = ph.player_id
                 where ph.path = p_name and ph.status <> 'rejected' and coalesce((p.consent ->> 'share')::boolean, false)
                   and (role = 'viewer' and sn_setting(e, 'tv_photos', true) or role = 'player' and sn_setting(e, 'gallery', true)))
      or exists (select 1 from sn_submissions s join sn_players p on p.id = s.player_id
                 where s.card_path = p_name and s.status = 'approved' and coalesce((p.consent ->> 'share')::boolean, false));
end $$;
grant execute on function public.sn_can_write(text), public.sn_can_read(text) to authenticated;

drop policy if exists snapit_insert on storage.objects;
drop policy if exists snapit_update on storage.objects;
drop policy if exists snapit_select on storage.objects;
drop policy if exists snapit_delete on storage.objects;
create policy snapit_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'snapit' and public.sn_can_write(name));
create policy snapit_update on storage.objects for update to authenticated
  using (bucket_id = 'snapit' and public.sn_can_write(name)) with check (bucket_id = 'snapit' and public.sn_can_write(name));
create policy snapit_select on storage.objects for select to authenticated
  using (bucket_id = 'snapit' and public.sn_can_read(name));
create policy snapit_delete on storage.objects for delete to authenticated
  using (bucket_id = 'snapit' and public.sn_can_write(name));

-- Done. To limit hosting to people who bought a licence later:
--   update public.sn_config set require_license = true;
--   insert into public.sn_licenses (email) values ('buyer@example.com');

-- ---------------------------------------------------------------------------
-- Part 2: owner page, host Terms, automatic photo cleanup
-- ---------------------------------------------------------------------------

-- The app owner (you). Add your email ONCE in the SQL Editor, not in any file:
--   insert into public.sn_owners (email) values ('you@example.com');
create table if not exists public.sn_owners (email text primary key, created_at timestamptz not null default now());
alter table public.sn_owners enable row level security;

create table if not exists public.sn_terms (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  email text not null,
  full_name text not null,
  terms_version text not null,
  terms_text text not null,
  accepted_at timestamptz not null default now(),
  ip text, user_agent text
);
create index if not exists sn_terms_user on public.sn_terms (user_id, terms_version);
alter table public.sn_terms enable row level security;
alter table public.sn_events add column if not exists photos_deleted_at timestamptz;

create or replace function public.sn_is_owner() returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select coalesce(auth.jwt() ->> 'role', '') = 'service_role'
    or exists (select 1 from sn_owners where lower(email) = lower(auth.jwt() ->> 'email') and not coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false))
$$;

-- ---------- host Terms ----------
create or replace function public.snap_terms_status(p_version text)
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('accepted', exists (select 1 from sn_terms where user_id = auth.uid() and terms_version = p_version),
    'name', (select full_name from sn_terms where user_id = auth.uid() order by accepted_at desc limit 1))
$$;

create or replace function public.snap_accept_terms(p_name text, p_version text, p_text text, p_ip text default null, p_ua text default null)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); em text := auth.jwt() ->> 'email'; t sn_terms;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) or em is null then
    raise exception 'Please sign in with your email first.' using errcode = 'P0001'; end if;
  if length(trim(coalesce(p_name, ''))) < 2 then raise exception 'Please type your full name.' using errcode = 'P0001'; end if;
  insert into sn_terms (user_id, email, full_name, terms_version, terms_text, ip, user_agent)
    values (uid, em, left(trim(p_name), 100), left(p_version, 40), left(p_text, 30000), left(p_ip, 60), left(p_ua, 300)) returning * into t;
  return jsonb_build_object('accepted_at', t.accepted_at, 'email', t.email);
end $$;

-- hosts must accept the current Terms before creating an event (version set by the app)
create or replace function public.snap_create_event(p_name text, p_settings jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
declare uid uuid := auth.uid(); em text; e sn_events;
begin
  if uid is null or coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then
    raise exception 'Please sign in with your email to host a game.' using errcode = 'P0001';
  end if;
  em := lower(auth.jwt() ->> 'email');
  if (select require_license from sn_config where id = 1) and not exists (select 1 from sn_licenses where lower(email) = em) and not sn_is_owner() then
    raise exception 'This email does not have a host licence yet. Use the email you bought with, or contact the seller.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from sn_terms where user_id = uid) then
    raise exception 'Please accept the Terms and Conditions first.' using errcode = 'P0001';
  end if;
  insert into sn_events (code, name, host_id, settings)
    values (sn_code(), left(coalesce(nullif(trim(p_name), ''), 'Christmas Photo Bingo'), 60), uid,
            jsonb_build_object('leaderboard', true, 'gallery', true, 'register', true, 'sounds', true, 'snow', true,
                               'tv_photos', true, 'tv_ranks', true, 'dup_photos', false, 'quality', 'high', 'retention_days', 30) || coalesce(p_settings, '{}'))
    returning * into e;
  insert into sn_members (event_id, user_id, role) values (e.id, uid, 'host');
  perform sn_bump(e.id, 'event');
  return jsonb_build_object('id', e.id, 'code', e.code);
end $$;

create or replace function public.snap_host_access()
returns jsonb language sql stable security definer set search_path = public, extensions as $$
  select jsonb_build_object('licensed', not (select require_license from sn_config where id = 1)
      or exists (select 1 from sn_licenses where lower(email) = lower(auth.jwt() ->> 'email')) or sn_is_owner(),
    'owner', sn_is_owner())
$$;

-- ---------- when photos are due to be deleted ----------
-- counted from the event's last activity (newest photo, round or the event itself)
create or replace function public.sn_last_activity(e uuid) returns timestamptz
language sql stable security definer set search_path = public, extensions as $$
  select greatest((select created_at from sn_events where id = e),
                  (select max(uploaded_at) from sn_photos ph join sn_rounds r on r.id = ph.round_id where r.event_id = e),
                  (select max(coalesce(ended_at, started_at, released_at)) from sn_rounds where event_id = e))
$$;
create or replace function public.sn_delete_after(e uuid) returns timestamptz
language sql stable security definer set search_path = public, extensions as $$
  select sn_last_activity(e) + make_interval(days => coalesce((select (settings ->> 'retention_days')::int from sn_events where id = e), 30))
$$;

-- files of events whose time is up (owner or the daily cleanup job only)
create or replace function public.snap_cleanup_list()
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not sn_is_owner() then raise exception 'Owner only.' using errcode = 'P0001'; end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('event_id', e.id, 'name', e.name, 'delete_after', sn_delete_after(e.id),
            'paths', (select coalesce(jsonb_agg(o.name), '[]') from storage.objects o where o.bucket_id = 'snapit' and o.name like e.id::text || '/%'))), '[]')
    from sn_events e where e.photos_deleted_at is null and sn_delete_after(e.id) < now());
end $$;

-- after the files are gone: remove photo records, keep results (rounds, claims, winners, awards)
create or replace function public.snap_cleanup_done(p_event uuid)
returns void language plpgsql security definer set search_path = public, extensions as $$
begin
  if not (sn_is_owner() or sn_role(p_event) = 'host') then raise exception 'Not allowed.' using errcode = 'P0001'; end if;
  delete from sn_photos ph using sn_rounds r where r.id = ph.round_id and r.event_id = p_event;
  update sn_submissions s set card_path = null from sn_rounds r where r.id = s.round_id and r.event_id = p_event;
  update sn_players set avatar_path = null where event_id = p_event;
  update sn_events set photos_deleted_at = now(), status = 'closed' where id = p_event;
  perform sn_bump(p_event, 'cleanup');
end $$;

-- ---------- owner page ----------
create or replace function public.snap_owner_overview()
returns jsonb language plpgsql stable security definer set search_path = public, extensions as $$
begin
  if not sn_is_owner() then raise exception 'This page is only for the app owner.' using errcode = 'P0001'; end if;
  return jsonb_build_object(
    'require_license', (select require_license from sn_config where id = 1),
    'licenses', (select coalesce(jsonb_agg(jsonb_build_object('email', l.email, 'note', l.note, 'created_at', l.created_at,
                   'events', (select count(*) from sn_events e join sn_terms t on t.user_id = e.host_id and lower(t.email) = lower(l.email)))
                 order by l.created_at desc), '[]') from sn_licenses l),
    'events', (select coalesce(jsonb_agg(x order by (x ->> 'created_at') desc), '[]') from (
        select jsonb_build_object('id', e.id, 'name', e.name, 'code', e.code, 'created_at', e.created_at, 'status', e.status,
          'host', (select email from sn_terms where user_id = e.host_id order by accepted_at desc limit 1),
          'players', (select count(*) from sn_players p where p.event_id = e.id and not p.removed),
          'rounds', (select count(*) from sn_rounds r where r.event_id = e.id and r.status <> 'draft'),
          'photos', (select count(*) from sn_photos ph join sn_rounds r on r.id = ph.round_id where r.event_id = e.id),
          'bytes', (select coalesce(sum((o.metadata ->> 'size')::bigint), 0) from storage.objects o where o.bucket_id = 'snapit' and o.name like e.id::text || '/%'),
          'last_activity', sn_last_activity(e.id), 'delete_after', sn_delete_after(e.id), 'photos_deleted_at', e.photos_deleted_at,
          'retention_days', coalesce((e.settings ->> 'retention_days')::int, 30)) as x
        from sn_events e) q),
    'total_bytes', (select coalesce(sum((metadata ->> 'size')::bigint), 0) from storage.objects where bucket_id = 'snapit'),
    'terms', (select coalesce(jsonb_agg(jsonb_build_object('email', t.email, 'name', t.full_name, 'version', t.terms_version, 'at', t.accepted_at) order by t.accepted_at desc), '[]')
              from (select * from sn_terms order by accepted_at desc limit 200) t));
end $$;

create or replace function public.snap_owner(p_action text, a jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = public, extensions as $$
begin
  if not sn_is_owner() then raise exception 'Owner only.' using errcode = 'P0001'; end if;
  case p_action
  when 'require_license' then update sn_config set require_license = coalesce((a ->> 'on')::boolean, false) where id = 1;
  when 'add_license' then
    if coalesce(a ->> 'email', '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'That email does not look right.' using errcode = 'P0001'; end if;
    insert into sn_licenses (email, note) values (lower(trim(a ->> 'email')), nullif(trim(a ->> 'note'), '')) on conflict (email) do update set note = excluded.note;
  when 'remove_license' then delete from sn_licenses where lower(email) = lower(a ->> 'email');
  when 'event_files' then
    return (select coalesce(jsonb_agg(o.name), '[]') from storage.objects o where o.bucket_id = 'snapit' and o.name like (a ->> 'id') || '/%');
  when 'delete_event' then delete from sn_events where id = (a ->> 'id')::uuid;
  else raise exception 'Unknown action %', p_action using errcode = 'P0001';
  end case;
  return '{}';
end $$;

-- the owner (and the cleanup job) may delete any SNAP IT! file
create or replace function public.sn_can_write(p_name text) returns boolean
language plpgsql stable security definer set search_path = public, extensions as $$
declare e uuid; who text;
begin
  begin e := split_part(p_name, '/', 1)::uuid; exception when others then return false; end;
  who := split_part(p_name, '/', 2);
  if sn_role(e) = 'host' then return true; end if;
  return sn_my_player(e)::text = who and (select status from sn_events where id = e) = 'open';
end $$;
create or replace function public.sn_can_read_any(p_name text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select public.sn_is_owner() or public.sn_can_read(p_name)
$$;
drop policy if exists snapit_select on storage.objects;
create policy snapit_select on storage.objects for select to authenticated
  using (bucket_id = 'snapit' and public.sn_can_read_any(name));
create or replace function public.sn_can_delete(p_name text) returns boolean
language sql stable security definer set search_path = public, extensions as $$
  select public.sn_is_owner() or public.sn_can_write(p_name)
$$;
drop policy if exists snapit_delete on storage.objects;
create policy snapit_delete on storage.objects for delete to authenticated
  using (bucket_id = 'snapit' and public.sn_can_delete(name));

-- permissions for everything above
do $$ declare f text; begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and (p.proname like 'snap\_%' or p.proname like 'sn\_%') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
    execute format('alter function %s set search_path = public, extensions', f);
  end loop;
  revoke all on function public.sn_bump(uuid, text) from authenticated;
  revoke all on function public.sn_code() from authenticated;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.snap_cleanup_list(), public.snap_cleanup_done(uuid), public.sn_is_owner() to service_role;
  end if;
end $$;
revoke all on public.sn_owners, public.sn_terms from anon, authenticated;
