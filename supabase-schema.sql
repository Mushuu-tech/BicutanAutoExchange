-- =============================================================================
-- Bicutan Auto Exchange — Supabase Persistent Storage Schema
-- Run this once in your Supabase Dashboard: SQL Editor -> New Query -> Run
-- =============================================================================

create table if not exists public.bae_store (
  key text primary key,
  data jsonb not null,
  updated_at timestamptz not null default now()
);

-- Keep all shop data private from public/anon browsers.
-- The Node.js server uses SUPABASE_SERVICE_ROLE_KEY on the backend, which
-- securely bypasses RLS while blocking any direct public access.
alter table public.bae_store enable row level security;

-- Optional: Create the public Storage bucket for Admin Gallery photo uploads
-- (Before & After transformations and Fresh Out of Our Bays photos).
insert into storage.buckets (id, name, public)
values ('bae-gallery', 'bae-gallery', true)
on conflict (id) do nothing;

-- Allow public read access to uploaded gallery photos (uploads/deletes use service_role)
do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'storage'
      and tablename = 'objects'
      and policyname = 'Public read access for bae-gallery'
  ) then
    create policy "Public read access for bae-gallery"
      on storage.objects
      for select
      to public
      using (bucket_id = 'bae-gallery');
  end if;
end $$;
