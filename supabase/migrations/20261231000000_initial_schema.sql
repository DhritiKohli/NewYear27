create extension if not exists pgcrypto with schema extensions;

create table public.letters (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (char_length(first_name) between 1 and 80),
  last_name text not null check (char_length(last_name) between 1 and 80),
  normalized_first_name text not null,
  normalized_last_name text not null,
  content text not null check (char_length(content) between 1 and 20000),
  signature text not null default '' check (char_length(signature) <= 200),
  audio_url text,
  published boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (normalized_first_name, normalized_last_name)
);

create table public.general_letters (
  id uuid primary key default gen_random_uuid(),
  singleton boolean not null unique default true check (singleton),
  content text not null check (char_length(content) between 1 and 20000),
  signature text not null default '' check (char_length(signature) <= 200),
  audio_url text,
  updated_at timestamptz not null default now()
);

create table public.site_settings (
  singleton boolean primary key default true check (singleton),
  new_year integer not null default 2027 check (new_year between 2027 and 9999),
  updated_at timestamptz not null default now()
);

comment on column public.letters.audio_url is
  'Private letter-audio object path; server routes mint expiring signed playback URLs.';
comment on column public.general_letters.audio_url is
  'Private letter-audio object path; server routes mint expiring signed playback URLs.';

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table public.lookup_rate_limits (
  client_ip_hash text not null,
  bucket_start timestamptz not null,
  request_count integer not null default 0,
  primary key (client_ip_hash, bucket_start)
);

create index letters_published_name_idx
  on public.letters (normalized_first_name, normalized_last_name)
  where published;
create index lookup_rate_limits_bucket_idx
  on public.lookup_rate_limits (bucket_start);

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger letters_set_updated_at
before update on public.letters
for each row execute function public.set_updated_at();

create trigger general_letters_set_updated_at
before update on public.general_letters
for each row execute function public.set_updated_at();

create trigger site_settings_set_updated_at
before update on public.site_settings
for each row execute function public.set_updated_at();

alter table public.letters enable row level security;
alter table public.general_letters enable row level security;
alter table public.site_settings enable row level security;
alter table public.admin_users enable row level security;
alter table public.lookup_rate_limits enable row level security;

insert into public.general_letters (content, signature)
values (
  'As this year comes to a close, I hope you can pause and remember the moments that made it yours: the people who showed up, the small joys that found their way into ordinary days, and the strength you discovered along the way. Thank you for being part of this year and for bringing your own light to the people around you. I hope the year ahead brings room to grow, reasons to laugh, unexpected kindness, and the courage to begin again whenever you need it. May 2027 meet you gently and give you many beautiful memories to keep.',
  'With warmest wishes'
)
on conflict (singleton) do nothing;

insert into public.site_settings (singleton, new_year)
values (true, 2027)
on conflict (singleton) do nothing;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'letter-audio',
  'letter-audio',
  false,
  20971520,
  array['audio/mpeg', 'audio/wav', 'audio/mp4']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.consume_lookup_rate_limit(p_client_ip text)
returns boolean
language plpgsql
security definer
set search_path = public, extensions
as $$
declare
  v_hash text;
  v_count integer;
begin
  v_hash := encode(digest(convert_to(coalesce(nullif(p_client_ip, ''), 'unknown'), 'UTF8'), 'sha256'), 'hex');

  insert into public.lookup_rate_limits (client_ip_hash, bucket_start, request_count)
  values (v_hash, date_trunc('minute', now()), 1)
  on conflict (client_ip_hash, bucket_start)
  do update set request_count = public.lookup_rate_limits.request_count + 1
  returning request_count into v_count;

  delete from public.lookup_rate_limits
  where bucket_start < now() - interval '2 days';

  return v_count <= 10;
end;
$$;

create or replace function public.lookup_letter(p_first_name text, p_last_name text)
returns table (id uuid, new_year integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_letter_id uuid;
  v_year integer;
begin
  select g.id into v_letter_id
  from public.general_letters g
  where g.singleton = true;

  select s.new_year into v_year
  from public.site_settings s
  where s.singleton = true;

  select l.id into v_letter_id
  from public.letters l
  where l.published
    and l.normalized_first_name = lower(regexp_replace(trim(p_first_name), '\s+', ' ', 'g'))
    and l.normalized_last_name = lower(regexp_replace(trim(p_last_name), '\s+', ' ', 'g'));

  if v_letter_id is null then
    select g.id into v_letter_id
    from public.general_letters g
    where g.singleton = true;
  end if;

  return query select v_letter_id, v_year;
end;
$$;

create or replace function public.get_letter_for_recipient(
  p_id uuid,
  p_first_name text,
  p_last_name text
)
returns table (content text, signature text, audio_url text, new_year integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_year integer;
begin
  select s.new_year into v_year
  from public.site_settings s
  where s.singleton = true;

  return query
  select l.content, l.signature, l.audio_url, v_year
  from public.letters l
  where l.id = p_id
    and l.published
    and l.normalized_first_name = lower(regexp_replace(trim(p_first_name), '\s+', ' ', 'g'))
    and l.normalized_last_name = lower(regexp_replace(trim(p_last_name), '\s+', ' ', 'g'));

  if found then
    return;
  end if;

  return query
  select g.content, g.signature, g.audio_url, v_year
  from public.general_letters g
  where g.id = p_id
    and g.singleton = true;
end;
$$;

revoke all on public.letters, public.general_letters, public.site_settings,
  public.admin_users, public.lookup_rate_limits from anon, authenticated;
grant all on public.letters, public.general_letters, public.site_settings,
  public.admin_users, public.lookup_rate_limits to service_role;
revoke all on function public.consume_lookup_rate_limit(text) from public, anon, authenticated;
revoke all on function public.lookup_letter(text, text) from public, anon, authenticated;
revoke all on function public.get_letter_for_recipient(uuid, text, text) from public, anon, authenticated;
grant execute on function public.consume_lookup_rate_limit(text) to service_role;
grant execute on function public.lookup_letter(text, text) to service_role;
grant execute on function public.get_letter_for_recipient(uuid, text, text) to service_role;
