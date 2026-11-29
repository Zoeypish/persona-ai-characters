// Builds the "Icons by era" collection: templates/icons.json (read by icons.html) and supabase/icons-by-era.sql
// (puts the blocks into Studio > Combine). Source: templates/icons/looks-*.js (one rich look per era) and
// templates/icons/photos.json (freely licensed Wikimedia Commons photos of the women who made each look famous).
// Run: node scripts/build-icons.js
//
// Rights and likeness: the photos are not copied, the page loads them from Wikimedia with their author and licence.
// The JSON describes a style (hair, makeup, wardrobe, camera, light, set). The face in every look is invented and was
// written to differ from the icons, so a creator gets the era's vibe without anyone's likeness.
"use strict";
const fs = require("fs"), path = require("path");
const Blocks = require("../lib/blocks.js");
const root = path.join(__dirname, "..");
const AUTHOR = "Persona House";
const ORDER = ["face", "body", "hair", "wardrobe", "camera", "light", "location", "scene", "motion", "mood", "pose"];

const looks = [1, 2, 3, 4].reduce((a, i) => a.concat(require("../templates/icons/looks-" + i + ".js")), []);
const photos = JSON.parse(fs.readFileSync(path.join(root, "templates/icons/photos.json"), "utf8"));

// Joins parts with "; " and stops before the block field's limit (lib/blocks.js: 120 for a line, 400 for an area).
// Never cuts mid-phrase: a part that doesn't fit is left out, and the first part must always fit.
function fit(parts, max, label) {
  parts = parts.filter(Boolean).map((p) => String(p).trim());
  let out = "";
  parts.forEach((p, i) => {
    const join = (x) => (out ? out + "; " + x : x);
    const first = p.split(/, (?![^(]*\))/)[0];
    if (join(p).length <= max) out = join(p);
    else if (i === 0) throw new Error(label + " is longer than " + max + ": " + p);
    else if (first !== p && join(first).length <= max) out = join(first);
  });
  return out;
}
function cap(s) { s = String(s || ""); return s.charAt(0).toUpperCase() + s.slice(1); }
function na(s) { return !s || /^(n\/a|none)$/i.test(String(s).trim()); }

function blocksFor(L) {
  const F = L.face, H = L.hair, M = L.makeup, W = L.wardrobe, C = L.camera, Li = L.light, S = L.set, B = L.body;
  const makeup = [M.eyeliner, M.eyeshadow, M.lips].filter((x) => !na(x)).join(", ");
  return {
    face: { age_range: F.age_range, face: fit([F.face, "brows " + L.brows.shape + ", " + L.brows.thickness, "makeup: " + makeup, "skin " + L.skin.finish], 400, L.slug + " face"),
      eyes: F.eyes, skin: F.skin, signature_detail: F.signature_detail, never_change: F.never_change },
    body: { build: fit([B.build], 120, "build"), height: B.height, details: fit([B.styling, na(L.skin.tan) ? "" : L.skin.tan + " skin", L.skin.notes], 400, "body") },
    hair: { colour: fit([H.colour], 120, "hair colour"), length: H.length, cut: fit([H.cut, na(H.parting) ? "" : /part/.test(H.parting) ? H.parting : H.parting + " part"], 120, "cut"),
      texture: fit([H.texture, H.styling, H.finish], 120, "texture") },
    wardrobe: { outfit: fit(W.key_pieces.concat([W.shoes, W.accessories.join(", "), W.jewellery]), 400, "outfit"), style: W.style, palette: W.palette },
    camera: { description: fit([cap(C.framing), C.angle, C.lens + " lens", C.format, C.film], 400, "camera"), full_outfit: /full length|three-quarter/i.test(C.framing) },
    light: { description: fit([cap(Li.setup), Li.quality, Li.temperature], 400, "light") },
    location: { description: fit([cap(S.location), S.era_details], 400, "location") },
    scene: { description: fit([cap(L.pose) + ", " + S.location], 400, "scene"), props: S.dressing },
    motion: { description: /^still$/i.test(L.motion) ? "still moment, no wind, fabric at rest" : fit([L.motion], 400, "motion") },
    mood: { feeling: fit([L.mood.feeling], 120, "feeling"), expression: fit([L.mood.expression + ", " + L.mood.gaze], 120, "expression"), grade: fit([L.grade], 120, "grade"),
      keywords: [L.mood.feeling.split(/,| and /)[0].trim(), L.title.toLowerCase(), L.decade].concat(W.style.slice(0, 2)) },
    pose: { description: fit([L.pose], 400, "pose") },
  };
}

// One long prompt from the full look, for image tools that take plain text.
function prompt(L) {
  const F = L.face, H = L.hair, M = L.makeup, W = L.wardrobe, C = L.camera;
  return [
    L.era + " " + L.title.toLowerCase() + " beauty look, editorial photograph",
    "an original invented woman, " + F.age_range + " years old, " + F.face + ", " + F.eyes + " eyes, " + F.skin + ", " + F.signature_detail,
    H.colour + " hair, " + H.length + ", " + H.cut + ", " + H.styling,
    "brows " + L.brows.shape + ", " + L.brows.thickness,
    "makeup: " + [M.base, M.blush && "blush " + M.blush, M.eyeshadow, M.eyeliner, M.lashes, "lips " + M.lips].filter((x) => x && !/none/i.test(x)).join(", "),
    L.skin.finish + " skin",
    "wearing " + W.key_pieces.join(", ") + ", " + W.shoes + ", " + W.jewellery,
    L.pose, L.mood.expression + ", " + L.mood.gaze,
    L.set.location + ", " + L.set.dressing.join(", "),
    C.framing + ", " + C.lens + " lens, " + C.angle + ", " + C.film,
    L.light.setup + ", " + L.light.quality,
    L.motion === "still" ? "" : L.motion,
    "colour grade: " + L.grade,
  ].filter(Boolean).join(". ") + ".";
}

