// Checks the marketing engine (lib/marketing.js) on sample products against the real Library.
"use strict";
const assert = require("assert");
const M = require("../lib/marketing");
const lib = require("../templates/library.json");
let n = 0;

const dress = { id: 1, store: "LoveShackFancy", title: "Deanna Halter Dress - BLACK", product_type: "Mini Dress",
  tags: ["Women", "ruffle"], description: "<p>Our favorite cotton halter dress with ruffled trim returns for the season.</p>", image: "https://cdn.example/d.jpg" };
const r = M.read(dress);
assert.strictEqual(r.category, "dress"); n++;
assert.deepStrictEqual(r.colours, ["black"]); n++;                      // title colour wins over tag colours
assert.strictEqual(r.title, "Deanna Halter Dress"); n++;                 // colour suffix moved out of the name
assert.strictEqual(r.gender, "woman"); n++;
assert.ok(r.styles.indexOf("romantic") > -1); n++;

// Kinds of item, in English and French, and things nobody wears
const kind = (title, type) => M.read({ id: 2, store: "X", title, product_type: type || "" });
assert.strictEqual(kind("Village PM 1PM - Chocolate", "Low Top Sneakers").category, "shoes"); n++;
assert.strictEqual(kind("Robe LALY", "Dresses").category, "dress"); n++;
assert.strictEqual(kind("Mini Lotus Tote in Dusty Pink Suede", "Handbags").category, "bag"); n++;
assert.strictEqual(kind("Dane Stretch Jean in Northfield", "Denim").category, "pants"); n++;
assert.strictEqual(kind("ALD / Porsche Fleet Wrapping Paper", "Lifestyle").worn, false); n++;
assert.strictEqual(kind("Kids Buddy Tee", "Tees").worn, false); n++;
assert.strictEqual(kind("Tommy Beaded Bag | Dog Days", "FASHION CORE HANDBAGS").worn, true); n++;

// Menswear brand: invented male face; product tags win over the brand default
assert.strictEqual(M.read({ id: 3, store: "Kith", title: "Kith Nelson Hoodie - Black", tags: ["mens"] }).gender, "man"); n++;
assert.strictEqual(M.read({ id: 4, store: "Kith", title: "Kith Women Mel Top - White", tags: ["womens"] }).gender, "woman"); n++;

// Plan: n different set-ups, every block type chosen with a reason, product replaces the look's outfit
const pl = M.plan(dress, lib, { n: 3, family: "flux" });
assert.strictEqual(pl.shots.length, 3); n++;
assert.ok(pl.ranked[0].score >= pl.ranked[1].score); n++;
const anchors = pl.shots.map((s) => s.anchor.name);
assert.strictEqual(new Set(anchors).size, 3); n++;                       // a different set-up each time
for (const s of pl.shots) {
  const types = s.picks.map((p) => p.type).sort();
  assert.deepStrictEqual(types, ["body", "camera", "face", "hair", "light", "location", "mood", "motion", "pose", "scene"]);
  assert.ok(s.picks.every((p) => p.reason));
  assert.ok(!s.picks.some((p) => p.type === "wardrobe"));
  assert.ok(/Hero product: black cotton Deanna Halter Dress/.test(s.prompt), s.prompt);
  assert.ok(/invented woman/.test(s.prompt));
  assert.ok(/Art direction: Dreamy romantic/.test(s.prompt));
  assert.ok(s.prompt.length <= 1900);
  assert.deepStrictEqual(s.references, ["https://cdn.example/d.jpg"]);
}
n++;
assert.strictEqual(new Set(pl.shots.map((s) => s.recipe.blocks.face)).size, 1); n++; // same invented model for the product

// Small items get a close crop; a reference-capable model is told to copy the photo
const bag = M.plan({ id: 9, store: "Khaite", title: "Mini Lotus Tote in Dusty Pink Suede", product_type: "Handbags" }, lib, { n: 1, refs: true });
assert.ok(/waist-to-knee crop/.test(bag.shots[0].prompt)); n++;
assert.ok(/reference photo exactly/.test(bag.shots[0].prompt)); n++;
assert.ok(/pink suede Mini Lotus Tote|Mini Lotus Tote in Dusty Pink Suede/.test(bag.shots[0].prompt)); n++;

// Not worn: no shots
assert.ok(M.plan({ id: 5, store: "Kith", title: "Kith Mug - Black", product_type: "Decor & Accessories" }, lib).skip); n++;

// Hand swap of one block
const sw = M.plan(dress, lib, { n: 1, swap: { location: "ph-001" } });
assert.strictEqual(sw.shots[0].picks.find((p) => p.type === "location").address, "location@ph-001/v1"); n++;

console.log("marketing ok: " + n + " checks");
