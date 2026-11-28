// Shop: an image-first feed of dresses, outfits, tops and jackets from independent brands.
// Reads persona_fashion_feed (supabase/fashion-feed.sql). Until that SQL is run it reads the product
// table directly and applies the same rules in the browser (lib/fashion-rules.js).
(function () {
  var GROUPS = [["all", "All"], ["luxury", "Luxury"], ["dresses", "Dresses"], ["outfits", "Outfits"], ["tops", "Shirts & tops"], ["jackets", "Jackets"]];
  var PAGE = 40;
  var params = new URLSearchParams(location.search);
  var cat = GROUPS.some(function (g) { return g[0] === params.get("g"); }) ? params.get("g") : "all";
  var feedEl = document.getElementById("sfeed"), moreEl = document.getElementById("sfeed-more"), noteEl = document.getElementById("sfeed-note");
  var state;

  function sb() { return window.Studio ? Studio.client : null; }

  function chips() {
    document.getElementById("shop-chips").innerHTML = GROUPS.map(function (g) {
      return '<button class="chip' + (cat === g[0] ? " on" : "") + '" data-g="' + g[0] + '">' + g[1] + '</button>';
    }).join("");
  }
  document.getElementById("shop-chips").onclick = function (e) {
    var b = e.target.closest("[data-g]"); if (!b || b.dataset.g === cat) return;
    cat = b.dataset.g; history.replaceState(null, "", cat === "all" ? "shop.html" : "shop.html?g=" + cat);
    chips(); start();
  };

  // ---------- data ----------
  var fallbackAll = null;
  function fromTable(client) {
    if (!fallbackAll) {
      fallbackAll = client.from("persona_products")
        .select("id,store,store_domain,title,product_type,tags,price,sale_price,price_usd,sale_price_usd,currency,on_sale,image,images,link")
        .eq("available", true).not("image", "is", null).limit(3000)
        .then(function (r) {
          if (r.error) throw r.error;
          var byStore = {};
          (r.data || []).forEach(function (p) {
            var c = FashionRules.category(p.title, p.product_type), s = FashionRules.score(p.title, p.product_type, p.tags, (p.images || []).length);
            if (!c || s < 10) return;
            p.category = c; p._s = s; p._r = hash(p.id + new Date().toDateString());
            (byStore[p.store] = byStore[p.store] || []).push(p);
          });
          Object.keys(byStore).forEach(function (k) { byStore[k].sort(function (a, b) { return b._s - a._s || a._r - b._r; }); });
          return byStore;
        });
    }
    return fallbackAll.then(function (byStore) {
      var out = [], lists = Object.keys(byStore).sort(function (a, b) { return hash(a) - hash(b); }).map(function (k) {
        return byStore[k].filter(function (p) {
          // Before the feed SQL is run there are no brand tiers, so Luxury falls back to price.
          return cat === "all" || p.category === cat || (cat === "luxury" && (p.price_usd != null ? p.price_usd : p.price) >= 400);
        });
      });
      for (var i = 0; lists.some(function (l) { return l.length > i; }); i++) lists.forEach(function (l) { if (l[i]) out.push(l[i]); });
      return out;
    });
  }
  function hash(s) { s = String(s); var h = 2166136261; for (var i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; }

  function fetchPage(offset) {
    var client = sb();
    if (!client) return Promise.reject(new Error("offline"));
    if (state.mode === "table") return fromTable(client).then(function (all) { return all.slice(offset, offset + PAGE); });
    var args = { p_category: cat === "all" || cat === "luxury" ? null : cat, p_limit: PAGE, p_offset: offset };
    if (cat === "luxury") args.p_tier = "luxury";
    return client.rpc("persona_fashion_feed", args)
      .then(function (r) {
        if (r.error) { state.mode = "table"; return fetchPage(offset); }
        return r.data || [];
      });
  }

  // ---------- layout: big uncropped photos in a few wide columns; one brand never sits on top of itself ----------
  function cols() { var w = feedEl.clientWidth || window.innerWidth; return w < 560 ? 2 : w < 900 ? 2 : w < 1300 ? 3 : 4; }
  function img(src, w) {
    if (!src) return "";
    if (!/cdn\.shopify\.com|\/cdn\/shop\//.test(src)) return src;
    return src.replace(/([?&])width=\d+&?/, "$1").replace(/[?&]$/, "") + (src.indexOf("?") > -1 ? "&" : "?") + "width=" + w;
  }
  function measure(items) {
    return Promise.all(items.map(function (p) {
      return new Promise(function (res) {
        var im = new Image(), done = false;
        function fin(r) { if (done) return; done = true; p._ratio = r; res(); }
        im.onload = function () { fin(im.naturalWidth ? im.naturalHeight / im.naturalWidth : 1.33); };
        im.onerror = function () { p._bad = true; fin(1.33); };
        setTimeout(function () { fin(1.33); }, 5000);
        im.src = img(p.image, 700);
      });
    }));
  }
  function setup() {
    var n = cols();
    state.cols = [];
    feedEl.style.setProperty("--cols", n);
    feedEl.innerHTML = "";
    for (var i = 0; i < n; i++) { var c = document.createElement("div"); c.className = "scol"; feedEl.appendChild(c); state.cols.push({ el: c, h: 0, last: null }); }
  }
  function place(items) {
    var queue = items.filter(function (p) { return !p._bad; });
    while (queue.length) {
      var ci = 0; state.cols.forEach(function (c, j) { if (c.h < state.cols[ci].h - 0.001) ci = j; });
      var c = state.cols[ci], near = [c.last, (state.cols[ci - 1] || {}).last, (state.cols[ci + 1] || {}).last];
      var k = 0; for (var t = 0; t < Math.min(8, queue.length); t++) { if (near.indexOf(queue[t].store) < 0) { k = t; break; } }
      var p = queue.splice(k, 1)[0];
      c.el.insertAdjacentHTML("beforeend", card(p));
      c.h += p._ratio + 0.06; c.last = p.store;
      state.shown.push(p);
    }
  }
  function price(p) {
    var full = p.price_usd != null ? p.price_usd : p.price, sale = p.sale_price_usd != null ? p.sale_price_usd : p.sale_price;
    var cur = p.price_usd != null || p.currency == null ? "USD" : p.currency;
    return p.on_sale && sale != null ? '<b class="sale">' + money(sale, cur) + '</b> <s>' + money(full, cur) + '</s>' : '<b>' + money(full, cur) + '</b>';
  }
  function card(p) {
    p.title = String(p.title || "").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
    var href = "/api/go?p=" + encodeURIComponent(p.id);
    return '<a class="sitem" href="' + esc(href) + '" target="_blank" rel="noopener sponsored" title="' + esc(p.title + " · " + p.store) + '">' +
      '<span class="sitem-media" style="aspect-ratio:1/' + p._ratio.toFixed(3) + '">' +
        '<img src="' + esc(img(p.image, 700)) + '" srcset="' + esc(img(p.image, 500)) + ' 500w, ' + esc(img(p.image, 900)) + ' 900w" sizes="(max-width: 900px) 50vw, 25vw" alt="' + esc(p.title) + '" loading="lazy" decoding="async">' +
        (p.on_sale ? '<span class="sitem-tag">Sale</span>' : '') +
        '<span class="sitem-over"><span class="sitem-brand">' + esc(p.store) + '</span><span class="sitem-price">' + price(p) + '</span></span>' +
      '</span></a>';
  }

  // ---------- paging ----------
  function more() {
    if (state.busy || state.done) return;
    state.busy = true;
    var my = state;
    fetchPage(state.offset).then(function (items) {
      if (my !== state) return;
      state.offset += items.length;
      if (items.length < PAGE) state.done = true;
      return measure(items).then(function () {
        if (my !== state) return;
        place(items);
        noteEl.hidden = state.shown.length > 0;
        if (!state.shown.length) noteEl.textContent = "Nothing here yet.";
      });
    }).catch(function () {
      noteEl.hidden = false; noteEl.textContent = "The shop couldn't load. Please try again in a moment.";
      state.done = true;
    }).then(function () { if (my === state) { state.busy = false; if (!state.done && near()) more(); } });
  }
  function near() { return moreEl.getBoundingClientRect().top < window.innerHeight + 1200; }
  function start() {
    state = { offset: 0, done: false, busy: false, shown: [], mode: state ? state.mode : "rpc" };
    noteEl.hidden = true; setup(); more();
  }
  new IntersectionObserver(function (e) { if (e[0].isIntersecting) more(); }, { rootMargin: "1200px" }).observe(moreEl);
  var lastCols = null;
  window.addEventListener("resize", function () {
    var n = cols(); if (n === lastCols || !state) return; lastCols = n;
    var items = state.shown.slice(); setup(); state.shown = []; place(items);
  });
  chips(); start(); lastCols = cols();
})();
