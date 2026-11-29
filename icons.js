// Icons by era: one card per era look. Shows up to three freely licensed photos of each of the three women who made
// the look famous (loaded from Wikimedia Commons, credited), the full look JSON, and the look as copyable blocks.
// The face block is invented in every look. Data: templates/icons.json (built by scripts/build-icons.js).
(function () {
  var ORDER = ["face", "body", "hair", "wardrobe", "camera", "light", "location", "scene", "motion", "mood", "pose"];
  var LABEL = { face: "Face", body: "Body", hair: "Hair", wardrobe: "Outfit", camera: "Camera", light: "Light", location: "Location",
    scene: "Scene", motion: "Motion", mood: "Mood", pose: "Pose" };
  var DECADES = ["70s", "80s", "90s", "2000s", "2010s", "2020s"];
  var AUTHOR = "Persona House", INBOX = "persona-combine-inbox";
  var S = { looks: [], q: "", decade: "all" };
  var grid = document.getElementById("ic-grid");

  function h(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function byN(n) { return S.looks.filter(function (l) { return l.n === n; })[0]; }
  function lookOf(el) { var c = el.closest(".ic-card"); return c && byN(+c.dataset.n); }

  // Same portable shape as templates/block-template.json, so Studio > Combine can paste it.
  function block(look, type) {
    var o = { persona_block: 1, address: type + "@" + look.name + "/v1", type: type, name: look.name, version: 1,
      title: look.title + " · " + (LABEL[type] || type).toLowerCase(), author: AUTHOR, preview: null, data: look.b[type], remix_of: null,
      tags: look.tags.map(function (t) { return t.replace(/\s+/g, "-"); }) };
    if (type === "face") o.likeness = "invented";
    return o;
  }
  function recipe(look) {
    var r = { persona_character: 1, name: look.title + " (" + look.era + ")", blocks: {}, remix_of: null, included: [], look: look.spec };
    ORDER.forEach(function (t) { if (look.b[t]) { r.blocks[t] = t + "@" + look.name + "/v1"; r.included.push(block(look, t)); } });
    return r;
  }

  function copy(btn, text) {
    function done() { var t = btn.textContent; btn.textContent = "Copied"; btn.classList.add("ok"); setTimeout(function () { btn.textContent = t; btn.classList.remove("ok"); }, 1400); }
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, function () { fallback(text); done(); });
    else { fallback(text); done(); }
  }
  function fallback(text) {
    var ta = document.createElement("textarea"); ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
    document.body.appendChild(ta); ta.select(); try { document.execCommand("copy"); } catch (e) {} ta.remove();
  }
  function download(name, obj) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" }));
    a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  }

  function matches(look) {
    if (S.decade !== "all" && look.decade !== S.decade) return false;
    if (!S.q) return true;
    var hay = (look.title + " " + look.era + " " + look.summary + " " + look.icons.map(function (i) { return i.name; }).join(" ") + " " + JSON.stringify(look.spec)).toLowerCase();
    return S.q.split(/\s+/).every(function (w) { return hay.indexOf(w) > -1; });
  }

  function credit(p) { return (p.author ? p.author : "Unknown author") + (p.license ? " · " + p.license : "") + " · Wikimedia Commons"; }
  function iconRow(ic) {
    var shots = ic.photos.map(function (p) {
      return '<a class="ic-shot" href="' + h(p.page) + '" target="_blank" rel="noopener" title="' + h(ic.name + ". Photo: " + credit(p)) + '">' +
        '<img src="' + h(p.src) + '" alt="' + h(ic.name) + '" loading="lazy" referrerpolicy="no-referrer"></a>';
    }).join("");
    for (var i = ic.photos.length; i < 3; i++) shots += '<a class="ic-shot ic-more" href="' + h(ic.wiki) + '" target="_blank" rel="noopener">More on Wikipedia</a>';
    return '<div class="ic-icon"><div class="ic-who"><a href="' + h(ic.wiki) + '" target="_blank" rel="noopener">' + h(ic.name) + '</a>' +
      '<span>' + h(ic.known_for) + '</span></div><div class="ic-shots">' + shots + '</div></div>';
  }

  function card(look) {
    var rows = ORDER.filter(function (t) { return look.b[t]; }).map(function (t) {
      return '<details class="lib-blob" data-type="' + t + '"><summary><span class="lib-blob-name">' + LABEL[t] + '</span>' +
        '<span class="lib-blob-view">View JSON</span><button class="lib-copy" data-copy="' + t + '" type="button">Copy</button></summary><pre></pre></details>';
    }).join("");
    var credits = [];
    look.icons.forEach(function (ic) { ic.photos.forEach(function (p) { credits.push('<li><a href="' + h(p.page) + '" target="_blank" rel="noopener">' + h(ic.name) + '</a>: ' + h(credit(p)) + '</li>'); }); });
    return '<article class="ic-card" data-n="' + look.n + '">' +
      '<div class="ic-top"><span class="ic-era">' + h(look.era) + '</span><button type="button" class="ic-dec" data-decade="' + h(look.decade) + '">' + h(look.decade) + '</button></div>' +
      '<h2>' + h(look.title) + '</h2>' +
      '<p class="ic-sum">' + h(look.summary) + '</p>' +
      '<div class="ic-icons">' + look.icons.map(iconRow).join("") + '</div>' +
      '<div class="lib-blobs">' +
        '<details class="lib-blob ic-full" data-type="spec"><summary><span class="lib-blob-name">Full look</span>' +
          '<span class="lib-blob-view">Every detail: hair, makeup, brows, skin, wardrobe, camera, light, set, prompt</span>' +
          '<button class="lib-copy" data-copy="spec" type="button">Copy</button></summary><pre></pre></details>' +
        rows +
      '</div>' +
      '<div class="lib-all"><button class="btn ic-combine" data-all="combine" type="button">Open in Combine</button>' +
        '<button class="chip" data-all="copy" type="button">Copy all blocks</button>' +
        '<button class="chip" data-all="download" type="button">Download .json</button></div>' +
      '<details class="ic-credits"><summary>Photo credits</summary><ul>' + credits.join("") + '</ul></details>' +
    '</article>';
  }

  function render() {
    var list = S.looks.filter(matches);
    document.getElementById("ic-count").textContent = list.length + (list.length === 1 ? " look" : " looks") + (S.decade !== "all" || S.q ? " match" : "") +
      " · " + list.length * 3 + " icons · " + list.reduce(function (a, l) { return a + Object.keys(l.b).length; }, 0) + " blocks";
    grid.innerHTML = list.length ? list.map(card).join("") : '<p class="empty-pins">No looks match that yet.</p>';
    document.getElementById("ic-chips").innerHTML = ["all"].concat(DECADES).map(function (d) {
      return '<button class="chip' + (S.decade === d ? " on" : "") + '" data-chip="' + d + '">' + (d === "all" ? "All eras" : d) + "</button>";
    }).join("");
  }

  document.addEventListener("click", function (e) {
    var t = e.target;
    if (t.dataset.copy) {
      e.preventDefault(); e.stopPropagation();
      var look = lookOf(t);
      copy(t, JSON.stringify(t.dataset.copy === "spec" ? look.spec : block(look, t.dataset.copy), null, 2));
    } else if (t.dataset.all) {
      var l = lookOf(t);
      if (t.dataset.all === "copy") copy(t, JSON.stringify(recipe(l), null, 2));
      else if (t.dataset.all === "download") download("persona-icon-" + l.slug + ".json", recipe(l));
      else if (t.dataset.all === "combine") {
        var r = recipe(l); delete r.look;
        try { localStorage.setItem(INBOX, JSON.stringify(r)); } catch (err) {}
        location.href = "studio.html";
      }
    } else if (t.dataset.chip || t.dataset.decade) {
      S.decade = t.dataset.chip || t.dataset.decade; render();
      if (t.dataset.decade) window.scrollTo({ top: 0, behavior: "smooth" });
    }
  });
  grid.addEventListener("toggle", function (e) {
    var d = e.target;
    if (!d.classList || !d.classList.contains("lib-blob") || !d.open) return;
    var pre = d.querySelector("pre"), look = lookOf(d);
    if (!pre.textContent) pre.textContent = JSON.stringify(d.dataset.type === "spec" ? look.spec : block(look, d.dataset.type), null, 2);
  }, true);
  var timer;
  document.getElementById("ic-q").addEventListener("input", function (e) {
    clearTimeout(timer);
    timer = setTimeout(function () { S.q = e.target.value.trim().toLowerCase(); render(); }, 150);
  });

  var dp = new URLSearchParams(location.search).get("era");
  if (dp && DECADES.indexOf(dp) > -1) S.decade = dp;
  fetch("templates/icons.json").then(function (r) { return r.json(); }).then(function (d) { S.looks = d.looks || []; render(); })
    .catch(function () { grid.innerHTML = '<p class="empty-pins">The looks didn\'t load. Refresh to try again.</p>'; });
})();
