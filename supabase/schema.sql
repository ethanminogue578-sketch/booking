-- Room booking tables, rules and access control.
-- Copy of the migrations already applied to the Supabase project (the unrelated
-- "locations" table is left out). Only run this on a NEW, empty project, then seed.sql.
create extension if not exists btree_gist with schema extensions;

create table public.rooms (
  id bigint generated always as identity primary key,
  slug text not null unique,
  name text not null,
  building text not null,
  floor text not null,
  room_type text not null,
  capacity int not null check (capacity > 0),
  open_time time not null default '08:30',
  close_time time not null default '18:00',
  max_minutes int not null default 120 check (max_minutes > 0),
  description text not null,
  equipment text[] not null default '{}',
  accessibility text[] not null default '{}',
  rules text,
  image_url text
);

create table public.bookings (
  id uuid primary key default gen_random_uuid(),
  room_id bigint not null references public.rooms(id),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  purpose text check (char_length(purpose) <= 200),
  attendees int not null default 1 check (attendees > 0),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at),
  -- This is what makes double-booking impossible, even for simultaneous requests.
  constraint bookings_no_overlap exclude using gist (room_id with =, tstzrange(starts_at, ends_at) with &&)
);
create index bookings_user_idx on public.bookings (user_id, starts_at);

-- Anonymous copy of taken slots: safe to show to everyone and to stream live.
create table public.busy_slots (
  booking_id uuid primary key references public.bookings(id) on delete cascade,
  room_id bigint not null references public.rooms(id),
  starts_at timestamptz not null,
  ends_at timestamptz not null
);
create index busy_slots_time_idx on public.busy_slots (starts_at, room_id);
create index busy_slots_room_idx on public.busy_slots (room_id);
alter publication supabase_realtime add table public.busy_slots;

-- Row Level Security
alter table public.rooms enable row level security;
alter table public.bookings enable row level security;
alter table public.busy_slots enable row level security;

create policy "Anyone can read rooms" on public.rooms for select to anon, authenticated using (true);
create policy "Anyone can see taken slots" on public.busy_slots for select to anon, authenticated using (true);
create policy "Read own bookings" on public.bookings for select to authenticated
  using (user_id = (select auth.uid()));
create policy "Create own bookings" on public.bookings for insert to authenticated
  with check (user_id = (select auth.uid()) and lower((select auth.jwt()) ->> 'email') like '%@accesscreative.ac.uk');
create policy "Change own future bookings" on public.bookings for update to authenticated
  using (user_id = (select auth.uid()) and ends_at > now())
  with check (user_id = (select auth.uid()));
create policy "Cancel own future bookings" on public.bookings for delete to authenticated
  using (user_id = (select auth.uid()) and ends_at > now());

-- Booking rules
create function public.check_booking() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  r public.rooms;
  s timestamp := new.starts_at at time zone 'Europe/London';
  e timestamp := new.ends_at at time zone 'Europe/London';
begin
  select * into r from public.rooms where id = new.room_id;
  if not found then raise exception 'That room does not exist.'; end if;
  if tg_op = 'UPDATE' and old.starts_at <= now() and new.starts_at <> old.starts_at then
    raise exception 'A booking that has started cannot be moved.';
  end if;
  if (tg_op = 'INSERT' or new.starts_at <> old.starts_at) and new.starts_at < now() then
    raise exception 'You cannot book a time in the past.';
  end if;
  if new.starts_at > now() + interval '14 days' then raise exception 'Bookings open 14 days in advance.'; end if;
  if s::date <> e::date or s::time < r.open_time or e::time > r.close_time then
    raise exception 'This room can only be booked between % and %.', to_char(r.open_time,'HH24:MI'), to_char(r.close_time,'HH24:MI');
  end if;
  if extract(epoch from s)::bigint % 1800 <> 0 or extract(epoch from e)::bigint % 1800 <> 0 then
    raise exception 'Bookings start and end on the hour or half hour.';
  end if;
  if new.ends_at - new.starts_at > make_interval(mins => r.max_minutes) then
    raise exception 'The longest booking for this room is % minutes.', r.max_minutes;
  end if;
  if new.attendees > r.capacity then raise exception 'This room holds up to % people.', r.capacity; end if;
  if tg_op = 'INSERT' then
    perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
    if (select count(*) from public.bookings where user_id = new.user_id and ends_at > now()) >= 5 then
      raise exception 'You can hold up to 5 upcoming bookings at once.';
    end if;
  end if;
  return new;
end $$;
create trigger bookings_check before insert or update on public.bookings
  for each row execute function public.check_booking();

create function public.sync_busy_slot() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.busy_slots (booking_id, room_id, starts_at, ends_at)
  values (new.id, new.room_id, new.starts_at, new.ends_at)
  on conflict (booking_id) do update set room_id = excluded.room_id, starts_at = excluded.starts_at, ends_at = excluded.ends_at;
  return new;
end $$;
create trigger bookings_sync after insert or update on public.bookings
  for each row execute function public.sync_busy_slot();

-- Only college email addresses can create accounts
create function public.require_college_email() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.email is null or lower(new.email) not like '%@accesscreative.ac.uk' then
    raise exception 'Use your @accesscreative.ac.uk email address.';
  end if;
  return new;
end $$;
create trigger require_college_email before insert or update of email on auth.users
  for each row execute function public.require_college_email();

revoke execute on function public.check_booking(), public.sync_busy_slot(), public.require_college_email() from public, anon, authenticated;

-- Grants
revoke all on public.rooms, public.bookings, public.busy_slots from anon, authenticated;
grant select on public.rooms, public.busy_slots to anon, authenticated;
grant select, delete on public.bookings to authenticated;
grant insert (room_id, starts_at, ends_at, purpose, attendees) on public.bookings to authenticated;
grant update (starts_at, ends_at, purpose, attendees) on public.bookings to authenticated;
