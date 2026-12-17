/* StayScope 3D scenes (Three.js r128). Lazy-loaded by script.js only on pages that need them.
   - SS3D.globe(canvas, data)     : cinematic landing globe with real listing coordinates
   - SS3D.explorer(container, tip): interactive 3D location explorer with price bars */
(function () {
  "use strict";
  const T = window.THREE;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const low = window.SS ? window.SS.lowPower : false;
  const TIER = { Budget: 0x00e5ff, Standard: 0x6c8cff, Premium: 0x8b5cf6, Luxury: 0xff5a5f };
  const rad = (d) => (d * Math.PI) / 180;
  const lerpColor = (t) => { // cyan -> purple -> coral
    const a = new T.Color(0x00e5ff), b = new T.Color(0x8b5cf6), c = new T.Color(0xff5a5f);
    return t < 0.5 ? a.clone().lerp(b, t * 2) : b.clone().lerp(c, (t - 0.5) * 2);
  };
  const glowTexture = (() => {
    const c = document.createElement("canvas"); c.width = c.height = 64; const g = c.getContext("2d");
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)"); gr.addColorStop(0.35, "rgba(255,255,255,.55)"); gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64); return new T.CanvasTexture(c);
  })();

  function makeRenderer(canvas) {
    const r = new T.WebGLRenderer({ canvas, antialias: !low, alpha: true, powerPreference: low ? "low-power" : "high-performance" });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, low ? 1 : 1.75));
    r.setClearColor(0x000000, 0);
    return r;
  }
  function onVisible(el, cb) {
    if (!("IntersectionObserver" in window)) return () => true;
    let vis = true; new IntersectionObserver((e) => { vis = e[0].isIntersecting; cb(vis); }, { threshold: 0.01 }).observe(el); return () => vis;
  }

  /* ================================================================= GLOBE */
  function globe(canvas, data) {
    const R = 2.2, renderer = makeRenderer(canvas), scene = new T.Scene();
    const camera = new T.PerspectiveCamera(40, 1, 0.1, 100); camera.position.set(0, 0, 8.2);
    const root = new T.Group(); scene.add(root);
    const globeGroup = new T.Group(); root.add(globeGroup);
    const toVec = (lat, lon, r) => { const p = rad(90 - lat), t = rad(lon + 180); return new T.Vector3(-r * Math.sin(p) * Math.cos(t), r * Math.cos(p), r * Math.sin(p) * Math.sin(t)); };

    // core + atmosphere
    globeGroup.add(new T.Mesh(new T.SphereGeometry(R * 0.985, 48, 48), new T.MeshBasicMaterial({ color: 0x070d26 })));
    const rim = new T.Mesh(new T.SphereGeometry(R * 1.004, 64, 64), new T.ShaderMaterial({
      transparent: true, blending: T.AdditiveBlending, depthWrite: false,
      vertexShader: "varying vec3 vN;void main(){vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: "varying vec3 vN;void main(){float f=pow(1.-max(dot(vN,vec3(0.,0.,1.)),0.),2.6);vec3 c=mix(vec3(.55,.36,.97),vec3(0.,.9,1.),f);gl_FragColor=vec4(c,f*1.15);}",
    }));
    root.add(rim); // not in globeGroup, so the rim always faces the camera
    const halo = new T.Mesh(new T.SphereGeometry(R * 1.22, 48, 48), new T.ShaderMaterial({
      transparent: true, blending: T.AdditiveBlending, side: T.BackSide, depthWrite: false,
      vertexShader: "varying vec3 vN;void main(){vN=normalize(normalMatrix*normal);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: "varying vec3 vN;void main(){float i=pow(max(.72-dot(vN,vec3(0.,0.,1.)),0.),3.);gl_FragColor=vec4(.25,.55,1.,1.)*i*1.5;}",
    }));
    root.add(halo);

    // graticule
    const lineMat = new T.LineBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.16 });
    for (let lat = -60; lat <= 60; lat += 30) { const pts = []; for (let lon = -180; lon <= 180; lon += 6) pts.push(toVec(lat, lon, R * 1.002)); globeGroup.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), lineMat)); }
    for (let lon = -180; lon < 180; lon += 30) { const pts = []; for (let lat = -90; lat <= 90; lat += 6) pts.push(toVec(lat, lon, R * 1.002)); globeGroup.add(new T.Line(new T.BufferGeometry().setFromPoints(pts), lineMat)); }

    // listing markers (REAL coordinates from the database) + pulse at their centroid
    const pts = data.points || [];
    if (pts.length) {
      const pos = new Float32Array(pts.length * 3);
      pts.forEach((p, i) => { const v = toVec(p.lat, p.lon, R * 1.006); pos.set([v.x, v.y, v.z], i * 3); });
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(pos, 3));
      globeGroup.add(new T.Points(g, new T.PointsMaterial({ size: 0.11, map: glowTexture, color: 0xff5a5f, opacity: 0.5, transparent: true, depthWrite: false, blending: T.AdditiveBlending })));
      const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length, lon0 = pts.reduce((a, p) => a + p.lon, 0) / pts.length;
      var city = { lat: lat0, lon: lon0, pos: toVec(lat0, lon0, R * 1.006) };
      const normal = city.pos.clone().normalize();
      const ring = new T.Mesh(new T.RingGeometry(0.06, 0.075, 48), new T.MeshBasicMaterial({ color: 0xff5a5f, transparent: true, side: T.DoubleSide, depthWrite: false }));
      ring.position.copy(city.pos); ring.lookAt(city.pos.clone().add(normal)); globeGroup.add(ring); city.ring = ring;
      const beam = new T.Line(new T.BufferGeometry().setFromPoints([city.pos, normal.clone().multiplyScalar(R * 1.32)]), new T.LineBasicMaterial({ color: 0xff5a5f, transparent: true, opacity: 0.9 }));
      globeGroup.add(beam); city.top = normal.clone().multiplyScalar(R * 1.34);
    }

    // land dots + decorative network (Natural Earth land mask; the network lines are decoration, not data)
    fetch("/static/js/land_dots.json").then((r) => r.json()).then((land) => {
      const keep = low ? land.filter((_, i) => i % 2 === 0) : land;
      const arr = new Float32Array(keep.length * 3), vecs = keep.map(([lon, lat], i) => { const v = toVec(lat, lon, R * 1.003); arr.set([v.x, v.y, v.z], i * 3); return v; });
      const g = new T.BufferGeometry(); g.setAttribute("position", new T.BufferAttribute(arr, 3));
      globeGroup.add(new T.Points(g, new T.PointsMaterial({ size: 0.06, map: glowTexture, color: 0x86a6ff, transparent: true, opacity: 1, depthWrite: false, blending: T.AdditiveBlending })));
      const seg = [], max = low ? 120 : 260; let tries = 0;
      while (seg.length < max * 2 && tries++ < 6000) { const a = vecs[(Math.random() * vecs.length) | 0], b = vecs[(Math.random() * vecs.length) | 0]; const d = a.distanceTo(b); if (d > 0.25 && d < 0.75) seg.push(a, b); }
      globeGroup.add(new T.LineSegments(new T.BufferGeometry().setFromPoints(seg), new T.LineBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.22 })));
      invalidate();
    }).catch(() => {});

    // orbiting buildings: one per ward, height = real average price of that ward
    const orbit = new T.Group(); root.add(orbit);
    const buildings = [];
    const wards = (data.neighbourhoods || []).filter((w) => w.avg_price);
    const maxP = Math.max(1, ...wards.map((w) => w.avg_price));
    wards.forEach((w, i) => {
      const h = 0.22 + (w.avg_price / maxP) * 0.75, a = (i / wards.length) * Math.PI * 2, rr = 2.9 + (i % 3) * 0.22;
      const geo = new T.BoxGeometry(0.12 + (w.listings / 120) * 0.12, h, 0.12 + (w.listings / 120) * 0.12); geo.translate(0, h / 2, 0);
      const col = lerpColor(w.avg_price / maxP);
      const m = new T.Mesh(geo, new T.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.5 }));
      m.add(new T.LineSegments(new T.EdgesGeometry(geo), new T.LineBasicMaterial({ color: col })));
      m.position.set(Math.cos(a) * rr, Math.sin(a * 2.3) * 1.3, Math.sin(a) * rr * 0.6); m.rotation.z = 0.12 * Math.sin(i);
      m.userData = { ward: w, baseY: m.position.y, phase: i }; orbit.add(m); buildings.push(m);
    });

    // ambient particles
    const n = low ? 220 : 700, ap = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { const r = 5 + Math.random() * 14, t = Math.random() * 6.283, p = Math.acos(2 * Math.random() - 1); ap.set([r * Math.sin(p) * Math.cos(t), r * Math.cos(p) * 0.8, r * Math.sin(p) * Math.sin(t) - 4], i * 3); }
    const ag = new T.BufferGeometry(); ag.setAttribute("position", new T.BufferAttribute(ap, 3));
    const dust = new T.Points(ag, new T.PointsMaterial({ size: 0.07, map: glowTexture, color: 0x9d8cff, transparent: true, opacity: 0.7, depthWrite: false, blending: T.AdditiveBlending }));
    scene.add(dust);

    // layout, interaction, loop
    const wrap = canvas.parentElement, label = data.label; let aspect = 1;
    const layout = () => {
      const w = wrap.clientWidth, h = wrap.clientHeight; if (!w || !h) return;
      renderer.setSize(w, h, false); aspect = w / h; camera.aspect = aspect; camera.updateProjectionMatrix();
      root.position.set(aspect > 1.25 ? 2.15 : 0, aspect > 1.25 ? 0 : 1.2, 0); root.scale.setScalar(aspect > 1.25 ? 1 : 0.8);
      invalidate();
    };
    const spinOffset = city ? rad(90 - (city.lon + 180)) : 0;
    const state = { auto: 0, mx: 0, my: 0, tx: 0, ty: 0 };
    globeGroup.rotation.set(0.5, spinOffset, 0);
    window.addEventListener("pointermove", (e) => { state.tx = (e.clientX / innerWidth - 0.5) * 2; state.ty = (e.clientY / innerHeight - 0.5) * 2; if (!running) invalidate(); }, { passive: true });
    const ray = new T.Raycaster(), mouse = new T.Vector2(); let hovered = null;
    const hover = (e) => {
      if (!buildings.length || !label) return;
      const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(mouse, camera); const hit = ray.intersectObjects(buildings, false)[0];
      hovered = hit ? hit.object : null;
      if (hovered) { const w = hovered.userData.ward; label.innerHTML = `<b>${w.neighbourhood}</b><br>avg $${w.avg_price.toFixed(0)} · ${w.listings} listings`; label.style.left = e.clientX - r.left + 16 + "px"; label.style.top = e.clientY - r.top + 12 + "px"; label.style.transform = "none"; label.classList.add("on"); label.dataset.mode = "hover"; }
      else if (label.dataset.mode === "hover") { label.classList.remove("on"); label.dataset.mode = ""; }
    };
    window.addEventListener("pointermove", hover, { passive: true });

    let running = false, visible = true, last = 0; const clock = new T.Clock(); const v3 = new T.Vector3();
    const draw = () => {
      const t = clock.getElapsedTime();
      state.mx += (state.tx - state.mx) * 0.05; state.my += (state.ty - state.my) * 0.05;
      globeGroup.rotation.y = spinOffset + state.auto + state.mx * 0.35; globeGroup.rotation.x = 0.5 + state.my * 0.18;
      camera.position.x = state.mx * 0.5; camera.position.y = -state.my * 0.3; camera.lookAt(0, 0, 0);
      orbit.rotation.y = t * 0.12 + state.mx * 0.2;
      buildings.forEach((b) => { b.position.y = b.userData.baseY + Math.sin(t * 0.9 + b.userData.phase) * 0.12; b.material.opacity = b === hovered ? 0.9 : 0.5; });
      dust.rotation.y = t * 0.01;
      if (city) {
        const k = (t % 2.4) / 2.4; city.ring.scale.setScalar(1 + k * 5); city.ring.material.opacity = 1 - k;
        if (label && label.dataset.mode !== "hover") {
          globeGroup.updateMatrixWorld(); const wp = globeGroup.localToWorld(city.top.clone()), facing = globeGroup.localToWorld(city.pos.clone()).z > 0.4;
          v3.copy(wp).project(camera); const r = canvas.getBoundingClientRect();
          label.style.left = (v3.x * 0.5 + 0.5) * r.width + 10 + "px"; label.style.top = (-v3.y * 0.5 + 0.5) * r.height - 12 + "px";
          label.style.transform = "translate(-104%,-50%)"; label.innerHTML = `Albany, NY · ${pts.length} listings`; label.classList.toggle("on", facing);
        }
      }
      renderer.render(scene, camera);
    };
    const loop = () => {
      if (!visible || document.hidden) { running = false; return; }
      const now = performance.now(), dt = Math.min((now - last) / 1000, 0.1); last = now;
      if (!reduce) state.auto += dt * 0.12;
      draw();
      if (!reduce) requestAnimationFrame(loop); else running = false;
    };
    function invalidate() { if (!running) { running = true; last = performance.now(); requestAnimationFrame(loop); } }
    onVisible(canvas, (v) => { visible = v; if (v) invalidate(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) invalidate(); });
    if ("ResizeObserver" in window) new ResizeObserver(layout).observe(wrap); else window.addEventListener("resize", layout);
    layout(); invalidate();
    window.addEventListener("pagehide", () => renderer.dispose());
  }

  /* ================================================================= EXPLORER */
  function explorer(container, tip) {
    const canvas = $c("canvas", container), renderer = makeRenderer(canvas), scene = new T.Scene();
    function $c(s, r) { return r.querySelector(s); }
    const camera = new T.PerspectiveCamera(45, 1, 0.1, 500);
    const view = { theta: 0.6, phi: 1.0, radius: 82, target: new T.Vector3(0, 4, 0) }, home = { theta: 0.6, phi: 1.0, radius: 82 };
    scene.fog = new T.FogExp2(0x060a1c, 0.0045);
    scene.add(new T.AmbientLight(0x8899ff, 0.8)); const dl = new T.PointLight(0x8b5cf6, 1.4, 300); dl.position.set(-40, 70, 30); scene.add(dl);
    const dl2 = new T.PointLight(0x00e5ff, 1.0, 300); dl2.position.set(50, 40, -30); scene.add(dl2);
    // ground
    const grid = new T.GridHelper(96, 32, 0x00e5ff, 0x1c2a58); grid.material.transparent = true; grid.material.opacity = 0.35; scene.add(grid);
    [18, 32, 46].forEach((r) => { const m = new T.Mesh(new T.RingGeometry(r - 0.06, r, 96), new T.MeshBasicMaterial({ color: 0x8b5cf6, transparent: true, opacity: 0.18, side: T.DoubleSide })); m.rotation.x = -Math.PI / 2; m.position.y = 0.02; scene.add(m); });

    let points = [], pointMesh = null, barMeshes = [], labels = [], dataGroup = new T.Group(), mode = "both"; scene.add(dataGroup);
    let hoverId = -1, running = false, visible = true, auto = !reduce, dirty = true, W = 1, H = 1;
    const dummy = new T.Object3D(), baseScale = 1;

    const labelSprite = (title, sub) => {
      const c = document.createElement("canvas"); c.width = 256; c.height = 96; const g = c.getContext("2d");
      g.fillStyle = "rgba(6,10,28,.82)"; g.strokeStyle = "rgba(0,229,255,.6)"; g.lineWidth = 3;
      g.beginPath(); g.roundRect ? g.roundRect(4, 4, 248, 88, 16) : g.rect(4, 4, 248, 88); g.fill(); g.stroke();
      g.fillStyle = "#fff"; g.font = "bold 30px system-ui,sans-serif"; g.textAlign = "center"; g.fillText(title, 128, 42);
      g.fillStyle = "#00E5FF"; g.font = "26px system-ui,sans-serif"; g.fillText(sub, 128, 76);
      const s = new T.Sprite(new T.SpriteMaterial({ map: new T.CanvasTexture(c), transparent: true, depthWrite: false })); s.scale.set(7.2, 2.7, 1); return s;
    };

    function clear() {
      dataGroup.children.slice().forEach((o) => { dataGroup.remove(o); if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } o.children.forEach((c) => { if (c.geometry) c.geometry.dispose(); if (c.material) c.material.dispose(); }); });
      barMeshes = []; labels = []; pointMesh = null;
    }

    function update(pts, wards) {
      clear(); points = pts; hoverId = -1; if (!pts.length) { invalidate(); return; }
      const lat0 = pts.reduce((a, p) => a + p.lat, 0) / pts.length, lon0 = pts.reduce((a, p) => a + p.lon, 0) / pts.length, k = Math.cos(rad(lat0));
      const px = (lon) => (lon - lon0) * k * 111.32, pz = (lat) => -(lat - lat0) * 110.57;
      const xs = pts.map((p) => px(p.lon)), zs = pts.map((p) => pz(p.lat));
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs), 0.2), s = 72 / span;
      const cx = (Math.max(...xs) + Math.min(...xs)) / 2, cz = (Math.max(...zs) + Math.min(...zs)) / 2;
      const X = (lon) => (px(lon) - cx) * s, Z = (lat) => (pz(lat) - cz) * s;
      // markers
      pointMesh = new T.InstancedMesh(new T.SphereGeometry(0.5, 10, 10), new T.MeshBasicMaterial({ color: 0xffffff }), pts.length);
      pts.forEach((p, i) => { dummy.position.set(X(p.lon), 0.6, Z(p.lat)); dummy.scale.setScalar(baseScale); dummy.updateMatrix(); pointMesh.setMatrixAt(i, dummy.matrix); pointMesh.setColorAt(i, new T.Color(TIER[p.price_category] || 0xffffff)); });
      pointMesh.instanceMatrix.needsUpdate = true; pointMesh.instanceColor.needsUpdate = true; dataGroup.add(pointMesh);
      // price bars (average price per ward at the ward centre)
      const maxP = Math.max(1, ...wards.map((w) => w.avg_price)), minP = Math.min(...wards.map((w) => w.avg_price));
      wards.forEach((w) => {
        const h = Math.max(1.2, (w.avg_price / maxP) * 24), col = lerpColor(maxP === minP ? 0.5 : (w.avg_price - minP) / (maxP - minP));
        const g = new T.BoxGeometry(2.6, h, 2.6), m = new T.Mesh(g, new T.MeshPhongMaterial({ color: col, emissive: col, emissiveIntensity: 0.35, transparent: true, opacity: 0.62, shininess: 90 }));
        m.position.set(X(w.lon), h / 2, Z(w.lat)); m.add(new T.LineSegments(new T.EdgesGeometry(g), new T.LineBasicMaterial({ color: col })));
        m.userData = { ward: w }; dataGroup.add(m); barMeshes.push(m);
        const sp = labelSprite(w.neighbourhood.replace(" Ward", ""), "$" + Math.round(w.avg_price)); sp.position.set(m.position.x, h + 2.4, m.position.z); dataGroup.add(sp); labels.push(sp);
      });
      applyMode(); invalidate();
    }
    function applyMode() {
      if (pointMesh) pointMesh.visible = mode !== "bars";
      barMeshes.forEach((b) => (b.visible = mode !== "points")); labels.forEach((l) => (l.visible = mode !== "points"));
      container.querySelectorAll("#mode-seg button").forEach((b) => b.classList.toggle("on", b.dataset.mode === mode)); invalidate();
    }
    container.querySelectorAll("#mode-seg button").forEach((b) => b.addEventListener("click", () => { mode = b.dataset.mode; applyMode(); }));
    const rotBtn = container.querySelector("#btn-rotate");
    rotBtn.classList.toggle("on", auto);
    rotBtn.addEventListener("click", () => { auto = !auto; rotBtn.classList.toggle("on", auto); invalidate(); });
    container.querySelector("#btn-reset").addEventListener("click", () => { Object.assign(view, home); view.target.set(0, 4, 0); invalidate(); });

    // camera
    const place = () => {
      view.phi = Math.min(Math.max(view.phi, 0.12), 1.52); view.radius = Math.min(Math.max(view.radius, 12), 200);
      camera.position.set(view.target.x + view.radius * Math.sin(view.phi) * Math.sin(view.theta), view.target.y + view.radius * Math.cos(view.phi), view.target.z + view.radius * Math.sin(view.phi) * Math.cos(view.theta));
      camera.lookAt(view.target);
    };

    // custom orbit controls: drag = rotate, right-drag / shift-drag / two fingers = pan, wheel / pinch = zoom
    const ptrs = new Map(); let lastPinch = 0;
    canvas.tabIndex = 0;
    canvas.addEventListener("contextmenu", (e) => e.preventDefault());
    canvas.addEventListener("pointerdown", (e) => { canvas.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY, btn: e.button, shift: e.shiftKey }); auto = false; rotBtn.classList.remove("on"); tipHide(); });
    const end = (e) => { ptrs.delete(e.pointerId); lastPinch = 0; };
    canvas.addEventListener("pointerup", end); canvas.addEventListener("pointercancel", end);
    const pan = (dx, dy) => {
      const f = view.radius * 0.0016, right = new T.Vector3().setFromMatrixColumn(camera.matrix, 0), up = new T.Vector3().setFromMatrixColumn(camera.matrix, 1);
      view.target.addScaledVector(right, -dx * f).addScaledVector(up, dy * f);
    };
    canvas.addEventListener("pointermove", (e) => {
      const p = ptrs.get(e.pointerId);
      if (p) {
        const dx = e.clientX - p.x, dy = e.clientY - p.y;
        if (ptrs.size === 2) {
          const [a, b] = [...ptrs.values()], d = Math.hypot(a.x - b.x, a.y - b.y); if (lastPinch) view.radius *= lastPinch / d; lastPinch = d; pan(dx / 2, dy / 2);
        } else if (p.btn === 2 || p.shift) pan(dx, dy);
        else { view.theta -= dx * 0.006; view.phi -= dy * 0.006; }
        p.x = e.clientX; p.y = e.clientY; invalidate();
      } else hoverCheck(e);
    });
    canvas.addEventListener("wheel", (e) => { e.preventDefault(); view.radius *= 1 + Math.sign(e.deltaY) * 0.09; invalidate(); }, { passive: false });
    canvas.addEventListener("keydown", (e) => {
      const m = { ArrowLeft: () => (view.theta -= 0.1), ArrowRight: () => (view.theta += 0.1), ArrowUp: () => (view.phi -= 0.08), ArrowDown: () => (view.phi += 0.08), "+": () => (view.radius *= 0.9), "=": () => (view.radius *= 0.9), "-": () => (view.radius *= 1.1) }[e.key];
      if (m) { e.preventDefault(); m(); invalidate(); }
    });
    canvas.addEventListener("pointerleave", tipHide);

    // hover tooltips
    const ray = new T.Raycaster(), mouse = new T.Vector2(); let pend = null;
    function tipHide() { tip.classList.remove("on"); if (hoverId >= 0 && pointMesh) { setScale(hoverId, baseScale); hoverId = -1; invalidate(); } }
    function setScale(i, sc) { pointMesh.getMatrixAt(i, dummy.matrix); dummy.matrix.decompose(dummy.position, dummy.quaternion, dummy.scale); dummy.scale.setScalar(sc); dummy.updateMatrix(); pointMesh.setMatrixAt(i, dummy.matrix); pointMesh.instanceMatrix.needsUpdate = true; }
    function hoverCheck(e) { pend = e; if (hoverCheck.t) return; hoverCheck.t = requestAnimationFrame(() => { hoverCheck.t = 0; hoverNow(pend); }); }
    function hoverNow(e) {
      const r = canvas.getBoundingClientRect(); mouse.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(mouse, camera);
      let html = "", hit;
      const pHit = pointMesh && pointMesh.visible ? ray.intersectObject(pointMesh)[0] : null, bHit = ray.intersectObjects(barMeshes.filter((b) => b.visible), false)[0];
      if (pHit && (!bHit || pHit.distance <= bHit.distance + 2)) {
        const p = points[pHit.instanceId]; if (hoverId !== pHit.instanceId) { if (hoverId >= 0) setScale(hoverId, baseScale); hoverId = pHit.instanceId; setScale(hoverId, 2.4); dirty = true; invalidate(); }
        html = `<b>${esc(p.name)}</b><div class="row"><span>Ward</span><span>${esc(p.neighbourhood)}</span></div><div class="row"><span>Room</span><span>${esc(p.room_type)}</span></div><div class="row"><span>Price</span><span>$${(+p.price).toFixed(2)} · ${p.price_category}</span></div><div class="row"><span>Available</span><span>${p.availability} days</span></div>`; hit = true;
      } else {
        if (hoverId >= 0) { setScale(hoverId, baseScale); hoverId = -1; invalidate(); }
        if (bHit) { const w = bHit.object.userData.ward; html = `<b>${esc(w.neighbourhood)}</b><div class="row"><span>Avg price</span><span>$${w.avg_price.toFixed(2)}</span></div><div class="row"><span>Listings</span><span>${w.listings}</span></div><div class="row"><span>Price range</span><span>$${Math.round(w.min_price)} – $${Math.round(w.max_price)}</span></div><div class="row"><span>Avg availability</span><span>${w.avg_availability} d</span></div>`; hit = true; }
      }
      if (hit) { tip.innerHTML = html; const cr = container.getBoundingClientRect(); tip.style.left = Math.min(e.clientX - cr.left + 16, cr.width - 270) + "px"; tip.style.top = Math.min(e.clientY - cr.top + 14, cr.height - 150) + "px"; tip.classList.add("on"); } else tip.classList.remove("on");
    }
    const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

    // loop (runs only while auto-rotating or when something changed)
    const loop = () => {
      if (!visible || document.hidden) { running = false; return; }
      if (auto && !ptrs.size) { view.theta += 0.0035; dirty = true; }
      if (dirty || ptrs.size) { dirty = false; place(); const t = performance.now() / 1000; labels.forEach((l) => l.quaternion.copy(camera.quaternion)); renderer.render(scene, camera); }
      if ((auto || ptrs.size) && !reduce) requestAnimationFrame(loop); else running = false;
    };
    function invalidate() { dirty = true; if (!running) { running = true; requestAnimationFrame(loop); } }
    onVisible(container, (v) => { visible = v; if (v) invalidate(); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) invalidate(); });
    const resize = () => { W = container.clientWidth; H = container.clientHeight; if (!W || !H) return; renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix(); invalidate(); };
    if ("ResizeObserver" in window) new ResizeObserver(resize).observe(container); else window.addEventListener("resize", resize);
    resize();
    window.addEventListener("pagehide", () => renderer.dispose());
    return { update, invalidate };
  }

  window.SS3D = { globe, explorer };
})();
