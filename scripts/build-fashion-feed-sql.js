// Builds supabase/fashion-feed.sql: the Shop feed rules (from lib/fashion-rules.js), the new brands,
// and their dresses, outfits, tops and jackets (from data/fashion-feed.json, made by the GitHub Action).
// Usage: node scripts/build-fashion-feed-sql.js [perStore=120]
"use strict";
const fs = require("fs");
const path = require("path");
const R = require("../lib/fashion-rules");

const perStore = Number(process.argv[2]) || 60;      // independent brands (data/fashion-feed.json)
const perLuxury = Number(process.argv[3]) || 40;     // luxury labels (data/luxury-feed.json)
const load = (f) => { try { return JSON.parse(fs.readFileSync(path.join(__dirname, "..", "data", f), "utf8")); } catch (e) { return { report: [], rows: [] }; } };
const feed = load("fashion-feed.json"), lux = load("luxury-feed.json");
const q = (v) => (v == null ? "null" : "'" + String(v).replace(/'/g, "''") + "'");
const arr = (a) => "array[" + (a || []).map(q).join(",") + "]::text[]";
const re = (r) => q(r.source.replace(/\\b/g, "\\y"));

// Labels shown under the Luxury filter: the new luxury fetch plus high-end labels already in the catalogue.
const LUXURY_KNOWN = ["khaite.com", "bode.com", "cultgaia.com", "fearofgod.com", "mirrorpalais.com", "ullajohnson.com", "hanifa.co",
  "ceciliebahnsen.com", "christopherjohnrogers.com", "christopheresber.com", "walesbonner.net", "kikokostadinov.com", "martine-rose.com",
  "lirikamatoshi.com", "batsheva.com", "alemais.com", "ajeworld.com", "stinegoya.com", "maisiewilen.com", "ahluwalia.world",
  "orseundiris.com", "rixo.co.uk", "aguabyaguabendita.com"];

// Best-scoring pieces per brand, available, with a photo.
function pick(src, cap) {
  const byStore = {};
  src.rows.forEach((r) => {
    r.title = String(r.title || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (!r.image || !r.available) return;
    const cat = R.category(r.title, r.product_type), sc = R.score(r.title, r.product_type, r.tags, (r.images || []).length);
    if (!cat || sc < 10) return;
    (byStore[r.store_domain] = byStore[r.store_domain] || []).push(Object.assign(r, { _s: sc }));
  });
  const rows = [];
  // One colourway per style, so each brand shows different pieces.
  const style = (t) => t.toLowerCase().split(/ - | in | – | — /)[0].replace(/[^a-z0-9]+/g, " ").trim();
  Object.values(byStore).forEach((list) => {
    const seen = new Set();
    rows.push(...list.sort((a, b) => b._s - a._s).filter((r) => !seen.has(style(r.title)) && seen.add(style(r.title))).slice(0, cap));
  });
  return { rows, byStore, brands: src.report.filter((b) => byStore[b.domain] && byStore[b.domain].length) };
}
// Beachwear label at contemporary prices: not part of the luxury set.
lux.rows = lux.rows.filter((r) => r.store_domain !== "sabinamusayev.com");
const A = pick(feed, perStore), L = pick(lux, perLuxury);
const seenIds = new Set(A.rows.map((r) => r.store_domain + ":" + r.external_id));
const rows = A.rows.concat(L.rows.filter((r) => !seenIds.has(r.store_domain + ":" + r.external_id)));
const byStore = Object.assign({}, A.byStore, L.byStore);
const brands = A.brands.concat(L.brands.filter((b) => !A.brands.some((x) => x.domain === b.domain)));
const luxuryDomains = [...new Set(LUXURY_KNOWN.concat(L.brands.map((b) => b.domain)))];
console.log("luxury pieces", L.rows.length, "luxury labels", L.brands.length);

const cols = ["store", "store_domain", "source", "external_id", "title", "product_type", "tags", "price", "sale_price", "currency",
  "link", "image", "images", "published_at", "available", "colour", "fetched_at", "last_seen_at"];
rows.forEach((r) => { r.tags = (r.tags || []).slice(0, 10); r.images = (r.images || []).slice(0, 3); });
const val = (r) => "(" + cols.map((c) => (["tags", "images", "sizes"].includes(c) ? arr(r[c])
  : c === "available" ? (r[c] ? "true" : "false") : ["price", "sale_price"].includes(c) ? (r[c] == null ? "null" : Number(r[c]))
  : q(r[c]))).join(",") + ")";

const G = {}; R.GROUPS_SRC.forEach(([k, inc, exc]) => (G[k] = [re(inc), re(exc)]));
let sql = `-- Persona Shop feed: a visual feed of dresses, outfits, tops and jackets.
-- Paste this whole file into the Supabase SQL editor and press Run. Safe to run more than once.
-- Needs persona_products and supabase/shop-engine.sql (already run).
--
-- 1. Two columns on each product: which garment group it is in, and how visually striking it is.
-- 2. ${brands.length} new brands added to the nightly refresh (their ${rows.length} most striking pieces are in the products files).
-- 3. persona_fashion_feed(): the feed the Shop page reads, mixing brands so no brand repeats back to back.

begin;

alter table public.persona_products add column if not exists feed_category text;
alter table public.persona_products add column if not exists feed_score    integer;

create or replace function public.persona_feed_words(t text) returns text
language sql immutable as $$
  select ' ' || regexp_replace(translate(lower(coalesce(t, '')), 'áàâäãåéèêëíìîïóòôöõøúùûüçñ', 'aaaaaaeeeeiiiiooooooouuuucn'), '[^a-z0-9-]+', ' ', 'g') || ' '
$$;

-- Same rules as lib/fashion-rules.js.
create or replace function public.persona_feed_category(p_title text, p_type text) returns text
language plpgsql immutable as $$
declare t text := coalesce(p_title, ''); a text := coalesce(p_title, '') || ' ' || coalesce(p_type, '');
begin
  if a ~* ${re(R.NEVER)} then return null; end if;
${["outfits", "dresses", "jackets", "tops"].map((k) => `  if t ~* ${G[k][0]} and not t ~* ${G[k][1]} then return '${k}'; end if;`).join("\n")}
${["outfits", "dresses", "jackets", "tops"].map((k) => `  if a ~* ${G[k][0]} and not a ~* ${G[k][1]} then return '${k}'; end if;`).join("\n")}
  return null;
end $$;

create or replace function public.persona_feed_score(p_title text, p_type text, p_tags text[], p_images text[]) returns integer
language sql immutable as $$
  with w as (select public.persona_feed_words(coalesce(p_title, '') || ' ' || coalesce(p_type, '') || ' ' || array_to_string(coalesce(p_tags, '{}'), ' ')) as allw,
                    public.persona_feed_words(p_title) as tw)
  select 10
    + 8 * least(4, (select count(*) from w, unnest(${arr(R.VISUAL)}) k where position(' ' || k || ' ' in w.allw) > 0))::int
    - 25 * least(1, (select count(*) from w, unnest(${arr(R.BASIC)}) k where position(' ' || k || ' ' in w.tw) > 0))::int
    + case when cardinality(coalesce(p_images, '{}')) >= 3 then 2 else 0 end
$$;

create or replace function public.persona_products_feed() returns trigger
language plpgsql set search_path = public as $$
begin
  new.feed_category := public.persona_feed_category(new.title, new.product_type);
  new.feed_score    := public.persona_feed_score(new.title, new.product_type, new.tags, new.images);
  return new;
end $$;
drop trigger if exists persona_products_feed on public.persona_products;
create trigger persona_products_feed before insert or update of title, product_type, tags, images on public.persona_products
  for each row execute function public.persona_products_feed();

-- Score the products already loaded.
update public.persona_products set
  feed_category = public.persona_feed_category(title, product_type),
  feed_score    = public.persona_feed_score(title, product_type, tags, images);

create index if not exists persona_products_feed_idx on public.persona_products (feed_category, feed_score desc) where available;

-- New brands: the nightly refresh keeps their prices and stock current from now on.
insert into public.persona_sources (name, domain) values
${brands.map((b) => `  (${q(b.name)}, ${q(b.domain)})`).join(",\n")}
on conflict (domain) do nothing;

-- Luxury and high-end labels (the Shop page's Luxury filter).
alter table public.persona_sources add column if not exists tier text;
update public.persona_sources set tier = 'luxury' where domain in (
${luxuryDomains.map(q).join(", ")});

-- The feed. p_category: 'dresses', 'outfits', 'tops', 'jackets' or null for all.
-- Each brand's most striking pieces come first, brands take turns, and the order changes a little each day.
drop function if exists public.persona_fashion_feed(text, integer, integer);
create or replace function public.persona_fashion_feed(p_category text default null, p_limit integer default 40, p_offset integer default 0,
                                                      p_tier text default null)
returns table (id bigint, store text, title text, category text, price_usd numeric, sale_price_usd numeric, on_sale boolean,
               image text, images text[], link text)
language sql stable security definer set search_path = public as $$
  with pick as (
    select p.*, row_number() over (partition by p.store_domain
             order by p.feed_score desc, md5(p.id::text || current_date::text)) as rn
    from public.persona_products p
    where p.available and p.image is not null and p.feed_category is not null and p.feed_score >= 10
      and (p_category is null or p.feed_category = p_category)
      and (p_tier is null or exists (select 1 from public.persona_sources s where s.domain = p.store_domain and s.tier = p_tier))
  )
  select id, store, title, feed_category, coalesce(price_usd, price), sale_price_usd, on_sale, image, images, link
  from pick
  order by rn, md5(store_domain || current_date::text)
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
$$;
grant execute on function public.persona_fashion_feed(text, integer, integer, text) to anon, authenticated, service_role;

commit;

-- Done. Check it worked: how many pieces each group has.
select feed_category, count(*) from public.persona_products
where available and feed_score >= 10 and feed_category is not null group by 1 order by 2 desc;
`;
sql = sql.replace("-- 2. ", "-- 2. ").replace("with ${rows.length} of their most striking pieces loaded now.", "");
const outDir = path.join(__dirname, "..", "supabase", "fashion-feed");
fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, "1-feed.sql"), sql);
// Products in parts small enough for the SQL editor (run after 1-feed.sql, in any order).
const parts = []; let cur = [], size = 0;
rows.forEach((r) => { const v = val(r); if (size + v.length > 700000 && cur.length) { parts.push(cur); cur = []; size = 0; } cur.push(v); size += v.length; });
if (cur.length) parts.push(cur);
parts.forEach((vals, i) => {
  const body = `-- Persona Shop feed, products part ${i + 1} of ${parts.length}: dresses, outfits, tops and jackets from the new brands
-- (fetched ${feed.fetched_at.slice(0, 10)} from each brand's public product list). Run 1-feed.sql first. Safe to run more than once.
insert into public.persona_products (${cols.join(", ")}) values
${vals.join(",\n")}
on conflict (store_domain, external_id) do update set
  title = excluded.title, product_type = excluded.product_type, tags = excluded.tags, price = excluded.price,
  sale_price = excluded.sale_price, currency = excluded.currency, link = excluded.link, image = excluded.image,
  images = excluded.images, available = excluded.available, colour = excluded.colour, last_seen_at = excluded.last_seen_at;

select public.persona_apply_fx();
select count(*) as products_in_feed from public.persona_products where available and feed_score >= 10 and feed_category is not null;
`;
  fs.writeFileSync(path.join(outDir, (i + 2) + "-products-part" + (i + 1) + ".sql"), body);
});
console.log("brands", brands.length, "rows", rows.length, "bytes", sql.length);
brands.forEach((b) => console.log(" ", b.name, byStore[b.domain].length, "->", Math.min(perStore, byStore[b.domain].length)));
