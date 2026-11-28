# Shop feed

`shop.html` is an image-first feed of dresses, outfits, shirts & tops and jackets: big uncropped product
photos in a few wide columns, brand and price on hover, one brand never stacked on itself. Every click goes
through `/api/go`, so it is tracked and uses the best-paying affiliate link.

## How pieces are picked
`lib/fashion-rules.js` (mirrored in `supabase/fashion-feed/1-feed.sql`):
- **Group**: dresses, outfits (sets, co-ords, jumpsuits, suits), tops (shirts, blouses, corsets, knits), jackets.
  Kids, swim, sleepwear, accessories and homeware are never shown.
- **Score**: 10 for an ordinary piece, +8 for each striking detail (lace, sequins, floral, corset, ruffles,
  jacquard, fringe, velvet, leather ... up to 4), -25 for basics (logo tee, hoodie, classic, essential ...).
  Only pieces scoring 10 or more appear; the most striking come first and brands take turns.

A trigger scores every product as it is added or refreshed, so the nightly refresh keeps the feed current.

## Adding brands
1. Add `["Name", "domain.com"]` to `CANDIDATES` in `scripts/fetch-fashion-feed.js` and push to a `claude/**`
   branch. The "Fetch fashion feed brands" GitHub Action fetches each store's public product list
   (robots.txt respected) into `data/fashion-feed.json`.
2. `node scripts/build-fashion-feed-sql.js 60` writes `supabase/fashion-feed/` (the brand list and up to 60
   of each brand's most striking pieces). Run the files in order in the Supabase SQL editor.
