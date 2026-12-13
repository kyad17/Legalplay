-- LegalPlay: perfil básico e historial personal de partidas.
-- Ejecutar una vez en Supabase Dashboard > SQL Editor.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null default '',
  created_at timestamptz not null default now()
);

create table if not exists public.matches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  client_id text not null,
  mode text not null check (mode in ('inicial','analisis','relampago')),
  players jsonb not null default '[]'::jsonb,
  winner_name text not null default 'Sin ganador',
  started_at timestamptz not null,
  completed_at timestamptz not null,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, client_id)
);

alter table public.profiles enable row level security;
alter table public.matches enable row level security;

drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile" on public.profiles for select to authenticated using ((select auth.uid()) = id);
drop policy if exists "Users can create own profile" on public.profiles;
create policy "Users can create own profile" on public.profiles for insert to authenticated with check ((select auth.uid()) = id);
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile" on public.profiles for update to authenticated using ((select auth.uid()) = id) with check ((select auth.uid()) = id);

drop policy if exists "Users can read own matches" on public.matches;
create policy "Users can read own matches" on public.matches for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Users can create own matches" on public.matches;
create policy "Users can create own matches" on public.matches for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Users can update own matches" on public.matches;
create policy "Users can update own matches" on public.matches for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Users can delete own matches" on public.matches;
create policy "Users can delete own matches" on public.matches for delete to authenticated using ((select auth.uid()) = user_id);

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'display_name', ''))
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

grant select, insert, update, delete on public.matches to authenticated;
grant select, insert, update on public.profiles to authenticated;
