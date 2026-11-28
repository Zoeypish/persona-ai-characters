// Rules for the Shop feed: which garment group an item is in, and how visually striking it is.
// The same word lists are used in supabase/fashion-feed.sql (persona_feed_category / persona_feed_score),
// so the site and the database agree. Used by the browser (window.FashionRules) and by Node scripts.
(function (root) {
  var VISUAL = ["print", "printed", "floral", "flower", "flowers", "rose", "roses", "lace", "sequin", "sequins", "sequined",
    "beaded", "embellished", "embroidered", "embroidery", "ruffle", "ruffles", "ruffled", "frill", "frills", "tiered",
    "corset", "bustier", "sheer", "mesh", "tulle", "organza", "chiffon", "satin", "silk", "velvet", "metallic", "lame",
    "crochet", "patchwork", "quilted", "pleated", "puff", "bow", "bows", "fringe", "feather", "leopard", "zebra", "snake",
    "plaid", "gingham", "polka", "jacquard", "brocade", "cutout", "cut-out", "draped", "asymmetric", "halter", "backless",
    "off-shoulder", "rosette", "applique", "shearling", "fur", "leather", "suede", "balloon", "bubble", "butterfly",
    "cherry", "strawberry", "heart", "hearts", "paisley", "botanical", "tropical", "painted", "tapestry", "smocked",
    "broderie", "eyelet", "crystal", "crystals", "pearl", "pearls", "rhinestone", "mirror", "ombre", "iridescent",
    "plisse", "gathered", "cape", "bloom", "abstract", "lurex", "glitter", "sparkle", "shimmer", "fringed", "scallop",
    "scalloped", "lattice", "knotted", "twist", "ruched", "peplum", "bustle", "tassel", "toile", "baroque", "chain", "studded"];
  var BASIC = ["basic", "basics", "essential", "essentials", "classic", "plain", "oxford", "tee", "t-shirt", "tshirt",
    "crewneck", "crew", "logo", "hoodie", "hooded", "sweatshirt", "sweatpant", "sweatpants", "jogger", "polo", "uniform",
    "thermal", "undershirt", "base layer", "tank top", "rib", "ribbed", "boxy tee", "pocket tee", "long sleeve tee", "kids",
    "baby", "toddler", "pajama", "pyjama", "sleep"];
  var GROUPS = [
    ["outfits", /\b(set|co-?ord|two[- ]piece|2[- ]piece|matching|jumpsuit|playsuit|romper|catsuit|suit)\b/i, /\b(swim ?suit|bodysuit|suit bag|tea set|gift set)\b/i],
    ["dresses", /\b(dress|dresses|gown|sundress|kaftan|caftan)\b/i, /\bdress (shirt|shoe|shoes|pant|pants|trouser)\b/i],
    ["jackets", /\b(jacket|coat|blazer|bomber|trench|parka|gilet|cape|overcoat|peacoat|anorak|shacket|waistcoat)\b/i, /\b(coat hanger|petticoat)\b/i],
    ["tops", /\b(shirt|blouse|top|corset|bustier|cami|camisole|bodysuit|tunic|overshirt|bralette|cardigan|sweater|jumper|knit)\b/i, /\b(t-?shirt|sweatshirt|tee)\b/i],
  ];
  // Never in the feed: children's clothes, swimwear, sleepwear, accessories and homeware.
  var NEVER = /\b(kids?|baby|babies|toddler|girls|boys|bikini|swim|swimsuit|swimwear|pajamas?|pyjamas?|sleepwear|robe|earrings?|necklace|bracelet|bag|tote|handle|clutch|purse|pouch|crossbody|wallet|shoes?|boots?|sandals?|placemats?|napkins?|tablecloth|pillow|cushion|candle|gift ?card|socks?|tights|underwear|briefs?|thong|mask|scrunchie|hair|headband)\b/i;
  function words(t) { return " " + String(t || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9-]+/g, " ") + " "; }
  function has(w, list) { var n = 0; list.forEach(function (k) { if (w.indexOf(" " + k + " ") > -1) n++; }); return n; }
  function category(title, type) {
    var t = String(title || ""), all = t + " " + String(type || "");
    if (NEVER.test(all)) return null;
    for (var i = 0; i < GROUPS.length; i++) if (GROUPS[i][1].test(t) && !GROUPS[i][2].test(t)) return GROUPS[i][0];
    for (var j = 0; j < GROUPS.length; j++) if (GROUPS[j][1].test(all) && !GROUPS[j][2].test(all)) return GROUPS[j][0];
    return null;
  }
  // 10 for an ordinary piece, +8 for each striking detail (up to 4), -25 for basics. 10 or more is shown.
  function score(title, type, tags, nImages) {
    var w = words(title + " " + (type || "") + " " + (tags || []).join(" ")), wt = words(title);
    var s = 10 + 8 * Math.min(4, has(w, VISUAL)) - 25 * Math.min(1, has(wt, BASIC));
    if ((nImages || 0) >= 3) s += 2;
    return s;
  }
  var api = { VISUAL: VISUAL, BASIC: BASIC, GROUPS_SRC: GROUPS, NEVER: NEVER, category: category, score: score };
  if (typeof module !== "undefined" && module.exports) module.exports = api; else root.FashionRules = api;
})(this);
