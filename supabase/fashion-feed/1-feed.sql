-- Persona Shop feed: a visual feed of dresses, outfits, tops and jackets.
-- Paste this whole file into the Supabase SQL editor and press Run. Safe to run more than once.
-- Needs persona_products and supabase/shop-engine.sql (already run).
--
-- 1. Two columns on each product: which garment group it is in, and how visually striking it is.
-- 2. 88 new brands added to the nightly refresh (their 2886 most striking pieces are in the products files).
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
  if a ~* '\y(kids?|baby|babies|toddler|girls|boys|bikini|swim|swimsuit|swimwear|pajamas?|pyjamas?|sleepwear|robe|earrings?|necklace|bracelet|bag|tote|handle|clutch|purse|pouch|crossbody|wallet|shoes?|boots?|sandals?|placemats?|napkins?|tablecloth|pillow|cushion|candle|gift ?card|socks?|tights|underwear|briefs?|thong|mask|scrunchie|hair|headband)\y' then return null; end if;
  if t ~* '\y(set|co-?ord|two[- ]piece|2[- ]piece|matching|jumpsuit|playsuit|romper|catsuit|suit)\y' and not t ~* '\y(swim ?suit|bodysuit|suit bag|tea set|gift set)\y' then return 'outfits'; end if;
  if t ~* '\y(dress|dresses|gown|sundress|kaftan|caftan)\y' and not t ~* '\ydress (shirt|shoe|shoes|pant|pants|trouser)\y' then return 'dresses'; end if;
  if t ~* '\y(jacket|coat|blazer|bomber|trench|parka|gilet|cape|overcoat|peacoat|anorak|shacket|waistcoat)\y' and not t ~* '\y(coat hanger|petticoat)\y' then return 'jackets'; end if;
  if t ~* '\y(shirt|blouse|top|corset|bustier|cami|camisole|bodysuit|tunic|overshirt|bralette|cardigan|sweater|jumper|knit)\y' and not t ~* '\y(t-?shirt|sweatshirt|tee)\y' then return 'tops'; end if;
  if a ~* '\y(set|co-?ord|two[- ]piece|2[- ]piece|matching|jumpsuit|playsuit|romper|catsuit|suit)\y' and not a ~* '\y(swim ?suit|bodysuit|suit bag|tea set|gift set)\y' then return 'outfits'; end if;
  if a ~* '\y(dress|dresses|gown|sundress|kaftan|caftan)\y' and not a ~* '\ydress (shirt|shoe|shoes|pant|pants|trouser)\y' then return 'dresses'; end if;
  if a ~* '\y(jacket|coat|blazer|bomber|trench|parka|gilet|cape|overcoat|peacoat|anorak|shacket|waistcoat)\y' and not a ~* '\y(coat hanger|petticoat)\y' then return 'jackets'; end if;
  if a ~* '\y(shirt|blouse|top|corset|bustier|cami|camisole|bodysuit|tunic|overshirt|bralette|cardigan|sweater|jumper|knit)\y' and not a ~* '\y(t-?shirt|sweatshirt|tee)\y' then return 'tops'; end if;
  return null;
end $$;

