-- =====================================================================
-- Mavan Creator Partnerships: tables, access rules, video uploads and email alerts
--
-- Run this in Supabase: Dashboard > SQL Editor > New query > paste > Run.
-- It is safe to run again (it only adds what is missing and replaces functions),
-- so run it again after every update to this file.
--
-- What it creates
--   creators          one row per creator account (made automatically at sign-up)
--   admins            who can use the team admin (/partners/admin/)
--   brands            brands you work with, and who on their side reviews videos
--   campaigns         jobs from a brand: the brief, who you need, money, dates, and
--                     a brief for every video
--   deals             an offer to one creator (one job can have many creators)
--   deal_items        one row per video in an offer, with its own detailed brief
--   submissions       every video version a creator uploads, and the review result
--   deal_messages     questions and answers between a creator and the Mavan team
--   creator_notes     your private notes and ratings (creators never see these)
--   campaign_matches  the AI's ranked list of best-fit creators for a job
--   posts, interests  open opportunities and "I'm interested" clicks
--
-- The flow
--   1. You add a brand and a job with a brief for each video.
--   2. AI matching ranks your approved creators for the job. You pick and send offers.
--   3. The creator reads the full brief and accepts (or declines).
--   4. They upload each video (or send a link). The brand (or you) approves it or
--      asks for changes. New versions can be uploaded until it's approved.
--   5. When every video is approved, the offer is approved and shows under Payouts.
--      You pay the creator and mark it paid.
--
-- Email alerts
--   Every alert is sent by the website (/api/notify) through Resend. The database
--   calls it with pg_net and a shared secret, so nobody else can trigger emails.
--
--   Creators get an email for: a new offer, approval of their account, a video
--     approved or changes requested, all work approved, payment sent, a message
--     from the team, new opportunities (all only if they keep alerts on).
--   Brand reviewers get an email for: access to review, and each new video to review.
--   You get an email for: sign-ups, offers accepted or declined, new videos,
--     brand decisions, work ready to pay, messages and interest in opportunities.
--
-- After running it, see the "AFTER YOU RUN THIS" notes at the bottom.
-- =====================================================================

create extension if not exists pg_net with schema extensions;
-- Runs the daily invite sending (see "Automatic invite sending" below)
create extension if not exists pg_cron;

-- ---------- private settings (not reachable through the API) ----------
create schema if not exists private;
revoke all on schema private from public;

create table if not exists private.settings (
  key   text primary key,
  value text not null
);
revoke all on private.settings from public;

insert into private.settings (key, value) values
  ('notify_url',    'https://www.mavan.app/api/notify'),
  ('admin_email',   'hello@mavan.app'),
  ('invites_url',   'https://www.mavan.app/api/invites'),
  ('notify_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;
-- mavan.app redirects to www.mavan.app, and the database's web requests don't follow
-- redirects, so point older settings at www directly
update private.settings set value = replace(value, 'https://mavan.app/', 'https://www.mavan.app/')
where key in ('notify_url', 'invites_url') and value like 'https://mavan.app/%';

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
alter table public.creators add column if not exists rates text not null default '' check (char_length(rates) <= 200);
alter table public.creators add column if not exists payout_method text not null default '' check (char_length(payout_method) <= 40);
alter table public.creators add column if not exists payout_details text not null default '' check (char_length(payout_details) <= 300);

create table if not exists public.admins (
  user_id uuid primary key references auth.users (id) on delete cascade
);

create table if not exists public.brands (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(name) between 1 and 120),
  website       text not null default '' check (char_length(website) <= 300),
  instagram     text not null default '' check (char_length(instagram) <= 300),
  industry      text not null default '' check (char_length(industry) <= 80),
  city          text not null default '' check (char_length(city) <= 80),
  contact_name  text not null default '' check (char_length(contact_name) <= 120),
  contact_email text not null default '' check (char_length(contact_email) <= 200),
  review_emails text[] not null default '{}' check (cardinality(review_emails) <= 10),
  notes         text not null default '' check (char_length(notes) <= 2000),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);

