// Fetch dresses, outfits, shirts and jackets from distinctive Shopify brands for the Shop feed.
// Runs in GitHub Actions (cloud sessions can't reach Shopify). Uses the same polite fetcher as the
// nightly refresh: robots.txt first, 1.5s between requests, public /products.json only.
// Output: data/fashion-feed.json  { report: [...], rows: [...] }
"use strict";
const fs = require("fs");
const path = require("path");
const { _test } = require("../api/_lib/shop");

const CANDIDATES = [
  ["Selkie", "selkiecollection.com"], ["For Love & Lemons", "forloveandlemons.com"], ["Rixo", "rixo.co.uk"],
  ["Farm Rio", "farmrio.com"], ["Damson Madder", "damsonmadder.com"], ["Sister Jane", "sisterjane.com"],
  ["Lirika Matoshi", "lirikamatoshi.com"], ["Agua by Agua Bendita", "aguabyaguabendita.com"], ["Tach", "tachclothing.com"],
  ["Andrea Iyamah", "andreaiyamah.com"], ["Fe Noel", "fenoel.com"], ["Simon Miller", "simonmiller.com"],
  ["Jaded London", "jadedldn.com"], ["Daily Paper", "dailypaperclothing.com"], ["Story mfg.", "storymfg.com"],
  ["Wales Bonner", "walesbonner.net"], ["Dôen", "shopdoen.com"], ["Hill House Home", "hillhousehome.com"],
  ["Ciao Lucia", "ciaolucia.com"], ["Miaou", "miaou.com"], ["Lisa Says Gah", "lisasaysgah.com"],
  ["Cecilie Bahnsen", "ceciliebahnsen.com"], ["Molly Goddard", "mollygoddard.com"], ["Saks Potts", "sakspotts.com"],
  ["Stine Goya", "stinegoya.com"], ["Alémais", "alemais.com"], ["Aje", "ajeworld.com"], ["Sleeper", "the-sleeper.com"],
  ["Kim Shui", "kimshui.com"], ["Maisie Wilen", "maisiewilen.com"], ["Ottolinger", "ottolinger.com"],
  ["Christopher John Rogers", "christopherjohnrogers.com"], ["The Vampire's Wife", "thevampireswife.com"],
  ["Batsheva", "batsheva.com"], ["Orseund Iris", "orseundiris.com"], ["Maryam Nassir Zadeh", "mnzstore.com"],
  ["Eckhaus Latta", "eckhauslatta.com"], ["Puppets and Puppets", "puppetsandpuppets.com"], ["Sinead Gorey", "sineadgorey.com"],
  ["Ahluwalia", "ahluwalia.world"], ["Kiko Kostadinov", "kikokostadinov.com"], ["Martine Rose", "martine-rose.com"],
  ["Dion Lee", "dionlee.com"], ["Christopher Esber", "christopheresber.com"], ["St. Agni", "st-agni.com"],
  ["Rat & Boa", "ratandboa.com"], ["Oh Polly", "ohpolly.com"], ["Bernadette", "bernadette.store"],
  ["Poster Girl", "postergirlshop.com"], ["Rotate", "rotatebirgerchristensen.com"],
];

