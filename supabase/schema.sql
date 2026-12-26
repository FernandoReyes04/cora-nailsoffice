-- ============================================================
-- CORA - Nailsoffice | Esquema Completo de Producción (Supabase)
-- Seguridad: Registro exclusivo por código de invitación (1 uso),
-- verificación de correo, agenda compartida por equipo autorizado,
-- RLS estricto, Storage privado y Realtime.
-- ============================================================

-- 1. Esquema privado (no expuesto a la API) para funciones SECURITY DEFINER
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;
grant usage on schema private to authenticated;

-- 2. Perfiles de usuarios (personal del estudio)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null default '',
  full_name text not null default '',
  studio_name text not null default 'CORA — Nailsoffice',
  phone text not null default '',
  role text not null default 'staff' check (role in ('admin', 'staff')),
  is_active boolean not null default true,
  onboarding_completed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Códigos de invitación de 1 solo uso
create table if not exists public.studio_invites (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  role text not null default 'staff' check (role in ('admin', 'staff')),
  note text not null default '',
  created_by uuid references auth.users(id) on delete set null,
  used_by uuid references auth.users(id) on delete set null,
  used_email text,
  used_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);

-- 4. Catálogo personalizable de tipos de uñas / servicios
create table if not exists public.nail_types (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  default_duration_min integer not null default 150,
  default_price numeric(10, 2) not null default 0,
  color text not null default '#C88A8E',
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  unique (user_id, name)
);

-- 5. Expedientes de clientas
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null,
  phone text not null default '',
  instagram text not null default '',
  notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 6. Citas (bloques exclusivos sin empalmes + anticipo)
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  nail_type_id uuid references public.nail_types(id) on delete set null,
  nail_type_name text not null,
  date text not null,          -- YYYY-MM-DD
  start_time text not null,    -- HH:mm (24h)
  duration_min integer not null default 150,
  price numeric(10, 2) not null default 0,
  deposit_paid boolean not null default false,
  deposit_amount numeric(10, 2) not null default 0,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'confirmed', 'completed', 'cancelled')),
  design_notes text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 7. Fotos de referencia (Storage privado + URLs firmadas)
create table if not exists public.appointment_photos (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  url text not null,
  storage_path text,
  caption text not null default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_nail_types_user on public.nail_types(user_id);
create index if not exists idx_clients_user on public.clients(user_id);
create index if not exists idx_appointments_user_date on public.appointments(user_id, date);
create index if not exists idx_appointments_client on public.appointments(client_id);
create index if not exists idx_photos_appointment on public.appointment_photos(appointment_id);
create index if not exists idx_photos_client on public.appointment_photos(client_id);

-- 8. Permisos: revocar TODO acceso anónimo
revoke all on public.profiles from anon;
revoke all on public.studio_invites from anon;
revoke all on public.nail_types from anon;
revoke all on public.clients from anon;
revoke all on public.appointments from anon;
revoke all on public.appointment_photos from anon;

grant select, insert, update, delete on public.profiles to authenticated;
grant select, insert, delete on public.studio_invites to authenticated;
grant select, insert, update, delete on public.nail_types to authenticated;
grant select, insert, update, delete on public.clients to authenticated;
grant select, insert, update, delete on public.appointments to authenticated;
grant select, insert, update, delete on public.appointment_photos to authenticated;

-- 9. Funciones auxiliares de seguridad en esquema private
create or replace function private.is_active_studio_member()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and is_active = true
  );
$$;

create or replace function private.is_studio_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin' and is_active = true
  );
$$;

revoke all on function private.is_active_studio_member() from public, anon;
grant execute on function private.is_active_studio_member() to authenticated;
revoke all on function private.is_studio_admin() from public, anon;
grant execute on function private.is_studio_admin() to authenticated;

create or replace function private.current_user_role()
returns text
language sql
stable
security definer
set search_path = public
as $$
  select role from public.profiles where id = (select auth.uid());
$$;

create or replace function private.current_user_is_active()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select is_active from public.profiles where id = (select auth.uid());
$$;

revoke all on function private.current_user_role() from public, anon;
grant execute on function private.current_user_role() to authenticated;
revoke all on function private.current_user_is_active() from public, anon;
grant execute on function private.current_user_is_active() to authenticated;

