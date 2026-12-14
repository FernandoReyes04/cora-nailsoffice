-- ============================================================
-- CORA - Nailsoffice | Esquema de Base de Datos (Supabase)
-- Copia y pega este archivo completo en Supabase > SQL Editor > Run
-- ============================================================

-- 1. Catálogo personalizable de tipos de uñas / servicios
create table if not exists public.nail_types (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  default_duration_min integer not null default 150,
  default_price numeric(10, 2) not null default 0,
  color text not null default '#C88A8E',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Semilla inicial de servicios
insert into public.nail_types (name, default_duration_min, default_price, color)
values
  ('Acrílico', 150, 550, '#C88A8E'),
  ('Softgel', 150, 500, '#B5896B'),
  ('Gelish', 90, 320, '#8FA38B'),
  ('Manicura', 60, 250, '#C9A46B')
on conflict (name) do nothing;

-- 2. Expediente de clientas
create table if not exists public.clients (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text default '',
  instagram text default '',
  notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- 3. Citas (bloques exclusivos sin empalmes)
create table if not exists public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.clients(id) on delete cascade,
  nail_type_id uuid references public.nail_types(id) on delete set null,
  nail_type_name text not null,
  date text not null,          -- Formato YYYY-MM-DD
  start_time text not null,    -- Formato HH:mm (24h)
  duration_min integer not null default 150,
  price numeric(10, 2) not null default 0,
  deposit_paid boolean not null default false,
  deposit_amount numeric(10, 2) not null default 0,
  status text not null default 'scheduled'
    check (status in ('scheduled', 'confirmed', 'completed', 'cancelled')),
  design_notes text default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_appointments_date on public.appointments(date);
create index if not exists idx_appointments_client on public.appointments(client_id);

-- 4. Fotos de referencia anexadas a la cita y expediente
create table if not exists public.appointment_photos (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid not null references public.appointments(id) on delete cascade,
  client_id uuid not null references public.clients(id) on delete cascade,
  url text not null,
  storage_path text,
  caption text default '',
  created_at timestamptz not null default now()
);

create index if not exists idx_photos_appointment on public.appointment_photos(appointment_id);
create index if not exists idx_photos_client on public.appointment_photos(client_id);

-- 5. Bucket de Storage para imágenes de referencia
insert into storage.buckets (id, name, public)
values ('reference-photos', 'reference-photos', true)
on conflict (id) do nothing;

-- 6. Políticas RLS (modo estudio personal sin fricción; puedes restringir con Supabase Auth después)
alter table public.nail_types enable row level security;
alter table public.clients enable row level security;
alter table public.appointments enable row level security;
alter table public.appointment_photos enable row level security;

drop policy if exists "Allow all nail_types" on public.nail_types;
create policy "Allow all nail_types" on public.nail_types for all using (true) with check (true);

drop policy if exists "Allow all clients" on public.clients;
create policy "Allow all clients" on public.clients for all using (true) with check (true);

drop policy if exists "Allow all appointments" on public.appointments;
create policy "Allow all appointments" on public.appointments for all using (true) with check (true);

drop policy if exists "Allow all appointment_photos" on public.appointment_photos;
create policy "Allow all appointment_photos" on public.appointment_photos for all using (true) with check (true);

drop policy if exists "Public read reference-photos" on storage.objects;
create policy "Public read reference-photos" on storage.objects
  for select using (bucket_id = 'reference-photos');

drop policy if exists "Public upload reference-photos" on storage.objects;
create policy "Public upload reference-photos" on storage.objects
  for insert with check (bucket_id = 'reference-photos');

drop policy if exists "Public delete reference-photos" on storage.objects;
create policy "Public delete reference-photos" on storage.objects
  for delete using (bucket_id = 'reference-photos');
