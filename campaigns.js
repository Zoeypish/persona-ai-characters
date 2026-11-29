// Campaigns (admin): make Pinterest-quality campaign images for a brand's products.
// lib/marketing.js reads each product, matches Library looks (templates/library.json) and writes the prompt;
// api/generate makes the image (one per request, inside the free daily limit); kept images are saved hidden
// in persona_product_shots (supabase/marketing-images.sql), linked to the product, and switched live for the Lookbook.
(function () {
  "use strict";
  var PAGE = 24;
  var GROUPS = [
    ["all", "All"], ["dress", "Dresses"], ["top", "Tops"], ["knit", "Knits"], ["outer", "Jackets & coats"],
    ["bottom", "Trousers & skirts"], ["set", "Sets"], ["bag", "Bags"], ["shoes", "Shoes"], ["jewelry", "Jewellery"], ["more", "More"],
  ];
  function group(cat) {
    return { dress: "dress", top: "top", knit: "knit", jacket: "outer", coat: "outer", pants: "bottom", skirt: "bottom", shorts: "bottom",
      set: "set", jumpsuit: "set", bag: "bag", shoes: "shoes", jewelry: "jewelry" }[cat] || "more";
  }
  var TYPE_LABEL = { face: "Face", hair: "Hair", body: "Body", camera: "Camera", pose: "Pose", location: "Location", light: "Light", scene: "Props", motion: "Motion", mood: "Mood" };
  var S = { lib: null, status: null, admin: false, brands: [], brand: null, products: [], q: "", cat: "all", shown: PAGE,
    sel: null, plan: null, n: 2, shots: {}, trays: {}, busy: false, stop: false };
  var $ = function (id) { return document.getElementById(id); };
  var sb = window.Studio && Studio.client;

  // ---------- server ----------
  function token() {
    return sb ? sb.auth.getSession().then(function (r) { return r.data.session ? r.data.session.access_token : null; }) : Promise.resolve(null);
  }
  function api(method, payload) {
    return token().then(function (t) {
      var h = { "Content-Type": "application/json" };
      if (t) h.Authorization = "Bearer " + t;
      return fetch("api/generate", { method: method, headers: h, body: payload ? JSON.stringify(payload) : undefined });
    }).then(function (r) {
      return r.text().then(function (txt) {
        var d = null; try { d = JSON.parse(txt); } catch (e) {}
        if (!r.ok) throw new Error((d && d.error && d.error.message) || "Something went wrong (" + r.status + ").");
        return d;
      });
    });
  }
  function left() {
    var s = S.status;
    if (!s || !s.ready) return 0;
    if (!s.usage) return 8;
    var site = s.limits.site - s.usage.site_used;
    return Math.max(0, S.admin ? site : Math.min(site, s.limits.per_creator - s.usage.user_used));
  }
  function statusLine() {
    var s = S.status, el = $("cmp-status");
    if (!s) return;
    if (!s.ready) { el.innerHTML = esc(s.message || "Image generation isn't switched on yet."); return; }
    el.innerHTML = '<b>' + esc(s.model.name) + '</b>' + (s.model.refs ? " · sees the product photo" : " · reads the product as words") +
      (s.usage ? ' · <span>' + left() + ' images left today</span> (resets at midnight UTC)' : "") +
      (S.admin ? "" : ' · <span class="err">Only Persona admins can make campaign images.</span>');
  }

  // ---------- data ----------
  function loadBrands() {
    var out = {}, page = 0;
    function next() {
      return sb.from("persona_products").select("store").eq("available", true).range(page * 1000, page * 1000 + 999).then(function (r) {
        if (r.error) throw r.error;
        (r.data || []).forEach(function (x) { out[x.store] = (out[x.store] || 0) + 1; });
        page++;
        if ((r.data || []).length === 1000 && page < 12) return next();
      });
    }
    return next().then(function () {
      return Object.keys(out).sort(function (a, b) { return a.localeCompare(b); }).map(function (k) { return { store: k, n: out[k] }; });
    });
  }
  function loadProducts(store) {
    return sb.from("persona_products")
      .select("id,store,title,product_type,tags,colour,description,image,link,price,sale_price,currency,price_usd,sale_price_usd")
      .eq("store", store).eq("available", true).order("published_at", { ascending: false, nullsFirst: false }).limit(1000)
      .then(function (r) {
        if (r.error) throw r.error;
        return (r.data || []).map(function (p) { p._r = Marketing.read(p); return p; });
      });
  }
  function loadShots(store) {
    return sb.from("persona_product_shots").select("id,product_id,url,path,live,model,created_at").eq("store", store).order("created_at", { ascending: false }).limit(1000)
      .then(function (r) {
        S.shots = {};
        if (r.error) { S.shotsError = /persona_product_shots/.test(r.error.message) ? "Saving campaign images isn't switched on yet. Run supabase/marketing-images.sql in Supabase." : r.error.message; return; }
        S.shotsError = null;
        (r.data || []).forEach(function (x) { (S.shots[x.product_id] = S.shots[x.product_id] || []).push(x); });
      });
  }

  // ---------- list ----------
  function price(p) {
    var v = p.sale_price_usd || p.price_usd, cur = p.price_usd != null ? "USD" : p.currency;
    var n = p.price_usd != null ? v : (p.sale_price || p.price);
    if (n == null) return "";
    try { return new Intl.NumberFormat(undefined, { style: "currency", currency: cur || "USD", maximumFractionDigits: 0 }).format(n); } catch (e) { return n + " " + (cur || ""); }
  }
  function visible() {
    var q = S.q.toLowerCase().split(/\s+/).filter(Boolean);
    return S.products.filter(function (p) {
      if (!p._r.worn) return false;
      if (S.cat !== "all" && group(p._r.category) !== S.cat) return false;
      if (!q.length) return true;
      var hay = (p.title + " " + (p.product_type || "") + " " + p._r.colours.join(" ") + " " + p._r.materials.join(" ")).toLowerCase();
      return q.every(function (w) { return hay.indexOf(w) > -1; });
    });
  }
  function renderCats() {
    var counts = {};
    S.products.forEach(function (p) { if (p._r.worn) { var g = group(p._r.category); counts[g] = (counts[g] || 0) + 1; counts.all = (counts.all || 0) + 1; } });
    $("cmp-cats").innerHTML = GROUPS.filter(function (g) { return counts[g[0]]; }).map(function (g) {
      return '<button class="chip' + (S.cat === g[0] ? " on" : "") + '" data-cat="' + g[0] + '">' + g[1] + ' <small>' + counts[g[0]] + '</small></button>';
    }).join("");
  }
  function renderList() {
    var list = visible(), skipped = S.products.filter(function (p) { return !p._r.worn; }).length;
    $("cmp-count").textContent = list.length + " pieces" + (skipped ? " · " + skipped + " things nobody wears (gifts, homeware, kids) are hidden" : "");
    $("cmp-grid").innerHTML = list.slice(0, S.shown).map(function (p) {
      var n = (S.shots[p.id] || []).length, live = (S.shots[p.id] || []).filter(function (x) { return x.live; }).length;
      return '<button class="cmp-card' + (S.sel && S.sel.id === p.id ? " on" : "") + '" data-id="' + p.id + '">' +
        '<span class="cmp-ph">' + (p.image ? '<img src="' + esc(p.image) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : "") +
        (n ? '<em>' + n + (live ? " · " + live + " live" : "") + '</em>' : "") + '</span>' +
        '<span class="cmp-name">' + esc(p.title) + '</span><span class="muted">' + esc(p._r.noun) + (price(p) ? " · " + price(p) : "") + '</span></button>';
    }).join("") || '<p class="muted">Nothing matches.</p>';
    $("cmp-more").hidden = list.length <= S.shown;
    renderBatch(list);
  }

  // ---------- one product ----------
  function chips(r) {
    var bits = [cap(r.noun)].concat(r.colours, r.materials, r.details.slice(0, 4), r.styles.slice(0, 3));
    bits.push("worn by an invented " + r.gender);
    return bits.map(function (b) { return '<span class="cmp-chip">' + esc(b) + '</span>'; }).join("");
  }
  function cap(s) { return String(s).charAt(0).toUpperCase() + String(s).slice(1); }
  function family() { return S.status && S.status.model ? S.status.model.family : "flux"; }
  function makePlan() {
    var p = S.sel;
    S.plan = Marketing.plan(p, S.lib, { n: S.n, family: family(), refs: !!(S.status && S.status.model && S.status.model.refs) });
  }
  function renderDetail() {
    var p = S.sel, el = $("cmp-detail");
    if (!p) { el.innerHTML = '<p class="muted">Pick a product to see what the engine chooses.</p>'; return; }
    var pl = S.plan, r = pl.product, b = pl.brand;
    var h = '<div class="cmp-prod"><span class="cmp-prodph">' + (p.image ? '<img src="' + esc(p.image) + '" alt="" referrerpolicy="no-referrer" onerror="this.remove()">' : "") + '</span>' +
      '<div><div class="eyebrow">' + esc(p.store) + '</div><h2>' + esc(p.title) + '</h2><p class="muted">' + esc(price(p)) +
      (p.link ? ' · <a href="' + esc(p.link) + '" target="_blank" rel="noopener">View at the store</a>' : "") + '</p>' +
      '<div class="cmp-chips">' + chips(r) + '</div>' +
      (b ? '<p class="cmp-brand"><b>' + esc(p.store) + ' look:</b> ' + esc(b.note) + '.</p>' : '<p class="cmp-brand muted">No brand profile yet, so the product\'s own words set the style.</p>') +
      '</div></div>';
    if (pl.skip) { el.innerHTML = h + '<p class="ct-msg err">' + esc(pl.skip) + '</p>'; return; }

    h += '<h3>Best Library looks for this piece</h3><ol class="cmp-looks">' + pl.ranked.slice(0, 5).map(function (x) {
      return '<li><span class="cmp-score">' + x.score + '</span><div><a href="library.html?q=' + x.name + '" target="_blank">' + esc(x.title) + '</a> <small class="muted">' + x.name + '</small>' +
        '<p class="muted">' + esc(x.why.join(" · ") || "general fit") + '</p></div></li>';
    }).join("") + '</ol>';

    h += '<div class="cmp-shots-head"><h3>Set-ups</h3><label class="ct-field"><span>How many</span><select id="cmp-n">' +
      [1, 2, 3, 4].map(function (n) { return '<option' + (n === S.n ? " selected" : "") + '>' + n + '</option>'; }).join("") + '</select></label>' +
      '<button class="btn" id="cmp-all" type="button"' + (S.admin && left() ? "" : " disabled") + '>Make ' + (S.n === 1 ? "the image" : "all " + S.n) + '</button>' +
      '<button class="btn ghost" id="cmp-stop" type="button" hidden>Stop</button></div><p class="ct-msg" id="cmp-msg"></p>';
    h += pl.shots.map(function (s, i) {
      return '<article class="cmp-shot"><header><b>' + esc(s.label) + '</b><button class="btn ghost" data-make="' + i + '" type="button"' + (S.admin && left() ? "" : " disabled") + '>Make image</button></header>' +
        '<table class="cmp-blocks">' + s.picks.map(function (k) {
          var src = k.look ? '<a href="library.html?q=' + k.look + '" target="_blank">' + esc(k.address) + '</a>' : '<span>' + esc(k.address) + '</span>';
          return '<tr><th>' + TYPE_LABEL[k.type] + '</th><td>' + esc(Marketing.blockText(k) || "—") + '<small>' + src + ' · ' + esc(k.reason) + '</small></td></tr>';
        }).join("") + '</table>' +
        '<details class="cmp-prompt"><summary>Prompt (' + s.prompt.length + ' characters, you can edit it)</summary><textarea data-prompt="' + i + '" rows="9">' + esc(s.prompt) + '</textarea></details></article>';
    }).join("");
    h += '<div id="cmp-tray"></div><div id="cmp-saved"></div>';
    el.innerHTML = h;
    $("cmp-n").onchange = function () { S.n = +this.value; makePlan(); renderDetail(); };
    $("cmp-all").onclick = function () { make(S.plan.shots.map(function (s, i) { return i; })); };
    $("cmp-stop").onclick = function () { S.stop = true; this.disabled = true; };
    el.querySelectorAll("[data-make]").forEach(function (b) { b.onclick = function () { make([+b.dataset.make]); }; });
    el.querySelectorAll("[data-prompt]").forEach(function (t) { t.oninput = function () { S.plan.shots[+t.dataset.prompt].prompt = t.value; }; });
    renderTray(); renderSaved();
  }
  function say(t, bad) { var m = $("cmp-msg"); if (m) { m.textContent = t || ""; m.className = "ct-msg" + (bad ? " err" : ""); } }
  function lock(on) {
    S.busy = on;
    document.querySelectorAll("#cmp-all,[data-make],#cmp-batch-go").forEach(function (b) { b.disabled = on || !S.admin || !left(); });
    var st = $("cmp-stop"); if (st) { st.hidden = !on; st.disabled = false; }
    var bs = $("cmp-batch-stop"); if (bs) { bs.hidden = !on; bs.disabled = false; }
  }

  function b64ToBlob(b64, mime) {
    var bin = atob(b64), u8 = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i);
    return new Blob([u8], { type: mime });
  }
  // One image for one shot of one product.
  function makeOne(p, shot) {
    return api("POST", { product: p.id, prompt: shot.prompt, references: shot.references }).then(function (d) {
      if (S.status) { S.status.usage = d.usage; S.status.limits = d.limits; }
      statusLine();
      var blob = b64ToBlob(d.image, d.mime);
      return { blob: blob, url: URL.createObjectURL(blob), prompt: shot.prompt, recipe: shot.recipe, label: shot.label, model: d.model.name, ref: !!d.used_reference, keep: true };
    });
  }
  function make(idx) {
    if (S.busy) return;
    var p = S.sel, tray = S.trays[p.id] = S.trays[p.id] || [];
    var room = left();
    if (!room) { say("No images left today. They reset at midnight UTC.", true); return; }
    idx = idx.slice(0, room);
    lock(true); S.stop = false;
    var done = 0, fail = null;
    idx.reduce(function (pr, i, k) {
      return pr.then(function () {
        if (S.stop || fail) return;
        say("Making image " + (k + 1) + " of " + idx.length + "… (about 5 seconds each)");
        return makeOne(p, S.plan.shots[i]).then(function (t) { done++; tray.unshift(t); if (S.sel === p) renderTray(); }, function (e) { fail = e; });
      });
    }, Promise.resolve()).then(function () {
      lock(false);
      say(fail ? (done ? done + " made. Then: " : "") + fail.message : (S.stop ? "Stopped after " + done + "." : done + (done === 1 ? " image" : " images") + " ready. Untick any you don't want, then save."), !!fail);
      S.stop = false;
    });
  }

  function renderTray() {
    var el = $("cmp-tray"); if (!el || !S.sel) return;
    var tray = S.trays[S.sel.id] || [];
    if (!tray.length) { el.innerHTML = ""; return; }
    var kept = tray.filter(function (t) { return t.keep; }).length;
    el.innerHTML = '<h3>New images</h3><div class="gen-grid">' + tray.map(function (t, i) {
      return '<figure class="gen-item' + (t.keep ? " on" : "") + '"><img src="' + t.url + '" alt="Campaign image ' + (i + 1) + '">' +
        '<figcaption><label><input type="checkbox" data-keep="' + i + '"' + (t.keep ? " checked" : "") + '> Keep</label><small class="muted">' + esc(t.label) + '</small></figcaption></figure>';
    }).join("") + '</div><div class="gen-save"><button class="btn" id="cmp-save" type="button"' + (kept ? "" : " disabled") + '>Save ' + kept + ' (hidden)</button>' +
      '<button class="linkbtn" id="cmp-clear" type="button">Discard the rest</button><small class="muted">Saved hidden with an AI label and the prompt as origin record. Switch live below when you like them.</small></div>' +
      '<p class="ct-msg" id="cmp-savemsg"></p>';
    el.querySelectorAll("[data-keep]").forEach(function (cb) { cb.onchange = function () { tray[+cb.dataset.keep].keep = cb.checked; renderTray(); }; });
    $("cmp-clear").onclick = function () { for (var i = tray.length - 1; i >= 0; i--) if (!tray[i].keep) { URL.revokeObjectURL(tray[i].url); tray.splice(i, 1); } renderTray(); };
    $("cmp-save").onclick = function () {
      var btn = this, msg = $("cmp-savemsg"), p = S.sel, keep = tray.filter(function (t) { return t.keep; });
      btn.disabled = true; msg.textContent = "Saving " + keep.length + "…"; msg.className = "ct-msg";
      keep.reduce(function (pr, t) {
        return pr.then(function () { return save(p, t); }).then(function () { var i = tray.indexOf(t); if (i >= 0) { URL.revokeObjectURL(t.url); tray.splice(i, 1); } });
      }, Promise.resolve()).then(function () {
        renderTray(); renderSaved(); renderList();
      }, function (e) { btn.disabled = false; msg.textContent = e.message; msg.className = "ct-msg err"; });
    };
  }
  function save(p, t) {
    var path = "products/" + p.id + "/" + Date.now() + "-" + Math.floor(Math.random() * 1e6) + ".jpg";
    return sb.storage.from("character-images").upload(path, t.blob, { contentType: t.blob.type || "image/jpeg" }).then(function (r) {
      if (r.error) throw r.error;
      var url = sb.storage.from("character-images").getPublicUrl(path).data.publicUrl;
      return sb.from("persona_product_shots").insert({ product_id: p.id, store: p.store, url: url, path: path, live: false, model: t.model,
        prompt: t.prompt.slice(0, 4000), recipe: t.recipe, used_reference: t.ref }).select("id,product_id,url,path,live,model,created_at").single();
    }).then(function (r) {
      if (r.error) {
        sb.storage.from("character-images").remove([path]);
        throw new Error(/persona_product_shots/.test(r.error.message) ? "Saving campaign images isn't switched on yet. Run supabase/marketing-images.sql in Supabase." : r.error.message);
      }
      (S.shots[p.id] = S.shots[p.id] || []).unshift(r.data);
    });
  }
  function renderSaved() {
    var el = $("cmp-saved"); if (!el || !S.sel) return;
    var list = S.shots[S.sel.id] || [];
    if (S.shotsError) { el.innerHTML = '<p class="ct-msg err">' + esc(S.shotsError) + '</p>'; return; }
    if (!list.length) { el.innerHTML = ""; return; }
    el.innerHTML = '<h3>Saved for this product</h3><div class="gen-grid">' + list.map(function (x) {
      return '<figure class="gen-item' + (x.live ? " on" : "") + '"><img src="' + esc(x.url) + '" alt="" loading="lazy"><figcaption>' +
        '<label><input type="checkbox" data-live="' + x.id + '"' + (x.live ? " checked" : "") + (S.admin ? "" : " disabled") + '> Live in Lookbook</label>' +
        (S.admin ? '<button class="linkbtn" data-del="' + x.id + '" type="button">Delete</button>' : "") + '</figcaption></figure>';
    }).join("") + '</div>';
    el.querySelectorAll("[data-live]").forEach(function (cb) {
      cb.onchange = function () {
        var x = list.filter(function (s) { return s.id === +cb.dataset.live; })[0];
        sb.from("persona_product_shots").update({ live: cb.checked }).eq("id", x.id).then(function (r) {
          if (r.error) { cb.checked = !cb.checked; alertMsg(r.error.message); return; }
          x.live = cb.checked; renderSaved(); renderList();
        });
      };
    });
    el.querySelectorAll("[data-del]").forEach(function (b) {
      b.onclick = function () {
        var x = list.filter(function (s) { return s.id === +b.dataset.del; })[0];
        if (b.dataset.sure !== "1") { b.dataset.sure = "1"; b.textContent = "Delete for good?"; return; }
        sb.from("persona_product_shots").delete().eq("id", x.id).then(function (r) {
          if (r.error) { alertMsg(r.error.message); return; }
          if (x.path) sb.storage.from("character-images").remove([x.path]);
          list.splice(list.indexOf(x), 1); renderSaved(); renderList();
        });
      };
    });
  }
  function alertMsg(t) { var m = $("cmp-msg"); if (m) { m.textContent = t; m.className = "ct-msg err"; } }

  // ---------- batch ----------
  function renderBatch(list) {
    var el = $("cmp-batch"); if (!el) return;
    var todo = list.filter(function (p) { return !(S.shots[p.id] || []).length; });
    var room = left();
    el.innerHTML = '<h3>Batch</h3><p class="muted">One image each for the next products in this list that have no saved image yet. Every image is saved hidden for you to review.</p>' +
      '<div class="gen-row"><label class="ct-field"><span>How many products</span><select id="cmp-bn">' +
      [3, 5, 10, 20, 40].map(function (n) { return '<option value="' + n + '"' + (n === (S.bn || 5) ? " selected" : "") + '>' + n + '</option>'; }).join("") + '</select></label>' +
      '<button class="btn" id="cmp-batch-go" type="button"' + (S.admin && room && todo.length && !S.busy ? "" : " disabled") + '>Start batch</button>' +
      '<button class="btn ghost" id="cmp-batch-stop" type="button" hidden>Stop</button></div>' +
      '<p class="ct-msg" id="cmp-bmsg">' + (todo.length ? todo.length + " without an image · " + room + " images left today" : "Every product here has an image.") + '</p>';
    $("cmp-bn").onchange = function () { S.bn = +this.value; };
    $("cmp-batch-go").onclick = function () { batch(todo.slice(0, Math.min(S.bn || 5, left()))); };
    $("cmp-batch-stop").onclick = function () { S.stop = true; this.disabled = true; };
  }
  function batch(items) {
    if (S.busy || !items.length) return;
    lock(true); S.stop = false;
    var done = 0, fail = null, msg = function (t, bad) { var m = $("cmp-bmsg"); if (m) { m.textContent = t; m.className = "ct-msg" + (bad ? " err" : ""); } };
    items.reduce(function (pr, p, k) {
      return pr.then(function () {
        if (S.stop || fail) return;
        msg("Making " + (k + 1) + " of " + items.length + ": " + p.title + "…");
        var pl = Marketing.plan(p, S.lib, { n: 1, family: family(), refs: !!(S.status.model && S.status.model.refs) });
        if (!pl.shots.length) return;
        return makeOne(p, pl.shots[0]).then(function (t) { return save(p, t).then(function () { URL.revokeObjectURL(t.url); done++; }); }, function (e) { fail = e; });
      });
    }, Promise.resolve()).then(function () {
      lock(false); renderList();
      msg(fail ? (done ? done + " saved. Then: " : "") + fail.message : done + " saved hidden. Open a product to review and switch them live.", !!fail);
      S.stop = false;
    });
  }

  // ---------- wiring ----------
  function choose(p) {
    S.sel = p; makePlan(); renderDetail(); renderList();
    if (window.innerWidth < 900) $("cmp-detail").scrollIntoView({ behavior: "smooth" });
  }
  function openBrand(store) {
    S.brand = store; S.sel = null; S.cat = "all"; S.q = ""; $("cmp-q").value = ""; S.shown = PAGE;
    try { localStorage.setItem("persona-campaign-brand", store); } catch (e) {}
    $("cmp-grid").innerHTML = '<p class="muted">Loading ' + esc(store) + '…</p>';
    renderDetail();
    return Promise.all([loadProducts(store), loadShots(store)]).then(function (r) {
      S.products = r[0]; renderCats(); renderList();
      var want = +new URLSearchParams(location.search).get("product");
      var hit = want && S.products.filter(function (p) { return p.id === want; })[0];
      if (hit) choose(hit);
    });
  }
  function start() {
    if (!sb) { $("cmp-status").textContent = "Campaigns work on the live site, where the product catalogue is."; return; }
    Promise.all([
      fetch("templates/library.json").then(function (r) { return r.json(); }),
      Studio.isAdmin(),
      api("GET").catch(function (e) { return { ready: false, message: e.message }; }),
      loadBrands(),
    ]).then(function (r) {
      S.lib = r[0]; S.admin = r[1]; S.status = r[2]; S.brands = r[3];
      statusLine();
      $("cmp-tools").hidden = false; $("cmp-wrap").hidden = false;
      var saved = null; try { saved = localStorage.getItem("persona-campaign-brand"); } catch (e) {}
      var want = new URLSearchParams(location.search).get("brand") || saved;
      var first = S.brands.filter(function (b) { return b.store === want; })[0] || S.brands[0];
      $("cmp-brand").innerHTML = S.brands.map(function (b) {
        return '<option value="' + esc(b.store) + '"' + (first && b.store === first.store ? " selected" : "") + '>' + esc(b.store) + ' (' + b.n + ')' + (Marketing.brand(b.store) ? "" : " · no profile") + '</option>';
      }).join("");
      $("cmp-brand").onchange = function () { openBrand(this.value); };
      if (first) return openBrand(first.store);
    }).catch(function (e) { $("cmp-status").textContent = "Couldn't load the catalogue: " + e.message; });

    $("cmp-q").addEventListener("input", function () { var v = this.value; clearTimeout(S.t); S.t = setTimeout(function () { S.q = v.trim(); S.shown = PAGE; renderList(); }, 150); });
    $("cmp-cats").addEventListener("click", function (e) { var b = e.target.closest("[data-cat]"); if (!b) return; S.cat = b.dataset.cat; S.shown = PAGE; renderCats(); renderList(); });
    $("cmp-grid").addEventListener("click", function (e) {
      var b = e.target.closest("[data-id]"); if (!b || S.busy) return;
      var p = S.products.filter(function (x) { return x.id === +b.dataset.id; })[0]; if (p) choose(p);
    });
    $("cmp-more").onclick = function () { S.shown += PAGE; renderList(); };
  }
  start();
})();
