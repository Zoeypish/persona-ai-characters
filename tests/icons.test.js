// Checks "Icons by era": every look has all 11 blocks and they survive validation, the face is invented and never names
// one of the icons, every icon links to Wikipedia, and every photo is a credited Wikimedia Commons image.
"use strict";
const assert = require("assert");
const Blocks = require("../lib/blocks.js");
const lib = require("../templates/icons.json");
const house = require("../templates/library.json").looks.map((l) => l.name);
let n = 0, photos = 0;
assert(lib.looks.length >= 20, "at least 20 looks");
lib.looks.forEach((l) => {
  assert(/^icon-[a-z0-9-]+$/.test(l.name) && house.indexOf(l.name) < 0, "own name for " + l.name);
  assert.strictEqual(Object.keys(l.b).length, 11, "11 blocks for " + l.name);
  assert.strictEqual(l.icons.length, 3, "3 icons for " + l.name);
  const names = l.icons.map((i) => i.name.toLowerCase().split(" ").pop());
  const faceText = JSON.stringify(l.b.face).toLowerCase() + JSON.stringify(l.spec.face).toLowerCase();
  names.forEach((s) => assert(!new RegExp("\\b" + s + "\\b").test(faceText), "face of " + l.name + " doesn't name " + s));
  assert(/invented/.test(l.spec.likeness), "spec says invented");
  Object.keys(l.b).forEach((t) => {
    const b = Blocks.validate({ type: t, name: l.name, version: 1, title: l.title, author: lib.author, data: l.b[t], likeness: t === "face" ? "invented" : undefined });
    assert.deepStrictEqual(b.data, l.b[t], "data survives validation for " + b.address);
    if (t === "face") assert.strictEqual(b.likeness, "invented");
    n++;
  });
  l.icons.forEach((i) => {
    assert(/^https:\/\/en\.wikipedia\.org\/wiki\//.test(i.wiki), "wiki link for " + i.name);
    assert(i.photos.length >= 1, "a photo of " + i.name);
    i.photos.forEach((p) => {
      assert(/^https:\/\/(upload|thumb)\.wikimedia\.org\/wikipedia\/commons\//.test(p.src), "commons photo " + p.src);
      assert(p.license && /^https:\/\/commons\.wikimedia\.org\/wiki\/File:/.test(p.page), "licence and file page for " + p.file);
      photos++;
    });
  });
});
console.log("icons ok: " + lib.looks.length + " looks, " + n + " blocks, " + photos + " photos");
