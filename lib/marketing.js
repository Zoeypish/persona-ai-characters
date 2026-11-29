// Persona marketing engine: turns one product into Pinterest-quality campaign shots.
//   1. read()    reads the product: what it is (dress, jacket, bag...), colours, fabric, details, who wears it.
//   2. rank()    scores every Persona House Library look against the product and the brand's look and feel.
//   3. pick()    chooses one block per type (face, hair, body, camera, pose, location, light, scene, motion, mood)
//                from the best looks, with a reason for each choice. The look's own outfit is replaced by the product.
//   4. compile() writes the image prompt: product details + chosen blocks + the brand's art direction.
//   plan(product, library, { n }) does all four and returns n different shots (a different set-up for each).
//
// Matching is word and tag scoring for now (fast, free, explainable). Image vectors can replace rank() later
// without changing the rest. Faces are always invented: they come from the Library's invented faces.
// The free image model (FLUX schnell) can't look at the product photo, so the garment is described in words.
// Each shot also carries the product photo in `references`, for a paid model that accepts a reference image.
// Plain JS for the browser (window.Marketing) and Node (tests, scripts).
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Marketing = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ---------- words ----------
  function norm(s) {
    return String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
      .replace(/<[^>]+>/g, " ").replace(/&[a-z]+;/g, " ").replace(/[^a-z0-9'&-]+/g, " ").replace(/\s+/g, " ").trim();
  }
  function padded(s) { return " " + norm(s).replace(/-/g, " ") + " "; }
  function hasWord(text, w) { return text.indexOf(" " + w + " ") > -1; }
  function uniq(a) { return a.filter(function (x, i) { return x && a.indexOf(x) === i; }); }
  function hash(s) { var h = 2166136261; s = String(s); for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }
  function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
  function trimTo(s, n) { s = String(s || "").replace(/\s+/g, " ").trim(); return s.length > n ? s.slice(0, n - 1).replace(/[\s,;]+\S*$/, "") + "…" : s; }

  // ---------- what the item is ----------
  // [id, words in the title/type, how to frame it, the noun used in the prompt]
  // framing: full = whole outfit visible, half = waist up is fine, detail = close crop on the item.
  var CATEGORIES = [
    ["set", /\b(co ?ord|two piece|2 piece|matching set|set|suit)\b/, "full", "matching set"],
    ["jumpsuit", /\b(jumpsuit|playsuit|romper|catsuit|overalls?|boilersuit)\b/, "full", "jumpsuit"],
    ["dress", /\b(dress|dresses|gown|sundress|kaftan|caftan|robe)\b/, "full", "dress"],
    ["coat", /\b(coat|trench|parka|overcoat|peacoat|puffer|cape|manteau)\b/, "full", "coat"],
    ["jacket", /\b(jacket|blazer|bomber|gilet|vest|waistcoat|shacket|anorak|veste)\b/, "full", "jacket"],
    ["knit", /\b(sweater|jumper|cardigan|pullover|pull|gilet maille|turtleneck|knit|knitwear|crewneck sweater|quarter zip|half zip|fleece)\b/, "half", "knit"],
    ["swim", /\b(bikini|swimsuit|swim|swimwear|one piece)\b/, "full", "swimwear"],
    ["skirt", /\b(skirt|skort|jupe)\b/, "full", "skirt"],
    ["shorts", /\b(shorts|short|sweatshorts?|boardshorts?)\b/, "full", "shorts"],
    ["pants", /\b(pants?|trousers?|jeans?|denim|chinos?|joggers?|sweatpants?|leggings?|cargos?|flares?|pantalon|jean)\b/, "full", "trousers"],
    ["top", /\b(shirt|blouse|top|tops|cami|camisole|tank|bodysuit|corset|bustier|tee|t shirt|tshirt|polo|hoodie|sweatshirt|tunic|bralette|overshirt|henley|chemise|haut|crewneck|longsleeve|jerseys?|zip up|zip hoodie)\b/, "half", "top"],
    ["bag", /\b(bag|bags|tote|clutch|purse|handbag|handbags|crossbody|backpack|pouch|wallet|sac)\b/, "detail", "bag"],
    ["shoes", /\b(shoes?|boots?|sandals?|heels?|loafers?|sneakers?|mules?|flats?|pumps?|slides?|clogs?|trainers?|bottines|escarpins|ballerines|sandales|mocassins)\b/, "detail", "shoes"],
    ["jewelry", /\b(rings?|necklaces?|earrings?|bracelets?|jewelry|jewellery|pendant|anklet|cuff|hoops?|chain)\b/, "detail", "jewellery"],
    ["hat", /\b(hats?|caps?|beanie|beret|bucket hat|balaclava|headband|snapback|9fifty|59fifty|trucker)\b/, "detail", "hat"],
    ["accessory", /\b(scarf|scarves|belt|sunglasses|sunnies|eyewear|gloves|tie|bandana|earmuffs|socks?)\b/, "detail", "accessory"],
  ];
  // Things that aren't worn: the engine says so and skips them.
  var NOT_WORN = /\b(wrapping paper|candle|mug|cup|poster|book|magazine|sticker|keychain|key chain|towel|blanket|pillow|cushion|placemat|napkin|tablecloth|vase|plate|bowl|ornament|gift card|umbrella|skateboard|deck|lighter|ashtray|incense|frame|puzzle|toy|bottle|tumbler|notebook|pen|duvet|sham|bedding|sheets?|hanger|keychains?|clock|mouse pad|lunch box|canteen|turntable|golf|badge|paperweight|espresso|sign|test)\b|\bdog (bowl|collar|leash|bed|jacket|sweater|toy)\b|\b(kids?|toddler|baby|babies|infant|girls|boys|tween|teen)\b/;
  var NOT_WORN_TYPE = /\b(pet|dog|lifestyle|grocery|decor|home|homeware|gift card)\b/;

  var COLOURS = ["black", "white", "off white", "ivory", "cream", "ecru", "beige", "sand", "oat", "camel", "tan", "taupe", "brown", "chocolate",
    "mocha", "khaki", "olive", "green", "sage", "emerald", "mint", "forest green", "navy", "blue", "cobalt", "sky blue", "light blue", "teal",
    "turquoise", "red", "cherry", "burgundy", "oxblood", "wine", "pink", "blush", "rose", "fuchsia", "hot pink", "coral", "peach", "orange",
    "rust", "terracotta", "yellow", "butter", "lemon", "mustard", "gold", "silver", "grey", "gray", "charcoal", "lilac", "lavender", "purple",
    "plum", "violet", "multicolour", "multicolor", "leopard", "indigo"];
  var NEUTRALS = ["black", "white", "off white", "ivory", "cream", "ecru", "beige", "sand", "oat", "camel", "tan", "taupe", "brown", "grey", "gray", "charcoal", "navy", "khaki"];
  var MATERIALS = ["silk", "satin", "linen", "cotton", "poplin", "denim", "leather", "suede", "wool", "cashmere", "mohair", "alpaca", "knit", "crochet",
    "lace", "chiffon", "tulle", "organza", "velvet", "sequin", "sequins", "jersey", "corduroy", "tweed", "mesh", "shearling", "nylon", "fleece",
    "seersucker", "eyelet", "jacquard", "taffeta", "crepe", "georgette", "boucle", "terry", "canvas", "raffia", "faux fur", "pvc", "vinyl", "ripstop"];
  var DETAILS = ["puff sleeve", "puff sleeves", "ruffle", "ruffles", "ruffled", "tiered", "smocked", "corset", "halter", "backless", "open back",
    "slit", "bow", "bows", "floral", "print", "printed", "stripe", "striped", "gingham", "polka dot", "plaid", "check", "embroidered", "cutout",
    "pleated", "wrap", "maxi", "midi", "mini", "cropped", "oversized", "high waisted", "high rise", "wide leg", "straight leg", "a line",
    "bias cut", "draped", "ruched", "square neck", "v neck", "strapless", "off shoulder", "one shoulder", "long sleeve", "sleeveless",
    "belted", "fringe", "sheer", "quilted", "patchwork", "graphic", "logo", "lace up", "button down", "double breasted", "flared",
    "balloon sleeve", "bubble hem", "drop waist", "peplum", "scalloped", "applique", "beaded", "embellished", "metallic", "pinstripe",
    "houndstooth", "paisley", "leopard print", "zebra", "cable knit", "ribbed", "boxy", "relaxed", "slim fit", "column", "slip"];

  // Style words the product suggests, from its own words.
  var STYLE_HINTS = {
    romantic: ["floral", "lace", "ruffle", "ruffles", "ruffled", "bow", "bows", "puff", "rose", "roses", "tulle", "smocked", "corset", "heart", "pearl", "eyelet", "organza"],
    evening: ["sequin", "sequins", "satin", "gown", "slip", "velvet", "metallic", "beaded", "embellished", "crystal", "silk", "corset", "strapless"],
    summer: ["linen", "swim", "bikini", "sundress", "crochet", "raffia", "poplin", "seersucker", "mini", "sandal", "sandals", "shorts", "tank", "resort", "beach", "eyelet", "gingham"],
    winter: ["wool", "cashmere", "coat", "knit", "shearling", "puffer", "fleece", "mohair", "alpaca", "turtleneck", "boucle", "parka", "faux fur", "cardigan"],
    street: ["hoodie", "tee", "graphic", "sweatshirt", "cargo", "cargos", "logo", "sneaker", "sneakers", "track", "jersey", "skate", "nylon", "cap"],
    "70s": ["flare", "flared", "suede", "fringe", "paisley", "corduroy", "crochet", "wide leg", "platform"],
    denim: ["denim", "jean", "jeans"],
    tailored: ["blazer", "trouser", "trousers", "suit", "pleated", "pinstripe", "double breasted", "waistcoat", "tailored"],
    sporty: ["track", "athletic", "sport", "jersey", "nylon", "windbreaker", "zip", "sneakers"],
    boho: ["crochet", "embroidered", "tiered", "peasant", "fringe", "kaftan", "paisley", "tassel"],
    preppy: ["rugby", "cable", "oxford", "polo", "varsity", "cardigan", "argyle", "pleated skirt"],
    minimal: ["column", "relaxed", "boxy", "clean", "essential"],
    edgy: ["leather", "pvc", "vinyl", "studded", "chain", "biker", "moto"],
    playful: ["print", "printed", "polka dot", "cherry", "strawberry", "colour", "color", "graphic"],
  };

  // ---------- brands: look and feel ----------
  // words: style tags that match Library looks. note: one line of art direction added to every prompt.
  // man: true when most of the brand's catalogue is menswear (a product's own tags win).
  var BRANDS = {
    "aime leon dore": { places: ["new york","brownstone","diner","street","stoop","car"], words: ["preppy", "classic", "street", "menswear", "tailored", "autumn", "casual"], man: true,
      note: "Heritage New York prep: warm film tones, old-money Queens corners, relaxed confidence" },
    "kith": { places: ["new york","street","city","crosswalk","storefront"], words: ["street", "sporty", "casual", "minimal", "classic"], man: true,
      note: "Clean New York streetwear: crisp daylight, sharp styling, city backdrop" },
    "fear of god": { places: ["desert","concrete","studio","minimal","sun"], words: ["minimal", "quiet luxury", "tonal", "casual", "monochrome"], man: true,
      note: "Los Angeles minimal luxury: tonal earth colours, soft sun, wide calm spaces" },
    "cult gaia": { places: ["beach","sea","pool","terrace","villa","stone"], words: ["summer", "statement", "evening", "coastal", "editorial"],
      note: "Sculptural resort glamour: sun-bleached architecture, sea light, bold silhouettes" },
    "staud": { places: ["pool","palm","sun","mid-century","terrace"], words: ["70s", "retro", "colorful", "playful", "summer", "statement"],
      note: "Retro-modern California: saturated colour, playful sets, sunny mid-century spaces" },
    "rouje": { places: ["paris","cafe","cobbled","balcony","bistro","street"], words: ["parisian", "romantic", "summer", "classic", "date night"],
      note: "French-girl romance: Paris streets and cafés, effortless hair, golden light" },
    "mirror palais": { places: ["hotel","bedroom","night","candle","velvet","interior"], words: ["romantic", "evening", "date night", "statement", "dark romantic", "party"],
      note: "Sensual romantic evening: low warm light, intimate interiors, soft glamour" },
    "paloma wool": { places: ["gallery","studio","white wall","art","museum"], words: ["minimal", "editorial", "playful", "avant garde", "scandi"],
      note: "Art-school Barcelona: gallery-like spaces, natural light, playful offbeat poses" },
    "bode": { places: ["porch","wood","vintage","field","barn","library"], words: ["preppy", "americana", "classic", "autumn", "menswear", "retro"],
      note: "Handmade Americana: vintage textiles, warm interiors, nostalgic film colour" },
    "ulla johnson": { places: ["field","meadow","garden","desert","beach"], words: ["boho", "romantic", "70s", "summer", "colorful"],
      note: "Artisanal bohemian: natural landscapes, flowing fabric, warm afternoon sun" },
    "loveshackfancy": { places: ["garden","flower","floral","roses","meadow","terrace"], words: ["romantic", "pastel", "feminine", "summer", "prairie", "playful"],
      note: "Dreamy romantic florals: garden settings, pastel pinks, soft hazy light" },
    "mother denim": { places: ["car","road","desert","diner","motel","field"], words: ["denim", "70s", "casual", "americana", "retro", "western"],
      note: "Laid-back Californian denim: road-trip sun, vintage cars, sun-faded colour" },
    "faithfull the brand": { places: ["sea","village","beach","terrace","boat","whitewash"], words: ["summer", "coastal", "boho", "romantic", "casual"],
      note: "Slow summer holiday: Mediterranean villages, sea air, linen in the breeze" },
    "represent": { places: ["concrete","parking","night","underpass","city"], words: ["street", "sporty", "edgy", "all-black", "minimal"], man: true,
      note: "Luxury streetwear: moody concrete, strong contrast, confident stance" },
    "khaite": { places: ["gallery","apartment","marble","hotel","loft","staircase"], words: ["quiet luxury", "minimal", "tailored", "tonal", "classic", "evening"],
      note: "Polished New York quiet luxury: restrained palette, refined interiors, still poses" },
    "collina strada": { places: ["garden","field","flower","greenhouse","park"], words: ["colorful", "maximal", "playful", "festival", "statement"],
      note: "Eclectic and joyful: bold clashing colour, nature, playful energy" },
    "brain dead": { places: ["street","subway","alley","night","skate"], words: ["street", "graphic", "edgy", "90s", "casual"], man: true,
      note: "Subculture streetwear: gritty city corners, flash photography, offbeat attitude" },
    "stussy": { places: ["street","beach","skate","sidewalk","palm"], words: ["street", "90s", "casual", "sporty", "graphic"], man: true,
      note: "Surf-skate street classic: sunny California streets, candid snapshot feel" },
    "house of sunny": { places: ["retro","diner","pool","flash","interior"], words: ["90s", "y2k", "playful", "colorful", "statement"],
      note: "London 90s-meets-Y2K: bright colour, retro interiors, playful flash" },
    "hanifa": { places: ["studio","marble","hotel","staircase","gallery"], words: ["evening", "statement", "tailored", "glam", "quiet luxury"],
      note: "Modern glamour: rich solid colour, sculpted fit, clean studio-like settings" },
    "selkie": { places: ["garden","flower","castle","meadow","pastel"], words: ["romantic", "pastel", "feminine", "playful", "statement"],
      note: "Whimsical romantic: puff sleeves and tulle, fairytale gardens, soft pastel light" },
    "rixo": { places: ["townhouse","countryside","garden","street","london"], words: ["70s", "romantic", "retro", "colorful", "summer"],
      note: "Vintage-inspired prints: London townhouses and countryside, warm nostalgic colour" },
    "farm rio": { places: ["beach","palm","tropical","jungle","pool"], words: ["colorful", "summer", "maximal", "coastal", "playful"],
      note: "Tropical Brazilian colour: lush greenery, beach light, joyful movement" },
    "lirika matoshi": { places: ["garden","dusk","castle","flower","night"], words: ["romantic", "evening", "statement", "pastel", "feminine"],
      note: "Fairytale evening: tulle and sparkle, dreamy dusk light, magical settings" },
    "sister jane": { places: ["townhouse","library","vintage","interior","garden"], words: ["romantic", "retro", "playful", "feminine"],
      note: "Vintage-romantic London: eclectic interiors, bows and lace, soft film light" },
    "cecilie bahnsen": { places: ["white","field","meadow","studio","garden"], words: ["romantic", "minimal", "scandi", "editorial", "statement"],
      note: "Sculptural Scandinavian romance: airy white spaces, nature, soft diffused light" },
  };
  function brandKey(s) { return norm(s).replace(/['&]/g, "").replace(/\s+/g, " ").trim(); }
  function brand(name) { return BRANDS[brandKey(name)] || null; }

  // Invented male faces: the Library is mostly womenswear, so menswear products use these.
  var MEN = [
    { name: "m-01", face: { age_range: "late 20s", face: "lean oval face, defined jaw, light stubble", eyes: "dark brown, deep-set", skin: "warm olive skin", signature_detail: "a small scar through the right eyebrow" },
      hair: "short dark brown hair, textured crop", body: "tall, lean build" },
    { name: "m-02", face: { age_range: "early 30s", face: "square face, broad cheekbones, clean-shaven", eyes: "hazel", skin: "deep brown skin, even tone", signature_detail: "a faint dimple on the left cheek" },
      hair: "close-cropped black hair with a sharp line-up", body: "athletic build, broad shoulders" },
    { name: "m-03", face: { age_range: "mid 20s", face: "narrow face, high cheekbones, soft jaw", eyes: "pale grey-blue", skin: "fair skin with light freckles", signature_detail: "freckles across the nose" },
      hair: "wavy light brown hair, ear length, tucked back", body: "slim, tall" },
    { name: "m-04", face: { age_range: "early 30s", face: "round face, full beard kept short", eyes: "dark brown, almond-shaped", skin: "light tan skin", signature_detail: "a thin silver hoop in the left ear" },
      hair: "black hair, short sides, longer on top", body: "medium build, relaxed posture" },
    { name: "m-05", face: { age_range: "late 20s", face: "angular face, strong nose, light moustache", eyes: "green-brown", skin: "medium brown skin", signature_detail: "a beauty mark under the left eye" },
      hair: "dark curly hair, medium length", body: "slim, long limbs" },
  ];

  // Close crops for small items, so the item fills the frame.
  var DETAIL_SHOT = {
    bag: { camera: "waist-to-knee crop, 50mm, eye level, bag in sharp focus, shallow depth of field", pose: "walking, bag carried on the shoulder, hand resting on the strap" },
    shoes: { camera: "low angle from the knees down, 50mm, shoes sharp and centred", pose: "mid-step on the pavement, one foot forward" },
    jewelry: { camera: "close-up of neck, hands and face edge, 85mm macro, jewellery in crisp focus", pose: "hand lightly touching the collarbone, chin turned slightly away" },
    hat: { camera: "head and shoulders portrait, 85mm, eye level", pose: "glancing past the camera, one hand at the brim" },
    accessory: { camera: "chest-up crop, 85mm, the accessory in sharp focus", pose: "relaxed, looking slightly off camera" },
  };
  // What to pair with each item so it stays the hero.
  var STYLING = {
    top: "worn with simple tailored trousers or straight jeans in a quiet neutral",
    knit: "worn with simple trousers or a plain skirt in a quiet neutral",
    skirt: "worn with a plain fitted top in a quiet neutral",
    pants: "worn with a simple fitted top in a quiet neutral",
    shorts: "worn with a simple top in a quiet neutral",
    jacket: "worn over a plain top and simple trousers in quiet neutrals",
    coat: "worn over a simple tonal outfit",
    bag: "carried with a simple tonal outfit",
    shoes: "worn with a simple outfit that leaves the shoes fully visible",
    jewelry: "worn with a plain neckline so the jewellery shows",
    hat: "worn with a simple tonal outfit",
    accessory: "worn with a simple tonal outfit",
  };

  // ---------- 1. read the product ----------
  function tagText(tags) {
    return (tags || []).map(function (t) {
      return String(t).replace(/^(filter_color|filter_colour|colour|color|regroupement_couleur|colourfamily|color-family|colour-family)[:_ -]*/i, " ");
    }).join(" , ");
  }
  function read(p) {
    p = p || {};
    var tags = Array.isArray(p.tags) ? p.tags : String(p.tags || "").replace(/^\{|\}$/g, "").split(",").map(function (t) { return t.replace(/^"|"$/g, ""); });
    var title = String(p.title || "").replace(/^[A-Z0-9 ]{2,6}\s*\/\s*/, "").replace(/\s*[-|–]\s*(size|sz)\b.*$/i, "").trim();
    // "Deanna Halter Dress - BLACK" -> title "Deanna Halter Dress", colour from the suffix.
    var suffix = "";
    var sm = /\s+[-–|]\s+([^-–|]{2,40})$/.exec(title);
    if (sm && sm[1].split(/[\s/]+/).some(function (w) { return COLOURS.indexOf(norm(w)) > -1; })) { suffix = sm[1]; title = title.slice(0, sm.index).trim(); }
    var desc = norm(p.description).slice(0, 900);
    var tTitle = padded(title), tType = padded(p.product_type), tTags = padded(tagText(tags)), tDesc = " " + desc.replace(/-/g, " ") + " ";
    var all = tTitle + tType + tTags;

    var cat = null;
    [tTitle, tType, tTags].some(function (t) {
      if (/\bdress (shirt|shoes?|pants?|trousers?)\b/.test(t)) t = t.replace(/\bdress\b/g, "");
      t = t.replace(/\b(low|high|mid) top\b|\btop handle\b/g, " ");
      for (var i = 0; i < CATEGORIES.length; i++) if (CATEGORIES[i][1].test(t)) { cat = CATEGORIES[i]; return true; }
      return false;
    });
    var worn = !!cat && !NOT_WORN.test(tTitle) && !NOT_WORN_TYPE.test(tType);

    function found(list, text) { return list.filter(function (w) { return hasWord(text, w); }); }
    // The title's colour wins (tags often list every colour the style comes in).
    var colours = found(COLOURS, tTitle + padded(suffix));
    if (!colours.length) colours = found(COLOURS, padded(p.colour) + tTags).slice(0, 2);
    if (!colours.length) colours = found(COLOURS, tDesc).slice(0, 2);
    colours = uniq(colours.map(function (c) { return c === "gray" ? "grey" : c === "multicolor" ? "multicolour" : c; })).slice(0, 3);
    var materials = uniq(found(MATERIALS, tTitle + tTags).concat(found(MATERIALS, tDesc))).slice(0, 3);
    var details = uniq(found(DETAILS, tTitle + tTags).concat(found(DETAILS, tDesc).slice(0, 2))).slice(0, 5);

    var text = all + tDesc, styles = [];
    Object.keys(STYLE_HINTS).forEach(function (s) { var n = found(STYLE_HINTS[s], text).length; if (n) styles.push([s, n]); });
    styles = styles.sort(function (a, b) { return b[1] - a[1]; }).map(function (x) { return x[0]; }).slice(0, 5);

    var b = brand(p.store || p.vendor) || {};
    var women = /\b(womens?|women's|woman|ladies|female)\b/.test(all), men = /\b(mens?|men's|male|menswear)\b/.test(all.replace(/\bwomens?\b|\bwomen's\b/g, ""));
    var gender = women && !men ? "woman" : men && !women ? "man" : b.man ? "man" : "woman";

    var season = styles.indexOf("winter") > -1 ? "winter" : styles.indexOf("summer") > -1 ? "summer" : null;
    var flowy = !!cat && /dress|skirt|set|jumpsuit/.test(cat[0]) && /\b(silk|satin|chiffon|tulle|organza|georgette|maxi|midi|tiered|slip|bias cut|floaty|flowing)\b/.test(text)
      || /\b(chiffon|tulle|organza|georgette)\b/.test(tTitle);

    // The words that describe the garment in the prompt.
    var descBits = String(p.description || "").replace(/<[^>]+>/g, " ").replace(/&nbsp;|&amp;/g, " ").replace(/\s+/g, " ").trim();
    var firstLine = descBits.split(/(?<=[.!?])\s+/)[0] || "";
    if (firstLine.length < 25 || firstLine.length > 220 || /\b(model|size|wash|shipping|care|fits? true)\b/i.test(firstLine)) firstLine = "";
    // English only (the image model reads English best).
    if (/\b(en|à|avec|manches|une|des|les|del|con|und|mit)\b/i.test(firstLine)) firstLine = "";

    return {
      id: p.id != null ? p.id : null, brand: p.store || p.vendor || "", title: title || String(p.title || ""),
      category: cat ? cat[0] : null, noun: cat ? cat[3] : "piece", framing: cat ? cat[2] : "full", worn: worn,
      colours: colours, materials: materials, details: details, styles: styles, gender: gender, season: season, flowy: flowy,
      image: p.image || null,
      blurb: firstLine,
    };
  }
  // "the ivory silk Margot midi dress (puff sleeves, square neck)"
  function garment(r) {
    var t = r.title.replace(/\s+/g, " ").trim();
    var lower = t.toLowerCase(), pre = [];
    var cols = r.colours.filter(function (c) { return lower.indexOf(c) < 0; });
    if (cols.length) pre.push(cols.length > 1 ? cols.slice(0, -1).join(", ") + " and " + cols[cols.length - 1] : cols[0]);
    var mat = r.materials.indexOf("denim") > -1 ? "denim" : r.materials[0];
    if (mat && lower.indexOf(mat) < 0) pre.push(mat);
    var cat = CATEGORIES.filter(function (c) { return c[0] === r.category; })[0];
    var noun = !cat || cat[1].test(padded(t)) ? "" : " " + r.noun;
    var extra = r.details.filter(function (d) { return lower.indexOf(d) < 0; }).slice(0, 4);
    return (pre.length ? pre.join(" ") + " " : "") + t + noun + (extra.length ? " (" + extra.join(", ") + ")" : "");
  }

  function plural(r) { return /(s|wear)$/.test(r.noun) && r.noun !== "dress"; }
  function aNoun(r) { return plural(r) ? r.noun : (/^[aeiou]/.test(r.noun) ? "an " : "a ") + r.noun; }

  // ---------- 2. rank Library looks ----------
  function lookWords(l) {
    if (l._w) return l._w;
    var b = l.b || {}, m = b.mood || {}, w = b.wardrobe || {};
    var tags = uniq((l.tags || []).concat(m.keywords || [], w.style || []).map(norm));
    l._w = {
      tags: tags, palette: (l.palette || w.palette || []).map(norm),
      outfit: padded(w.outfit), place: padded([(b.location || {}).description, (b.scene || {}).description, (b.light || {}).description].join(" ")),
      full: !!(b.camera || {}).full_outfit, detail: tags.indexOf("detail shot") > -1 || /\bclose|crop|detail\b/.test(norm((b.camera || {}).description)),
      motion: norm((b.motion || {}).description),
    };
    return l._w;
  }
  var NOUN_WORDS = {
    dress: ["dress", "gown", "slip"], set: ["set", "suit", "matching"], jumpsuit: ["jumpsuit", "romper"], coat: ["coat", "trench"],
    jacket: ["jacket", "blazer", "bomber"], knit: ["sweater", "knit", "cardigan", "jumper", "turtleneck"], top: ["top", "shirt", "blouse", "tee", "tank", "cami", "bodysuit", "corset"],
    skirt: ["skirt"], pants: ["trousers", "jeans", "pants", "denim"], shorts: ["shorts"], swim: ["bikini", "swimsuit"],
    bag: ["bag", "clutch", "tote"], shoes: ["heels", "boots", "loafers", "sneakers", "flats", "sandals"], jewelry: ["earrings", "necklace", "ring", "jewelry", "gold"],
    hat: ["hat", "cap", "beanie"], accessory: ["scarf", "belt", "sunglasses"],
  };
  function score(r, l, b) {
    var w = lookWords(l), s = 0, why = [];
    var bw = (b && b.words) || [];
    var bHit = bw.filter(function (x) { return w.tags.indexOf(x) > -1; });
    // The brand's first words matter most: 4, 3.5, 3, then 2.5.
    bHit.forEach(function (x) { s += Math.max(2.5, 4 - 0.5 * bw.indexOf(x)); });
    if (bHit.length) why.push("fits " + r.brand + "'s " + bHit.slice(0, 3).join(", ") + " look");
    var pHit = ((b && b.places) || []).filter(function (x) { return w.place.indexOf(" " + x) > -1; });
    if (pHit.length) { s += 2.5 * Math.min(2, pHit.length); why.push("setting suits " + r.brand + " (" + pHit[0] + ")"); }
    var sHit = r.styles.filter(function (x) { return w.tags.indexOf(x) > -1 && bHit.indexOf(x) < 0; });
    if (sHit.length) { s += 2 * sHit.length; why.push("same style: " + sHit.join(", ")); }
    var cHit = r.colours.filter(function (c) { return w.palette.some(function (p) { return p.indexOf(c) > -1 || c.indexOf(p) > -1; }); });
    if (cHit.length) { s += 1.5 * cHit.length; why.push("palette has " + cHit.join(", ")); }
    else if (r.colours.length && r.colours.every(function (c) { return NEUTRALS.indexOf(c) > -1; }) && (w.tags.indexOf("tonal") > -1 || w.tags.indexOf("minimal") > -1 || w.tags.indexOf("all-black") > -1)) {
      s += 1.5; why.push("calm palette for a neutral piece");
    }
    var nouns = NOUN_WORDS[r.category] || [];
    if (nouns.some(function (n) { return hasWord(w.outfit, n); })) { s += 3; why.push("the look is built around " + aNoun(r) + " too"); }
    if (r.framing === "detail") { if (w.detail) { s += 4; why.push("close-up framing"); } }
    else if (r.framing === "full") { if (w.full) s += 2; else s -= 3; }
    if (r.season) {
      var other = r.season === "summer" ? ["winter", "autumn"] : ["summer"];
      if (w.tags.indexOf(r.season) > -1) { s += 2; why.push(r.season + " setting"); }
      else if (other.some(function (x) { return w.tags.indexOf(x) > -1; })) s -= 3;
    }
    if (r.gender === "man" && w.tags.indexOf("menswear") > -1) { s += 2; why.push("menswear look"); }
    if (w.tags.indexOf("duo") > -1) s -= 2; // two people in the frame distracts from one product
    s += Math.log10(Math.max(10, l.saves || 10)) / 2; // well-loved pins get a small push
    return { look: l, score: Math.round(s * 10) / 10, why: why };
  }
  function rank(r, library, b) {
    var looks = (library && library.looks) || library || [];
    b = b === undefined ? brand(r.brand) : b;
    return looks.map(function (l) { return score(r, l, b); })
      .sort(function (x, y) { return y.score - x.score || (y.look.saves || 0) - (x.look.saves || 0); });
  }

  // ---------- 3. pick blocks ----------
  var GARMENT_RE = /\b(lace|coat|trench|skirt|dress|sleeves?|blazer|scarf|shirt|jacket|hem|cape|kimono|trousers|collar|lapel|hood)\b/;
  // A Library motion like "wind lifting the trench" becomes "wind lifting the dress".
  function retarget(data, r) {
    if (!data || !data.description) return data;
    return Object.assign({}, data, { description: data.description.replace(new RegExp("\\b(the |her |his )?" + GARMENT_RE.source.slice(3, -3) + "\\b", "g"), "the " + r.noun) });
  }
  function addr(type, l) { return type + "@" + l.name + "/v1"; }
  // k: which shot (0, 1, 2...). Each shot is anchored on a different top look, so the set-ups differ.
  function pick(r, ranked, k, used) {
    used = used || { poses: {}, faces: {} };
    var anchor = ranked[Math.min(k, ranked.length - 1)], A = anchor.look, ab = A.b || {};
    var picks = [];
    function add(type, l, data, reason) { picks.push({ type: type, address: l ? addr(type, l) : type + "@persona-engine/v1", look: l ? l.name : null, title: l ? l.title : null, data: data, reason: reason }); }

    add("location", A, ab.location, "From the best-matching look (" + (anchor.why[0] || "top score") + ")");
    add("light", A, ab.light, "Goes with that location");
    add("scene", A, ab.scene, "Props and set-up from the same look");
    add("mood", A, ab.mood, anchor.why.slice(0, 2).join("; ") || "Matches the brand's mood");

    // Camera + pose: suit the item. Small items get a close crop; garments get a pose from a look built around the same kind of piece.
    if (r.framing === "detail" && DETAIL_SHOT[r.category]) {
      var ds = DETAIL_SHOT[r.category];
      add("camera", null, { description: ds.camera }, "Close crop so the " + r.noun + " fills the frame");
      add("pose", null, { description: ds.pose }, "Shows the " + r.noun + " in use");
    } else {
      var nouns = NOUN_WORDS[r.category] || [], best = null;
      ranked.slice(0, 30).forEach(function (x, i) {
        var w = lookWords(x.look), p = norm(((x.look.b || {}).pose || {}).description);
        if (!p || used.poses[p]) return;
        var s = (nouns.some(function (n) { return hasWord(w.outfit, n); }) ? 4 : 0) + (r.framing === "full" ? (w.full ? 3 : -4) : 1) + (30 - i) / 10 + (x.look === A ? 1 : 0)
          - (/back view|from behind|walking away|rear/.test(p + " " + norm(((x.look.b || {}).camera || {}).description)) ? 5 : 0)
          - (GARMENT_RE.test(p) && !new RegExp("\\b(" + nouns.join("|") + ")").test(p) ? 2 : 0)
          + (/walk|stride|step|turn|twirl|lean|over (the|her|his) shoulder|glanc|laugh|sit|hand in hair|adjust/.test(p) ? 2 : 0) + Math.min(1.5, p.split(" ").length / 6);
        if (!best || s > best.s) best = { s: s, l: x.look, same: nouns.some(function (n) { return hasWord(w.outfit, n); }) };
      });
      var P = best ? best.l : A;
      used.poses[norm(((P.b || {}).pose || {}).description)] = 1;
      var cam = Object.assign({}, (P.b || {}).camera);
      if (r.framing === "full" && !cam.full_outfit) cam = { description: "full length, eye level, 35mm, vertical", full_outfit: true };
      add("camera", P, cam, r.framing === "full" ? "Full length so the whole " + r.noun + (plural(r) ? " show" : " shows") : "Framing that shows the " + r.noun);
      add("pose", P, (P.b || {}).pose, best && best.same ? "Pose from a look built around " + aNoun(r) : "Natural pose from a matching look");
    }

    // Motion: flowing fabric gets a breeze.
    var M = A;
    if (r.flowy) {
      var windy = ranked.slice(0, 40).filter(function (x) { var m = lookWords(x.look).motion; return /breeze|wind|flow|swing|twirl|lift|billow/.test(m) && !/no wind|at rest|still/.test(m); })[0];
      if (windy) M = windy.look;
    }
    add("motion", M, retarget((M.b || {}).motion, r), r.flowy ? "The fabric moves, so a little wind shows how it falls" : "Movement from the same look");

    // Face, hair, body: invented. Chosen by a fixed rule from the product id, so each product keeps its own model across shots.
    if (r.gender === "man") {
      var mi = hash(String(r.id) + "|m") % MEN.length, m = MEN[mi];
      add("face", null, m.face, "Invented face (Persona menswear set)");
      picks[picks.length - 1].address = "face@persona-men-" + m.name.slice(2) + "/v1";
      add("hair", null, { description: m.hair }, "Goes with that face");
      add("body", null, { build: m.body }, "Goes with that face");
    } else {
      var looks = ranked.map(function (x) { return x.look; }).filter(function (l) { return (l.b || {}).face && (l.b || {}).hair; });
      var F = looks[hash(String(r.id) + "|f") % looks.length];
      add("face", F, F.b.face, "Invented face from the Library, kept the same for every shot of this product");
      add("hair", F, F.b.hair, "Goes with that face");
      add("body", F, F.b.body || { build: "slim" }, "Goes with that face");
    }
    var order = ["face", "hair", "body", "camera", "pose", "location", "light", "scene", "motion", "mood"];
    picks.sort(function (a, b) { return order.indexOf(a.type) - order.indexOf(b.type); });
    return { anchor: { name: A.name, title: A.title, pin: A.pin, score: anchor.score, why: anchor.why }, picks: picks };
  }

  // ---------- 4. compile the prompt ----------
  function blockText(p) {
    var d = p.data || {};
    switch (p.type) {
      case "face": return [d.age_range, d.face && d.face.replace(/;?\s*styled with[^,;]*(,[^;]*)?$/i, ""), d.eyes && d.eyes + (/eye/i.test(d.eyes) ? "" : " eyes"), d.skin, d.signature_detail].filter(Boolean).join(", ");
      case "hair": return d.description || [[d.colour, d.length, d.cut].filter(Boolean).join(" "), d.texture].filter(Boolean).join(", ") + " hair";
      case "body": return [d.height, d.build, d.details].filter(Boolean).join(", ");
      case "mood": return [d.feeling && d.feeling + " mood", d.expression, d.grade && "colour grade " + d.grade].filter(Boolean).join(", ");
      // Library scenes repeat the pose and location, which have their own lines: keep only the props.
      case "scene": return (d.props || []).length ? d.props.join(", ") : "";
      default: return d.description || "";
    }
  }
  // family: "flux" (free, square) or "gpt-image" (vertical). refs: true when the model gets the product photo too.
  function compile(r, chosen, opts) {
    opts = opts || {};
    var b = brand(r.brand), by = {};
    chosen.picks.forEach(function (p) { by[p.type] = blockText(p); });
    var who = r.gender === "man" ? "man" : "woman";
    var hero = garment(r);
    var parts = [
      "Pinterest-quality fashion campaign photo for " + (r.brand || "a fashion brand") + ".",
      "Hero product: " + hero + "." + (r.blurb ? " " + trimTo(r.blurb, 180) : ""),
      opts.refs ? "Match the product in the reference photo exactly: same colour, print, cut, fabric and details."
        : "Show the " + r.noun + " clearly and accurately: true colour, exact cut, real " + (r.framing === "detail" ? "material" : "fabric") + " texture, in sharp focus.",
      r.framing === "detail" || !STYLING[r.category] ? (STYLING[r.category] ? cap(STYLING[r.category]) + "." : "")
        : "Styling: the " + r.noun + (plural(r) ? " are" : " is") + " the hero, " + STYLING[r.category] + ".",
      "Model: an invented " + who + ", " + [by.face, by.hair, by.body].filter(Boolean).join("; ") + ".",
      by.pose && "Pose: " + by.pose + ".",
      by.camera && "Camera: " + by.camera + ".",
      by.location && "Location: " + by.location + ".",
      by.scene && "Props: " + by.scene + ".",
      by.light && "Light: " + by.light + ".",
      by.motion && "Motion: " + by.motion + ".",
      by.mood && "Mood: " + by.mood + ".",
      b && "Art direction: " + b.note + ".",
      opts.family === "flux" ? "Square frame, model centred with space around so it crops to a vertical 2:3 pin."
        : "Vertical 2:3 Pinterest pin.",
      "High-end editorial photography, natural skin texture, realistic hands. No text, no logos, no watermark.",
    ].filter(Boolean);
    var max = opts.max || 1900, out = parts.join(" ");
    // Too long for the model: drop the least important lines first.
    var drop = ["Props:", "Motion:", "Mood:"];
    while (out.length > max && drop.length) {
      var d = drop.shift(); parts = parts.filter(function (x) { return x.indexOf(d) !== 0; }); out = parts.join(" ");
    }
    return out.length > max ? out.slice(0, max) : out;
  }

  // ---------- all together ----------
  // Returns { product: read(), ranked (top 8), shots: [{ prompt, recipe, label, anchor, picks, references }] }.
  function plan(product, library, opts) {
    opts = opts || {};
    var r = read(product), n = Math.max(1, Math.min(8, opts.n || 3));
    if (!r.worn) return { product: r, ranked: [], shots: [], skip: "This isn't a piece someone wears, so there's nothing for a model to show." };
    var ranked = rank(r, library);
    if (!ranked.length) return { product: r, ranked: [], shots: [], skip: "The Library is empty." };
    var used = { poses: {}, faces: {} }, shots = [], start = opts.offset || 0;
    for (var k = 0; k < n; k++) {
      var chosen = pick(r, ranked, start + k, used);
      if (opts.swap) chosen = applySwap(chosen, opts.swap, library);
      var prompt = compile(r, chosen, opts);
      var blocks = {}; chosen.picks.forEach(function (p) { blocks[p.type] = p.address; });
      shots.push({
        label: "Set-up " + (start + k + 1) + ": " + chosen.anchor.title,
        prompt: prompt, anchor: chosen.anchor, picks: chosen.picks,
        references: r.image ? [r.image] : [],
        recipe: { engine: "persona-marketing/1", product: r.id, brand: r.brand, anchor: chosen.anchor.name, blocks: blocks },
      });
    }
    return { product: r, brand: brand(r.brand), ranked: ranked.slice(0, 8).map(function (x) { return { name: x.look.name, title: x.look.title, pin: x.look.pin, score: x.score, why: x.why }; }), shots: shots };
  }
  // swap: { type: lookName } replaces one block with the same type from another Library look.
  function applySwap(chosen, swap, library) {
    var looks = (library && library.looks) || library || [];
    chosen.picks = chosen.picks.map(function (p) {
      var name = swap[p.type]; if (!name) return p;
      var l = looks.filter(function (x) { return x.name === name; })[0];
      if (!l || !(l.b || {})[p.type]) return p;
      return { type: p.type, address: addr(p.type, l), look: l.name, title: l.title, data: l.b[p.type], reason: "Picked by hand" };
    });
    return chosen;
  }

  return { BRANDS: BRANDS, CATEGORIES: CATEGORIES, MEN: MEN, read: read, garment: garment, brand: brand, rank: rank, pick: pick,
    compile: compile, blockText: blockText, plan: plan, norm: norm };
});