function photosFor(icon) {
  const [name, wiki] = icon;
  const list = photos[name] || photos[wiki] || [];
  return list.map((p) => ({ src: p.src, w: p.w, h: p.h, file: p.file, license: p.license, author: p.author,
    page: "https://commons.wikimedia.org/wiki/File:" + encodeURIComponent(p.file.replace(/ /g, "_")) }));
}

const seenSlug = {};
const lib = looks.map((L, k) => {
  if (seenSlug[L.slug]) throw new Error("Duplicate slug " + L.slug);
  seenSlug[L.slug] = 1;
  if (L.icons.length !== 3) throw new Error(L.slug + " needs 3 icons");
  const name = "icon-" + L.slug;
  const tags = ["icons", L.decade].concat(L.wardrobe.style.filter((s) => s !== L.decade)).slice(0, 6);
  const data = blocksFor(L);
  const blocks = ORDER.map((type) => Blocks.validate({ type, name, version: 1, title: L.title + " · " + (type === "wardrobe" ? "outfit" : type), author: AUTHOR,
    data: data[type], tags, likeness: type === "face" ? "invented" : undefined }));
  // validate() trims anything over a limit, so check nothing was lost on the way.
  blocks.forEach((b) => Object.keys(data[b.type]).forEach((f) => {
    const a = data[b.type][f], v = b.data[f];
    if (typeof a === "string" && a.replace(/\s+/g, " ").trim() !== v) throw new Error("Field trimmed: " + b.address + " " + f);
  }));
  const icons = L.icons.map((ic) => ({ name: ic[0], wiki: "https://en.wikipedia.org/wiki/" + encodeURIComponent(ic[1].replace(/ /g, "_")), known_for: ic[2], photos: photosFor(ic) }));
  icons.forEach((ic) => { if (!ic.photos.length) console.warn("No photo for " + ic.name); });
  const spec = {
    persona_look: 1, name, title: L.title, era: L.era, decade: L.decade, summary: L.summary,
    inspired_by: icons.map((i) => i.name),
    likeness: "invented: this face is original and is not meant to look like any of the women above",
    face: L.face, hair: L.hair, brows: L.brows, makeup: L.makeup, skin: L.skin, body: L.body, wardrobe: L.wardrobe,
    pose: L.pose, mood: L.mood, camera: L.camera, light: L.light, set: L.set, motion: L.motion, colour_grade: L.grade,
    prompt: prompt(L), negative_prompt: ["looks like a real person or celebrity"].concat(L.negative).join(", "),
    blocks: ORDER.reduce((o, t) => { o[t] = t + "@" + name + "/v1"; return o; }, {}),
  };
  return { n: k + 1, name, slug: L.slug, title: L.title, era: L.era, decade: L.decade, summary: L.summary, tags, palette: L.wardrobe.palette,
    icons, b: blocks.reduce((o, b) => { o[b.type] = b.data; return o; }, {}), spec, _blocks: blocks };
});
const reserved = JSON.parse(fs.readFileSync(path.join(root, "templates/blocks.json"), "utf8")).blocks.map((b) => b.type + "@" + b.name);
lib.forEach((l) => l._blocks.forEach((b) => { if (reserved.indexOf(b.type + "@" + b.name) > -1) throw new Error("Name taken: " + b.address); }));

fs.writeFileSync(path.join(root, "templates/icons.json"), JSON.stringify({
  about: "Persona House 'Icons by era': the defining beauty looks of the last 50 years. Generated by scripts/build-icons.js from templates/icons/. Photos load from Wikimedia Commons with author and licence; faces in the JSON are invented.",
  author: AUTHOR, format: "templates/block-template.json",
  looks: lib.map((l) => { const o = Object.assign({}, l); delete o._blocks; return o; }),
}) + "\n");

const q = (s) => (s == null ? "null" : "'" + String(s).replace(/'/g, "''") + "'");
const rows = [];
lib.forEach((l) => l._blocks.forEach((b) => rows.push("  (" + [q(b.address), q(b.type), q(b.name), b.version, q(b.title), q(JSON.stringify(b.data)) + "::jsonb",
  "null", "array[" + b.tags.map(q).join(",") + "]::text[]", "null", q(b.type === "face" ? "invented" : null), q(AUTHOR)].join(", ") + ")")));
fs.writeFileSync(path.join(root, "supabase/icons-by-era.sql"), `-- Persona House "Icons by era": ${lib.length} looks, ${rows.length} blocks.
-- Run once in Supabase (SQL Editor > New query > paste > Run), after supabase/character-blocks.sql.
-- Safe to run again: it updates the rows instead of adding copies.
-- Generated by scripts/build-icons.js. The blocks show up in Studio > Combine for everyone, by "Persona House".

insert into public.blocks (address, type, name, version, title, data, preview_url, tags, remix_of, likeness, author_name) values
${rows.join(",\n")}
on conflict (address) do update set title = excluded.title, data = excluded.data, tags = excluded.tags, author_name = excluded.author_name;

-- Check: should show ${lib.length} looks and ${rows.length} blocks.
select count(distinct name) as looks, count(*) as blocks from public.blocks where name like 'icon-%' and author_name = '${AUTHOR}';
`);
console.log(lib.length + " looks, " + rows.length + " blocks, " + lib.reduce((a, l) => a + l.icons.reduce((b, i) => b + i.photos.length, 0), 0) + " photos.");
