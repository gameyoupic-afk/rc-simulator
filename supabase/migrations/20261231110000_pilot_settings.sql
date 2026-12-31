-- One versioned preferences snapshot per signed-in pilot. No guest or admin API.
begin;
create table public.pilot_settings (
  user_id uuid primary key references auth.users(id) on delete cascade default auth.uid(),
  revision integer not null default 1 check (revision > 0),
  settings jsonb not null check (
    jsonb_typeof(settings) = 'object' and
    settings ? 'version' and settings->'version' = '1'::jsonb and
    jsonb_typeof(settings->'values') is not distinct from 'object' and
    octet_length(settings::text) <= 32768
  ),
  updated_at timestamptz not null default now()
);
alter table public.pilot_settings enable row level security;
revoke all on public.pilot_settings from public, anon, authenticated;
grant select, insert(user_id, settings), update(settings) on public.pilot_settings to authenticated;
create policy pilot_read on public.pilot_settings for select to authenticated
  using ((select auth.uid()) = user_id);
create policy pilot_insert on public.pilot_settings for insert to authenticated
  with check ((select auth.uid()) = user_id);
create policy pilot_update on public.pilot_settings for update to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create function public.bump_pilot_revision() returns trigger
language plpgsql security invoker set search_path = '' as $$
begin
  new.revision := old.revision + 1;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.bump_pilot_revision() from public, anon, authenticated;
create trigger pilot_revision before update on public.pilot_settings
  for each row execute function public.bump_pilot_revision();
commit;
