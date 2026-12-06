-- =====================================================================
-- Mavan Creator accounts: tables, access rules and email alerts
--
-- Run this once in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- It is safe to run again (it only adds what is missing and replaces functions).
--
-- What it creates
--   creators    one row per creator account (made automatically at sign-up)
--   deals       offers from brands to one creator (you add these from /partners/admin/)
--   posts       open opportunities and updates every creator can see
--   interests   "I'm interested" clicks on an opportunity
--   admins      who can use /partners/admin/
--
-- Email alerts
--   Every alert is sent by the website (/api/notify) through Resend. The database
--   calls it with pg_net and a shared secret, so nobody else can trigger emails.
--
--   Creator gets an email when:  a new offer arrives, their account is approved,
--                                work is marked approved or paid, a new opportunity
--                                or update is posted (if they keep alerts on)
--   You get an email when:       a creator signs up, accepts, declines or submits
--                                work, or says they're interested in an opportunity
--
-- After running it, see the "AFTER YOU RUN THIS" notes at the bottom.
-- =====================================================================

create extension if not exists pg_net with schema extensions;

-- ---------- private settings (not reachable through the API) ----------
create schema if not exists private;
revoke all on schema private from public;

create table if not exists private.settings (
  key   text primary key,
  value text not null
);
revoke all on private.settings from public;