create table if not exists public.campaigns (
  id             uuid primary key default gen_random_uuid(),
  brand_id       uuid not null references public.brands (id) on delete cascade,
  title          text not null check (char_length(title) between 1 and 160),
  goal           text not null default '' check (char_length(goal) <= 3000),
  product        text not null default '' check (char_length(product) <= 300),
  key_message    text not null default '' check (char_length(key_message) <= 1000),
  platforms      text[] not null default '{}',
  niches         text[] not null default '{}',
  audience_sizes text[] not null default '{}',
  location       text not null default '' check (char_length(location) <= 120),
  creator_count  int not null default 1 check (creator_count between 1 and 100),
  brand_budget   numeric(10, 2) not null default 0 check (brand_budget >= 0),
  creator_fee    numeric(10, 2) not null default 0 check (creator_fee >= 0),
  currency       text not null default 'USD' check (currency in ('USD', 'CAD')),
  respond_by     date,
  draft_due      date,
  post_by        date,
  usage_rights   text not null default '' check (char_length(usage_rights) <= 500),
  items          jsonb not null default '[]'::jsonb
                 check (jsonb_typeof(items) = 'array' and jsonb_array_length(items) <= 20),
  status         text not null default 'draft' check (status in ('draft', 'open', 'active', 'done', 'cancelled')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists campaigns_brand_idx on public.campaigns (brand_id);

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
  status         text not null default 'offered',
  submission_url text not null default '' check (char_length(submission_url) <= 500),
  creator_note   text not null default '' check (char_length(creator_note) <= 1000),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
-- 'changes' = the brand asked for changes to at least one video
alter table public.deals drop constraint if exists deals_status_check;
alter table public.deals add constraint deals_status_check
  check (status in ('offered', 'accepted', 'declined', 'submitted', 'changes', 'completed', 'paid', 'cancelled'));
alter table public.deals add column if not exists campaign_id uuid references public.campaigns (id) on delete set null;
alter table public.deals add column if not exists brand_id uuid references public.brands (id) on delete set null;
alter table public.deals add column if not exists usage_rights text not null default '' check (char_length(usage_rights) <= 500);
alter table public.deals add column if not exists respond_by date;
alter table public.deals add column if not exists accepted_at timestamptz;
alter table public.deals add column if not exists completed_at timestamptz;
alter table public.deals add column if not exists paid_at timestamptz;
alter table public.deals add column if not exists payout_ref text not null default '' check (char_length(payout_ref) <= 200);
create index if not exists deals_creator_idx on public.deals (creator_id);
create index if not exists deals_campaign_idx on public.deals (campaign_id);
create index if not exists deals_brand_idx on public.deals (brand_id);

-- One row per video in an offer. The fields are the video's brief.
create table if not exists public.deal_items (
  id             uuid primary key default gen_random_uuid(),
  deal_id        uuid not null references public.deals (id) on delete cascade,
  position       int not null default 1,
  format         text not null default 'Reel' check (char_length(format) <= 40),
  title          text not null check (char_length(title) between 1 and 160),
  length         text not null default '' check (char_length(length) <= 40),
  aspect         text not null default '' check (char_length(aspect) <= 20),
  hook           text not null default '' check (char_length(hook) <= 600),
  talking_points text not null default '' check (char_length(talking_points) <= 2000),
  shots          text not null default '' check (char_length(shots) <= 2000),
  must_include   text not null default '' check (char_length(must_include) <= 1000),
  avoid          text not null default '' check (char_length(avoid) <= 1000),
  caption        text not null default '' check (char_length(caption) <= 1000),
  examples       text not null default '' check (char_length(examples) <= 1000),
  music          text not null default '' check (char_length(music) <= 300),
  due_date       date,
  status         text not null default 'todo' check (status in ('todo', 'submitted', 'changes', 'approved')),
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index if not exists deal_items_deal_idx on public.deal_items (deal_id);

-- Every version of every video. 'replaced' = a newer version was sent before review.
create table if not exists public.submissions (
  id             uuid primary key default gen_random_uuid(),
  deal_id        uuid not null references public.deals (id) on delete cascade,
  item_id        uuid not null references public.deal_items (id) on delete cascade,
  creator_id     uuid not null references public.creators (id) on delete cascade,
  version        int not null default 1,
  file_path      text not null default '' check (char_length(file_path) <= 400),
  file_name      text not null default '' check (char_length(file_name) <= 200),
  file_size      bigint not null default 0,
  file_type      text not null default '' check (char_length(file_type) <= 100),
  link_url       text not null default '' check (char_length(link_url) <= 500),
  note           text not null default '' check (char_length(note) <= 1000),
  status         text not null default 'pending' check (status in ('pending', 'approved', 'changes', 'replaced')),
  review_note    text not null default '' check (char_length(review_note) <= 2000),
  reviewed_by    text not null default '' check (reviewed_by in ('', 'brand', 'mavan')),
  reviewer_email text not null default '' check (char_length(reviewer_email) <= 200),
  reviewed_at    timestamptz,
  created_at     timestamptz not null default now(),
  check (file_path <> '' or link_url <> '')
);
create index if not exists submissions_item_idx on public.submissions (item_id);
create index if not exists submissions_deal_idx on public.submissions (deal_id);

create table if not exists public.deal_messages (
  id         uuid primary key default gen_random_uuid(),
  deal_id    uuid not null references public.deals (id) on delete cascade,
  author_id  uuid references auth.users (id) on delete set null,
  from_team  boolean not null default false,
  body       text not null check (char_length(body) between 1 and 2000),
  created_at timestamptz not null default now()
);
create index if not exists deal_messages_deal_idx on public.deal_messages (deal_id);

-- Only the team can see these
create table if not exists public.creator_notes (
  creator_id uuid primary key references public.creators (id) on delete cascade,
  rating     int check (rating between 1 and 5),
  tags       text[] not null default '{}',
  followers  int check (followers >= 0),
  avg_views  int check (avg_views >= 0),
  notes      text not null default '' check (char_length(notes) <= 2000),
  updated_at timestamptz not null default now()
);

create table if not exists public.campaign_matches (
  campaign_id uuid not null references public.campaigns (id) on delete cascade,
  creator_id  uuid not null references public.creators (id) on delete cascade,
  score       int not null default 0 check (score between 0 and 100),
  reasons     text not null default '' check (char_length(reasons) <= 1000),
  concerns    text not null default '' check (char_length(concerns) <= 600),
  angle       text not null default '' check (char_length(angle) <= 600),
  source      text not null default 'rules' check (source in ('ai', 'rules')),
  created_at  timestamptz not null default now(),
  primary key (campaign_id, creator_id)
);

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

-- Brands this login may review videos for: its email is on the brand's list AND this
-- session was opened from a link sent to that inbox (one-time link or confirmation).
-- Creator sign-ups skip email confirmation, so a password login alone doesn't prove
-- someone owns the address; without this check anyone could sign up with a brand
-- reviewer's email and watch that brand's videos.
create or replace function private.email_link_session()
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from jsonb_array_elements(
      case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) a
    where a ->> 'method' in ('otp', 'magiclink', 'email/signup')
  );
$$;

create or replace function private.reviewer_brand_ids()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select b.id from public.brands b
  where private.email_link_session()
    and exists (
      select 1 from auth.users u
      where u.id = auth.uid() and u.email_confirmed_at is not null
        and lower(u.email) = any (b.review_emails)
    );
$$;

create or replace function public.is_brand_reviewer()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from private.reviewer_brand_ids());
$$;

create or replace function private.my_email()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(email, '') from auth.users where id = auth.uid();
$$;

-- Sends one alert through the website. Never blocks the change that caused it.
create or replace function private.notify(payload jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_url    text := private.setting('notify_url');
  v_secret text := private.setting('notify_secret');
begin
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' or coalesce(payload ->> 'to', '') = '' then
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
    'due', d.due_date, 'respond_by', d.respond_by, 'status', d.status, 'deliverables', d.deliverables,
    'link', d.submission_url, 'note', d.creator_note, 'payout_ref', d.payout_ref
  );
$$;

create or replace function private.touch()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ---------- sign-up: make the creator row ----------
-- Only sign-ups from the creator page (role = creator) get a creator row, so an
-- admin or a brand reviewer does not appear as a creator.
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
    -- Other platforms they added on the sign-up form
    begin
      insert into public.creator_socials (creator_id, platform, url, followers)
      select new.id, x ->> 'platform', left(x ->> 'url', 300),
             case when coalesce(x ->> 'followers', '') ~ '^[0-9]{1,10}$' then least((x ->> 'followers')::bigint, 2000000000)::int end
      from jsonb_array_elements(case when jsonb_typeof(m -> 'socials') = 'array' then m -> 'socials' else '[]'::jsonb end) with ordinality as t(x, n)
      where n <= 10
        and x ->> 'platform' in ('Instagram', 'TikTok', 'YouTube', 'Facebook', 'X', 'Snapchat', 'Pinterest', 'LinkedIn', 'Twitch', 'Other')
        and coalesce(x ->> 'url', '') ~* '^https?://[^[:space:]]+[.][^[:space:]]+$'
      on conflict do nothing;
    exception when others then
      null;  -- a bad extra profile never stops the sign-up
    end;
    update public.invites set status = 'joined', updated_at = now()
    where email = lower(new.email) and status <> 'unsubscribed';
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

-- ---------- brands: tidy reviewer emails + invite them ----------
create or replace function private.brands_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.review_emails := coalesce((
    select array_agg(distinct e order by e)
    from (select lower(trim(x)) as e from unnest(new.review_emails) as x) t
    where e ~ '^[^\s@]+@[^\s@]+\.[^\s@]{2,}$'
  ), '{}');
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists brands_before_write on public.brands;
create trigger brands_before_write
  before insert or update on public.brands
  for each row execute function private.brands_before_write();

create or replace function private.brands_after_write()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  e text;
begin
  for e in
    select x from unnest(new.review_emails) as x
    where tg_op = 'INSERT' or not (x = any (old.review_emails))
  loop
    perform private.notify(jsonb_build_object('type', 'brand_invite', 'to', e, 'brand', new.name));
  end loop;
  return null;
end;
$$;

drop trigger if exists brands_after_write on public.brands;
create trigger brands_after_write
  after insert or update of review_emails on public.brands
  for each row execute function private.brands_after_write();

drop trigger if exists campaigns_touch on public.campaigns;
create trigger campaigns_touch before update on public.campaigns
  for each row execute function private.touch();

drop trigger if exists deal_items_touch on public.deal_items;
create trigger deal_items_touch before update on public.deal_items
  for each row execute function private.touch();

-- ---------- deals: dates + alerts ----------
create or replace function private.deals_before_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.updated_at := now();
  if new.status is distinct from old.status then
    if new.status = 'accepted' and new.accepted_at is null then new.accepted_at := now(); end if;
    if new.status = 'completed' then new.completed_at := now(); end if;
    if new.status = 'paid' then
      new.paid_at := now();
      if new.completed_at is null then new.completed_at := now(); end if;
    end if;
  end if;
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
    if new.status = 'offered' and c.email_notifications then
      perform private.notify(jsonb_build_object('type', 'new_offer', 'to', c.email, 'name', c.full_name, 'deal', private.deal_json(new)));
    end if;
  elsif new.status is distinct from old.status then
    if new.status in ('accepted', 'declined')
       or (new.status = 'submitted' and not exists (select 1 from public.deal_items where deal_id = new.id)) then
      perform private.notify(jsonb_build_object(
        'type', 'admin_deal_update', 'to', private.setting('admin_email'),
        'name', c.full_name, 'creator_email', c.email, 'deal', private.deal_json(new)));
    elsif new.status = 'completed' then
      perform private.notify(jsonb_build_object(
        'type', 'admin_ready_to_pay', 'to', private.setting('admin_email'),
        'name', c.full_name, 'creator_email', c.email, 'deal', private.deal_json(new)));
      if c.email_notifications then
        perform private.notify(jsonb_build_object('type', 'deal_completed', 'to', c.email, 'name', c.full_name, 'deal', private.deal_json(new)));
      end if;
    elsif new.status in ('paid', 'cancelled') and c.email_notifications then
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

-- Works out an offer's status from its videos
create or replace function private.sync_deal(p_deal uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  d public.deals;
  n int; n_ok int; n_changes int; n_sub int;
  v text;
begin
  select * into d from public.deals where id = p_deal for update;
  if not found or d.status not in ('accepted', 'submitted', 'changes', 'completed') then
    return;
  end if;
  select count(*), count(*) filter (where status = 'approved'),
         count(*) filter (where status = 'changes'), count(*) filter (where status = 'submitted')
    into n, n_ok, n_changes, n_sub
    from public.deal_items where deal_id = p_deal;
  if n = 0 then
    return;
  end if;
  v := case when n_ok = n then 'completed'
            when n_changes > 0 then 'changes'
            when n_sub > 0 then 'submitted'
            else 'accepted' end;
  if v <> d.status then
    update public.deals set status = v where id = p_deal;
  end if;
end;
$$;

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

-- ---------- messages: alerts ----------
create or replace function private.messages_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  d public.deals;
  c public.creators;
begin
  select * into d from public.deals where id = new.deal_id;
  select * into c from public.creators where id = d.creator_id;
  if new.from_team then
    if c.email_notifications then
      perform private.notify(jsonb_build_object('type', 'new_message', 'to', c.email, 'name', c.full_name,
        'deal', private.deal_json(d), 'body', left(new.body, 1000)));
    end if;
  else
    perform private.notify(jsonb_build_object('type', 'admin_new_message', 'to', private.setting('admin_email'),
      'name', c.full_name, 'creator_email', c.email, 'deal', private.deal_json(d), 'body', left(new.body, 1000)));
  end if;
  return null;
end;
$$;

drop trigger if exists messages_after_insert on public.deal_messages;
create trigger messages_after_insert
  after insert on public.deal_messages
  for each row execute function private.messages_after_insert();

-- ---------- making offers (team only) ----------
-- p_offer: brand_id, brand_name, campaign_id, title, brief, deliverables, fee, currency,
--          due_date, respond_by, usage_rights
-- p_items: one object per video with the deal_items brief fields
create or replace function private.make_offer(p_creator uuid, p_offer jsonb, p_items jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id    uuid;
  v_items jsonb := coalesce(p_items, '[]'::jsonb);
  v_brand public.brands;
  v_name  text := trim(coalesce(p_offer ->> 'brand_name', ''));
  v_sum   text;
begin
  if not exists (select 1 from public.creators where id = p_creator) then
    raise exception 'Creator not found';
  end if;
  if jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) > 20 then
    raise exception 'Add up to 20 videos';
  end if;
  if coalesce(p_offer ->> 'brand_id', '') <> '' then
    select * into v_brand from public.brands where id = (p_offer ->> 'brand_id')::uuid;
    if found then v_name := v_brand.name; end if;
  end if;
  if v_name = '' then
    raise exception 'Choose a brand';
  end if;
  if trim(coalesce(p_offer ->> 'title', '')) = '' then
    raise exception 'Add a title for the offer';
  end if;

  -- "2 Reels + 1 TikTok"
  select string_agg(n || ' ' || case when n = 1 then f when f ~ '[^aeiou]y$' then left(f, -1) || 'ies' else f || 's' end, ' + ' order by first_pos)
    into v_sum
    from (
      select coalesce(nullif(trim(e ->> 'format'), ''), 'Reel') as f, count(*) as n, min(ord) as first_pos
      from jsonb_array_elements(v_items) with ordinality as t(e, ord)
      group by 1
    ) g;

  insert into public.deals (creator_id, campaign_id, brand_id, brand_name, title, brief, deliverables,
                            fee, currency, due_date, respond_by, usage_rights)
  values (
    p_creator,
    nullif(p_offer ->> 'campaign_id', '')::uuid,
    v_brand.id,
    left(v_name, 120),
    left(trim(p_offer ->> 'title'), 160),
    left(coalesce(p_offer ->> 'brief', ''), 4000),
    left(coalesce(v_sum, p_offer ->> 'deliverables', ''), 1000),
    greatest(coalesce(nullif(p_offer ->> 'fee', '')::numeric, 0), 0),
    case when p_offer ->> 'currency' = 'CAD' then 'CAD' else 'USD' end,
    nullif(p_offer ->> 'due_date', '')::date,
    nullif(p_offer ->> 'respond_by', '')::date,
    left(coalesce(p_offer ->> 'usage_rights', ''), 500)
  )
  returning id into v_id;

  insert into public.deal_items (deal_id, position, format, title, length, aspect, hook, talking_points,
                                 shots, must_include, avoid, caption, examples, music, due_date)
  select v_id, ord,
         left(coalesce(nullif(trim(e ->> 'format'), ''), 'Reel'), 40),
         left(coalesce(nullif(trim(e ->> 'title'), ''), 'Video ' || ord), 160),
         left(coalesce(e ->> 'length', ''), 40),
         left(coalesce(e ->> 'aspect', ''), 20),
         left(coalesce(e ->> 'hook', ''), 600),
         left(coalesce(e ->> 'talking_points', ''), 2000),
         left(coalesce(e ->> 'shots', ''), 2000),
         left(coalesce(e ->> 'must_include', ''), 1000),
         left(coalesce(e ->> 'avoid', ''), 1000),
         left(coalesce(e ->> 'caption', ''), 1000),
         left(coalesce(e ->> 'examples', ''), 1000),
         left(coalesce(e ->> 'music', ''), 300),
         nullif(e ->> 'due_date', '')::date
  from jsonb_array_elements(v_items) with ordinality as t(e, ord);

  return v_id;
end;
$$;

create or replace function public.create_offer(p_creator uuid, p_offer jsonb, p_items jsonb default '[]'::jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can send offers';
  end if;
  return private.make_offer(p_creator, p_offer, p_items);
end;
$$;

-- Sends a job's offer to the creators you picked. Skips anyone who already has it.
create or replace function public.send_campaign_offers(p_campaign uuid, p_creators uuid[], p_fee numeric default null)
returns int language plpgsql security definer set search_path = '' as $$
declare
  c   public.campaigns;
  b   public.brands;
  cid uuid;
  n   int := 0;
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can send offers';
  end if;
  select * into c from public.campaigns where id = p_campaign;
  if not found then
    raise exception 'Job not found';
  end if;
  if c.status in ('done', 'cancelled') then
    raise exception 'This job is closed';
  end if;
  select * into b from public.brands where id = c.brand_id;

  for cid in
    select distinct x from unnest(p_creators) as x
    join public.creators cr on cr.id = x and cr.status = 'approved'
    where not exists (
      select 1 from public.deals d
      where d.campaign_id = c.id and d.creator_id = x and d.status not in ('declined', 'cancelled'))
  loop
    perform private.make_offer(cid, jsonb_build_object(
      'brand_id', b.id, 'campaign_id', c.id, 'title', c.title,
      'brief', concat_ws(E'\n\n', nullif(c.goal, ''),
                         case when c.product <> '' then 'Product: ' || c.product end,
                         case when c.key_message <> '' then 'Key message: ' || c.key_message end),
      'fee', coalesce(p_fee, c.creator_fee), 'currency', c.currency,
      'due_date', coalesce(c.post_by, c.draft_due), 'respond_by', c.respond_by,
      'usage_rights', c.usage_rights), c.items);
    n := n + 1;
  end loop;

  if n > 0 and c.status in ('draft', 'open') then
    update public.campaigns set status = 'active' where id = c.id;
  end if;
  return n;
end;
$$;

-- ---------- creator actions on an offer ----------
-- accept / decline an offer. 'submit' (a link for the whole offer) is only for
-- older offers without a video list; videos are sent with submit_video().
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
    if public.my_creator_status() <> 'approved' then
      raise exception 'Your account needs to be approved first';
    end if;
    update public.deals set status = 'accepted', creator_note = coalesce(v_note, creator_note) where id = d.id returning * into d;
  elsif p_action = 'decline' and d.status = 'offered' then
    update public.deals set status = 'declined', creator_note = coalesce(v_note, creator_note) where id = d.id returning * into d;
  elsif p_action = 'submit' and d.status in ('accepted', 'submitted') then
    if exists (select 1 from public.deal_items where deal_id = d.id) then
      raise exception 'Send each video from the offer page';
    end if;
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

-- A creator sends one video (an upload, a link, or both) for review
create or replace function public.submit_video(
  p_item uuid, p_file_path text default '', p_file_name text default '', p_file_size bigint default 0,
  p_file_type text default '', p_link text default '', p_note text default '')
returns public.submissions language plpgsql security definer set search_path = '' as $$
declare
  i      public.deal_items;
  d      public.deals;
  c      public.creators;
  s      public.submissions;
  v_path text := trim(coalesce(p_file_path, ''));
  v_link text := trim(coalesce(p_link, ''));
  v_ver  int;
  e      text;
begin
  select * into i from public.deal_items where id = p_item for update;
  if not found then
    raise exception 'Video not found';
  end if;
  select * into d from public.deals where id = i.deal_id;
  if d.creator_id is distinct from auth.uid() then
    raise exception 'Video not found';
  end if;
  if d.status not in ('accepted', 'submitted', 'changes') then
    raise exception 'This offer isn''t open for uploads';
  end if;
  if i.status = 'approved' then
    raise exception 'This video is already approved';
  end if;
  if v_path = '' and v_link = '' then
    raise exception 'Upload your video or add a link to it';
  end if;
  if v_path <> '' then
    if v_path not like auth.uid()::text || '/' || d.id::text || '/' || i.id::text || '/%'
       or v_path like '%..%' or char_length(v_path) > 400 then
      raise exception 'That upload wasn''t recognised. Please try again.';
    end if;
    if not exists (select 1 from storage.objects o where o.bucket_id = 'submissions' and o.name = v_path) then
      raise exception 'We couldn''t find your upload. Please try again.';
    end if;
  end if;
  if v_link <> '' and (v_link !~* '^https?://[^\s]+$' or char_length(v_link) > 500) then
    raise exception 'Links need to start with https://';
  end if;

  update public.submissions set status = 'replaced' where item_id = i.id and status = 'pending';
  select coalesce(max(version), 0) + 1 into v_ver from public.submissions where item_id = i.id;
  insert into public.submissions (deal_id, item_id, creator_id, version, file_path, file_name, file_size, file_type, link_url, note)
  values (d.id, i.id, d.creator_id, v_ver, v_path, left(coalesce(p_file_name, ''), 200), greatest(coalesce(p_file_size, 0), 0),
          left(coalesce(p_file_type, ''), 100), v_link, left(coalesce(p_note, ''), 1000))
  returning * into s;
  update public.deal_items set status = 'submitted' where id = i.id;
  perform private.sync_deal(d.id);

  select * into c from public.creators where id = d.creator_id;
  perform private.notify(jsonb_build_object(
    'type', 'admin_new_submission', 'to', private.setting('admin_email'),
    'name', c.full_name, 'creator_email', c.email, 'deal', private.deal_json(d),
    'item', jsonb_build_object('title', i.title, 'format', i.format, 'version', v_ver, 'note', s.note)));
  for e in
    select x from public.brands b, unnest(b.review_emails) as x where b.id = d.brand_id
  loop
    perform private.notify(jsonb_build_object(
      'type', 'brand_new_submission', 'to', e, 'name', split_part(c.full_name, ' ', 1),
      'deal', jsonb_build_object('brand', d.brand_name, 'title', d.title),
      'item', jsonb_build_object('title', i.title, 'format', i.format, 'version', v_ver)));
  end loop;
  return s;
end;
$$;

-- The brand's reviewer (or the Mavan team) approves a video or asks for changes
create or replace function public.review_submission(p_submission uuid, p_decision text, p_note text default '')
returns public.submissions language plpgsql security definer set search_path = '' as $$
declare
  s      public.submissions;
  d      public.deals;
  i      public.deal_items;
  c      public.creators;
  v_team boolean := public.is_admin();
  v_note text := left(trim(coalesce(p_note, '')), 2000);
  v_ok   boolean := p_decision = 'approve';
begin
  select * into s from public.submissions where id = p_submission for update;
  if not found then
    raise exception 'Video not found';
  end if;
  select * into d from public.deals where id = s.deal_id;
  if not v_team and (d.brand_id is null or d.brand_id not in (select private.reviewer_brand_ids())) then
    raise exception 'Video not found';
  end if;
  if p_decision not in ('approve', 'changes') then
    raise exception 'Choose approve or ask for changes';
  end if;
  if s.status <> 'pending' then
    raise exception 'This version has already been reviewed';
  end if;
  if not v_ok and v_note = '' then
    raise exception 'Tell the creator what to change';
  end if;

  update public.submissions
     set status = case when v_ok then 'approved' else 'changes' end,
         review_note = v_note,
         reviewed_by = case when v_team then 'mavan' else 'brand' end,
         reviewer_email = private.my_email(),
         reviewed_at = now()
   where id = s.id
   returning * into s;
  update public.deal_items set status = case when v_ok then 'approved' else 'changes' end
   where id = s.item_id returning * into i;

  select * into c from public.creators where id = d.creator_id;
  if c.email_notifications then
    perform private.notify(jsonb_build_object(
      'type', case when v_ok then 'video_approved' else 'video_changes' end,
      'to', c.email, 'name', c.full_name, 'deal', private.deal_json(d),
      'item', jsonb_build_object('title', i.title, 'format', i.format, 'version', s.version), 'note', v_note));
  end if;
  if not v_team then
    perform private.notify(jsonb_build_object(
      'type', 'admin_brand_review', 'to', private.setting('admin_email'), 'name', c.full_name,
      'decision', case when v_ok then 'approved' else 'changes' end, 'deal', private.deal_json(d),
      'item', jsonb_build_object('title', i.title, 'format', i.format, 'version', s.version), 'note', v_note));
  end if;
  perform private.sync_deal(d.id);
  return s;
end;
$$;

-- ---------- brand review page ----------
-- Everything a brand reviewer may see, in one call. No fees, emails or creator links.
create or replace function public.brand_portal()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_ids uuid[];
begin
  select array_agg(x) into v_ids from private.reviewer_brand_ids() as x;
  if v_ids is null then
    return jsonb_build_object('brands', '[]'::jsonb, 'campaigns', '[]'::jsonb, 'deals', '[]'::jsonb, 'items', '[]'::jsonb, 'submissions', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'brands', (select jsonb_agg(jsonb_build_object('id', b.id, 'name', b.name) order by b.name)
                 from public.brands b where b.id = any (v_ids)),
    'campaigns', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', c.id, 'brand_id', c.brand_id, 'title', c.title, 'goal', c.goal, 'status', c.status,
                   'draft_due', c.draft_due, 'post_by', c.post_by, 'creator_count', c.creator_count) order by c.created_at desc)
                 from public.campaigns c where c.brand_id = any (v_ids) and c.status <> 'draft'), '[]'::jsonb),
    'deals', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', d.id, 'brand_id', d.brand_id, 'campaign_id', d.campaign_id, 'title', d.title,
                   'status', d.status, 'due_date', d.due_date, 'brief', d.brief, 'usage_rights', d.usage_rights,
                   'creator', jsonb_build_object(
                     'name', split_part(cr.full_name, ' ', 1) || coalesce(' ' || left(nullif(split_part(cr.full_name, ' ', 2), ''), 1) || '.', ''),
                     'platform', cr.platform, 'audience', cr.audience, 'city', cr.city)) order by d.created_at desc)
                 from public.deals d join public.creators cr on cr.id = d.creator_id
                 where d.brand_id = any (v_ids) and d.status in ('accepted', 'submitted', 'changes', 'completed', 'paid')), '[]'::jsonb),
    'items', coalesce((select jsonb_agg(to_jsonb(i) order by i.position)
                 from public.deal_items i join public.deals d on d.id = i.deal_id
                 where d.brand_id = any (v_ids) and d.status in ('accepted', 'submitted', 'changes', 'completed', 'paid')), '[]'::jsonb),
    'submissions', coalesce((select jsonb_agg(jsonb_build_object(
                   'id', s.id, 'deal_id', s.deal_id, 'item_id', s.item_id, 'version', s.version,
                   'file_path', s.file_path, 'file_name', s.file_name, 'file_type', s.file_type, 'link_url', s.link_url,
                   'note', s.note, 'status', s.status, 'review_note', s.review_note, 'reviewed_by', s.reviewed_by,
                   'reviewed_at', s.reviewed_at, 'created_at', s.created_at) order by s.created_at desc)
                 from public.submissions s join public.deals d on d.id = s.deal_id
                 where d.brand_id = any (v_ids)), '[]'::jsonb)
  );