create or replace function public.persona_feed_score(p_title text, p_type text, p_tags text[], p_images text[]) returns integer
language sql immutable as $$
  with w as (select public.persona_feed_words(coalesce(p_title, '') || ' ' || coalesce(p_type, '') || ' ' || array_to_string(coalesce(p_tags, '{}'), ' ')) as allw,
                    public.persona_feed_words(p_title) as tw)
  select 10
    + 8 * least(4, (select count(*) from w, unnest(array['print','printed','floral','flower','flowers','rose','roses','lace','sequin','sequins','sequined','beaded','embellished','embroidered','embroidery','ruffle','ruffles','ruffled','frill','frills','tiered','corset','bustier','sheer','mesh','tulle','organza','chiffon','satin','silk','velvet','metallic','lame','crochet','patchwork','quilted','pleated','puff','bow','bows','fringe','feather','leopard','zebra','snake','plaid','gingham','polka','jacquard','brocade','cutout','cut-out','draped','asymmetric','halter','backless','off-shoulder','rosette','applique','shearling','fur','leather','suede','balloon','bubble','butterfly','cherry','strawberry','heart','hearts','paisley','botanical','tropical','painted','tapestry','smocked','broderie','eyelet','crystal','crystals','pearl','pearls','rhinestone','mirror','ombre','iridescent','plisse','gathered','cape','bloom','abstract','lurex','glitter','sparkle','shimmer','fringed','scallop','scalloped','lattice','knotted','twist','ruched','peplum','bustle','tassel','toile','baroque','chain','studded']::text[]) k where position(' ' || k || ' ' in w.allw) > 0))::int
    - 25 * least(1, (select count(*) from w, unnest(array['basic','basics','essential','essentials','classic','plain','oxford','tee','t-shirt','tshirt','crewneck','crew','logo','hoodie','hooded','sweatshirt','sweatpant','sweatpants','jogger','polo','uniform','thermal','undershirt','base layer','tank top','rib','ribbed','boxy tee','pocket tee','long sleeve tee','kids','baby','toddler','pajama','pyjama','sleep']::text[]) k where position(' ' || k || ' ' in w.tw) > 0))::int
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
  ('Selkie', 'selkiecollection.com'),
  ('Rixo', 'rixo.co.uk'),
  ('Farm Rio', 'farmrio.com'),
  ('Damson Madder', 'damsonmadder.com'),
  ('Sister Jane', 'sisterjane.com'),
  ('Lirika Matoshi', 'lirikamatoshi.com'),
  ('Agua by Agua Bendita', 'aguabyaguabendita.com'),
  ('Andrea Iyamah', 'andreaiyamah.com'),
  ('Fe Noel', 'fenoel.com'),
  ('Jaded London', 'jadedldn.com'),
  ('Daily Paper', 'dailypaperclothing.com'),
  ('Story mfg.', 'storymfg.com'),
  ('Wales Bonner', 'walesbonner.net'),
  ('Dôen', 'shopdoen.com'),
  ('Hill House Home', 'hillhousehome.com'),
  ('Ciao Lucia', 'ciaolucia.com'),
  ('Miaou', 'miaou.com'),
  ('Lisa Says Gah', 'lisasaysgah.com'),
  ('Cecilie Bahnsen', 'ceciliebahnsen.com'),
  ('Stine Goya', 'stinegoya.com'),
  ('Alémais', 'alemais.com'),
  ('Aje', 'ajeworld.com'),
  ('Sleeper', 'the-sleeper.com'),
  ('Maisie Wilen', 'maisiewilen.com'),
  ('Christopher John Rogers', 'christopherjohnrogers.com'),
  ('Batsheva', 'batsheva.com'),
  ('Orseund Iris', 'orseundiris.com'),
  ('Ahluwalia', 'ahluwalia.world'),
  ('Kiko Kostadinov', 'kikokostadinov.com'),
  ('Martine Rose', 'martine-rose.com'),
  ('Christopher Esber', 'christopheresber.com'),
  ('St. Agni', 'st-agni.com'),
  ('Rat & Boa', 'ratandboa.com'),
  ('Oh Polly', 'ohpolly.com'),
  ('Self-Portrait', 'self-portrait.com'),
  ('Alessandra Rich', 'alessandrarich.com'),
  ('Rodarte', 'rodarte.net'),
  ('LaQuan Smith', 'laquansmith.com'),
  ('Sergio Hudson', 'sergiohudson.com'),
  ('Cinq à Sept', 'cinqasept.nyc'),
  ('Veronica Beard', 'veronicabeard.com'),
  ('Simkhai', 'simkhai.com'),
  ('A.L.C.', 'alcltd.com'),
  ('Taller Marmo', 'tallermarmo.com'),
  ('Simone Rocha', 'simonerocha.com'),
  ('Huishan Zhang', 'huishanzhang.com'),
  ('Emilia Wickstead', 'emiliawickstead.com'),
  ('Rebecca Vallance', 'rebeccavallance.com'),
  ('Bec + Bridge', 'becandbridge.com'),
  ('Johanna Ortiz', 'johannaortiz.com'),
  ('Silvia Tcherassi', 'silviatcherassi.com'),
  ('PatBO', 'patbo.com'),
  ('Retrofête', 'retrofete.com'),
  ('Area', 'area.nyc'),
  ('David Koma', 'davidkoma.com'),
  ('Nensi Dojaka', 'nensidojaka.com'),
  ('Coperni', 'coperniparis.com'),
  ('Ludovic de Saint Sernin', 'ludovicdesaintsernin.com'),
  ('Dilara Findikoglu', 'dilarafindikoglu.com'),
  ('Conner Ives', 'connerives.com'),
  ('Chopova Lowena', 'chopovalowena.com'),
  ('KNWLS', 'knwls.com'),
  ('Yuhan Wang', 'yuhanwang.co.uk'),
  ('Casablanca', 'casablancaparis.com'),
  ('Amiri', 'amiri.com'),
  ('Rhude', 'rh-ude.com'),
  ('Gallery Dept.', 'gallerydept.com'),
  ('Who Decides War', 'whodecideswar.com'),
  ('Willy Chavarria', 'willychavarria.com'),
  ('Marine Serre', 'marineserre.com'),
  ('Hellessy', 'hellessy.com'),
  ('Aknvas', 'aknvas.com'),
  ('Shona Joy', 'shonajoy.com'),
  ('Hunza G', 'hunzag.com'),
  ('The Attico', 'theattico.com'),
  ('Erdem', 'erdem.com'),
  ('Oscar de la Renta', 'oscardelarenta.com'),
  ('Altuzarra', 'altuzarra.com'),
  ('Proenza Schouler', 'proenzaschouler.com'),
  ('Gabriela Hearst', 'gabrielahearst.com'),
  ('Jason Wu', 'jasonwustudio.com'),
  ('Prabal Gurung', 'prabalgurung.com'),
  ('Tanya Taylor', 'tanyataylor.com'),
  ('Hervé Léger', 'herveleger.com'),
  ('Cult Gaia', 'cultgaia.com'),
  ('Rachel Gilbert', 'rachelgilbert.com'),
  ('Badgley Mischka', 'badgleymischka.com'),
  ('Monique Lhuillier', 'moniquelhuillier.com')
