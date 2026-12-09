-- 002: per-table QR secret + lock the public schema away from Supabase's Data API.

-- The QR code carries (restaurant code, qr_token). Without the token, a table code alone cannot open a session.
alter table dining_tables add column qr_token text not null default replace(gen_random_uuid()::text, '-', '');
create unique index dining_tables_qr_token_uq on dining_tables (qr_token);

-- Supabase exposes the public schema through its Data API (PostgREST). All access in this system goes
-- through the NestJS backend, so every table gets RLS with NO policies = no access for anon/authenticated.
-- The backend connects as the table owner (postgres), which is not subject to these rules.
do $$
declare r record;
begin
  for r in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', r.tablename);
  end loop;
end $$;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on all tables in schema public from anon, authenticated;
    revoke all on all sequences in schema public from anon, authenticated;
    alter default privileges in schema public revoke all on tables from anon, authenticated;
    alter default privileges in schema public revoke all on sequences from anon, authenticated;
  end if;
end $$;