end;
$$;

-- ---------- AI matching (team only) ----------
-- What the matcher needs about a job and every approved creator. Names and emails are
-- left out: the website only sends the AI what helps it judge the fit.
create or replace function public.match_context(p_campaign uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.campaigns;
  b public.brands;
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can run matching';
  end if;
  select * into c from public.campaigns where id = p_campaign;
  if not found then
    raise exception 'Job not found';
  end if;
  select * into b from public.brands where id = c.brand_id;
  return jsonb_build_object(
    'campaign', jsonb_build_object(
      'id', c.id, 'title', c.title, 'goal', c.goal, 'product', c.product, 'key_message', c.key_message,
      'platforms', c.platforms, 'niches', c.niches, 'audience_sizes', c.audience_sizes, 'location', c.location,
      'creator_count', c.creator_count, 'creator_fee', c.creator_fee, 'currency', c.currency,
      'videos', (select coalesce(jsonb_agg(jsonb_build_object('format', e ->> 'format', 'title', e ->> 'title', 'length', e ->> 'length', 'hook', e ->> 'hook')), '[]'::jsonb)
                   from jsonb_array_elements(c.items) as e)),
    'brand', jsonb_build_object('name', b.name, 'industry', b.industry, 'city', b.city),
    'creators', coalesce((select jsonb_agg(jsonb_build_object(
        'id', cr.id, 'niche', cr.niche, 'platform', cr.platform, 'audience', cr.audience, 'city', cr.city,
        'bio', cr.bio, 'rates', cr.rates,
        'socials', (select coalesce(jsonb_agg(jsonb_build_object('platform', so.platform, 'followers', so.followers) order by so.followers desc nulls last), '[]'::jsonb)
                      from public.creator_socials so where so.creator_id = cr.id),
        'rating', n.rating, 'tags', coalesce(n.tags, '{}'), 'followers', n.followers, 'avg_views', n.avg_views,
        'team_notes', coalesce(n.notes, ''),
        'completed', (select count(*) from public.deals x where x.creator_id = cr.id and x.status in ('completed', 'paid')),
        'active', (select count(*) from public.deals x where x.creator_id = cr.id and x.status in ('offered', 'accepted', 'submitted', 'changes')),
        'declined', (select count(*) from public.deals x where x.creator_id = cr.id and x.status = 'declined'),
        'videos_reviewed', (select count(distinct s.item_id) from public.submissions s where s.creator_id = cr.id and s.status in ('approved', 'changes')),
        'approved_first_try', (select count(*) from public.submissions s where s.creator_id = cr.id and s.version = 1 and s.status = 'approved'),
        'already_offered', exists (select 1 from public.deals x where x.campaign_id = c.id and x.creator_id = cr.id and x.status not in ('declined', 'cancelled'))
      ))
      from public.creators cr left join public.creator_notes n on n.creator_id = cr.id
      where cr.status = 'approved'), '[]'::jsonb)
  );
end;
$$;

create or replace function public.save_matches(p_campaign uuid, p_matches jsonb, p_source text default 'rules')
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int;
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can run matching';
  end if;
  if jsonb_typeof(coalesce(p_matches, '[]'::jsonb)) <> 'array' then
    raise exception 'Bad match list';
  end if;
  delete from public.campaign_matches where campaign_id = p_campaign;
  insert into public.campaign_matches (campaign_id, creator_id, score, reasons, concerns, angle, source)
  select p_campaign, cr.id,
         least(greatest(coalesce((m ->> 'score')::numeric, 0), 0), 100)::int,
         left(coalesce(m ->> 'reasons', ''), 1000),
         left(coalesce(m ->> 'concerns', ''), 600),
         left(coalesce(m ->> 'angle', ''), 600),
         case when p_source = 'ai' then 'ai' else 'rules' end
  from jsonb_array_elements(p_matches) as m
  join public.creators cr on cr.id::text = m ->> 'creator_id'
  on conflict (campaign_id, creator_id) do nothing;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- ---------- video files (Supabase Storage) ----------
-- Files live at  <creator id>/<offer id>/<video id>/<file>  in a private bucket.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('submissions', 'submissions', false, 524288000,
        array['video/mp4', 'video/quicktime', 'video/webm', 'video/x-m4v', 'video/3gpp',
              'image/jpeg', 'image/png', 'image/webp', 'image/heic'])
on conflict (id) do update
  set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.can_upload_submission_file(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.deal_items i join public.deals d on d.id = i.deal_id
    where (storage.foldername(p_name))[1] = auth.uid()::text
      and d.creator_id = auth.uid()
      and d.id::text = (storage.foldername(p_name))[2]
      and i.id::text = (storage.foldername(p_name))[3]
      and d.status in ('accepted', 'submitted', 'changes')
      and i.status <> 'approved'
  );
$$;

create or replace function public.can_view_submission_file(p_name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.is_admin()
    or (storage.foldername(p_name))[1] = auth.uid()::text
    or exists (
      select 1 from public.deals d
      where d.id::text = (storage.foldername(p_name))[2]
        and d.brand_id in (select private.reviewer_brand_ids())
    );
$$;

drop policy if exists "submission files: creators upload" on storage.objects;
create policy "submission files: creators upload" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'submissions' and public.can_upload_submission_file(name));

drop policy if exists "submission files: view" on storage.objects;
create policy "submission files: view" on storage.objects
  for select to authenticated
  using (bucket_id = 'submissions' and public.can_view_submission_file(name));

drop policy if exists "submission files: creators remove unsent" on storage.objects;
create policy "submission files: creators remove unsent" on storage.objects
  for delete to authenticated
  using (bucket_id = 'submissions'
         and (storage.foldername(name))[1] = auth.uid()::text
         and not exists (select 1 from public.submissions s where s.file_path = name));

-- ---------- row level security ----------
alter table public.creators         enable row level security;
alter table public.admins           enable row level security;
alter table public.brands           enable row level security;
alter table public.campaigns        enable row level security;
alter table public.deals            enable row level security;
alter table public.deal_items       enable row level security;
alter table public.submissions      enable row level security;
alter table public.deal_messages    enable row level security;
alter table public.creator_notes    enable row level security;
alter table public.campaign_matches enable row level security;
alter table public.posts            enable row level security;
alter table public.interests        enable row level security;

-- Start from nothing, then grant only what each role needs
revoke all on public.creators, public.admins, public.brands, public.campaigns, public.deals, public.deal_items,
              public.submissions, public.deal_messages, public.creator_notes, public.campaign_matches,
              public.posts, public.interests
  from anon, authenticated;

revoke all on function public.respond_to_deal(uuid, text, text, text) from public, anon;
revoke all on function public.is_admin() from public, anon;
revoke all on function public.my_creator_status() from public, anon;
revoke all on function public.is_brand_reviewer() from public, anon;
revoke all on function public.create_offer(uuid, jsonb, jsonb) from public, anon;
revoke all on function public.send_campaign_offers(uuid, uuid[], numeric) from public, anon;
revoke all on function public.submit_video(uuid, text, text, bigint, text, text, text) from public, anon;
revoke all on function public.review_submission(uuid, text, text) from public, anon;
revoke all on function public.brand_portal() from public, anon;
revoke all on function public.match_context(uuid) from public, anon;
revoke all on function public.save_matches(uuid, jsonb, text) from public, anon;
revoke all on function public.can_upload_submission_file(text) from public, anon;
revoke all on function public.can_view_submission_file(text) from public, anon;
grant execute on function public.respond_to_deal(uuid, text, text, text) to authenticated;
grant execute on function public.is_admin() to authenticated;
grant execute on function public.my_creator_status() to authenticated;
grant execute on function public.is_brand_reviewer() to authenticated;
grant execute on function public.create_offer(uuid, jsonb, jsonb) to authenticated;
grant execute on function public.send_campaign_offers(uuid, uuid[], numeric) to authenticated;
grant execute on function public.submit_video(uuid, text, text, bigint, text, text, text) to authenticated;
grant execute on function public.review_submission(uuid, text, text) to authenticated;
grant execute on function public.brand_portal() to authenticated;
grant execute on function public.match_context(uuid) to authenticated;
grant execute on function public.save_matches(uuid, jsonb, text) to authenticated;
grant execute on function public.can_upload_submission_file(text) to authenticated;
grant execute on function public.can_view_submission_file(text) to authenticated;

grant select on public.creators to authenticated;
grant update (full_name, platform, profile_url, audience, niche, city, bio, rates, payout_method, payout_details,
              email_notifications, status)
  on public.creators to authenticated;
grant select on public.admins to authenticated;
grant select, insert, update, delete on public.brands, public.campaigns, public.deals, public.deal_items,
              public.creator_notes, public.campaign_matches, public.posts
  to authenticated;
grant select, update, delete on public.submissions to authenticated;
grant select, insert on public.deal_messages to authenticated;
grant select, insert, delete on public.interests to authenticated;

drop policy if exists "creators: read own, admin reads all" on public.creators;
create policy "creators: read own, admin reads all" on public.creators
  for select to authenticated using (id = auth.uid() or public.is_admin());

drop policy if exists "creators: edit own, admin edits all" on public.creators;
create policy "creators: edit own, admin edits all" on public.creators
  for update to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (id = auth.uid() or public.is_admin());

-- ---------- creators: other social profiles ----------
-- Many creators post on several platforms. The main one stays on creators.platform /
-- profile_url; every other profile (with its follower count) is a row here.
create table if not exists public.creator_socials (
  id          uuid primary key default gen_random_uuid(),
  creator_id  uuid not null references public.creators (id) on delete cascade,
  platform    text not null check (platform in ('Instagram', 'TikTok', 'YouTube', 'Facebook', 'X', 'Snapchat', 'Pinterest', 'LinkedIn', 'Twitch', 'Other')),
  url         text not null check (char_length(url) between 8 and 300 and url ~* '^https?://[^[:space:]]+[.][^[:space:]]+$'),
  followers   int check (followers is null or followers between 0 and 2000000000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (creator_id, url)
);
create index if not exists creator_socials_creator on public.creator_socials (creator_id);

create or replace function private.creator_socials_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.updated_at := now();
  if tg_op = 'INSERT' and (select count(*) from public.creator_socials where creator_id = new.creator_id) >= 12 then
    raise exception 'You can add up to 12 profiles.';
  end if;
  return new;
end;
$$;
drop trigger if exists creator_socials_before_write on public.creator_socials;
create trigger creator_socials_before_write before insert or update on public.creator_socials
  for each row execute function private.creator_socials_before_write();

alter table public.creator_socials enable row level security;
drop policy if exists "creator socials: own or admin" on public.creator_socials;
create policy "creator socials: own or admin" on public.creator_socials for all to authenticated
  using (creator_id = auth.uid() or public.is_admin())
  with check (creator_id = auth.uid() or public.is_admin());
revoke all on public.creator_socials from anon;
grant select, insert, update, delete on public.creator_socials to authenticated;

drop policy if exists "admins: see own row" on public.admins;
create policy "admins: see own row" on public.admins
  for select to authenticated using (user_id = auth.uid());

drop policy if exists "brands: team only" on public.brands;
create policy "brands: team only" on public.brands
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "campaigns: team only" on public.campaigns;
create policy "campaigns: team only" on public.campaigns
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "creator notes: team only" on public.creator_notes;
create policy "creator notes: team only" on public.creator_notes
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "matches: team only" on public.campaign_matches;
create policy "matches: team only" on public.campaign_matches
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "deals: creator reads own, admin reads all" on public.deals;
create policy "deals: creator reads own, admin reads all" on public.deals
  for select to authenticated using (creator_id = auth.uid() or public.is_admin());

drop policy if exists "deals: admin writes" on public.deals;
create policy "deals: admin writes" on public.deals
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "videos: creator reads own, admin reads all" on public.deal_items;
create policy "videos: creator reads own, admin reads all" on public.deal_items
  for select to authenticated using (
    public.is_admin() or exists (select 1 from public.deals d where d.id = deal_id and d.creator_id = auth.uid()));

drop policy if exists "videos: admin writes" on public.deal_items;
create policy "videos: admin writes" on public.deal_items
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "submissions: creator reads own, admin reads all" on public.submissions;
create policy "submissions: creator reads own, admin reads all" on public.submissions
  for select to authenticated using (creator_id = auth.uid() or public.is_admin());

drop policy if exists "submissions: admin edits" on public.submissions;
create policy "submissions: admin edits" on public.submissions
  for update to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists "submissions: admin deletes" on public.submissions;
create policy "submissions: admin deletes" on public.submissions
  for delete to authenticated using (public.is_admin());

drop policy if exists "messages: creator reads own, admin reads all" on public.deal_messages;
create policy "messages: creator reads own, admin reads all" on public.deal_messages
  for select to authenticated using (
    public.is_admin() or exists (select 1 from public.deals d where d.id = deal_id and d.creator_id = auth.uid()));

drop policy if exists "messages: creator or team writes" on public.deal_messages;
create policy "messages: creator or team writes" on public.deal_messages
  for insert to authenticated with check (
    author_id = auth.uid() and (
      (from_team and public.is_admin())
      or (not from_team and exists (select 1 from public.deals d where d.id = deal_id and d.creator_id = auth.uid()))
    ));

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
-- Creator invites: the team imports creators, then emails them an invite to join
-- (lib/invites.js sends through Resend). Everyone gets a one-click unsubscribe; an
-- unsubscribed email is never sent to again, even if it's imported later.
-- =====================================================================
create table if not exists public.invites (
  id          uuid primary key default gen_random_uuid(),
  email       text not null unique check (email = lower(email) and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]{2,}$' and char_length(email) <= 200),
  first_name  text not null default '' check (char_length(first_name) <= 80),
  handle      text not null default '' check (char_length(handle) <= 120),
  platform    text not null default '' check (char_length(platform) <= 40),
  niche       text not null default '' check (char_length(niche) <= 80),
  city        text not null default '' check (char_length(city) <= 80),
  -- Where the email came from (proof of consent under Canada's anti-spam law)
  source      text not null check (source in ('profile', 'website', 'shared')),
  source_note text not null default '' check (char_length(source_note) <= 300),
  status      text not null default 'new' check (status in ('new', 'sending', 'sent', 'failed', 'joined', 'unsubscribed')),
  error       text not null default '' check (char_length(error) <= 500),
  token       uuid not null unique default gen_random_uuid(),
  sent_at     timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index if not exists invites_status on public.invites (status, created_at);
-- Added later: delivery tracking for automatic sending
alter table public.invites add column if not exists resend_id text not null default '';
alter table public.invites add column if not exists claimed_at timestamptz;
alter table public.invites add column if not exists complained_at timestamptz;
alter table public.invites add column if not exists request_id bigint;  -- the database's web request that carried it
alter table public.invites drop constraint if exists invites_status_check;
alter table public.invites add constraint invites_status_check
  check (status in ('new', 'sending', 'sent', 'failed', 'joined', 'unsubscribed', 'bounced'));
create index if not exists invites_resend_id on public.invites (resend_id) where resend_id <> '';
-- Added later: the list holds creators and brands (each list has its own campaign and email)
alter table public.invites add column if not exists kind text not null default 'creator';
alter table public.invites add column if not exists company text not null default '';
alter table public.invites add column if not exists website text not null default '';
alter table public.invites drop constraint if exists invites_kind_check;
alter table public.invites add constraint invites_kind_check check (kind in ('creator', 'brand'));
alter table public.invites drop constraint if exists invites_company_check;
alter table public.invites add constraint invites_company_check check (char_length(company) <= 120);
alter table public.invites drop constraint if exists invites_website_check;
alter table public.invites add constraint invites_website_check check (char_length(website) <= 300);
create index if not exists invites_kind_status on public.invites (kind, status, created_at);

create table if not exists public.email_optouts (
  email      text primary key check (email = lower(email)),
  created_at timestamptz not null default now()
);
-- Added later: why the address is on the list (unsubscribed, or bounced before a list was cleared)
alter table public.email_optouts add column if not exists reason text not null default 'unsubscribed';
alter table public.email_optouts drop constraint if exists email_optouts_reason_check;
alter table public.email_optouts add constraint email_optouts_reason_check check (reason in ('unsubscribed', 'bounced'));

create or replace function private.invites_before_write()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.email := lower(trim(new.email));
  new.updated_at := now();
  if tg_op = 'INSERT' then
    if exists (select 1 from public.email_optouts o where o.email = new.email) then
      new.status := coalesce((select case o.reason when 'bounced' then 'bounced' else 'unsubscribed' end
                              from public.email_optouts o where o.email = new.email), 'unsubscribed');
    elsif new.kind = 'creator' and exists (select 1 from public.creators c where lower(c.email) = new.email) then
      new.status := 'joined';
    elsif new.kind = 'brand' and exists (select 1 from public.brands b where lower(b.contact_email) = new.email) then
      new.status := 'joined';
    else
      new.status := 'new';
    end if;
    new.sent_at := null;
  end if;
  -- An unsubscribe can't be undone from the admin
  if tg_op = 'UPDATE' and old.status = 'unsubscribed' then
    new.status := 'unsubscribed';
  end if;
  return new;
end;
$$;
drop trigger if exists invites_before_write on public.invites;
create trigger invites_before_write before insert or update on public.invites
  for each row execute function private.invites_before_write();

alter table public.invites enable row level security;
alter table public.email_optouts enable row level security;
drop policy if exists "invites: team" on public.invites;
create policy "invites: team" on public.invites for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
drop policy if exists "optouts: team reads" on public.email_optouts;
create policy "optouts: team reads" on public.email_optouts for select to authenticated using (public.is_admin());
revoke all on public.invites, public.email_optouts from anon;
grant select, insert, update, delete on public.invites to authenticated;
grant select on public.email_optouts to authenticated;

-- Take up to p_limit invites that can be sent (not sent yet, not unsubscribed, not
-- already a creator) and mark them 'sending' so two tabs can't send them twice.
drop function if exists public.claim_invites(uuid[], int);
create or replace function public.claim_invites(p_ids uuid[], p_limit int default 50, p_sender uuid default null)
returns table (id uuid, email text, first_name text, handle text, platform text, niche text, city text, source text, token uuid, kind text, company text, website text)
language plpgsql security definer set search_path = '' as $$
#variable_conflict use_column
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can send invites';
  end if;
  update public.invites i set status = 'joined'
  where i.id = any (p_ids) and i.status in ('new', 'failed')
    and ((i.kind = 'creator' and exists (select 1 from public.creators c where lower(c.email) = i.email))
      or (i.kind = 'brand' and exists (select 1 from public.brands b where lower(b.contact_email) = i.email)));
  update public.invites i set status = case o.reason when 'bounced' then 'bounced' else 'unsubscribed' end
  from public.email_optouts o
  where i.id = any (p_ids) and i.status in ('new', 'failed') and o.email = i.email;
  return query
  update public.invites i set status = 'sending', error = '', claimed_at = now(),
    sender_id = (select se.id from public.invite_senders se where se.id = p_sender)
  where i.id in (
    select x.id from public.invites x
    where x.id = any (p_ids) and x.status in ('new', 'failed')
    order by x.created_at
    limit least(greatest(coalesce(p_limit, 50), 1), 100)
    for update skip locked)
  returning i.id, i.email, i.first_name, i.handle, i.platform, i.niche, i.city, i.source, i.token, i.kind, i.company, i.website;
end;
$$;

-- Record what Resend said: [{ "id": "...", "ok": true } | { "id": "...", "ok": false, "error": "..." }]
create or replace function public.finish_invites(p_results jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  n int := 0;
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can send invites';
  end if;
  if jsonb_typeof(p_results) <> 'array' then
    return 0;
  end if;
  for r in select * from jsonb_array_elements(p_results) loop
    if coalesce(r ->> 'id', '') !~ '^[0-9a-fA-F-]{36}$' then
      continue;
    end if;
    update public.invites
    set status = case when (r ->> 'ok')::boolean then 'sent' else 'failed' end,
        sent_at = case when (r ->> 'ok')::boolean then now() else sent_at end,
        error = case when (r ->> 'ok')::boolean then '' else left(coalesce(r ->> 'error', 'Not sent'), 500) end,
        resend_id = left(coalesce(r ->> 'resend_id', ''), 100)
    where id = (r ->> 'id')::uuid and status = 'sending';
    n := n + 1;
  end loop;
  return n;
end;
$$;

-- The unsubscribe link in every invite (no login needed; the token is the key)
create or replace function public.unsubscribe_invite(p_token uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
begin
  select email into v_email from public.invites where token = p_token;
  if v_email is null then
    return false;
  end if;
  insert into public.email_optouts (email) values (v_email) on conflict do nothing;
  update public.invites set status = 'unsubscribed' where email = v_email;
  return true;
end;
$$;

revoke all on function public.claim_invites(uuid[], int, uuid) from public, anon;
revoke all on function public.finish_invites(jsonb) from public, anon;
revoke all on function public.unsubscribe_invite(uuid) from public;
grant execute on function public.claim_invites(uuid[], int, uuid) to authenticated;
grant execute on function public.finish_invites(jsonb) to authenticated;
grant execute on function public.unsubscribe_invite(uuid) to anon, authenticated;


-- ---------- Automatic invite sending ----------
-- The team presses Start once. That sends straight away, and every minute pg_cron runs
-- private.invite_tick(), which sends everything left of today's limit at once through the
-- website (POST /api/invites, action 'deliver'), up to 100 per request, with no gaps
-- between emails. Sending hours and weekdays still apply. A new sending domain warms up:
-- 20 on day one, then 10 more each day up to the limit. Sending pauses itself when too
-- many invites bounce or people mark them as spam.
create table if not exists public.invite_campaign (
  id             int primary key default 1 check (id = 1),
  active         boolean not null default false,
  daily_limit    int not null default 100 check (daily_limit between 1 and 500),
  warmup         boolean not null default true,
  start_hour     int not null default 9 check (start_hour between 0 and 23),
  end_hour       int not null default 17 check (end_hour between 1 and 24),
  weekdays_only  boolean not null default true,
  timezone       text not null default 'America/Halifax',
  template       jsonb not null default '{}'::jsonb,
  started_on     date,
  paused_reason  text not null default '' check (char_length(paused_reason) <= 300),
  updated_at     timestamptz not null default now(),
  check (end_hour > start_hour)
);
-- Row 1 sends the creator list, row 2 the brand list
alter table public.invite_campaign drop constraint if exists invite_campaign_id_check;
alter table public.invite_campaign add constraint invite_campaign_id_check check (id in (1, 2));
alter table public.invite_campaign add column if not exists kind text generated always as (case when id = 2 then 'brand' else 'creator' end) stored;
insert into public.invite_campaign (id) values (1), (2) on conflict do nothing;

-- Addresses invites can be sent from (each domain must be verified in Resend).
-- A list with no sender uses the website's default address (INVITE_FROM / INVITE_FROM_BRANDS).
create table if not exists public.invite_senders (
  id          uuid primary key default gen_random_uuid(),
  from_name   text not null check (char_length(from_name) between 1 and 60 and from_name !~ '[<>"\r\n]'),
  email       text not null unique check (char_length(email) <= 120 and email ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$'),
  reply_to    text not null default '' check (reply_to = '' or (char_length(reply_to) <= 120 and reply_to ~ '^[a-z0-9._%+-]+@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$')),
  daily_limit int not null default 100 check (daily_limit between 1 and 500),
  warmup      boolean not null default true,
  started_on  date,
  active      boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
alter table public.invite_senders enable row level security;
drop policy if exists "invite senders: admin" on public.invite_senders;
create policy "invite senders: admin" on public.invite_senders for all to authenticated
  using (public.is_admin()) with check (public.is_admin());
grant select, insert, update, delete on public.invite_senders to authenticated;

create or replace function private.invite_senders_before_write()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.email := lower(btrim(new.email));
  new.reply_to := lower(btrim(coalesce(new.reply_to, '')));
  new.from_name := btrim(new.from_name);
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.id := old.id;
    new.created_at := old.created_at;
    -- A new address starts its warm-up again
    if new.email <> old.email then new.started_on := null; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists invite_senders_before_write on public.invite_senders;
create trigger invite_senders_before_write before insert or update on public.invite_senders
  for each row execute function private.invite_senders_before_write();

-- Which Resend account sends for this address: 1 = RESEND_API_KEY, 2 = RESEND_API_KEY_2 (both set in Vercel)
alter table public.invite_senders add column if not exists account int not null default 1;
alter table public.invite_senders drop constraint if exists invite_senders_account_check;
alter table public.invite_senders add constraint invite_senders_account_check check (account in (1, 2));

-- Which address each list sends from, and how fast
alter table public.invite_campaign add column if not exists sender_id uuid references public.invite_senders (id) on delete set null;
do $$
begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'invite_campaign' and column_name = 'pace') then
    alter table public.invite_campaign add column pace text not null default 'now' check (pace in ('now', 'spread'));
    -- Brand invites spread through the sending hours instead of going out all at once
    update public.invite_campaign set pace = 'spread' where id = 2;
  end if;
end $$;
-- Which address each invite went out from (counts towards that address's daily limit)
alter table public.invites add column if not exists sender_id uuid references public.invite_senders (id) on delete set null;
-- Dec 2026: invites no longer mention fees, contracts or agreements (the team covers
-- terms in person), and say Mavan is based in Hamilton, Ontario
update public.invite_campaign
set template = jsonb_set(template, '{body}', to_jsonb(
  regexp_replace(regexp_replace(
    replace(replace(template ->> 'body',
      'I''m reaching out from Mavan Creator Partnerships. We connect', 'I''m reaching out from Mavan Creator Partnerships, based in Hamilton, Ontario, Canada. We connect'),
      'We find the brand, write a clear brief for every video and handle the agreement.', 'We find the brand and write a clear brief for every video.'),
    'It[’'']s free to join, with no fees or contracts\.\s*', '', 'g'),
    ',?\s*with no fees or contracts', '', 'gi')))
where id = 1 and template ? 'body';

create or replace function private.invite_campaign_before_update()
returns trigger language plpgsql set search_path = '' as $$
begin
  new.id := old.id;
  new.updated_at := now();
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = new.timezone) then
    new.timezone := old.timezone;
  end if;
  if jsonb_typeof(new.template) is distinct from 'object' then
    new.template := '{}'::jsonb;
  end if;
  if new.active and not old.active then
    new.paused_reason := '';
    new.started_on := coalesce(new.started_on, (now() at time zone new.timezone)::date);
  end if;
  return new;
end;
$$;
drop trigger if exists invite_campaign_before_update on public.invite_campaign;
create trigger invite_campaign_before_update before update on public.invite_campaign
  for each row execute function private.invite_campaign_before_update();

alter table public.invite_campaign enable row level security;
drop policy if exists "invite campaign: team reads" on public.invite_campaign;
create policy "invite campaign: team reads" on public.invite_campaign for select to authenticated using (public.is_admin());
drop policy if exists "invite campaign: team edits" on public.invite_campaign;
create policy "invite campaign: team edits" on public.invite_campaign for update to authenticated
  using (public.is_admin()) with check (public.is_admin());
revoke all on public.invite_campaign from anon;
grant select, update on public.invite_campaign to authenticated;

-- Today's limit, with the warm-up ramp
create or replace function private.invite_day_limit(c public.invite_campaign, p_day date)
returns int language sql stable set search_path = '' as $$
  select case when c.warmup
    then least(c.daily_limit, 20 + 10 * greatest(0, p_day - coalesce(c.started_on, p_day)))
    else c.daily_limit end;
$$;

create or replace function private.invite_sender_limit(s public.invite_senders, p_day date)
returns int language sql stable set search_path = '' as $$
  select case when s.warmup
    then least(s.daily_limit, 20 + 10 * greatest(0, p_day - coalesce(s.started_on, p_day)))
    else s.daily_limit end;
$$;

-- How many an address has sent today, both lists together
create or replace function private.invite_sender_sent(p_sender uuid, p_tz text)
returns int language sql stable set search_path = '' as $$
  select count(*)::int from public.invites
  where sender_id = p_sender and claimed_at is not null
    and (claimed_at at time zone p_tz)::date = (now() at time zone p_tz)::date;
$$;

-- Numbers for the Senders page
create or replace function public.invite_sender_stats()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_tz text;
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can see this';
  end if;
  select timezone into v_tz from public.invite_campaign where id = 1;
  v_tz := coalesce(v_tz, 'America/Toronto');
  return coalesce((select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'today_limit', private.invite_sender_limit(s, (now() at time zone v_tz)::date),
      'today_sent', private.invite_sender_sent(s.id, v_tz),
      'week_sent', (select count(*) from public.invites i where i.sender_id = s.id and i.sent_at > now() - interval '7 days'),
      'week_bounced', (select count(*) from public.invites i where i.sender_id = s.id and i.status = 'bounced' and i.sent_at > now() - interval '7 days'),
      'total_sent', (select count(*) from public.invites i where i.sender_id = s.id and i.sent_at is not null),
      'lists', (select coalesce(jsonb_agg(c.kind order by c.id), '[]'::jsonb) from public.invite_campaign c where c.sender_id = s.id)))
    from public.invite_senders s), '[]'::jsonb);
end;
$$;
revoke all on function public.invite_sender_stats() from public, anon;
grant execute on function public.invite_sender_stats() to authenticated;

-- How sending is going (for the admin page)
drop function if exists public.invite_stats();
create or replace function public.invite_stats(p_kind text default 'creator')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  c public.invite_campaign;
  v_today date;
  v_kind text := case when p_kind = 'brand' then 'brand' else 'creator' end;
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can see this';
  end if;
  select * into c from public.invite_campaign where kind = v_kind;
  v_today := (now() at time zone c.timezone)::date;
  return jsonb_build_object(
    'today_limit', private.invite_day_limit(c, v_today),
    'today_sent', (select count(*) from public.invites where kind = v_kind and claimed_at is not null and (claimed_at at time zone c.timezone)::date = v_today),
    'week_sent', (select count(*) from public.invites where kind = v_kind and sent_at > now() - interval '7 days'),
    'week_bounced', (select count(*) from public.invites where kind = v_kind and status = 'bounced' and sent_at > now() - interval '7 days'),
    'week_complaints', (select count(*) from public.invites where kind = v_kind and complained_at > now() - interval '7 days'),
    'local_now', to_char(now() at time zone c.timezone, 'YYYY-MM-DD"T"HH24:MI'),
    'sender', (select jsonb_build_object('email', s.email, 'limit', private.invite_sender_limit(s, v_today), 'sent', private.invite_sender_sent(s.id, c.timezone), 'active', s.active)
               from public.invite_senders s where s.id = c.sender_id)
  );
end;
$$;

-- When the website doesn't report back, the answer to the database's request says why.
-- A redirect means the address moved (e.g. to www): follow it and send those again.
-- Anything else: mark them failed with the website's answer. A request the website never
-- received can't have sent anything, so it's safe to put back in the queue.
create or replace function private.check_invite_requests()
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_loc text;
  v_body jsonb;
begin
  for r in
    select distinct i.request_id, res.status_code, res.headers, res.content, res.error_msg, res.timed_out
    from public.invites i
    join net._http_response res on res.id = i.request_id
    where i.status = 'sending' and i.request_id is not null
  loop
    if r.status_code between 200 and 299 then
      begin
        v_body := r.content::jsonb;
      exception when others then
        v_body := null;
      end;
      if jsonb_typeof(v_body -> 'results') = 'array' then
        perform private.apply_invite_results(v_body -> 'results');
      end if;
      -- Anyone the answer didn't cover: say what the website did answer
      update public.invites
      set status = 'failed', request_id = null,
          error = left(case
            when v_body ->> 'error' is not null then 'Not sent: ' || (v_body ->> 'error')
            else 'The website answered but didn’t say what happened to this one (' || left(coalesce(r.content, ''), 200) || '). Check Resend > Emails before sending again.'
          end, 500)
      where request_id = r.request_id and status = 'sending';
    elsif r.status_code between 300 and 399 then
      v_loc := coalesce(r.headers ->> 'location', r.headers ->> 'Location', '');
      if v_loc ~ '^https://[a-z0-9.-]+/api/invites$' then
        update private.settings set value = v_loc where key = 'invites_url';
        update private.settings set value = regexp_replace(v_loc, '/api/invites$', '/api/notify')
        where key = 'notify_url' and value like '%/api/notify';
      end if;
      update public.invites set status = 'new', claimed_at = null, request_id = null
      where request_id = r.request_id and status = 'sending';
    elsif r.status_code is null or r.status_code >= 400 then
      update public.invites
      set status = case when r.status_code in (401, 403, 404) or r.error_msg is not null then 'new' else 'failed' end,
          claimed_at = case when r.status_code in (401, 403, 404) or r.error_msg is not null then null else claimed_at end,
          error = left(case
            when r.status_code = 401 then 'Not sent: the website refused the database (NOTIFY_SECRET in Vercel must match the database''s notify_secret).'
            when r.status_code is null then 'Not sent: couldn’t reach the website (' || coalesce(r.error_msg, 'no answer') || ').'
            else 'The website answered ' || r.status_code || ': ' || coalesce(r.content, '') || ' Check Resend before sending again.'
          end, 500),
          request_id = null
      where request_id = r.request_id and status = 'sending';
      -- A setup problem affects every batch: stop and say why
      if r.status_code in (401, 403, 404) or r.status_code is null then
        update public.invite_campaign set active = false,
          paused_reason = left('Paused: ' || case
            when r.status_code = 401 then 'the website refused the database. Make NOTIFY_SECRET in Vercel match notify_secret in Supabase (select value from private.settings where key = ''notify_secret''), redeploy, then press Start again.'
            when r.status_code is null then 'the database couldn’t reach the website (' || coalesce(r.error_msg, 'no answer') || '). Press Start again to retry.'
            else 'the website answered ' || r.status_code || ' at ' || private.setting('invites_url') || '. Check the address, then press Start again.'
          end, 300)
        where active;
      end if;
    end if;
  end loop;
end;
$$;

-- Still 'sending' after 30 minutes with no answer recorded: work out what happened
create or replace function private.sweep_stuck_invites()
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_queued bigint[] := '{}';
begin
  -- Requests the database never managed to send out are still in pg_net's queue
  if to_regclass('net.http_request_queue') is not null then
    execute 'select coalesce(array_agg(id), ''{}'') from net.http_request_queue' into v_queued;
  end if;
  update public.invites
  set status = 'new', claimed_at = null, request_id = null,
      error = 'Not sent yet: the database’s web request hadn’t gone out. It will be tried again.'
  where status = 'sending' and claimed_at < now() - interval '30 minutes'
    and (request_id is null or request_id = any (v_queued));
  if found then
    update public.invite_campaign set active = false,
      paused_reason = 'Paused: the database’s web requests aren’t going out (pg_net). In Supabase open Database > Extensions, turn pg_net off and on again, then press Start again.'
    where active and exists (select 1 from unnest(v_queued));
  end if;
  update public.invites
  set status = 'failed', request_id = null,
      error = 'No answer came back from the website for this one, so it may or may not have gone out. Press “Check sending setup”, and look in Resend > Emails before sending again.'
  where status = 'sending' and claimed_at < now() - interval '30 minutes';
end;
$$;

-- One campaign's sending pass (row 1 = creators, row 2 = brands)
create or replace function private.invite_tick_campaign(p_id int)
returns int language plpgsql security definer set search_path = '' as $$
declare
  c        public.invite_campaign;
  v_kind   text;
  v_local  timestamp;
  v_limit  int;
  v_done   int;
  v_sent   int;
  v_bounce int;
  v_spam   int;
  v_batch  int;
  v_sent_now int := 0;
  v_rows   jsonb;
  v_url    text := private.setting('invites_url');
  v_req    bigint;
  v_secret text := private.setting('notify_secret');
  v_done_msg text;
  s        public.invite_senders;
  v_sender jsonb := null;
  v_left   int := 2147483647;  -- what the sending address has left today
  v_target int;
  v_frac   numeric;
begin
  select * into c from public.invite_campaign where id = p_id;
  if not found or not c.active then
    return 0;  -- paused, done, or a check paused sending
  end if;
  if c.sender_id is not null then
    select * into s from public.invite_senders where id = c.sender_id;
    if found and not s.active then
      update public.invite_campaign set active = false,
        paused_reason = format('Paused: the sender %s is turned off. Turn it on in Senders, or choose another address, then start again.', s.email)
      where id = p_id;
      return 0;
    end if;
  end if;
  v_kind := c.kind;
  v_done_msg := case v_kind
    when 'brand' then 'Done: every brand on the list has been sent an invite. Add more brands and press Start again.'
    else 'Done: everyone on the list has been sent an invite. Add more creators and press Start again.' end;
  -- Everyone has been sent (or answered): say so now, not on the next sending day
  if not exists (select 1 from public.invites where kind = v_kind and status in ('new', 'sending')) then
    update public.invite_campaign set active = false, paused_reason = v_done_msg where id = p_id;
    return 0;
  end if;

  -- Stop when invites bounce or get marked as spam (protects the domain's reputation)
  select count(*) filter (where sent_at > now() - interval '7 days'),
         count(*) filter (where status = 'bounced' and sent_at > now() - interval '7 days'),
         count(*) filter (where complained_at > now() - interval '7 days')
    into v_sent, v_bounce, v_spam
  from public.invites where kind = v_kind;
  if v_sent >= 20 and v_bounce * 100 > v_sent * 5 then
    update public.invite_campaign set active = false,
      paused_reason = format('Paused: %s of the last %s invites bounced (over 5%%). Clean the list (remove old or made-up emails), then start again.', v_bounce, v_sent)
    where id = p_id;
    return 0;
  end if;
  if v_spam >= 2 then
    update public.invite_campaign set active = false,
      paused_reason = format('Paused: %s people marked an invite as spam this week. Make the email more personal or check where the list came from, then start again.', v_spam)
    where id = p_id;
    return 0;
  end if;

  v_local := now() at time zone c.timezone;
  if c.weekdays_only and extract(isodow from v_local) > 5 then
    return 0;
  end if;
  if extract(hour from v_local) < c.start_hour or extract(hour from v_local) >= c.end_hour then
    return 0;
  end if;

  v_limit := private.invite_day_limit(c, v_local::date);
  select count(*) into v_done from public.invites
  where kind = v_kind and claimed_at is not null and (claimed_at at time zone c.timezone)::date = v_local::date;
  if v_done >= v_limit then
    return 0;
  end if;
  if s.id is not null then
    v_left := private.invite_sender_limit(s, v_local::date) - private.invite_sender_sent(s.id, c.timezone);
    if v_left <= 0 then
      return 0;  -- this address has sent its most for today (both lists together)
    end if;
    v_sender := jsonb_build_object('from_name', s.from_name, 'email', s.email, 'reply_to', s.reply_to, 'account', s.account);
  end if;

  -- People who joined or unsubscribed since they were added
  update public.invites i set status = 'joined'
  where i.kind = v_kind and i.status = 'new'
    and ((v_kind = 'creator' and exists (select 1 from public.creators cr where lower(cr.email) = i.email))
      or (v_kind = 'brand' and exists (select 1 from public.brands b where lower(b.contact_email) = i.email)));
  update public.invites i set status = case o.reason when 'bounced' then 'bounced' else 'unsubscribed' end
  from public.email_optouts o
  where i.kind = v_kind and i.status = 'new' and o.email = i.email;

  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return 0;
  end if;

  -- 'now': send everything left of today's limit right away, back to back, in requests of up
  -- to 100 (the most Resend takes in one batch). 'spread': only what is due by this minute,
  -- so the day's invites go out evenly between the start and end hour.
  if c.pace = 'spread' then
    v_frac := least(1, (extract(epoch from (v_local - (v_local::date + make_interval(hours => c.start_hour)))) / 60 + 1)
                       / ((c.end_hour - c.start_hour) * 60));
    v_target := ceil((v_done + least(v_limit - v_done, v_left)) * v_frac);
  else
    v_target := v_limit;
  end if;
  loop
    v_batch := least(100, v_target - v_done, v_limit - v_done, v_left);
    exit when v_batch <= 0;

    with picked as (
      select id from public.invites where kind = v_kind and status = 'new' order by created_at limit v_batch for update skip locked
    ), claimed as (
      update public.invites i set status = 'sending', error = '', claimed_at = now(), sender_id = s.id
      from picked where i.id = picked.id
      returning i.id, i.email, i.first_name, i.handle, i.platform, i.niche, i.city, i.source, i.token, i.kind, i.company, i.website
    )
    select coalesce(jsonb_agg(to_jsonb(claimed)), '[]'::jsonb) into v_rows from claimed;

    exit when jsonb_array_length(v_rows) = 0;

    v_req := net.http_post(
      url     := v_url,
      body    := jsonb_build_object('action', 'deliver', 'kind', v_kind, 'invites', v_rows, 'template', c.template, 'sender', v_sender),
      headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
      timeout_milliseconds := 55000
    );
    update public.invites set request_id = v_req where id in (select (x ->> 'id')::uuid from jsonb_array_elements(v_rows) x);
    v_sent_now := v_sent_now + jsonb_array_length(v_rows);
    v_done := v_done + jsonb_array_length(v_rows);
    v_left := v_left - jsonb_array_length(v_rows);
  end loop;
  if v_sent_now > 0 and s.id is not null and s.started_on is null then
    update public.invite_senders set started_on = v_local::date where id = s.id;
  end if;

  if v_sent_now = 0 and not exists (select 1 from public.invites where kind = v_kind and status in ('new', 'sending')) then
    update public.invite_campaign set active = false, paused_reason = v_done_msg where id = p_id;
  end if;
  return v_sent_now;
end;
$$;
revoke all on function private.invite_tick_campaign(int) from public;

create or replace function private.invite_tick()
returns int language plpgsql security definer set search_path = '' as $$
begin
  -- One tick at a time (the scheduler and the Start button can overlap)
  perform 1 from public.invite_campaign order by id for update;
  -- Batches still marked 'sending': look at how the website answered (runs even while paused)
  perform private.check_invite_requests();
  perform private.sweep_stuck_invites();
  return private.invite_tick_campaign(1) + private.invite_tick_campaign(2);
end;
$$;

-- Apply what the website says happened to each person: [{ id, ok, error, stop, retry, resend_id }]
create or replace function private.apply_invite_results(p_results jsonb)
returns int language plpgsql security definer set search_path = '' as $$
declare
  r jsonb;
  n int := 0;
begin
  if jsonb_typeof(p_results) <> 'array' then
    return 0;
  end if;
  for r in select * from jsonb_array_elements(p_results) loop
    if coalesce(r ->> 'id', '') !~ '^[0-9a-fA-F-]{36}$' then
      continue;
    end if;
    update public.invites
    set status = case when (r ->> 'ok')::boolean then 'sent'
                      when coalesce((r ->> 'retry')::boolean, false) then 'new'  -- a hiccup: try again later
                      else 'failed' end,
        claimed_at = case when coalesce((r ->> 'retry')::boolean, false) and not coalesce((r ->> 'ok')::boolean, false) then null else claimed_at end,
        sent_at = case when (r ->> 'ok')::boolean then now() else sent_at end,
        error = case when (r ->> 'ok')::boolean then '' else left(coalesce(nullif(r ->> 'error', ''), 'Not sent'), 500) end,
        resend_id = left(coalesce(r ->> 'resend_id', ''), 100),
        request_id = null
    where id = (r ->> 'id')::uuid and status = 'sending';
    if found then
      n := n + 1;
    end if;
  end loop;
  -- Resend refused the whole batch (e.g. domain not verified, daily quota): stop and say why
  if n > 0 and not exists (select 1 from jsonb_array_elements(p_results) x where (x ->> 'ok')::boolean)
     and coalesce(p_results -> 0 ->> 'stop', '') = 'true' then
    update public.invite_campaign set active = false, paused_reason = left('Paused: ' || coalesce(p_results -> 0 ->> 'error', 'Resend refused the emails.'), 300);
  end if;
  return n;
end;
$$;
revoke all on function private.apply_invite_results(jsonb) from public;

-- Remove everyone from the invite list. Bounced addresses stay blocked so they're never emailed again.
drop function if exists public.invites_clear();
create or replace function public.invites_clear(p_kind text default 'creator')
returns int language plpgsql security definer set search_path = '' as $$
declare
  n int;
  v_kind text := case when p_kind = 'brand' then 'brand' else 'creator' end;
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can do this';
  end if;
  insert into public.email_optouts (email, reason)
  select distinct email, 'bounced' from public.invites where kind = v_kind and status = 'bounced'
  on conflict (email) do nothing;
  delete from public.invites where kind = v_kind;
  get diagnostics n = row_count;
  update public.invite_campaign set active = false,
    paused_reason = case v_kind when 'brand' then 'The list was cleared. Add brands, then press Start.' else 'The list was cleared. Add creators, then press Start.' end
  where kind = v_kind;
  return n;
end;
$$;
revoke all on function public.invites_clear(text) from public, anon;
grant execute on function public.invites_clear(text) to authenticated;

-- "Check sending setup": the database calls the website the same way automatic sending does,
-- and the website checks its settings, Resend and the way back to the database.
create or replace function public.invite_selftest()
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_url text := private.setting('invites_url');
  v_secret text := private.setting('notify_secret');
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can do this';
  end if;
  if coalesce(v_url, '') = '' or coalesce(v_secret, '') = '' then
    return jsonb_build_object('ok', false, 'error', 'The database has no website address or notify_secret. Run supabase/creators.sql again.');
  end if;
  return jsonb_build_object('ok', true, 'url', v_url, 'request_id', net.http_post(
    url     := v_url,
    body    := jsonb_build_object('action', 'ping', 'senders',
      (select coalesce(jsonb_agg(jsonb_build_object('email', s.email, 'account', s.account) order by s.created_at), '[]'::jsonb) from public.invite_senders s where s.active)),
    headers := jsonb_build_object('Content-Type', 'application/json', 'x-notify-secret', v_secret),
    timeout_milliseconds := 20000
  ));
end;
$$;

create or replace function public.invite_selftest_result(p_request bigint)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r record;
  v_body jsonb;
  v_cron jsonb := null;
  v_queue int := null;
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can do this';
  end if;
  -- Is the 10-minute sender scheduled, and how did its last run go?
  begin
    execute $q$
      select jsonb_build_object('scheduled', true, 'active', j.active,
        'last_status', d.status, 'last_message', left(coalesce(d.return_message, ''), 300), 'last_run', d.start_time)
      from cron.job j
      left join lateral (select * from cron.job_run_details x where x.jobid = j.jobid order by x.start_time desc limit 1) d on true
      where j.jobname = 'mavan-invites'$q$ into v_cron;
    v_cron := coalesce(v_cron, jsonb_build_object('scheduled', false));
  exception when others then
    v_cron := null;  -- can't read pg_cron's tables here
  end;
  if to_regclass('net.http_request_queue') is not null then
    execute 'select count(*) from net.http_request_queue' into v_queue;
  end if;
  select status_code, content, error_msg, timed_out into r from net._http_response where id = p_request;
  if not found then
    return jsonb_build_object('done', false, 'cron', v_cron, 'queued', v_queue);
  end if;
  begin
    v_body := r.content::jsonb;
  exception when others then
    v_body := null;
  end;
  return jsonb_build_object('done', true, 'status', r.status_code, 'body', v_body,
    'text', left(coalesce(r.content, ''), 400), 'error', r.error_msg, 'timed_out', r.timed_out,
    'url', private.setting('invites_url'), 'cron', v_cron, 'queued', v_queue);
end;
$$;
revoke all on function public.invite_selftest() from public, anon;
revoke all on function public.invite_selftest_result(bigint) from public, anon;
grant execute on function public.invite_selftest() to authenticated;
grant execute on function public.invite_selftest_result(bigint) to authenticated;

-- The website reports back after sending (it holds the same secret as the alerts)
create or replace function public.record_invite_results(p_secret text, p_results jsonb)
returns int language plpgsql security definer set search_path = '' as $$
begin
  if coalesce(p_secret, '') = '' or p_secret is distinct from private.setting('notify_secret') then
    raise exception 'Not allowed';
  end if;
  return private.apply_invite_results(p_results);
end;
$$;

-- Bounces and spam complaints, reported by Resend (POST /api/resend-webhook)
create or replace function public.record_invite_event(p_secret text, p_resend_id text, p_event text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare
  v_email text;
begin
  if coalesce(p_secret, '') = '' or p_secret is distinct from private.setting('notify_secret') then
    raise exception 'Not allowed';
  end if;
  select email into v_email from public.invites where resend_id = p_resend_id and p_resend_id <> '';
  if v_email is null then
    return false;
  end if;
  if p_event = 'email.bounced' then
    update public.invites set status = 'bounced' where resend_id = p_resend_id and status <> 'unsubscribed';
  elsif p_event = 'email.complained' then
    insert into public.email_optouts (email) values (v_email) on conflict do nothing;
    update public.invites set status = 'unsubscribed', complained_at = now() where email = v_email;
  end if;
  return true;
end;
$$;

revoke all on function public.invite_stats(text) from public, anon;
revoke all on function public.record_invite_results(text, jsonb) from public;
revoke all on function public.record_invite_event(text, text, text) from public;
grant execute on function public.invite_stats(text) to authenticated;
grant execute on function public.record_invite_results(text, jsonb) to anon, authenticated;
grant execute on function public.record_invite_event(text, text, text) to anon, authenticated;

-- Every minute (it does nothing unless sending is switched on in the admin)
select cron.schedule('mavan-invites', '* * * * *', 'select private.invite_tick()');

-- The admin's Start button: send right away instead of waiting for the next minute
create or replace function public.invite_send_now()
returns int language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can do this';
  end if;
  return private.invite_tick();
end;
$$;
revoke all on function public.invite_send_now() from public, anon;
grant execute on function public.invite_send_now() to authenticated;


-- =====================================================================
-- LIVE CHAT
-- The chat bubble on the public pages (assets/js/chat.js), the Chat page in the admin and the
-- Windows alarm app (assets/downloads/mavan-chat-alarm.py).
-- Visitors never touch the tables: they only call chat_start / chat_send / chat_poll with the
-- chat's secret token. Admins read and reply through the tables (row level security), live.
-- =====================================================================
insert into private.settings (key, value) values
  ('alarm_secret', replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''))
on conflict (key) do nothing;

create table if not exists public.chats (
  id                uuid primary key default gen_random_uuid(),
  token             uuid not null default gen_random_uuid(),
  name              text not null default '' check (char_length(name) <= 80),
  email             text not null default '' check (char_length(email) <= 200),
  topic             text not null default 'other' check (topic in ('websites', 'brand', 'creator', 'other')),
  page              text not null default '' check (char_length(page) <= 300),
  lang              text not null default 'en' check (lang in ('en', 'fa')),
  status            text not null default 'open' check (status in ('open', 'closed')),
  last_message      text not null default '',
  last_visitor_at   timestamptz,
  last_team_at      timestamptz,
  team_seen_at      timestamptz,
  visitor_seen_at   timestamptz,
  alerted_at        timestamptz,
  reply_alerted_at  timestamptz,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index if not exists chats_updated_idx on public.chats (updated_at desc);
create index if not exists chats_created_idx on public.chats (created_at desc);

create table if not exists public.chat_messages (
  id          bigint generated always as identity primary key,
  chat_id     uuid not null references public.chats (id) on delete cascade,
  from_team   boolean not null default false,
  body        text not null check (char_length(body) between 1 and 2000),
  created_at  timestamptz not null default now()
);
create index if not exists chat_messages_chat_idx on public.chat_messages (chat_id, id);

alter table public.chats         enable row level security;
alter table public.chat_messages enable row level security;
revoke all on public.chats, public.chat_messages from anon, authenticated;
grant select, update, delete on public.chats to authenticated;
grant select, insert on public.chat_messages to authenticated;

drop policy if exists chats_admin_select on public.chats;
drop policy if exists chats_admin_update on public.chats;
drop policy if exists chats_admin_delete on public.chats;
create policy chats_admin_select on public.chats for select to authenticated using (public.is_admin());
create policy chats_admin_update on public.chats for update to authenticated using (public.is_admin()) with check (public.is_admin());
create policy chats_admin_delete on public.chats for delete to authenticated using (public.is_admin());

drop policy if exists chat_messages_admin_select on public.chat_messages;
drop policy if exists chat_messages_admin_insert on public.chat_messages;
create policy chat_messages_admin_select on public.chat_messages for select to authenticated using (public.is_admin());
-- The team can only write as the team
create policy chat_messages_admin_insert on public.chat_messages for insert to authenticated
  with check (public.is_admin() and from_team);

-- A chat waits for us when the visitor wrote after our last reply and after we last opened it
create or replace function private.chat_waiting(c public.chats)
returns boolean language sql immutable set search_path = '' as $$
  select c.status = 'open' and c.last_visitor_at is not null
     and c.last_visitor_at > greatest(coalesce(c.last_team_at, '-infinity'), coalesce(c.team_seen_at, '-infinity'));
$$;

create or replace function private.chat_messages_after_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  c public.chats;
begin
  if new.from_team then
    update public.chats
       set last_team_at = now(), team_seen_at = now(), last_message = left(new.body, 300), updated_at = now()
     where id = new.chat_id
    returning * into c;
    -- The visitor left the page: email them the reply (at most once every 10 minutes)
    if c.email <> '' and coalesce(c.visitor_seen_at, '-infinity') < now() - interval '2 minutes'
       and coalesce(c.reply_alerted_at, '-infinity') < now() - interval '10 minutes' then
      update public.chats set reply_alerted_at = now() where id = c.id;
      perform private.notify(jsonb_build_object('type', 'chat_reply', 'to', c.email, 'name', c.name,
        'lang', c.lang, 'page', c.page, 'body', left(new.body, 1500)));
    end if;
  else
    update public.chats
       set last_visitor_at = now(), status = 'open', last_message = left(new.body, 300), updated_at = now()
     where id = new.chat_id
    returning * into c;
    -- Backup email to the team (the alarm app and the admin page are the fast way), at most every 30 minutes per chat
    if coalesce(c.alerted_at, '-infinity') < now() - interval '30 minutes' then
      update public.chats set alerted_at = now() where id = c.id;
      perform private.notify(jsonb_build_object('type', 'admin_new_chat', 'to', private.setting('admin_email'),
        'chat_id', c.id, 'name', c.name, 'email', c.email, 'topic', c.topic, 'page', c.page,
        'body', left(new.body, 1500)));
    end if;
  end if;
  return null;
end;
$$;

drop trigger if exists chat_messages_after_insert on public.chat_messages;
create trigger chat_messages_after_insert
  after insert on public.chat_messages
  for each row execute function private.chat_messages_after_insert();

-- ---------- what visitors can call (with the anon key) ----------
create or replace function public.chat_start(p_name text, p_email text, p_topic text, p_page text, p_lang text, p_body text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_name  text := btrim(coalesce(p_name, ''));
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_body  text := btrim(coalesce(p_body, ''));
  c public.chats;
begin
  if v_name = '' or char_length(v_name) > 80 then
    raise exception 'Please add your name.';
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 200 then
    raise exception 'Please add a valid email, so we can reply.';
  end if;
  if v_body = '' or char_length(v_body) > 2000 then
    raise exception 'Please write a message (up to 2,000 characters).';
  end if;
  if (select count(*) from public.chats where created_at > now() - interval '1 hour') >= 60
     or (select count(*) from public.chats where email = v_email and created_at > now() - interval '1 hour') >= 5 then
    raise exception 'Too many chats right now. Please email hello@mavan.app instead.';
  end if;
  insert into public.chats (name, email, topic, page, lang, visitor_seen_at)
  values (v_name, v_email,
          case when p_topic in ('websites', 'brand', 'creator') then p_topic else 'other' end,
          left(coalesce(p_page, ''), 300),
          case when p_lang = 'fa' then 'fa' else 'en' end,
          now())
  returning * into c;
  insert into public.chat_messages (chat_id, body) values (c.id, v_body);
  return jsonb_build_object('id', c.id, 'token', c.token);
end;
$$;

create or replace function public.chat_send(p_id uuid, p_token uuid, p_body text)
returns bigint language plpgsql security definer set search_path = '' as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_id bigint;
begin
  if not exists (select 1 from public.chats where id = p_id and token = p_token) then
    raise exception 'Chat not found';
  end if;
  if v_body = '' or char_length(v_body) > 2000 then
    raise exception 'Please write a message (up to 2,000 characters).';
  end if;
  if (select count(*) from public.chat_messages
       where chat_id = p_id and not from_team and created_at > now() - interval '10 minutes') >= 20 then
    raise exception 'You''re sending messages very fast. Please wait a minute.';
  end if;
  update public.chats set visitor_seen_at = now() where id = p_id;
  insert into public.chat_messages (chat_id, body) values (p_id, v_body) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.chat_poll(p_id uuid, p_token uuid, p_after bigint default 0)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  c public.chats;
begin
  update public.chats set visitor_seen_at = now() where id = p_id and token = p_token returning * into c;
  if c.id is null then
    raise exception 'Chat not found';
  end if;
  return jsonb_build_object(
    'status', c.status,
    'messages', coalesce((
      select jsonb_agg(jsonb_build_object('id', m.id, 'from_team', m.from_team, 'body', m.body, 'at', m.created_at) order by m.id)
      from (select * from public.chat_messages where chat_id = p_id and id > coalesce(p_after, 0) order by id limit 200) m
    ), '[]'::jsonb));
end;
$$;

-- ---------- the Windows alarm app ----------
create or replace function public.chat_alarm_status(p_secret text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_latest public.chats;
  v_count int;
begin
  if coalesce(p_secret, '') = '' or p_secret is distinct from private.setting('alarm_secret') then
    raise exception 'Not allowed';
  end if;
  select count(*) into v_count from public.chats c where private.chat_waiting(c);
  select * into v_latest from public.chats c where private.chat_waiting(c) order by c.last_visitor_at desc limit 1;
  return jsonb_build_object(
    'waiting', v_count,
    'latest', case when v_latest.id is null then null else jsonb_build_object(
      'id', v_latest.id, 'name', v_latest.name, 'topic', v_latest.topic,
      'body', left(v_latest.last_message, 140), 'at', v_latest.last_visitor_at) end);
end;
$$;

create or replace function public.chat_alarm_key()
returns text language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  return private.setting('alarm_secret');
end;
$$;

revoke all on function public.chat_start(text, text, text, text, text, text) from public;
revoke all on function public.chat_send(uuid, uuid, text) from public;
revoke all on function public.chat_poll(uuid, uuid, bigint) from public;
revoke all on function public.chat_alarm_status(text) from public;
revoke all on function public.chat_alarm_key() from public, anon;
revoke all on function private.chat_waiting(public.chats) from public;
grant execute on function public.chat_start(text, text, text, text, text, text) to anon, authenticated;
grant execute on function public.chat_send(uuid, uuid, text) to anon, authenticated;
grant execute on function public.chat_poll(uuid, uuid, bigint) to anon, authenticated;
grant execute on function public.chat_alarm_status(text) to anon, authenticated;
grant execute on function public.chat_alarm_key() to authenticated;

-- Live updates in the admin (Supabase Realtime only sends rows the admin may read)
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chats') then
      alter publication supabase_realtime add table public.chats;
    end if;
    if not exists (select 1 from pg_publication_tables where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'chat_messages') then
      alter publication supabase_realtime add table public.chat_messages;
    end if;
  end if;
end;
$$;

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
-- 3. Video size: the bucket allows files up to 500 MB, but Supabase's Free plan
--    caps every upload at 50 MB. On a paid plan, raise "Upload file size limit"
--    in Storage > Settings. Creators can always send a link instead
--    (Google Drive, Dropbox, WeTransfer).
--
-- 4. Creators log straight in after signing up: in Authentication > Sign In / Providers
--    > Email, turn OFF "Confirm email". Brand reviewers still sign in with a one-time
--    email link, and only those links open the brand review page.
--
-- 5. (Optional) Send team alerts to a different inbox:
--
--      update private.settings set value = 'you@example.com' where key = 'admin_email';
--
-- 6. Creator invites (admin > Invites). In Vercel, add NOTIFY_ADDRESS (your business
--    postal address, required in every invite) and make sure NOTIFY_SECRET is set (step 2).
--    Automatic sending uses pg_cron, which this file switches on. Check it's running with:
--
--      select jobname, schedule from cron.job;     -- shows mavan-invites, every minute
--
--    Bounces and spam reports: in Resend > Webhooks add https://www.mavan.app/api/resend-webhook
--    with the events email.bounced and email.complained, and save its signing secret in
--    Vercel as RESEND_WEBHOOK_SECRET.
--
-- 7. Live chat. Answer chats in admin > Chat. For the alarm on your Windows PC, open
--    admin > Chat, download the alarm app and copy the alarm key shown there.
-- =====================================================================

-- =====================================================================
-- Claude connector (MCP at /api/mcp): lets an AI assistant such as Claude Duet add the
-- creators and brands it finds to the invite lists, using a key made in the admin.
-- Only a hash of each key is stored; the key itself is shown once, when it's made.
-- =====================================================================
create table if not exists private.lead_api_keys (
  id           uuid primary key default gen_random_uuid(),
  name         text not null default 'Claude' check (char_length(name) between 1 and 60),
  key_hash     text not null unique,
  hint         text not null default '',
  created_at   timestamptz not null default now(),
  last_used_at timestamptz,
  leads_added  int not null default 0,
  revoked_at   timestamptz
);
revoke all on private.lead_api_keys from public;
alter table public.invites add column if not exists added_key uuid;  -- the connector key that added it (null = imported by hand)

create or replace function public.lead_keys()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can see this';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', k.id, 'name', k.name, 'hint', k.hint, 'created_at', k.created_at,
      'last_used_at', k.last_used_at, 'leads_added', k.leads_added, 'revoked', k.revoked_at is not null) order by k.created_at desc)
    from private.lead_api_keys k), '[]'::jsonb);
end;
$$;

create or replace function public.lead_key_create(p_name text default 'Claude Duet')
returns text language plpgsql security definer set search_path = '' as $$
declare
  v_key text;
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can do this';
  end if;
  if (select count(*) from private.lead_api_keys where revoked_at is null) >= 10 then
    raise exception 'You already have 10 connector links. Turn one off first.';
  end if;
  v_key := 'mvl_' || replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '');
  insert into private.lead_api_keys (name, key_hash, hint)
  values (left(coalesce(nullif(btrim(p_name), ''), 'Claude Duet'), 60), encode(sha256(convert_to(v_key, 'UTF8')), 'hex'), right(v_key, 4));
  return v_key;
end;
$$;

create or replace function public.lead_key_revoke(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then
    raise exception 'Only the Mavan team can do this';
  end if;
  update private.lead_api_keys set revoked_at = coalesce(revoked_at, now()) where id = p_id;
end;
$$;

-- What the connector can do. Called by the website with the public key; the connector key is the password.
create or replace function public.lead_api(p_key text, p_action text, p_args jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  k        private.lead_api_keys;
  v_list   text;
  v_source text;
  v_note   text;
  v_today  int;
  v_rows   jsonb := '[]'::jsonb;
  v_bad    jsonb := '[]'::jsonb;
  v_seen   text[] := '{}';
  l        jsonb;
  v_email  text;
  v_handle text;
  v_added  int := 0;
  v_ready  int := 0;
  v_dupes  jsonb := '[]'::jsonb;
  r        record;
begin
  select * into k from private.lead_api_keys
  where key_hash = encode(sha256(convert_to(coalesce(p_key, ''), 'UTF8')), 'hex') and revoked_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'This connector link is wrong or was turned off. Make a new one in the Mavan admin (Claude connector).');
  end if;
  update private.lead_api_keys set last_used_at = now() where id = k.id;
  p_args := coalesce(p_args, '{}'::jsonb);

  if p_action = 'summary' then
    return jsonb_build_object('ok', true, 'lists', (
      select jsonb_object_agg(c.kind, jsonb_build_object(
        'waiting_to_send', (select count(*) from public.invites i where i.kind = c.kind and i.status = 'new'),
        'sent', (select count(*) from public.invites i where i.kind = c.kind and i.status = 'sent'),
        'joined', (select count(*) from public.invites i where i.kind = c.kind and i.status = 'joined'),
        'unsubscribed_or_bounced', (select count(*) from public.invites i where i.kind = c.kind and i.status in ('unsubscribed', 'bounced')),
        'failed', (select count(*) from public.invites i where i.kind = c.kind and i.status = 'failed'),
        'sending_on', c.active,
        'daily_limit', c.daily_limit))
      from public.invite_campaign c),
      'added_by_this_link_today', (select count(*) from public.invites where added_key = k.id and created_at > now() - interval '1 day'));
  end if;

  if p_action = 'check' then
    if jsonb_typeof(p_args -> 'emails') <> 'array' then
      return jsonb_build_object('ok', false, 'error', 'Send "emails" as a list of email addresses.');
    end if;
    return jsonb_build_object('ok', true, 'results', coalesce((
      select jsonb_agg(jsonb_build_object(
        'email', e.email,
        'on_list', i.id is not null,
        'list', i.kind,
        'status', i.status,
        'has_creator_account', exists (select 1 from public.creators c where lower(c.email) = e.email),
        'is_brand_contact', exists (select 1 from public.brands b where lower(b.contact_email) = e.email),
        'opted_out', exists (select 1 from public.email_optouts o where o.email = e.email)))
      from (select distinct lower(btrim(x)) as email from jsonb_array_elements_text(p_args -> 'emails') with ordinality t(x, n) where n <= 500) e
      left join public.invites i on i.email = e.email), '[]'::jsonb));
  end if;

  if p_action <> 'add' then
    return jsonb_build_object('ok', false, 'error', 'Unknown action.');
  end if;

  v_list := p_args ->> 'list';
  v_source := p_args ->> 'source';
  v_note := left(btrim(coalesce(p_args ->> 'note', '')), 260);
  if coalesce(v_list, '') not in ('creator', 'brand') then
    return jsonb_build_object('ok', false, 'error', 'Set "list" to "creator" or "brand".');
  end if;
  if coalesce(v_source, '') not in ('profile', 'website', 'shared') then
    return jsonb_build_object('ok', false, 'error', 'Set "source" to where the emails were found: "profile" (public social media bio), "website" (the business''s own website) or "shared" (they gave it to us). Never add bought or guessed emails.');
  end if;
  if jsonb_typeof(p_args -> 'leads') <> 'array' or jsonb_array_length(p_args -> 'leads') = 0 then
    return jsonb_build_object('ok', false, 'error', 'Send "leads" as a list, each with at least an "email".');
  end if;
  if jsonb_array_length(p_args -> 'leads') > 200 then
    return jsonb_build_object('ok', false, 'error', 'Send up to 200 leads at a time.');
  end if;
  select count(*) into v_today from public.invites where added_key = k.id and created_at > now() - interval '1 day';
  if v_today + jsonb_array_length(p_args -> 'leads') > 1000 then
    return jsonb_build_object('ok', false, 'error', format('This link has added %s leads in the last 24 hours; the most is 1,000 a day. Try again tomorrow.', v_today));
  end if;

  for l in select value from jsonb_array_elements(p_args -> 'leads') loop
    v_email := lower(btrim(coalesce(case when jsonb_typeof(l) = 'object' then l ->> 'email' else l #>> '{}' end, '')));
    if v_email !~ '^[^[:space:]@<>",;]+@[^[:space:]@<>",;]+\.[^[:space:]@<>",;]{2,}$' or char_length(v_email) > 200 then
      v_bad := v_bad || to_jsonb(coalesce(nullif(v_email, ''), '(no email)'));
      continue;
    end if;
    if v_email = any (v_seen) then continue; end if;
    v_seen := v_seen || v_email;
    if jsonb_typeof(l) <> 'object' then l := '{}'::jsonb; end if;
    v_handle := left(btrim(coalesce(l ->> 'handle', '')), 120);
    if v_handle <> '' and v_handle !~* '^https?:' and left(v_handle, 1) <> '@' and v_handle !~ '\s' then
      v_handle := '@' || v_handle;
    end if;
    v_rows := v_rows || jsonb_build_object(
      'email', v_email,
      'first_name', left(btrim(coalesce(l ->> 'first_name', l ->> 'name', '')), 80),
      'handle', v_handle,
      'platform', left(btrim(coalesce(l ->> 'platform', '')), 40),
      'niche', left(btrim(coalesce(l ->> 'niche', l ->> 'industry', '')), 80),
      'city', left(btrim(coalesce(l ->> 'city', '')), 80),
      'company', left(btrim(coalesce(l ->> 'company', '')), 120),
      'website', left(btrim(coalesce(l ->> 'website', '')), 300));
  end loop;

  -- Already on a list (either one): left as they are
  select coalesce(jsonb_agg(jsonb_build_object('email', i.email, 'list', i.kind, 'status', i.status)), '[]'::jsonb) into v_dupes
  from public.invites i where i.email in (select x ->> 'email' from jsonb_array_elements(v_rows) x);

  for r in
    insert into public.invites (email, first_name, handle, platform, niche, city, company, website, kind, source, source_note, added_key)
    select x ->> 'email', x ->> 'first_name', x ->> 'handle', x ->> 'platform', x ->> 'niche', x ->> 'city', x ->> 'company', x ->> 'website',
           v_list, v_source, left('Added by ' || k.name || case when v_note <> '' then ': ' || v_note else '' end, 300), k.id
    from jsonb_array_elements(v_rows) x
    on conflict (email) do nothing
    returning status
  loop
    v_added := v_added + 1;
    if r.status = 'new' then v_ready := v_ready + 1; end if;
  end loop;
  update private.lead_api_keys set leads_added = leads_added + v_added where id = k.id;

  return jsonb_build_object('ok', true, 'list', v_list,
    'added', v_added,
    'ready_to_send', v_ready,
    'skipped_already_joined_or_unsubscribed', v_added - v_ready,
    'skipped_already_on_a_list', v_dupes,
    'skipped_invalid_email', v_bad,
    'sending_on', (select active from public.invite_campaign where kind = v_list));
end;
$$;
revoke all on function public.lead_api(text, text, jsonb) from public;
grant execute on function public.lead_api(text, text, jsonb) to anon, authenticated;
revoke all on function public.lead_keys() from public, anon;
revoke all on function public.lead_key_create(text) from public, anon;
revoke all on function public.lead_key_revoke(uuid) from public, anon;
grant execute on function public.lead_keys() to authenticated;
grant execute on function public.lead_key_create(text) to authenticated;
grant execute on function public.lead_key_revoke(uuid) to authenticated;