// Luxury and high-end designer labels (node scripts/fetch-fashion-feed.js luxury -> data/luxury-feed.json).
const LUXURY = [
  ["Self-Portrait", "self-portrait.com"], ["Magda Butrym", "magdabutrym.com"], ["Alessandra Rich", "alessandrarich.com"],
  ["Rodarte", "rodarte.net"], ["Markarian", "markarian.nyc"], ["Brandon Maxwell", "brandonmaxwell.com"],
  ["LaQuan Smith", "laquansmith.com"], ["Sergio Hudson", "sergiohudson.com"], ["Cinq à Sept", "cinqasept.nyc"],
  ["Veronica Beard", "veronicabeard.com"], ["Simkhai", "simkhai.com"], ["A.L.C.", "alcltd.com"],
  ["Bronx and Banco", "bronxandbanco.com"], ["Rasario", "rasario.com"], ["Taller Marmo", "tallermarmo.com"],
  ["Halpern", "halpernstudio.com"], ["Simone Rocha", "simonerocha.com"], ["Huishan Zhang", "huishanzhang.com"],
  ["Emilia Wickstead", "emiliawickstead.com"], ["Rebecca Vallance", "rebeccavallance.com"], ["Bec + Bridge", "becandbridge.com"],
  ["Acler", "acler.com"], ["Leo Lin", "leolin.com"], ["Camilla", "us.camilla.com"], ["Johanna Ortiz", "johannaortiz.com"],
  ["Silvia Tcherassi", "silviatcherassi.com"], ["PatBO", "patbo.com"], ["Retrofête", "retrofete.com"], ["Area", "area.nyc"],
  ["David Koma", "davidkoma.com"], ["Nensi Dojaka", "nensidojaka.com"], ["Giuseppe di Morabito", "giuseppedimorabito.com"],
  ["Mônot", "monot.com"], ["Coperni", "coperniparis.com"], ["Ludovic de Saint Sernin", "ludovicdesaintsernin.com"],
  ["Dilara Findikoglu", "dilarafindikoglu.com"], ["Conner Ives", "connerives.com"], ["Chopova Lowena", "chopovalowena.com"],
  ["KNWLS", "knwls.com"], ["Yuhan Wang", "yuhanwang.co.uk"], ["S.S. Daley", "ssdaley.com"], ["Casablanca", "casablancaparis.com"],
  ["Amiri", "amiri.com"], ["Rhude", "rh-ude.com"], ["Gallery Dept.", "gallerydept.com"], ["Who Decides War", "whodecideswar.com"],
  ["Willy Chavarria", "willychavarria.com"], ["Vaquera", "vaquera.nyc"], ["Marine Serre", "marineserre.com"],
  ["Nanushka", "nanushka.com"], ["Hellessy", "hellessy.com"], ["Aknvas", "aknvas.com"], ["Sabina Musayev", "sabinamusayev.com"],
  ["Shona Joy", "shonajoy.com"], ["Hunza G", "hunzag.com"], ["Zimmermann", "zimmermann.com"], ["The Attico", "theattico.com"],
  ["Erdem", "erdem.com"], ["Oscar de la Renta", "oscardelarenta.com"], ["Altuzarra", "altuzarra.com"], ["Proenza Schouler", "proenzaschouler.com"],
  ["Gabriela Hearst", "gabrielahearst.com"], ["Jason Wu", "jasonwustudio.com"], ["Prabal Gurung", "prabalgurung.com"],
  ["Tanya Taylor", "tanyataylor.com"], ["Hervé Léger", "herveleger.com"], ["Cult Gaia", "cultgaia.com"], ["Rachel Gilbert", "rachelgilbert.com"],
  ["Badgley Mischka", "badgleymischka.com"], ["Monique Lhuillier", "moniquelhuillier.com"], ["Marchesa", "marchesa.com"],
];

// Only the garments the feed is about.
const KEEP = /\b(dress|dresses|gown|mini|midi|maxi|set|co-?ord|two[- ]piece|matching|jumpsuit|playsuit|romper|suit|shirt|blouse|top|corset|bustier|cami|jacket|coat|blazer|bomber|trench|cardigan|vest|waistcoat|cape|kimono|overshirt|shacket|leather|knit|sweater|skirt)\b/i;
const DROP = /\b(gift ?card|sock|socks|underwear|brief|boxer|bra|thong|candle|mug|poster|sticker|bag|tote|pouch|wallet|hat|cap|beanie|scarf|belt|jewel|earring|necklace|ring|bracelet|sunglass|shoe|sneaker|boot|sandal|heel|slide|mule|loafer|swim ?trunk|bikini bottom|sample|test product|shipping|insurance|warranty|bundle|mystery|keychain|towel|pillow|napkin|tablecloth|home|fragrance|perfume)\b/i;

async function main() {
  const luxury = process.argv[2] === "luxury";
  const report = [], rows = [];
  for (const [name, domain] of (luxury ? LUXURY : CANDIDATES)) {
    const t0 = Date.now();
    try {
      const r = await _test.fetchShopify({ name, domain, kind: "shopify" }, { pause: 1200, maxPages: luxury ? 4 : 2, deadline: Date.now() + 60000 });
      const kept = r.rows.filter((x) => {
        const words = x.title + " " + (x.product_type || "") + " " + (x.tags || []).join(" ");
        return KEEP.test(words) && !DROP.test(x.title + " " + (x.product_type || ""));
      }).map((x) => Object.assign(x, { description: x.description ? x.description.slice(0, 200) : null, images: x.images.slice(0, 3) }));
      rows.push(...kept);
      report.push({ name, domain, status: r.status, currency: r.currency, total: r.rows.length, kept: kept.length, s: Math.round((Date.now() - t0) / 1000) });
    } catch (e) {
      report.push({ name, domain, status: "failed: " + e.message, total: 0, kept: 0 });
    }
    console.log(JSON.stringify(report[report.length - 1]));
  }
  fs.mkdirSync(path.join(__dirname, "..", "data"), { recursive: true });
  fs.writeFileSync(path.join(__dirname, "..", "data", luxury ? "luxury-feed.json" : "fashion-feed.json"), JSON.stringify({ fetched_at: new Date().toISOString(), report, rows }));
  console.log("rows", rows.length);
}
main().catch((e) => { console.error(e); process.exit(1); });