on conflict (domain) do nothing;

-- Luxury and high-end labels (the Shop page's Luxury filter).
alter table public.persona_sources add column if not exists tier text;
update public.persona_sources set tier = 'luxury' where domain in (
'khaite.com', 'bode.com', 'cultgaia.com', 'fearofgod.com', 'mirrorpalais.com', 'ullajohnson.com', 'hanifa.co', 'ceciliebahnsen.com', 'christopherjohnrogers.com', 'christopheresber.com', 'walesbonner.net', 'kikokostadinov.com', 'martine-rose.com', 'lirikamatoshi.com', 'batsheva.com', 'alemais.com', 'ajeworld.com', 'stinegoya.com', 'maisiewilen.com', 'ahluwalia.world', 'orseundiris.com', 'rixo.co.uk', 'aguabyaguabendita.com', 'self-portrait.com', 'alessandrarich.com', 'rodarte.net', 'laquansmith.com', 'sergiohudson.com', 'cinqasept.nyc', 'veronicabeard.com', 'simkhai.com', 'alcltd.com', 'tallermarmo.com', 'simonerocha.com', 'huishanzhang.com', 'emiliawickstead.com', 'rebeccavallance.com', 'becandbridge.com', 'johannaortiz.com', 'silviatcherassi.com', 'patbo.com', 'retrofete.com', 'area.nyc', 'davidkoma.com', 'nensidojaka.com', 'coperniparis.com', 'ludovicdesaintsernin.com', 'dilarafindikoglu.com', 'connerives.com', 'chopovalowena.com', 'knwls.com', 'yuhanwang.co.uk', 'casablancaparis.com', 'amiri.com', 'rh-ude.com', 'gallerydept.com', 'whodecideswar.com', 'willychavarria.com', 'marineserre.com', 'hellessy.com', 'aknvas.com', 'shonajoy.com', 'hunzag.com', 'theattico.com', 'erdem.com', 'oscardelarenta.com', 'altuzarra.com', 'proenzaschouler.com', 'gabrielahearst.com', 'jasonwustudio.com', 'prabalgurung.com', 'tanyataylor.com', 'herveleger.com', 'rachelgilbert.com', 'badgleymischka.com', 'moniquelhuillier.com');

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
