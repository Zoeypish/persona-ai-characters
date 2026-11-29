// Lookbook: live campaign images (persona_product_shots, made on the Campaigns page), each linked to its product.
// Shop goes through /api/go, so clicks are logged and the best affiliate link is used.
(function () {
  "use strict";
  var PAGE = 40, sb = window.Studio && Studio.client;
  var S = { brand: new URLSearchParams(location.search).get("brand") || null, rows: [], done: false, loading: false };
  var grid = document.getElementById("lb-grid"), more = document.getElementById("lb-more");

  function money(r) {
    var usd = r.price_usd != null, n = usd ? (r.sale_price_usd || r.price_usd) : (r.sale_price || r.price);
    if (n == null) return "";
    try { return new Intl.NumberFormat(undefined, { style: "currency", currency: usd ? "USD" : (r.currency || "USD"), maximumFractionDigits: 0 }).format(n); }
    catch (e) { return String(n); }
  }
  function tile(r) {
    return '<figure class="pin lb-pin"><div class="pin-media lb-media"><img src="' + esc(r.url) + '" alt="' + esc(r.title) + ' by ' + esc(r.store) + ', worn by an invented model" loading="lazy" onload="this.classList.add(\'loaded\')">' +
      '<span class="ai-tag" title="AI-generated campaign image with an invented model">AI</span></div>' +
      '<figcaption class="lb-cap">' + (r.product_image ? '<img class="lb-thumb" src="' + esc(r.product_image) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.remove()">' : "") +
      '<span class="lb-meta"><b>' + esc(r.title) + '</b><small>' + esc(r.store) + (money(r) ? " · " + money(r) : "") + '</small></span>' +
      '<a class="lb-shop" href="api/go?p=' + r.product_id + '" target="_blank" rel="noopener sponsored">Shop</a></figcaption></figure>';
  }
  function load() {
    if (S.loading || S.done) return;
    S.loading = true;
    sb.rpc("persona_lookbook", { p_store: S.brand, p_limit: PAGE, p_offset: S.rows.length }).then(function (r) {
      S.loading = false;
      if (r.error) { grid.innerHTML = '<p class="empty-pins">The Lookbook isn\'t switched on yet.</p>'; return; }
      var rows = r.data || [];
      S.rows = S.rows.concat(rows); S.done = rows.length < PAGE;
      grid.insertAdjacentHTML("beforeend", rows.map(tile).join(""));
      if (!S.rows.length) grid.innerHTML = '<p class="empty-pins">No campaign images here yet.</p>';
      more.hidden = S.done;
    });
  }
  function brands() {
    sb.rpc("persona_lookbook_brands").then(function (r) {
      var list = (!r.error && r.data) || [];
      if (list.length < 2) return;
      document.getElementById("lb-brands").innerHTML = '<button class="chip' + (S.brand ? "" : " on") + '" data-b="">All</button>' +
        list.map(function (b) { return '<button class="chip' + (S.brand === b.store ? " on" : "") + '" data-b="' + esc(b.store) + '">' + esc(b.store) + '</button>'; }).join("");
    });
  }
  document.getElementById("lb-brands").addEventListener("click", function (e) {
    var b = e.target.closest("[data-b]"); if (!b) return;
    S.brand = b.dataset.b || null; S.rows = []; S.done = false; grid.innerHTML = "";
    history.replaceState(null, "", S.brand ? "?brand=" + encodeURIComponent(S.brand) : location.pathname);
    document.querySelectorAll("#lb-brands .chip").forEach(function (c) { c.classList.toggle("on", c === b); });
    load();
  });
  more.onclick = load;
  if (!sb) { grid.innerHTML = '<p class="empty-pins">The Lookbook lives on the live site.</p>'; return; }
  brands(); load();
})();
