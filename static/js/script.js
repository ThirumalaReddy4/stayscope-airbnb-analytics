/* StayScope front-end logic: UI effects, filters, page modules. 3D scenes live in scenes.js (lazy loaded). */
(function () {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const finePointer = window.matchMedia("(hover:hover) and (pointer:fine)").matches;
  const lowPower = (navigator.hardwareConcurrency || 4) <= 4 || (navigator.deviceMemory || 8) <= 4 || window.innerWidth < 760;
  const SS = (window.SS = { reduce, lowPower });

  const fmt = (n, d = 0) => (n === null || n === undefined || isNaN(n) ? "–" : Number(n).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d }));
  const money = (n, d = 0) => (n === null || n === undefined || isNaN(n) ? "–" : "$" + fmt(n, d));
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const debounce = (fn, ms) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };
  const icons = () => { if (window.lucide) window.lucide.createIcons(); };
  Object.assign(SS, { fmt, money, esc, icons });

  async function api(path) {
    const res = await fetch(path, { headers: { Accept: "application/json" } });
    let data = null;
    try { data = await res.json(); } catch (e) { /* not JSON */ }
    if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
    return data;
  }
  SS.api = api;

  let toastTimer;
  function toast(msg) {
    const t = $("#toast"); if (!t) return;
    t.textContent = msg; t.classList.add("on");
    clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 4200);
  }
  SS.toast = toast;

  const loaded = {};
  function loadScript(src) {
    if (!loaded[src]) loaded[src] = new Promise((ok, bad) => { const s = document.createElement("script"); s.src = src; s.onload = ok; s.onerror = () => bad(new Error("Could not load " + src)); document.head.appendChild(s); });
    return loaded[src];
  }
  SS.load3D = () => loadScript("/static/vendor/three.min.js").then(() => loadScript("/static/js/scenes.js"));
  SS.webgl = (() => { try { const c = document.createElement("canvas"); return !!(window.WebGLRenderingContext && (c.getContext("webgl") || c.getContext("experimental-webgl"))); } catch (e) { return false; } })();

  /* ---------------------------------------------------------------- global UI */
  function initChrome() {
    try { if (localStorage.getItem("ss_collapsed") === "1") document.body.classList.add("collapsed"); } catch (e) {}
    $$("[data-theme-toggle]").forEach((b) => b.addEventListener("click", () => {
      const next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";
      document.documentElement.setAttribute("data-theme", next);
      try { localStorage.setItem("ss_theme", next); } catch (e) {}
      document.dispatchEvent(new CustomEvent("themechange", { detail: next }));
    }));
    $$("[data-collapse]").forEach((b) => b.addEventListener("click", () => {
      if (window.innerWidth <= 860) { document.body.classList.toggle("drawer"); return; }
      const c = document.body.classList.toggle("collapsed");
      try { localStorage.setItem("ss_collapsed", c ? "1" : "0"); } catch (e) {}
      setTimeout(() => window.dispatchEvent(new Event("resize")), 380);
    }));
    $$("[data-drawer]").forEach((b) => b.addEventListener("click", () => document.body.classList.toggle("drawer")));
    const top = $("#topnav");
    if (top) { const f = () => top.classList.toggle("scrolled", window.scrollY > 30); f(); window.addEventListener("scroll", f, { passive: true }); }
    const cur = location.pathname;
    $$(".topnav nav a").forEach((a) => a.classList.toggle("active", a.getAttribute("href") === cur));

    // page transitions
    const wipe = $("#wipe");
    document.addEventListener("click", (e) => {
      const a = e.target.closest("a[data-nav]");
      if (!a || e.metaKey || e.ctrlKey || e.shiftKey || a.target === "_blank" || a.origin !== location.origin) return;
      if (a.pathname === location.pathname && !a.hash) return;
      if (reduce || !window.gsap) return;
      e.preventDefault();
      window.gsap.to(wipe, { yPercent: 0, duration: 0.4, ease: "power3.in", onComplete: () => { location.href = a.href; } });
    });
    window.addEventListener("pageshow", (e) => { if (e.persisted && wipe) window.gsap.set(wipe, { yPercent: 100 }); });
    window.addEventListener("keydown", (e) => { if (e.key === "Escape") { closeLightbox(); document.body.classList.remove("drawer"); } });
  }

  function initEffects() {
    if (finePointer && !reduce) {
      window.addEventListener("pointermove", () => document.body.classList.add("has-cursor"), { once: true });
      const dot = $(".cursor-dot"), ring = $(".cursor-ring");
      let x = -100, y = -100, rx = x, ry = y, running = false;
      const loop = () => {
        rx += (x - rx) * 0.2; ry += (y - ry) * 0.2;
        ring.style.transform = `translate(${rx - ring.offsetWidth / 2}px,${ry - ring.offsetHeight / 2}px)`;
        if (Math.abs(x - rx) > 0.3 || Math.abs(y - ry) > 0.3) requestAnimationFrame(loop); else running = false;
      };
      window.addEventListener("pointermove", (e) => {
        x = e.clientX; y = e.clientY;
        dot.style.transform = `translate(${x - 3.5}px,${y - 3.5}px)`;
        if (!running) { running = true; requestAnimationFrame(loop); }
        ring.classList.toggle("hot", !!e.target.closest("a,button,[role=button],.block,.q-btn"));
      }, { passive: true });
      document.addEventListener("pointerleave", () => { dot.style.opacity = 0; ring.style.opacity = 0; });
      document.addEventListener("pointerenter", () => { dot.style.opacity = ""; ring.style.opacity = ""; });
    }
    if (finePointer && !reduce) {
      // 3D tilt (event delegation, so cards added later also tilt)
      document.addEventListener("pointermove", (e) => {
        const el = e.target.closest(".tilt"); if (!el) return;
        const r = el.getBoundingClientRect(), px = (e.clientX - r.left) / r.width, py = (e.clientY - r.top) / r.height;
        el.style.setProperty("--ry", ((px - 0.5) * 9).toFixed(2) + "deg");
        el.style.setProperty("--rx", ((0.5 - py) * 9).toFixed(2) + "deg");
        el.style.setProperty("--gx", px * 100 + "%"); el.style.setProperty("--gy", py * 100 + "%");
      }, { passive: true });
      document.addEventListener("pointerout", (e) => {
        const el = e.target.closest && e.target.closest(".tilt");
        if (el && !el.contains(e.relatedTarget)) { el.style.setProperty("--rx", "0deg"); el.style.setProperty("--ry", "0deg"); }
      });
      // magnetic buttons
      document.addEventListener("pointermove", (e) => {
        const el = e.target.closest("[data-magnetic]"); if (!el || !window.gsap) return;
        const r = el.getBoundingClientRect();
        window.gsap.to(el, { x: (e.clientX - (r.left + r.width / 2)) * 0.25, y: (e.clientY - (r.top + r.height / 2)) * 0.3, duration: 0.3 });
      }, { passive: true });
      document.addEventListener("pointerout", (e) => {
        const el = e.target.closest && e.target.closest("[data-magnetic]");
        if (el && window.gsap && !el.contains(e.relatedTarget)) window.gsap.to(el, { x: 0, y: 0, duration: 0.6, ease: "elastic.out(1,.4)" });
      });
    }
  }

  function initReveal() {
    const els = $$(".reveal");
    if (!els.length) return;
    if (reduce || !window.gsap || !window.ScrollTrigger) { els.forEach((e) => { e.style.opacity = 1; e.style.transform = "none"; }); return; }
    window.gsap.registerPlugin(window.ScrollTrigger);
    window.ScrollTrigger.batch(els, {
      start: "top 90%", once: true,
      onEnter: (b) => window.gsap.to(b, { opacity: 1, y: 0, duration: 0.8, stagger: 0.09, ease: "power3.out" }),
    });
  }

  function countTo(el, value, opts = {}) {
    const { prefix = "", suffix = "", decimals = 0 } = opts;
    if (value === null || value === undefined || isNaN(value)) { el.textContent = "–"; return; }
    if (reduce || !window.gsap) { el.textContent = prefix + fmt(value, decimals) + suffix; return; }
    const o = { v: 0 };
    window.gsap.to(o, { v: value, duration: 1.4, ease: "power2.out", onUpdate: () => { el.textContent = prefix + fmt(o.v, decimals) + suffix; }, onComplete: () => { el.textContent = prefix + fmt(value, decimals) + suffix; } });
  }
  SS.countTo = countTo;

  /* lightbox for expanded charts */
  function openLightbox(src, caption) {
    $("#lightbox-img").src = src; $("#lightbox-cap").textContent = caption || ""; $("#lightbox").classList.add("open");
  }
  function closeLightbox() { const l = $("#lightbox"); if (l) l.classList.remove("open"); }
  function initLightbox() {
    $("#lightbox").addEventListener("click", (e) => { if (e.target.id === "lightbox" || e.target.closest("[data-close-lightbox]")) closeLightbox(); });
  }

  /* ---------------------------------------------------------------- filters */
  const Filters = (SS.Filters = {
    keys: ["neighbourhood_group", "neighbourhood", "room_type", "property_type", "min_price", "max_price", "min_availability", "max_availability", "min_reviews"],
    state: {}, opts: null, present: false,
    load() { try { this.state = JSON.parse(sessionStorage.getItem("ss_filters") || "{}"); } catch (e) { this.state = {}; } },
    save() { try { sessionStorage.setItem("ss_filters", JSON.stringify(this.state)); } catch (e) {} },
    query(extra = {}) {
      const p = new URLSearchParams();
      Object.entries(this.state).forEach(([k, v]) => { if (v !== "" && v !== undefined && v !== "all") p.set(k, v); });
      Object.entries(extra).forEach(([k, v]) => { if (v !== "" && v !== undefined) p.set(k, v); });
      return p.toString();
    },
    activeCount() { return Object.values(this.state).filter((v) => v !== "" && v !== "all").length; },
    fillSelect(sel, values, current) {
      sel.innerHTML = `<option value="">All</option>` + values.map((v) => `<option value="${esc(v)}">${esc(v)}</option>`).join("");
      sel.value = values.includes(current) ? current : "";
    },
    async init() {
      this.load();
      const box = $("#filters"); if (!box) return;
      this.present = true;
      try { this.opts = await api("/api/filters"); } catch (e) { toast(e.message); return; }
      const o = this.opts, el = (k) => $(`[data-filter="${k}"]`);
      this.fillSelect(el("neighbourhood_group"), o.neighbourhood_group, this.state.neighbourhood_group);
      this.fillSelect(el("room_type"), o.room_type, this.state.room_type);
      this.fillSelect(el("property_type"), o.property_type, this.state.property_type);
      this.refreshNeigh();
      this.keys.filter((k) => k.startsWith("min_") || k.startsWith("max_")).forEach((k) => { el(k).value = this.state[k] ?? ""; });
      if (o.neighbourhood_group_note) $("#f-note").textContent = o.neighbourhood_group_note;
      el("min_price").placeholder = "Min 50"; el("max_price").placeholder = "Max 500";
      this.narrow();
      this.badge();
      const apply = debounce(() => this.apply(), 300);
      $$("[data-filter]").forEach((f) => f.addEventListener("change", () => {
        if (f.dataset.filter === "neighbourhood_group") this.refreshNeigh(true);
        this.narrow();
        apply();
      }));
      $("#f-apply").addEventListener("click", () => this.apply());
      $("#f-reset").addEventListener("click", () => {
        this.state = {}; $$("[data-filter]").forEach((f) => { f.value = ""; }); this.refreshNeigh(); this.narrow(); this.save(); this.badge(); $("#f-error").textContent = "";
        document.dispatchEvent(new CustomEvent("filters:apply"));
      });
    },
    // each dropdown offers only values that have listings with the other dropdown choices
    narrow() {
      const keys = ["neighbourhood_group", "neighbourhood", "room_type", "property_type"];
      const el = (k) => $(`[data-filter="${k}"]`);
      const chosen = Object.fromEntries(keys.map((k) => [k, el(k).value]));
      keys.forEach((k) => {
        const rows = this.opts.combos.filter((c) => keys.every((o) => o === k || !chosen[o] || c[o] === chosen[o]));
        this.fillSelect(el(k), [...new Set(rows.map((c) => c[k]))].sort(), chosen[k]);
      });
    },
    async checkEmpty() {
      try {
        const q = this.query(), s = await api("/api/summary" + (q ? "?" + q : ""));
        if (q === this.query() && s.total_listings === 0) $("#f-error").textContent = "No listings match these filters. Widen the price, availability or review limits, or press Reset filters.";
      } catch (e) { /* the page shows its own load errors */ }
    },
    refreshNeigh(reset) {
      const o = this.opts, g = $('[data-filter="neighbourhood_group"]').value;
      const list = g ? o.neighbourhoods_by_group[g] || [] : o.neighbourhood;
      this.fillSelect($('[data-filter="neighbourhood"]'), list, reset ? "" : this.state.neighbourhood);
    },
    apply() {
      const next = {};
      $$("[data-filter]").forEach((f) => { if (f.value !== "") next[f.dataset.filter] = f.value; });
      const err = $("#f-error"); err.textContent = "";
      const n = (k) => (next[k] !== undefined ? Number(next[k]) : null);
      if (n("min_price") !== null && n("max_price") !== null && n("min_price") > n("max_price")) { err.textContent = "Minimum price cannot be greater than maximum price."; return; }
      if (n("min_availability") !== null && n("max_availability") !== null && n("min_availability") > n("max_availability")) { err.textContent = "Minimum availability cannot be greater than maximum."; return; }
      for (const k of ["min_availability", "max_availability"]) if (n(k) !== null && (n(k) < 0 || n(k) > 365)) { err.textContent = "Availability must be between 0 and 365 days."; return; }
      this.state = next; this.save(); this.badge(); this.checkEmpty();
      document.dispatchEvent(new CustomEvent("filters:apply"));
    },
    badge() {
      const b = $("#filter-badge"); if (!b) return;
      const c = this.activeCount(); b.hidden = c === 0; b.textContent = c + " active";
    },
  });

  /* ---------------------------------------------------------------- charts */
  const Charts = {
    build(container) {
      const names = container.dataset.charts.split(",");
      container.innerHTML = names.map((n) => `
        <div class="glass card chart-card tilt" data-chart="${n}">
          <div class="chart-head"><h3>…</h3><span class="tag">matplotlib / seaborn</span>
            <button class="icon-btn" style="width:34px;height:34px" data-expand aria-label="Expand chart"><i data-lucide="maximize-2"></i></button>
            <a class="icon-btn" style="width:34px;height:34px" data-download aria-label="Download chart" href="#"><i data-lucide="download"></i></a></div>
          <div class="chart-frame skeleton"><img alt=""></div></div>`).join("");
      icons();
      container.addEventListener("click", (e) => {
        const b = e.target.closest("[data-expand]"); if (!b) return;
        const card = b.closest(".chart-card"), img = $("img", card);
        openLightbox(img.src, $("h3", card).textContent);
      });
    },
    async load(container, query) {
      const names = container.dataset.charts;
      $$(".chart-frame", container).forEach((f) => f.classList.add("skeleton"));
      try {
        const data = await api(`/api/charts?names=${names}${query ? "&" + query : ""}`);
        data.charts.forEach((c) => {
          const card = $(`[data-chart="${c.id}"]`, container); if (!card) return;
          $("h3", card).textContent = c.title; $(".tag", card).textContent = c.type;
          const img = $("img", card); img.classList.remove("in");
          img.alt = c.title + " chart (Matplotlib/Seaborn)";
          img.onload = () => { img.classList.add("in"); $(".chart-frame", card).classList.remove("skeleton"); };
          img.src = c.image;
          $("[data-download]", card).href = `/api/chart/${c.id}.png?download=1${query ? "&" + query : ""}`;
        });
      } catch (e) { toast(e.message); $$(".chart-frame", container).forEach((f) => f.classList.remove("skeleton")); }
    },
  };

  /* ---------------------------------------------------------------- small renderers */
  const shareBar = (pct, max) => `<div class="bar-cell"><span class="mono">${fmt(pct, 1)}%</span><div class="bar"><i data-w="${max ? (pct / max) * 100 : 0}"></i></div></div>`;
  function animateBars(root) { requestAnimationFrame(() => $$("[data-w]", root).forEach((b) => { b.style.width = b.dataset.w + "%"; })); }
  const emptyRow = (cols, msg) => `<tr><td colspan="${cols}"><div class="empty" style="padding:26px">${msg}</div></td></tr>`;
  function rankList(el, rows) {
    el.innerHTML = rows.length ? `<table><thead><tr><th>Ward</th><th class="num">Listings</th><th class="num">Avg price</th></tr></thead><tbody>` +
      rows.map((r, i) => `<tr><td><b class="mono" style="color:var(--purple)">${i + 1}</b>&nbsp; ${esc(r.neighbourhood)}</td><td class="num">${fmt(r.listings)}</td><td class="num">${money(r.avg_price, 2)}</td></tr>`).join("") + "</tbody></table>"
      : `<div class="empty" style="padding:20px">Not enough listings (5+ per ward) for a ranking with these filters.</div>`;
  }

  /* ---------------------------------------------------------------- pages */
  const pages = {};

  pages.home = async function () {
    if (window.gsap && !reduce) {
      window.gsap.from(".hero h1", { opacity: 0, y: 60, duration: 1.2, ease: "power4.out", delay: 0.5 });
      window.gsap.from(".hero .sub, .hero .tag, .hero-cta, .hero-chip", { opacity: 0, y: 30, duration: 0.9, stagger: 0.15, delay: 0.8, ease: "power3.out" });
      window.gsap.from(".live-stat", { opacity: 0, scale: 0.8, duration: 0.8, stagger: 0.15, delay: 1.4, ease: "back.out(1.6)" });
    }
    const [sum, pre, geo, neigh] = await Promise.all([api("/api/summary"), api("/api/preprocessing-summary"), api("/api/geo"), api("/api/neighbourhoods")]).catch((e) => { toast(e.message); return []; });
    if (!sum) return;
    $("#chip-text").textContent = `Live from SQLite · ${fmt(sum.total_listings)} listings analysed`;
    $$("[data-count]").forEach((el) => {
      const src = el.dataset.src === "pre" ? pre : sum;
      countTo(el, src[el.dataset.count], { prefix: el.dataset.prefix || "" });
    });
    // lazy-load the heavy 3D globe after the first paint
    const canvas = $("#globe-canvas");
    if (!SS.webgl) { canvas.style.display = "none"; return; }
    const start = () => SS.load3D().then(() => window.SS3D.globe(canvas, { points: geo.points, neighbourhoods: neigh.neighbourhoods, label: $("#globe-label") })).catch((e) => { console.warn(e); canvas.style.display = "none"; });
    (window.requestIdleCallback || ((f) => setTimeout(f, 200)))(start);
  };

  pages.dashboard = async function () {
    const charts = $("#charts"); Charts.build(charts);
    const kpis = $$("[data-kpi]");
    const render = (s) => {
      const empty = s.total_listings === 0;
      $("#empty-box").hidden = !empty;
      const set = (k, val, sub, o) => { const el = $(`[data-kpi="${k}"]`); countTo($(".k-value", el), empty ? null : val, o); $(".k-sub", el).textContent = empty ? "No data" : sub; };
      set("total_listings", s.total_listings, `${s.neighbourhoods} wards · ${s.hosts} hosts`);
      set("avg_price", s.avg_price, `Median ${money(s.median_price, 0)} · IQR-capped`, { prefix: "$", decimals: 2 });
      set("highest_price", s.highest_price, s.highest_is_outlier ? "IQR outlier, kept in data" : "Within normal range", { prefix: "$" });
      set("lowest_price", s.lowest_price, "Per night", { prefix: "$", decimals: 2 });
      set("avg_availability", s.avg_availability, "Days per year", { decimals: 1 });
      set("total_reviews", s.total_reviews, s.avg_rating ? `Avg rating ${s.avg_rating} / 5` : "No ratings");
    };
    const refresh = async () => {
      const q = Filters.query();
      kpis.forEach((k) => k.classList.add("fade-loading"));
      try { render(await api("/api/summary?" + q)); } catch (e) { toast(e.message); }
      kpis.forEach((k) => k.classList.remove("fade-loading"));
      Charts.load(charts, q);
    };
    document.addEventListener("filters:apply", refresh);
    refresh();
  };

  pages.location = async function () {
    const charts = $("#charts"); Charts.build(charts);
    const ex = $("#explorer"); let scene = null, lastGeo = null;
    const fallbackImg = (q) => { $("#fallback-img").src = "/api/chart/geo_scatter.png" + (q ? "?" + q : ""); };
    if (!SS.webgl) { ex.classList.add("no-webgl"); }
    const refresh = async () => {
      const q = Filters.query();
      try {
        const [geo, neigh] = await Promise.all([api("/api/geo?" + q), api("/api/neighbourhoods?" + q)]);
        lastGeo = { geo, neigh };
        if (!SS.webgl) fallbackImg(q); else if (scene) scene.update(geo.points, neigh.neighbourhoods);
        $("#explorer-meta").textContent = geo.count ? `${fmt(geo.count)} listings · ${neigh.neighbourhoods.length} wards · real coordinates` : "No listings match the filters";
        rankList($("#top-exp"), neigh.most_expensive); rankList($("#top-aff"), neigh.most_affordable);
        const max = Math.max(1, ...neigh.neighbourhoods.map((r) => r.listings)), total = neigh.neighbourhoods.reduce((a, r) => a + r.listings, 0);
        const tb = $("#neigh-table tbody");
        tb.innerHTML = neigh.neighbourhoods.length ? neigh.neighbourhoods.map((r) => `<tr><td>${esc(r.neighbourhood)}</td><td class="num">${fmt(r.listings)}</td><td>${shareBar((r.listings / total) * 100, (max / total) * 100)}</td><td class="num">${money(r.avg_price, 2)}</td><td class="num">${money(r.min_price, 0)}</td><td class="num">${money(r.max_price, 0)}</td><td class="num">${fmt(r.avg_availability, 1)} d</td></tr>`).join("") : emptyRow(7, "No listings match the filters.");
        animateBars(tb);
      } catch (e) { toast(e.message); }
      Charts.load(charts, q);
    };
    document.addEventListener("filters:apply", refresh);
    await refresh();
    if (SS.webgl) {
      const boot = () => SS.load3D().then(() => { scene = window.SS3D.explorer(ex, $("#tip")); if (lastGeo) scene.update(lastGeo.geo.points, lastGeo.neigh.neighbourhoods); })
        .catch((e) => { console.warn(e); ex.classList.add("no-webgl"); fallbackImg(Filters.query()); });
      if ("IntersectionObserver" in window) { const io = new IntersectionObserver((en) => { if (en[0].isIntersecting) { io.disconnect(); boot(); } }, { rootMargin: "200px" }); io.observe(ex); } else boot();
    }
  };

  pages.rooms = async function () {
    const charts = $("#charts"); Charts.build(charts);
    const refresh = async () => {
      const q = Filters.query();
      try {
        const [rt, av] = await Promise.all([api("/api/room-types?" + q), api("/api/availability?" + q)]);
        $("#room-total").textContent = `${fmt(rt.total)} listings`; $("#prop-total").textContent = `${rt.property_types.length} types`;
        const maxS = (rows) => Math.max(1, ...rows.map((r) => r.share_percent));
        const rb = $("#room-table tbody"), pb = $("#prop-table tbody");
        rb.innerHTML = rt.room_types.length ? rt.room_types.map((r) => `<tr><td>${esc(r.room_type)}</td><td class="num">${fmt(r.listings)}</td><td>${shareBar(r.share_percent, maxS(rt.room_types))}</td><td class="num">${money(r.avg_price, 2)}</td><td class="num">${fmt(r.avg_availability, 1)} d</td><td class="num">${fmt(r.avg_reviews, 1)}</td></tr>`).join("") : emptyRow(6, "No listings match the filters.");
        pb.innerHTML = rt.property_types.length ? rt.property_types.map((r) => `<tr><td>${esc(r.property_type)}</td><td class="num">${fmt(r.listings)}</td><td>${shareBar(r.share_percent, maxS(rt.property_types))}</td><td class="num">${money(r.avg_price, 2)}</td><td class="num">${fmt(r.avg_availability, 1)} d</td></tr>`).join("") : emptyRow(5, "No listings match the filters.");
        animateBars(rb); animateBars(pb);
        const cards = av.by_category.map((c) => `<div class="glass card tilt"><div class="card-title"><i data-lucide="calendar-days"></i><h3>${esc(c.availability_category)}</h3></div><div style="font-size:2rem;font-weight:700">${fmt(c.listings)}</div><div style="color:var(--muted);font-size:.85rem">listings · avg price ${money(c.avg_price, 2)}</div></div>`);
        $("#avail-cards").innerHTML = cards.join("") || `<div class="glass card empty">No data for these filters.</div>`;
        icons();
      } catch (e) { toast(e.message); }
      Charts.load(charts, q);
    };
    document.addEventListener("filters:apply", refresh);
    refresh();
  };

  pages.listings = async function () {
    const st = { page: 1, sort: "number_of_reviews", order: "desc", q: "", per: 15 };
    const tbody = $("#list-table tbody"), pager = $("#pager");
    const load = async () => {
      const q = Filters.query({ page: st.page, per_page: st.per, sort: st.sort, order: st.order, q: st.q });
      tbody.parentElement.parentElement.classList.add("fade-loading");
      try {
        const d = await api("/api/listings?" + q);
        st.page = d.page;
        $("#list-empty").hidden = !d.empty; $("#list-table").hidden = d.empty;
        tbody.innerHTML = d.items.map((r) => `<tr><td class="mono">${esc(r.listing_id)}</td><td><span class="name" title="${esc(r.property_name)}">${esc(r.property_name)}</span></td><td>${esc(r.host_name)}</td><td>${esc(r.neighbourhood)}</td><td>${esc(r.room_type)}</td><td>${esc(r.property_type)}</td><td class="num">${money(r.price, 2)}${r.is_price_outlier ? ' <span class="pill Luxury" title="Above the IQR upper fence">outlier</span>' : ""}</td><td><span class="pill ${esc(r.price_category)}">${esc(r.price_category)}</span></td><td class="num">${fmt(r.minimum_nights)}</td><td class="num">${fmt(r.number_of_reviews)}</td><td class="num">${fmt(r.availability_365)} d</td></tr>`).join("");
        $$("#list-table th.sortable").forEach((th) => { const a = th.querySelector(".arrow"); if (a) a.remove(); if (th.dataset.sort === st.sort) th.insertAdjacentHTML("beforeend", `<span class="arrow">${st.order === "asc" ? "▲" : "▼"}</span>`); });
        const from = d.total ? (d.page - 1) * d.per_page + 1 : 0, to = Math.min(d.page * d.per_page, d.total);
        const nums = []; for (let p = Math.max(1, d.page - 2); p <= Math.min(d.pages, d.page + 2); p++) nums.push(p);
        pager.innerHTML = d.empty ? "" : `<span>Showing ${fmt(from)}–${fmt(to)} of ${fmt(d.total)}</span><span style="flex:1"></span><button class="btn sm" data-p="1" ${d.page === 1 ? "disabled" : ""} aria-label="First page">«</button><button class="btn sm" data-p="${d.page - 1}" ${d.page === 1 ? "disabled" : ""}>Prev</button>` + nums.map((p) => `<button class="btn sm ${p === d.page ? "cur" : ""}" data-p="${p}">${p}</button>`).join("") + `<button class="btn sm" data-p="${d.page + 1}" ${d.page === d.pages ? "disabled" : ""}>Next</button><button class="btn sm" data-p="${d.pages}" ${d.page === d.pages ? "disabled" : ""} aria-label="Last page">»</button>`;
      } catch (e) { toast(e.message); }
      tbody.parentElement.parentElement.classList.remove("fade-loading");
    };
    pager.addEventListener("click", (e) => { const b = e.target.closest("[data-p]"); if (b && !b.disabled) { st.page = Number(b.dataset.p); load(); } });
    $$("#list-table th.sortable").forEach((th) => { th.tabIndex = 0; const go = () => { const k = th.dataset.sort; st.order = st.sort === k && st.order === "asc" ? "desc" : "asc"; st.sort = k; st.page = 1; load(); }; th.addEventListener("click", go); th.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); }); });
    $("#q").addEventListener("input", debounce((e) => { st.q = e.target.value.trim(); st.page = 1; load(); }, 300));
    $("#per-page").addEventListener("change", (e) => { st.per = Number(e.target.value); st.page = 1; load(); });
    $("#export-btn").addEventListener("click", () => { window.location.href = "/api/export?" + Filters.query({ q: st.q, sort: st.sort, order: st.order }); });
    document.addEventListener("filters:apply", () => { st.page = 1; load(); });
    load();
  };

  pages.preprocessing = async function () {
    let s;
    try { s = await api("/api/preprocessing-summary"); } catch (e) { toast(e.message); return; }
    const kp = { raw_records: [s.raw_records, `${s.raw_columns} columns in the raw file`], cleaned_records: [s.cleaned_records, `${s.cleaned_columns} columns after cleaning`], duplicates_removed: [s.duplicates_removed, "Identical rows and repeated IDs"], missing_values_handled: [s.missing_values_handled, `${s.price_rows_removed} listings had no price and were removed`], outliers_handled: [s.outliers_handled, `${s.price_outliers} price + ${s.minimum_nights_outliers} min-night, none deleted`], inconsistent_fixed: [s.inconsistent_fixed, "Spaces, hidden characters, capital letters"] };
    Object.entries(kp).forEach(([k, [v, sub]]) => { const el = $(`[data-kpi="${k}"]`); countTo($(".k-value", el), v); $(".k-sub", el).textContent = sub; });
    $("#pp-steps").innerHTML = s.steps.map((st, i) => `<div class="glass step tilt"><div class="n">${String(i + 1).padStart(2, "0")}</div><div><h4>${esc(st.step)}</h4><p>${esc(st.action)}</p><p><b>Why:</b> ${esc(st.reason)}</p><div class="res">→ ${esc(st.result)}</div></div></div>`).join("");
    const table = (el, rows, cols) => { el.innerHTML = `<thead><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join("")}</tr></thead><tbody>` + rows.map((r) => "<tr>" + cols.map((c) => `<td>${r[c] === null || r[c] === undefined || r[c] === "" ? '<span style="color:var(--coral)">NULL</span>' : esc(r[c])}</td>`).join("") + "</tr>").join("") + "</tbody>"; };
    table($("#raw-table"), s.raw_sample, ["listing_id", "host_name", "neighbourhood", "neighbourhood_group", "price", "minimum_nights", "reviews_per_month"]);
    table($("#clean-table"), s.cleaned_sample, ["listing_id", "host_name", "neighbourhood", "neighbourhood_group", "price", "minimum_nights", "reviews_per_month"]);
    const treat = { price: "Removed (no valid price)", minimum_nights: "Filled with median", reviews_per_month: "Set to 0 when no reviews", neighbourhood_group: "Labelled 'Not provided'", review_scores_rating: "Kept as NULL (not rated)" };
    $("#missing-table tbody").innerHTML = Object.entries(s.missing_before).map(([c, n]) => `<tr><td class="mono">${esc(c)}</td><td class="num">${fmt(n)}</td><td>${esc(treat[c] || "Reviewed")}</td></tr>`).join("");
    const p = s.price_iqr, n = s.nights_iqr;
    $("#iqr-box").innerHTML = `<p><b>Price:</b> Q1 = ${money(p.q1, 2)}, Q3 = ${money(p.q3, 2)}, IQR = ${money(p.iqr, 2)}. Upper fence = Q3 + 1.5 × IQR = <b>${money(p.upper_fence, 2)}</b>. <b>${s.price_outliers}</b> listings are above it.</p>
      <p><b>Minimum nights:</b> upper fence = ${fmt(n.upper_fence, 1)} nights, <b>${s.minimum_nights_outliers}</b> listings above it.</p>
      <p>Outliers are flagged and a capped copy is created, but <b>no listing is deleted</b>, because expensive listings can be real. KPIs show the original price; averages and charts use the capped price.</p>`;
    $("#enc-text").innerHTML = `<p>${esc(s.encoding_method)}. Original text columns are kept for the dashboard filters.</p>`;
    $("#enc-chips").innerHTML = s.encoded_columns.map((c) => `<span class="chip hl">${esc(c)}</span>`).join("");
    $("#limits").innerHTML = s.limitations.map((l) => `<li>${esc(l)}</li>`).join("");
    icons();
  };

  /* SQL page */
  function highlightSQL(sql) {
    const kw = /\b(SELECT|FROM|WHERE|GROUP BY|ORDER BY|HAVING|LIMIT|AS|AND|OR|DESC|ASC|DISTINCT|JOIN|ON|IN|BETWEEN|LIKE|NOT|NULL|CASE|WHEN|THEN|ELSE|END)\b/i;
    const re = /(--[^\n]*)|('(?:[^']|'')*')|(\b\d+(?:\.\d+)?\b)|(:[a-z_]+)|\b([A-Za-z_]+)(?=\s*\()|(\b[A-Za-z_]+\b(?:\s+BY)?)/g;
    return sql.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c])).replace(re, (m, cm, st, nu, pa, fn, word) => {
      if (cm) return `<span class="cm">${cm}</span>`; if (st) return `<span class="st">${st}</span>`; if (nu) return `<span class="nu">${nu}</span>`;
      if (pa) return `<span class="pa">${pa}</span>`; if (fn) return kw.test(fn) ? `<span class="kw">${fn}</span>` : `<span class="fn">${fn}</span>`;
      if (word && kw.test(word)) return `<span class="kw">${word}</span>`; return m;
    });
  }
  const csvEscape = (v) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };

  pages.sql = async function () {
    let queries = [], current = null, last = null;
    const list = $("#q-list"), code = $("#sql-code");
    try { queries = (await api("/api/sql-insights")).queries; } catch (e) { toast(e.message); return; }
    list.innerHTML = queries.map((q) => `<button class="q-btn" role="option" data-id="${q.id}"><b>${q.id.toUpperCase()}</b><span>${esc(q.title)}</span></button>`).join("");
    const select = (id) => {
      current = queries.find((q) => q.id === id);
      $$(".q-btn", list).forEach((b) => { b.classList.toggle("on", b.dataset.id === id); b.setAttribute("aria-selected", b.dataset.id === id); });
      $("#term-title").textContent = `airbnb.db — ${current.id}: ${current.title}`;
      code.innerHTML = highlightSQL(`-- ${current.title}\n-- ${current.explain}\n${current.sql}`);
      $("#budget-box").classList.toggle("on", !!current.param);
      if (current.param) $("#budget").value = current.param.default;
      $("#q-concepts").innerHTML = current.concepts.split(",").map((c) => `<span class="concept">${esc(c.trim())}</span>`).join("");
    };
    const run = async () => {
      if (!current) return;
      const ex = $("#exec"), btn = $("#run-btn"); ex.classList.add("on"); btn.disabled = true; $("#status").innerHTML = '<span>executing…</span>';
      const t0 = performance.now();
      try {
        const d = await api(`/api/sql-insights?id=${current.id}` + (current.param ? `&budget=${encodeURIComponent($("#budget").value)}` : ""));
        const wait = Math.max(0, 450 - (performance.now() - t0)); if (!reduce) await new Promise((r) => setTimeout(r, wait)); // short animation only; results are real
        last = d;
        $("#sql-table").innerHTML = `<thead><tr>${d.columns.map((c) => `<th class="${typeof d.rows[0]?.[d.columns.indexOf(c)] === "number" ? "num" : ""}">${esc(c)}</th>`).join("")}</tr></thead><tbody>` +
          d.rows.map((r) => "<tr>" + r.map((v) => `<td class="${typeof v === "number" ? "num" : ""}">${v === null ? '<span style="color:var(--coral)">NULL</span>' : esc(typeof v === "number" ? fmt(v, Number.isInteger(v) ? 0 : 2) : v)}</td>`).join("") + "</tr>").join("") + "</tbody>";
        $("#status").innerHTML = `<span class="ok">✓ ${fmt(d.row_count)} row${d.row_count === 1 ? "" : "s"}</span><span class="ms">${d.execution_ms} ms</span>`;
        const ins = $("#insight"); ins.hidden = false; ins.innerHTML = `<small>Insight from this result</small>${esc(d.insight)}`;
      } catch (e) { $("#status").innerHTML = `<span style="color:var(--coral)">✗ ${esc(e.message)}</span>`; toast(e.message); }
      ex.classList.remove("on"); btn.disabled = false;
    };
    list.addEventListener("click", (e) => { const b = e.target.closest(".q-btn"); if (b) { select(b.dataset.id); run(); } });
    $("#run-btn").addEventListener("click", run);
    $("#copy-sql").addEventListener("click", async () => {
      if (!current) return;
      try { await navigator.clipboard.writeText(current.sql); } catch (e) { const t = document.createElement("textarea"); t.value = current.sql; document.body.appendChild(t); t.select(); document.execCommand("copy"); t.remove(); }
      toast("SQL copied to clipboard");
    });
    $("#export-result").addEventListener("click", () => {
      if (!last) { toast("Run a query first."); return; }
      const csv = [last.columns.map(csvEscape).join(","), ...last.rows.map((r) => r.map(csvEscape).join(","))].join("\n");
      const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" })); a.download = `stayscope_${last.id}.csv`; a.click(); URL.revokeObjectURL(a.href);
    });
    select(queries[0].id); run();
    try {
      const sc = await api("/api/schema");
      const cols = (t) => sc.tables[t].columns.map((c) => `<div><span class="${c.primary_key ? "pk" : ""}">${esc(c.name)}${c.primary_key ? " · PK" : ""}</span><em>${esc(c.type)}</em></div>`).join("");
      $("#sch-listings").innerHTML = cols("listings"); $("#sch-enc").innerHTML = cols("listings_encoded");
      $("#sch-n1").textContent = `${fmt(sc.tables.listings.rows)} rows`; $("#sch-n2").textContent = `${fmt(sc.tables.listings_encoded.rows)} rows`;
      $("#schema-sql").innerHTML = highlightSQL(sc.schema_sql);
      $("#toggle-schema").addEventListener("click", (e) => { const p = $("#schema-sql"); p.hidden = !p.hidden; e.target.textContent = p.hidden ? "Show" : "Hide"; });
    } catch (e) { toast(e.message); }
  };

  pages.about = async function () {
    try {
      const [rt, nb, av, sm] = await Promise.all([api("/api/room-types"), api("/api/neighbourhoods"), api("/api/availability"), api("/api/summary")]);
      const top = rt.room_types[0], pt = rt.property_types[0], ex = nb.most_expensive[0], af = nb.most_affordable[0], busiest = nb.neighbourhoods[0];
      const priciest = [...rt.room_types].sort((a, b) => b.avg_price - a.avg_price).filter((r) => r.listings >= 5)[0];
      const items = [
        `${top.room_type} is the most common room type: ${fmt(top.listings)} of ${fmt(rt.total)} listings (${top.share_percent}%).`,
        `${pt.property_type} is the most common property type (${fmt(pt.listings)} listings).`,
        priciest ? `Among room types with at least 5 listings, ${priciest.room_type} has the highest average price (${money(priciest.avg_price, 2)} per night).` : "",
        `${busiest.neighbourhood} has the most listings (${fmt(busiest.listings)}).`,
        ex ? `${ex.neighbourhood} is the most expensive ward on average (${money(ex.avg_price, 2)}), and ${af.neighbourhood} is the most affordable (${money(af.avg_price, 2)}).` : "",
        `Listings are open ${fmt(sm.avg_availability, 1)} days per year on average, and the most reviewed listings have hundreds of reviews.`,
        `The highest listed price is ${money(sm.highest_price)}, which the IQR rule flags as an outlier (${sm.price_outliers} outlier listings in total).`,
      ].filter(Boolean);
      $("#findings").innerHTML = items.map((i) => `<li>${esc(i)}</li>`).join("");
    } catch (e) { $("#findings").innerHTML = `<li>Could not load findings: ${esc(e.message)}</li>`; }
  };

  /* ---------------------------------------------------------------- 3D pipeline (CSS 3D blocks + animated SVG lines) */
  async function initPipeline() {
    const root = $("#pipeline"); if (!root) return;
    const stage = $("#pipe-stage"), svg = $("#pipe-svg"), info = $("#pipe-info");
    let pre = {}, health = {}, nq = 0;
    try { [pre, health, nq] = await Promise.all([api("/api/preprocessing-summary"), api("/api/health"), api("/api/sql-insights").then((d) => d.count)]); } catch (e) { /* stats stay empty */ }
    const S = (v, l) => [v === undefined || v === null ? "–" : (typeof v === "number" ? fmt(v) : v), l];
    const stages = [
      { t: "Data Collection", d: "The raw Inside Airbnb listings file is stored unchanged in data/raw_airbnb.csv, so the work can be repeated.", s: [S(pre.raw_records, "raw listings"), S(pre.raw_columns, "raw columns")] },
      { t: "Data Cleaning", d: "preprocessing.py removes duplicates and listings without a price, fixes text and price formats, fills or labels missing values and flags outliers with the IQR rule.", s: [S(pre.duplicates_removed, "duplicates removed"), S(pre.price_rows_removed, "no-price listings removed"), S(pre.outliers_handled, "outliers flagged"), S(pre.inconsistent_fixed, "values standardised")] },
      { t: "Data Encoding", d: "Categories such as room type are converted into one-hot (0/1) columns; the readable text columns are kept for the filters.", s: [S(pre.encoded_columns && pre.encoded_columns.length, "encoded columns"), S(pre.cleaned_columns, "total columns")] },
      { t: "SQLite Database", d: "database.py loads the cleaned data into airbnb.db using schema.sql with primary keys, CHECK rules and indexes.", s: [S(pre.database_rows, "rows in listings"), S(2, "tables")] },
      { t: "SQL Analysis", d: "Named read-only SELECT queries use GROUP BY, HAVING, AVG, MIN, MAX, ORDER BY and LIMIT to answer the project questions.", s: [S(nq, "SQL queries"), S("read-only", "access mode")] },
      { t: "Flask API", d: "Flask endpoints run parameterised queries, apply the dashboard filters and return JSON, charts and CSV exports.", s: [S(health.endpoints, "API endpoints"), S("parameterised", "SQL safety")] },
      { t: "Data Visualization", d: "visualizations.py draws dark-themed Matplotlib and Seaborn charts from the filtered data and the API sends them to the browser.", s: [S(health.charts, "chart types"), S(8, "required charts")] },
      { t: "Web Dashboard", d: "The Three.js, GSAP and CSS 3D interface shows KPIs, charts, the 3D location explorer, the listing table and the SQL terminal.", s: [S(8, "pages"), S("WebGL + fallback", "3D support")] },
    ];
    const blocks = $$(".block", stage);
    const show = (i) => {
      blocks.forEach((b, k) => b.classList.toggle("on", k === i));
      const st = stages[i];
      info.innerHTML = `<div><h4>0${i + 1} · ${esc(st.t)}</h4><p>${esc(st.d)}</p></div><div class="pipe-stats">${st.s.map(([v, l]) => `<div><b>${esc(v)}</b><span>${esc(l)}</span></div>`).join("")}</div>`;
    };
    blocks.forEach((b, i) => { ["mouseenter", "focus", "click"].forEach((ev) => b.addEventListener(ev, () => show(i))); });
    const draw = () => {
      $$("path", svg).forEach((p) => p.remove());
      const base = stage.getBoundingClientRect(); svg.setAttribute("viewBox", `0 0 ${base.width} ${base.height}`);
      const pts = blocks.map((b) => { const r = b.getBoundingClientRect(); return { x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height }; });
      for (let i = 0; i < pts.length - 1; i++) {
        const a = pts[i], b = pts[i + 1]; let d;
        if (Math.abs(a.y - b.y) < 20) d = `M${a.x + a.w - 4},${a.y + a.h / 2} L${b.x + 4},${b.y + b.h / 2}`;
        else if (b.x > a.x + 30 || b.x < a.x - 30 || a.y < b.y) { const x1 = a.x + a.w / 2, y1 = a.y + a.h - 4, x2 = b.x + b.w / 2, y2 = b.y + 4; d = `M${x1},${y1} C${x1},${y1 + (y2 - y1) / 2} ${x2},${y1 + (y2 - y1) / 2} ${x2},${y2}`; }
        else d = `M${a.x + a.w / 2},${a.y + a.h} L${b.x + b.w / 2},${b.y}`;
        ["", "flow"].forEach((cls) => { const p = document.createElementNS("http://www.w3.org/2000/svg", "path"); p.setAttribute("d", d); if (cls) p.setAttribute("class", cls); svg.appendChild(p); });
      }
    };
    draw(); show(0);
    if ("ResizeObserver" in window) new ResizeObserver(debounce(draw, 80)).observe(stage); else window.addEventListener("resize", debounce(draw, 100));
    setTimeout(draw, 600);
    if (finePointer && !reduce) {
      root.addEventListener("pointermove", (e) => { const r = root.getBoundingClientRect(); stage.style.setProperty("--pry", (((e.clientX - r.left) / r.width - 0.5) * 8).toFixed(2) + "deg"); stage.style.setProperty("--prx", (8 - ((e.clientY - r.top) / r.height - 0.5) * 6).toFixed(2) + "deg"); });
      root.addEventListener("pointerleave", () => { stage.style.setProperty("--pry", "0deg"); stage.style.setProperty("--prx", "8deg"); });
    }
  }

  /* ---------------------------------------------------------------- boot */
  async function boot() {
    initChrome(); initEffects(); initLightbox(); icons();
    const page = document.body.dataset.page;
    const hide = () => {
      const l = $("#loader"); if (l) setTimeout(() => l.classList.add("done"), reduce ? 0 : 650);
      if (window.gsap && !reduce) window.gsap.set("#wipe", { yPercent: 100 });
      initReveal();
    };
    if (document.readyState === "complete") hide(); else window.addEventListener("load", hide);
    setTimeout(() => { const l = $("#loader"); if (l) l.classList.add("done"); }, 4000); // safety net
    try {
      await Filters.init();
      if (pages[page]) await pages[page]();
      initPipeline();
    } catch (e) { console.error(e); toast("Something went wrong: " + e.message); }
    icons();
  }
  document.addEventListener("DOMContentLoaded", boot);
})();