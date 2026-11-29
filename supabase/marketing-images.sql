-- Persona: campaign images for products (Campaigns page → "Make campaign images").
-- Each image is made by the marketing engine (lib/marketing.js) from one product + matching Library blocks,
-- and stays linked to that product, so the Lookbook page can show it with a Shop button.
--
-- Run once in Supabase → SQL editor, after accounts-and-safety.sql (is_admin) and image-generation.sql (daily limits).
-- Safe to run again.

create table if not exists public.persona_product_shots (
  id          bigserial primary key,
  product_id  bigint not null references public.persona_products (id) on delete cascade,
  store       text not null,                      -- copied from the product, for the brand filter
  url         text not null,                      -- public image URL (storage bucket character-images, folder products/)
  path        text,                               -- storage path, so it can be deleted
  live        boolean not null default false,     -- saved hidden; an admin switches it live after a look
  model       text,                               -- image model that made it (origin record)
  prompt      text,                               -- the exact prompt sent (origin record)
  recipe      jsonb,                              -- engine version, Library look it was anchored on, block addresses
  used_reference boolean not null default false,  -- true when the model also saw the product photo
  created_by  uuid default auth.uid() references auth.users (id) on delete set null,
  created_at  timestamptz not null default now(),
  constraint persona_product_shots_sizes check (length(url) <= 600 and coalesce(length(prompt), 0) <= 4000)
);
create index if not exists persona_product_shots_product on public.persona_product_shots (product_id);
create index if not exists persona_product_shots_live on public.persona_product_shots (live, store, created_at desc);

alter table public.persona_product_shots enable row level security;
drop policy if exists "live shots are public" on public.persona_product_shots;
create policy "live shots are public" on public.persona_product_shots for select using (live or public.is_admin());
drop policy if exists "admins add shots" on public.persona_product_shots;
create policy "admins add shots" on public.persona_product_shots for insert to authenticated with check (public.is_admin());
drop policy if exists "admins change shots" on public.persona_product_shots;
create policy "admins change shots" on public.persona_product_shots for update to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists "admins remove shots" on public.persona_product_shots;
create policy "admins remove shots" on public.persona_product_shots for delete to authenticated using (public.is_admin());

grant select on public.persona_product_shots to anon, authenticated;
grant insert, update, delete on public.persona_product_shots to authenticated;
grant usage, select on sequence public.persona_product_shots_id_seq to authenticated;

-- Lookbook: live campaign images with their product, newest first. p_store null = every brand.
create or replace function public.persona_lookbook(p_store text default null, p_limit int default 60, p_offset int default 0)
returns table (id bigint, url text, model text, created_at timestamptz, product_id bigint, store text, title text,
  price numeric, sale_price numeric, currency text, price_usd numeric, sale_price_usd numeric, product_image text)
language sql stable security definer set search_path = public as $$
  select s.id, s.url, s.model, s.created_at, p.id, p.store, p.title,
         p.price, p.sale_price, p.currency, p.price_usd, p.sale_price_usd, p.image
  from persona_product_shots s join persona_products p on p.id = s.product_id
  where s.live and (p_store is null or s.store = p_store)
  order by s.created_at desc
  limit least(greatest(coalesce(p_limit, 60), 1), 200) offset greatest(coalesce(p_offset, 0), 0);
$$;
grant execute on function public.persona_lookbook(text, int, int) to anon, authenticated;

-- Brands that have live campaign images, for the Lookbook filter.
create or replace function public.persona_lookbook_brands()
returns table (store text, shots bigint) language sql stable security definer set search_path = public as $$
  select store, count(*) from persona_product_shots where live group by store order by count(*) desc, store;
$$;
grant execute on function public.persona_lookbook_brands() to anon, authenticated;
