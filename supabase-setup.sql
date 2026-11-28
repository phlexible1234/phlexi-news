-- PHLEXI~NEWS: run this entire script in Supabase → SQL Editor.
-- It creates the content, newsletter and contact tables and enables RLS.

create extension if not exists pgcrypto;

create table if not exists public.articles (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  category text not null default 'General',
  excerpt text not null default '',
  body text not null,
  image_url text,
  author text not null default 'Phlexi~News Desk',
  status text not null default 'draft' check (status in ('draft','published')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz
);

create table if not exists public.newsletter_subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique,
  created_at timestamptz not null default now()
);

create table if not exists public.contact_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  email text not null,
  subject text not null default '',
  message text not null,
  created_at timestamptz not null default now(),
  is_read boolean not null default false
);

alter table public.articles enable row level security;
alter table public.newsletter_subscribers enable row level security;
alter table public.contact_messages enable row level security;

-- Public visitors can read published stories only.
drop policy if exists "Anyone can read published articles" on public.articles;
create policy "Anyone can read published articles"
on public.articles for select
using (status = 'published');

-- Only authenticated dashboard users can manage articles.
drop policy if exists "Authenticated users manage articles" on public.articles;
create policy "Authenticated users manage articles"
on public.articles for all to authenticated
using (true) with check (true);

-- Visitors may subscribe and submit messages; no public read access.
drop policy if exists "Visitors can subscribe" on public.newsletter_subscribers;
create policy "Visitors can subscribe"
on public.newsletter_subscribers for insert to anon, authenticated
with check (char_length(email) between 5 and 254);

drop policy if exists "Visitors can send contact messages" on public.contact_messages;
create policy "Visitors can send contact messages"
on public.contact_messages for insert to anon, authenticated
with check (
  char_length(name) between 1 and 100 and
  char_length(email) between 5 and 254 and
  char_length(message) between 1 and 5000
);

-- Admin users can view/manage submissions after signing in.
drop policy if exists "Authenticated users read subscribers" on public.newsletter_subscribers;
create policy "Authenticated users read subscribers"
on public.newsletter_subscribers for select to authenticated
using (true);

drop policy if exists "Authenticated users manage subscribers" on public.newsletter_subscribers;
create policy "Authenticated users manage subscribers"
on public.newsletter_subscribers for all to authenticated
using (true) with check (true);

drop policy if exists "Authenticated users manage contact messages" on public.contact_messages;
create policy "Authenticated users manage contact messages"
on public.contact_messages for all to authenticated
using (true) with check (true);

-- Image storage bucket. Dashboard users upload; public can view article images.
insert into storage.buckets (id, name, public)
values ('article-images', 'article-images', true)
on conflict (id) do update set public = true;

drop policy if exists "Public can view article images" on storage.objects;
create policy "Public can view article images"
on storage.objects for select
using (bucket_id = 'article-images');

drop policy if exists "Authenticated users upload article images" on storage.objects;
create policy "Authenticated users upload article images"
on storage.objects for insert to authenticated
with check (bucket_id = 'article-images');

drop policy if exists "Authenticated users update article images" on storage.objects;
create policy "Authenticated users update article images"
on storage.objects for update to authenticated
using (bucket_id = 'article-images')
with check (bucket_id = 'article-images');

drop policy if exists "Authenticated users delete article images" on storage.objects;
create policy "Authenticated users delete article images"
on storage.objects for delete to authenticated
using (bucket_id = 'article-images');
