// Content for the MVP. To move images to Cloudflare R2, set IMAGE_BASE to the
// bucket's public URL (e.g. "https://pub-xxxx.r2.dev/") and keep the same file names.
window.IMAGE_BASE = "images/";

window.CREATOR = {
  name: "Noor Vale",
  username: "noorvale",
  studio: "Vale Studio",
  location: "Toronto, Canada",
  bio: "Writer and 3D artist building AI characters with a story. Creator of Nova Reyes.",
  joined: "November 2026",
  characters: ["nova-reyes"],
};

// Built-in characters. The 20 Persona House characters live in Supabase (supabase/house-on-homepage.sql)
// and are added at page load with the creator-made ones, so they get the same profile pages and pins.
window.CHARACTERS = [
  {
    slug: "nova-reyes",
    name: "Nova Reyes",
    handle: "@novareyes.ai",
    link: "creator.html",
    tagline: "A Persona original, made in the Studio.",
    origin: "Toronto, Canada",
    creator: "Noor Vale",
    creatorUsername: "noorvale",
    since: "2026",
    audience: "New on Persona",
    category: "Fashion · Music · Late nights",
    bio: [
      "Nova is a 23-year-old night-shift DJ and stylist who only exists after dark. She is the first character created directly on Persona.",
      "Her creator, Noor Vale, writes her story week by week and decides in the Persona Studio which images go live."
    ],
    knownFor: ["First Persona original", "Built and managed in the Studio", "Images curated by her creator"],
    builtIn: 0,
  },
];

// Photo credits for built-in images: { slug: [[source, url], ...] } (none at the moment).
window.CREDITS = {};

window.imagesFor = function (c) {
  var count = c.builtIn === undefined ? 6 : c.builtIn, list = [];
  for (var k = 1; k <= count; k++) list.push(k);
  return list.map(function (n) {
    var cr = (window.CREDITS[c.slug] || [])[n - 1] || [];
    return { id: c.slug + "-" + n, src: window.IMAGE_BASE + c.slug + "-" + n + ".jpg", alt: c.name + ", image " + n, credit: cr[0], creditUrl: cr[1] };
  });
};

// ---------- Search keywords ----------
// Style keywords for each character, and for each built-in image: its styles and what is in it
// (garments, colours). Search ranks: names/usernames first, then styles, then item names, then brands.
window.SEARCH_TAGS = {
  characters: {
    "nova-reyes": ["party", "edgy", "evening", "streetwear", "music", "dj", "night"],
    // Persona House (from templates/characters/house-tags.json)
    "aurelie-voss": ["dark romantic", "editorial", "avant garde", "black", "olive"],
    "tamsin-hale": ["heritage", "autumn", "layered", "brown", "olive", "red", "mustard"],
    "kaia-moreno": ["boho", "70s", "desert", "rust", "white", "yellow"],
    "suki-bell": ["y2k", "playful", "metallic", "pink", "lilac", "silver", "grey"],
    "delphine-arkwright": ["quiet luxury", "tonal", "tailoring", "cream", "silver"],
    "rafaela-cruz": ["power", "monochrome red", "statement", "red"],
    "ines-laurent": ["all-black", "night", "winter", "parisian", "black"],
    "noa-lindqvist": ["scandi", "tonal", "knitwear", "grey", "white"],
    "zuri-mensah": ["colorful", "maximal", "clash", "orange", "pink", "chartreuse"],
    "margot-kessler": ["90s", "grunge", "night", "black", "white", "light denim"],
    "leilani-akana": ["coastal", "summer", "romantic", "pink", "straw"],
    "vesna-petrovic": ["avant garde", "editorial", "statement", "maximal", "lilac", "orange", "bronze"],
    "hollis-grey": ["menswear", "tailoring", "quiet luxury", "brown", "burgundy"],
    "esme-varga": ["romantic", "cottagecore", "contrast", "summer", "white", "black", "red"],
    "anouk-bassi": ["athleisure", "sporty", "tonal", "casual luxe", "white", "pale blue"],
    "celeste-moreau": ["evening", "glam", "monochrome", "statement", "magenta", "tan"],
    "ronja-falk": ["winter", "maximal", "retro print", "cream", "red", "black"],
    "tallulah-reyes": ["western", "bold", "romantic", "street", "rust", "black"],
    "odalys-ferreira": ["utility", "safari", "street", "casual", "khaki", "black", "white"],
    "wren-castellanos": ["playful", "colorful", "rain", "rainbow", "yellow", "black"],
  },
  pins: {
  },
};
