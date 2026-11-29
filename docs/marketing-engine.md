# Marketing engine: product → campaign images

Turns a product from `persona_products` into Pinterest-style campaign images, with an invented model, built from the Persona House Library.

## Where
- **Campaigns** (`campaigns.html`, admins only; a link shows in the header for admins): pick a brand and a product, see what the engine chose and why, make images, keep the good ones, switch them live.
- **Lookbook** (`lookbook.html`, public): the live images, each with the product and a Shop button (`/api/go`, so clicks are logged and the best affiliate link is used).

## How a product becomes a prompt (`lib/marketing.js`)
1. **Read**: title, type, tags and description → kind of item (dress, top, knit, jacket, coat, trousers, skirt, set, bag, shoes, jewellery…), colours (the title wins over tags), fabric, details, style words, who wears it. Gifts, homeware and kids' items are skipped.
2. **Match**: every Library look gets a score: brand words (`BRANDS` in the file, 26 brands with a one-line art direction and preferred settings), the product's own style words, palette, a look built around the same kind of piece, framing (full length for garments, close crop for small items), season, popularity. Every point comes with a reason that the page shows.
3. **Build**: location, light, props and mood from the best look; camera and pose from a look built around the same kind of piece (no back views); wind for flowing fabric; an invented face, hair and body that stay the same for every image of that product (menswear uses five invented male faces). The look's own outfit is replaced by the product.
4. **Write**: product + blocks + brand art direction → one prompt (under 1,900 characters for FLUX).

Each image saves its recipe (Library look it was anchored on + block addresses) and the exact prompt.

## Limits today
- The free model (FLUX.1 schnell on Cloudflare) reads words only. The garment is drawn from its description, so colour, print and cut can differ from the real piece. Images are square (the prompt keeps room for a 2:3 crop).
- Images come out of the same daily allowance as Studio (80 a day for the site, reset at midnight UTC). Admins aren't held to the per-creator 20.

## Switching to a model that sees the product photo
Every shot already carries the product photo (`references`). `api/_lib/imagegen.js` sends it only to providers with `refs: true`. GPT Image is wired in (it uses OpenAI's edits endpoint with the photo):
`IMAGE_PROVIDER=openai-gpt-image`, `OPENAI_API_KEY=...` in Vercel, redeploy. Other reference models (FLUX Kontext, Gemini image) can be added as providers the same way.

## Setup
Run `supabase/marketing-images.sql` once (after `accounts-and-safety.sql` and `image-generation.sql`). It adds `persona_product_shots`, the Lookbook functions, and admin-only write rules. Images go in the existing `character-images` bucket under `products/`.

## Later
- Swap word scoring in `rank()` for image vectors (the shop engine already stores product vectors).
- Brand accounts that can run their own campaigns (today admins only).
- Show campaign images inside the product closeup and the Shop feed.