insert into private.settings (key, value) values
  ('notify_url',    'https://mavan.app/api/notify'),
  ('admin_email',   'hello@mavan.app'),
  ('notify_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create or replace function private.setting(p_key text)
returns text language sql stable security definer set search_path = '' as $$
  select value from private.settings where key = p_key;
$$;

-- ---------- tables ----------
create table if not exists public.creators (
  id                  uuid primary key references auth.users (id) on delete cascade,
  email               text not null,
  full_name           text not null default '' check (char_length(full_name) <= 120),
  platform            text not null default '' check (char_length(platform) <= 40),
  profile_url         text not null default '' check (char_length(profile_url) <= 300),
  audience            text not null default '' check (char_length(audience) <= 40),
  niche               text not null default '' check (char_length(niche) <= 80),
  city                text not null default '' check (char_length(city) <= 80),
  bio                 text not null default '' check (char_length(bio) <= 600),
  status              text not null default 'pending' check (status in ('pending', 'approved', 'paused')),
  email_notifications boolean not null default true,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.deals (
  id             uuid primary key default gen_random_uuid(),
  creator_id     uuid not null references public.creators (id) on delete cascade,
  brand_name     text not null check (char_length(brand_name) between 1 and 120),
  title          text not null check (char_length(title) between 1 and 160),
  brief          text not null default '' check (char_length(brief) <= 4000),
  deliverables   text not null default '' check (char_length(deliverables) <= 1000),
  fee            numeric(10, 2) not null default 0 check (fee >= 0),
  currency       text not null default 'USD' check (currency in ('USD', 'CAD')),
  due_date       date,
  status         text not null default 'offered'
                 check (status in ('offered', 'accepted', 'declined', 'submitted', 'completed', 'paid', 'cancelled')),
  submission_url text not null default '' check (char_length(submission_url) <= 500),
  creator_note   text not null default '' check (char_length(creator_note) <= 1000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists deals_creator_idx on public.deals (creator_id);

create table if not exists public.posts (
  id         uuid primary key default gen_random_uuid(),
  kind       text not null default 'opportunity' check (kind in ('opportunity', 'update')),
  title      text not null check (char_length(title) between 1 and 160),
  body       text not null default '' check (char_length(body) <= 4000),
  brand_name text not null default '' check (char_length(brand_name) <= 120),
  fee_range  text not null default '' check (char_length(fee_range) <= 60),
  niche      text not null default '' check (char_length(niche) <= 80),
  link_url   text not null default '' check (char_length(link_url) <= 500),
  closes_on  date,
  is_open    boolean not null default true,
  notify     boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.interests (
  post_id    uuid not null references public.posts (id) on delete cascade,
  creator_id uuid not null references public.creators (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, creator_id)
);

-- ---------- helpers ----------
create or replace function public.is_admin()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.my_creator_status()
returns text language sql stable security definer set search_path = '' as $$
  select status from public.creators where id = auth.uid();
$$;

-- Sends one alert through the website. Never blocks the change that caused it.
create or replace function private.notify(payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_url    text := private.setting('notify_url');
  v_secret text := private.setting('notify_secret');
begin
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return;
  end if;
  perform net.http_post(
    url     := v_url,
    body    := payload,
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret)
  );
exception when others then
  raise warning 'Mavan alert not sent: %', sqlerrm;
end;
$$;

create or replace function private.deal_json(d public.deals)
returns jsonb language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'id', d.id, 'brand', d.brand_name, 'title', d.title, 'fee', d.fee, 'currency', d.currency,
    'due', d.due_date, 'status', d.status, 'deliverables', d.deliverables,
    'link', d.submission_url, 'note', d.creator_note
  );
$$;

-- ---------- sign-up: make the creator row ----------
-- Only sign-ups from the creator page (role = creator) get a creator row, so an
-- admin user added in the dashboard does not appear as a creator.
create or replace function private.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if coalesce(m ->> 'role', '') = 'creator' then
    insert into public.creators (id, email, full_name, platform, profile_url, audience, niche, city)
    values (
      new.id, new.email,
      left(coalesce(m ->> 'full_name', ''), 120),
      left(coalesce(m ->> 'platform', ''), 40),
      left(coalesce(m ->> 'profile_url', ''), 300),
      left(coalesce(m ->> 'audience', ''), 40),
      left(coalesce(m ->> 'niche', ''), 80),
      left(coalesce(m ->> 'city', ''), 80)
    )
    on conflict (id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------- creators: guard + alerts ----------
create or replace function private.creators_before_update()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.status is distinct from old.status and not public.is_admin() then
    raise exception 'Only Mavan can change an account''s status';
  end if;
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists creators_before_update on public.creators;
create trigger creators_before_update
  before update on public.creators
  for each row execute function private.creators_before_update();

create or replace function private.creators_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    perform private.notify(jsonb_build_object(
      'type', 'admin_new_creator', 'to', private.setting('admin_email'),
      'name', new.full_name, 'creator', jsonb_build_object(
        'email', new.email, 'platform', new.platform, 'profile_url', new.profile_url,
        'audience', new.audience, 'niche', new.niche, 'city', new.city)));
  elsif new.status = 'approved' and old.status is distinct from 'approved' then
    perform private.notify(jsonb_build_object('type', 'approved', 'to', new.email, 'name', new.full_name));
  end if;
  return null;
end;
$$;

drop trigger if exists creators_after_change on public.creators;
create trigger creators_after_change
  after insert or update of status on public.creators
  for each row execute function private.creators_after_change();

-- ---------- deals: alerts ----------
create or replace function private.deals_before_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists deals_before_update on public.deals;
create trigger deals_before_update
  before update on public.deals
  for each row execute function private.deals_before_update();

create or replace function private.deals_after_change()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c public.creators;
begin
  select * into c from public.creators where id = new.creator_id;
  if tg_op = 'INSERT' then
    if c.email_notifications then
      perform private.notify(jsonb_build_object('type', 'new_offer', 'to', c.email, 'name', c.full_name, 'deal', private.deal_json(new)));
    end if;
  elsif new.status is distinct from old.status then
    if new.status in ('accepted', 'declined', 'submitted') then
      perform private.notify(jsonb_build_object(
        'type', 'admin_deal_update', 'to', private.setting('admin_email'),
        'name', c.full_name, 'creator_email', c.email, 'deal', private.deal_json(new)));
    elsif new.status in ('completed', 'paid', 'cancelled') and c.email_notifications then
      perform private.notify(jsonb_build_object('type', 'deal_' || new.status, 'to', c.email, 'name', c.full_name, 'deal', private.deal_json(new)));
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists deals_after_change on public.deals;
create trigger deals_after_change
  after insert or update of status on public.deals
  for each row execute function private.deals_after_change();

-- ---------- posts + interests: alerts ----------
create or replace function private.posts_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c record;
begin
  if not new.notify then
    return null;
  end if;
  for c in
    select email, full_name from public.creators
    where email_notifications
      and (status = 'approved' or (new.kind = 'update' and status = 'pending'))
  loop
    perform private.notify(jsonb_build_object(
      'type', 'new_post', 'to', c.email, 'name', c.full_name,
      'post', jsonb_build_object('kind', new.kind, 'title', new.title, 'brand', new.brand_name,
                                 'fee_range', new.fee_range, 'closes_on', new.closes_on)));
  end loop;
  return null;
end;
$$;

drop trigger if exists posts_after_insert on public.posts;
create trigger posts_after_insert
  after insert on public.posts
  for each row execute function private.posts_after_insert();

create or replace function private.interests_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c public.creators;
  p public.posts;
begin
  select * into c from public.creators where id = new.creator_id;
  select * into p from public.posts where id = new.post_id;
  perform private.notify(jsonb_build_object(
    'type', 'admin_interest', 'to', private.setting('admin_email'),
    'name', c.full_name, 'creator_email', c.email,
    'post', jsonb_build_object('title', p.title, 'brand', p.brand_name)));
  return null;
end;
$$;

drop trigger if exists interests_after_insert on public.interests;
create trigger interests_after_insert
  after insert on public.interests
  for each row execute function private.interests_after_insert();

-- ---------- creator actions on an offer ----------
-- accept / decline an offer, or submit the link to finished content
create or replace function public.respond_to_deal(p_deal uuid, p_action text, p_link text default null, p_note text default null)
returns public.deals language plpgsql security definer set search_path = '' as $$
declare
  d public.deals;
  v_note text := left(p_note, 1000);
begin
  select * into d from public.deals where id = p_deal and creator_id = auth.uid() for update;
  if not found then
    raise exception 'Offer not found';
  end if;

  if p_action = 'accept' and d.status = 'offered' then
    update public.deals set status = 'accepted', creator_note = coalesce(v_note, creator_note) where id = d.id returning * into d;
  elsif p_action = 'decline' and d.status = 'offered' then
    update public.deals set status = 'declined', creator_note = coalesce(v_note, creator_note) where id = d.id returning * into d;
  elsif p_action = 'submit' and d.status in ('accepted', 'submitted') then
    if coalesce(p_link, '') !~* '^https?://[^\s]+$' or char_length(p_link) > 500 then
      raise exception 'Add a full link to your content, starting with https://';
    end if;
    update public.deals set status = 'submitted', submission_url = p_link, creator_note = coalesce(v_note, creator_note)
      where id = d.id returning * into d;
  else
    raise exception 'This offer can''t be changed right now';
  end if;
  return d;
end;
$$;

-- ---------- row level security ----------
alter table public.creators  enable row level security;
alter table public.admins    enable row level security;
alter table public.deals     enable row level security;
alter table public.posts     enable row level security;
alter table public.interests enable row level security;

-- Start from nothing, then grant only what each role needs
revoke all on public.creators, public.admins, public.deals, public.posts, public.interests from anon, authenticated;
revoke all on function public.respond_to_deal(uuid, text, text, text) from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.my_creator_status() from public, anon;
grant execute on function public.respond_to_deal(uuid, text, text, text) to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.my_creator_status() to authenticated;

grant select on public.creators to authenticated;
grant update (full_name, platform, profile_url, audience, niche, city, bio, email_notifications, status)
  on public.creators to authenticated;
grant select on public.admins to authenticated;
grant select, insert, update, delete on public.deals to authenticated;
grant select, insert, update, delete on public.posts to authenticated;
grant select, insert, delete on public.interests to authenticated;

drop policy if exists "creators: read own, admin reads all" on public.creators;
create policy "creators: read own, admin reads all" on public.creators
  for select to authenticated using (id = auth.uid() or public.is_admin());

drop policy if exists "creators: edit own, admin edits all" on public.creators;
create policy "creators: edit own, admin edits all" on public.creators
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

drop policy if exists "admins: see own row" on public.admins;
create policy "admins: see own row" on public.admins
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "deals: creator reads own, admin reads all" on public.deals;
create policy "deals: creator reads own, admin reads all" on public.deals
  for select to authenticated using (creator_id = auth.uid() or public.is_admin());

drop policy if exists "deals: admin writes" on public.deals;
create policy "deals: admin writes" on public.deals
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "posts: creators read, admin reads all" on public.posts;
create policy "posts: creators read, admin reads all" on public.posts
  for select to authenticated using (
    public.is_admin()
    or (kind = 'update' and public.my_creator_status() in ('pending', 'approved'))
    or (kind = 'opportunity' and public.my_creator_status() = 'approved')
  );

drop policy if exists "posts: admin writes" on public.posts;
create policy "posts: admin writes" on public.posts
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "interests: read own, admin reads all" on public.interests;
create policy "interests: read own, admin reads all" on public.interests
  for select to authenticated using (creator_id = auth.uid() or public.is_admin());

drop policy if exists "interests: approved creators add own" on public.interests;
create policy "interests: approved creators add own" on public.interests
  for insert to authenticated with check (
    creator_id = auth.uid()
    and public.my_creator_status() = 'approved'
    and exists (select 1 from public.posts p where p.id = post_id and p.kind = 'opportunity' and p.is_open)
  );

drop policy if exists "interests: remove own" on public.interests;
create policy "interests: remove own" on public.interests
  for delete to authenticated using (creator_id = auth.uid());

-- =====================================================================
-- AFTER YOU RUN THIS
--
-- 1. Make yourself an admin. First create your login in
--    Authentication > Users > Add user (use your own email and a strong password),
--    then run (with your email):
--
--      insert into public.admins (user_id)
--      select id from auth.users where email = 'hello@mavan.app'
--      on conflict do nothing;
--
-- 2. Copy the alert secret into Vercel. Run:
--
--      select value from private.settings where key = 'notify_secret';
--
--    and save the result in Vercel > Project > Settings > Environment Variables
--    as NOTIFY_SECRET. Don't share it in chat or email.
--
-- 3. (Optional) Send creator-side alerts for your own admin actions to a
--    different inbox:
--
--      update private.settings set value = 'you@example.com' where key = 'admin_email';
-- =====================================================================
