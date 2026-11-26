-- =====================================================================
-- Producción JAMACHI · base propia en Supabase
-- Correr una sola vez en: Supabase → SQL Editor → New query → Run
-- Roles: dueño (José) · gerente (Yulisa) · equipo (el resto)
--  - Solo los miembros leen y escriben.
--  - Sueldos, vales, liquidaciones, pagos/préstamos y presupuestos (costos):
--    solo dueño y gerente.
--  - Borrar: solo dueño y gerente.
--  - Autorizar usuarios (tabla miembros): solo el dueño.
-- =====================================================================

-- 1) Miembros autorizados
create table if not exists public.miembros (
  user_id  uuid primary key references auth.users(id) on delete cascade,
  nombre   text not null,              -- igual al nombre de la persona en Ajustes → Equipo
  rol      text not null check (rol in ('dueño','gerente','equipo')),
  email    text,
  creado   timestamptz not null default now()
);

-- 2) Documentos de la app (misma estructura de colecciones que el artifact)
create table if not exists public.docs (
  col         text not null,
  id          text not null,
  data        jsonb not null default '{}'::jsonb,
  updated_at  timestamptz not null default now(),
  updated_by  uuid default auth.uid(),
  primary key (col, id)
);
create index if not exists docs_updated_at_idx on public.docs (updated_at);
alter table public.docs replica identity full;

-- 3) Funciones de apoyo
create or replace function public.mi_rol() returns text
language sql stable security definer set search_path = public as $$
  select rol from public.miembros where user_id = auth.uid()
$$;

create or replace function public.col_privada(c text) returns boolean
language sql immutable as $$
  select c in ('rrhh_col','rrhh_liq','rrhh_vales','pagos','presupuestos')
$$;

create or replace function public.docs_sello() returns trigger
language plpgsql as $$
begin
  new.updated_at := clock_timestamp();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists docs_sello on public.docs;
create trigger docs_sello before insert or update on public.docs
  for each row execute function public.docs_sello();

-- "update" de la app: mezcla los campos que cambian sin pisar los demás
create or replace function public.docs_merge(p_col text, p_id text, p_patch jsonb) returns timestamptz
language plpgsql security invoker set search_path = public as $$
declare t timestamptz;
begin
  insert into public.docs as d (col, id, data) values (p_col, p_id, coalesce(p_patch, '{}'::jsonb))
  on conflict (col, id) do update set data = d.data || excluded.data
  returning d.updated_at into t;
  return t;
end $$;

-- 4) Reglas de acceso (RLS)
alter table public.docs enable row level security;
alter table public.miembros enable row level security;

drop policy if exists docs_leer on public.docs;
drop policy if exists docs_crear on public.docs;
drop policy if exists docs_cambiar on public.docs;
drop policy if exists docs_borrar on public.docs;
create policy docs_leer on public.docs for select to authenticated
  using (public.mi_rol() in ('dueño','gerente') or (public.mi_rol() = 'equipo' and not public.col_privada(col)));
create policy docs_crear on public.docs for insert to authenticated
  with check (public.mi_rol() in ('dueño','gerente') or (public.mi_rol() = 'equipo' and not public.col_privada(col)));
create policy docs_cambiar on public.docs for update to authenticated
  using (public.mi_rol() in ('dueño','gerente') or (public.mi_rol() = 'equipo' and not public.col_privada(col)))
  with check (public.mi_rol() in ('dueño','gerente') or (public.mi_rol() = 'equipo' and not public.col_privada(col)));
create policy docs_borrar on public.docs for delete to authenticated
  using (public.mi_rol() in ('dueño','gerente'));

drop policy if exists miembros_leer on public.miembros;
drop policy if exists miembros_dueno on public.miembros;
create policy miembros_leer on public.miembros for select to authenticated
  using (user_id = auth.uid() or public.mi_rol() in ('dueño','gerente'));
create policy miembros_dueno on public.miembros for all to authenticated
  using (public.mi_rol() = 'dueño') with check (public.mi_rol() = 'dueño');

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.docs to authenticated;
grant select, insert, update, delete on public.miembros to authenticated;
grant execute on function public.docs_merge(text, text, jsonb) to authenticated;
grant execute on function public.mi_rol() to authenticated;
revoke all on public.docs from anon;
revoke all on public.miembros from anon;

-- 5) Tiempo real
do $$ begin
  alter publication supabase_realtime add table public.docs;
exception when duplicate_object then null; end $$;

-- 6) Archivos de tizada (se abren en /_blob/<id> a través de Netlify)
insert into storage.buckets (id, name, public, file_size_limit)
values ('archivos', 'archivos', true, 26214400)
on conflict (id) do nothing;

drop policy if exists archivos_subir on storage.objects;
drop policy if exists archivos_borrar on storage.objects;
create policy archivos_subir on storage.objects for insert to authenticated
  with check (bucket_id = 'archivos' and public.mi_rol() is not null);
create policy archivos_borrar on storage.objects for delete to authenticated
  using (bucket_id = 'archivos' and public.mi_rol() in ('dueño','gerente'));

-- =====================================================================
-- Autorizar a una persona (después de que exista en Authentication → Users):
--   insert into public.miembros (user_id, nombre, rol, email)
--   select id, 'José Luis Jamachi', 'dueño', email from auth.users where email = 'MAIL@DEJOSE';
-- El nombre tiene que ser IGUAL al de Ajustes → Equipo y permisos.
-- =====================================================================