-- 10. Triggers de servidor en auth.users: bloquean registros sin código válido
create or replace function private.validate_studio_invite_before_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_invite_id uuid;
begin
  v_code := upper(trim(coalesce(new.raw_user_meta_data->>'invite_code', '')));
  if v_code = '' then
    raise exception 'Se requiere un código de invitación válido del estudio CORA — Nailsoffice.'
      using errcode = 'check_violation';
  end if;

  select id into v_invite_id
  from public.studio_invites
  where upper(code) = v_code
    and used_at is null
    and (expires_at is null or expires_at > now())
  for update;

  if v_invite_id is null then
    raise exception 'Código de invitación inválido, expirado o ya utilizado.'
      using errcode = 'check_violation';
  end if;

  return new;
end;
$$;

create or replace function private.consume_studio_invite_after_signup()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_code text;
  v_role text := 'staff';
  v_full_name text;
begin
  v_code := upper(trim(coalesce(new.raw_user_meta_data->>'invite_code', '')));
  v_full_name := trim(coalesce(new.raw_user_meta_data->>'full_name', ''));

  update public.studio_invites
  set used_by = new.id,
      used_email = coalesce(new.email, ''),
      used_at = now()
  where upper(code) = v_code
    and used_at is null
  returning role into v_role;

  insert into public.profiles (id, email, full_name, studio_name, role, is_active, onboarding_completed)
  values (
    new.id,
    coalesce(new.email, ''),
    v_full_name,
    'CORA — Nailsoffice',
    coalesce(v_role, 'staff'),
    true,
    false
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists trg_validate_studio_invite on auth.users;
create trigger trg_validate_studio_invite
  before insert on auth.users
  for each row execute function private.validate_studio_invite_before_signup();

drop trigger if exists trg_consume_studio_invite on auth.users;
create trigger trg_consume_studio_invite
  after insert on auth.users
  for each row execute function private.consume_studio_invite_after_signup();

-- 11. RLS en todas las tablas y Storage privado
alter table public.profiles enable row level security;
alter table public.studio_invites enable row level security;
alter table public.nail_types enable row level security;
alter table public.clients enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_photos enable row level security;

create policy "invites_admin_select" on public.studio_invites
  for select to authenticated using (private.is_studio_admin());
create policy "invites_admin_insert" on public.studio_invites
  for insert to authenticated with check (private.is_studio_admin());
create policy "invites_admin_delete" on public.studio_invites
  for delete to authenticated using (private.is_studio_admin());

create policy "profiles_select_self_or_admin" on public.profiles
  for select to authenticated
  using ((select auth.uid()) = id or private.is_studio_admin());
create policy "profiles_update_self_or_admin" on public.profiles
  for update to authenticated
  using ((select auth.uid()) = id or private.is_studio_admin())
  with check (
    private.is_studio_admin()
    or (
      (select auth.uid()) = id
      and role = private.current_user_role()
      and is_active = private.current_user_is_active()
    )
  );

create policy "nail_types_studio_all" on public.nail_types
  for all to authenticated
  using (private.is_active_studio_member())
  with check (private.is_active_studio_member());

create policy "clients_studio_all" on public.clients
  for all to authenticated
  using (private.is_active_studio_member())
  with check (private.is_active_studio_member());

create policy "appointments_studio_all" on public.appointments
  for all to authenticated
  using (private.is_active_studio_member())
  with check (private.is_active_studio_member());

create policy "photos_studio_all" on public.appointment_photos
  for all to authenticated
  using (private.is_active_studio_member())
  with check (private.is_active_studio_member());

-- Bucket privado de fotos de referencia
insert into storage.buckets (id, name, public)
values ('reference-photos', 'reference-photos', false)
on conflict (id) do update set public = false;

create policy "storage_studio_select_photos" on storage.objects
  for select to authenticated
  using (bucket_id = 'reference-photos' and private.is_active_studio_member());
create policy "storage_studio_insert_photos" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'reference-photos' and private.is_active_studio_member());
create policy "storage_studio_update_photos" on storage.objects
  for update to authenticated
  using (bucket_id = 'reference-photos' and private.is_active_studio_member())
  with check (bucket_id = 'reference-photos' and private.is_active_studio_member());
create policy "storage_studio_delete_photos" on storage.objects
  for delete to authenticated
  using (bucket_id = 'reference-photos' and private.is_active_studio_member());

-- 12. Realtime (REPLICA IDENTITY FULL)
alter table public.nail_types replica identity full;
alter table public.clients replica identity full;
alter table public.appointments replica identity full;
alter table public.appointment_photos replica identity full;
