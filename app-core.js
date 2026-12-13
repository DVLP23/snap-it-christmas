// SNAP IT! shared screen code: routing, live connection, overlays, effects, home, join, help.
(function (G) {
  const TH = G.SnapTheme, B = G.Bingo, M = G.SnapMedia;
  const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
  const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const CH = B.parseChallenges(G.SNAP_CHALLENGES_EN || "");
  const CFG = G.SNAP_CONFIG || {};
  const liveReady = !!(CFG.url && CFG.key && !/YOUR_|example/i.test(CFG.url + CFG.key) && G.supabase);
  const A = { TH, B, M, $, $$, esc, CH, CFG, liveReady, live: null, demo: null, api: null, S: null, eid: null, view: null, offset: 0, urls: {}, unsub: null, poll: null, seen: {}, local: {} };
  G.SnapApp = A;
  const store = { get: (k, d) => { try { const v = localStorage.getItem("snapit-" + k); return v == null ? d : JSON.parse(v) } catch (e) { return d } }, set: (k, v) => { try { localStorage.setItem("snapit-" + k, JSON.stringify(v)) } catch (e) {} } };
  A.store = store;
  A.getLive = () => A.live || (liveReady ? (A.live = G.SnapAPI.LiveAPI(CFG)) : null);
  A.getDemo = () => A.demo || (A.demo = G.SnapAPI.DemoAPI(CH));
  A.serverNow = () => Date.now() + A.offset;
  A.fmtTime = (iso, ms) => { if (!iso) return ""; const d = new Date(iso); return d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" }) + (ms ? "." + String(d.getMilliseconds()).padStart(3, "0") : "") };
  A.fmtDate = iso => iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" }) : "";
  A.mini = (n, cells, big) => { const on = new Set(cells || []); let s = `<span class="mini${big ? " big" : ""}" style="grid-template-columns:repeat(${n},auto)" aria-hidden="true">`; for (let i = 0; i < n * n; i++) s += `<i class="${on.has(i) ? "on" : ""}"></i>`; return s + "</span>" };
  A.patternCells = p => p && p.sets ? (p.sets.length === 1 ? p.sets[0] : p.sets[0]) : [];
  A.initials = n => String(n || "?").split(/\s+/).map(w => w[0]).slice(0, 2).join("").toUpperCase();
  A.avatar = (path, name, cls) => `<span class="av ${cls || ""}">${path && A.urls[path] ? `<img src="${esc(A.urls[path])}" alt="">` : esc(A.initials(name))}</span>`;
  A.toast = (m, ms) => { $$(".toast").forEach(t => t.remove()); const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms || 2600) };
  A.zoom = (url, cap) => { const z = document.createElement("div"); z.className = "zoom"; z.innerHTML = `<div><img src="${esc(url)}" alt="${esc(cap || "Photo")}"><p>${esc(cap || "")}</p></div>`; z.onclick = () => z.remove(); document.body.appendChild(z) };
  A.loadUrls = async paths => { const need = paths.filter(p => p && !A.urls[p]); if (!need.length || !A.api) return; try { Object.assign(A.urls, await A.api.urls(need)) } catch (e) {} };

  // ---------- decorations ----------
  function lights() { const cols = ["#ff3b3b", "#ffd34d", "#3bd16f", "#4aa3ff", "#ff7ab8"]; $("#lights").innerHTML = Array.from({ length: 28 }, (_, i) => `<i style="--c:${cols[i % 5]};--d:${(i * .37 % 1.6).toFixed(2)}s"></i>`).join("") }
  let snowOn = false, snowRaf = 0;
  A.snow = on => {
    on = on && !matchMedia("(prefers-reduced-motion: reduce)").matches && store.get("snow", true); if (on === snowOn) return; snowOn = on; const c = $("#snow"), x = c.getContext("2d"); cancelAnimationFrame(snowRaf);
    if (!on) { x.clearRect(0, 0, c.width, c.height); return }
    const fl = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), r: 1 + Math.random() * 2.6, s: .2 + Math.random() * .6, w: Math.random() * 6 }));
    const step = t => { c.width = innerWidth; c.height = innerHeight; x.fillStyle = "rgba(255,255,255,.75)"; fl.forEach(f => { f.y += f.s / 400; if (f.y > 1.02) { f.y = -.02; f.x = Math.random() } x.beginPath(); x.arc((f.x + Math.sin(t / 1800 + f.w) * .01) * c.width, f.y * c.height, f.r, 0, 7); x.fill() }); snowRaf = requestAnimationFrame(step) };
    snowRaf = requestAnimationFrame(step);
  };
  // confetti + fireworks
  A.celebrate = (secs, fireworks) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const c = $("#fx"), x = c.getContext("2d"); c.width = innerWidth; c.height = innerHeight; const P = [], cols = ["#ffd34d", "#d81f3c", "#1d9a5a", "#fffaf0", "#4aa3ff", "#ff7ab8"], end = performance.now() + (secs || 4) * 1000;
    const burst = (bx, by, n, sp) => { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = sp * (.4 + Math.random()); P.push({ x: bx, y: by, vx: Math.cos(a) * v, vy: Math.sin(a) * v - (fireworks ? 0 : 6), r: 3 + Math.random() * 5, c: cols[i % cols.length], rot: Math.random() * 6, life: 1, fw: fireworks }) } };
    for (let i = 0; i < 160; i++) P.push({ x: Math.random() * c.width, y: -20 - Math.random() * c.height * .5, vx: (Math.random() - .5) * 3, vy: 2 + Math.random() * 3, r: 4 + Math.random() * 6, c: cols[i % cols.length], rot: Math.random() * 6, life: 1 });
    let lastF = 0;
    const step = t => {
      x.clearRect(0, 0, c.width, c.height);
      if (fireworks && t < end - 800 && t - lastF > 600) { lastF = t; burst(c.width * (.2 + Math.random() * .6), c.height * (.15 + Math.random() * .3), 70, 7) }
      P.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += p.fw ? .08 : .05; p.vx *= .99; p.rot += .1; if (p.fw) p.life -= .012; x.globalAlpha = Math.max(0, p.life); x.fillStyle = p.c; x.save(); x.translate(p.x, p.y); x.rotate(p.rot); if (p.fw) { x.beginPath(); x.arc(0, 0, p.r * .6, 0, 7); x.fill() } else x.fillRect(-p.r / 2, -p.r / 4, p.r, p.r / 2); x.restore() });
      x.globalAlpha = 1; for (let i = P.length - 1; i >= 0; i--) if (P[i].y > c.height + 40 || P[i].life <= 0) P.splice(i, 1);
      if (t < end || P.length) requestAnimationFrame(step); else x.clearRect(0, 0, c.width, c.height);
    };
    requestAnimationFrame(step);
  };

  // Fireworks behind an overlay's text: rockets with sparkling trails, glowing bursts (peony, ring, star, willow), twinkling glitter
  A.fireworks = (host, secs) => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches || !host) return;
    const c = document.createElement("canvas"); c.className = "fwk"; c.setAttribute("aria-hidden", "true"); host.prepend(c);
    const x = c.getContext("2d"), dpr = Math.min(2, devicePixelRatio || 1); let W = 0, H = 0;
    const size = () => { W = host.clientWidth; H = host.clientHeight; c.width = W * dpr; c.height = H * dpr; x.setTransform(dpr, 0, 0, dpr, 0, 0) }; size();
    const COLS = ["#ffd34d", "#ff4d6d", "#4dff9a", "#6ec8ff", "#ff9de2", "#fff6d6", "#ffb347"], sprite = {};
    const glow = col => sprite[col] || (sprite[col] = (() => { const s = document.createElement("canvas"); s.width = s.height = 32; const g = s.getContext("2d"), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, "#fff"); r.addColorStop(.18, col); r.addColorStop(.5, col + "55"); r.addColorStop(1, col + "00"); g.fillStyle = r; g.fillRect(0, 0, 32, 32); return s })());
    const R = [], P = [], end = performance.now() + (secs || 7) * 1000, big = Math.min(W, H);
    const launch = () => { const tx = W * (.15 + Math.random() * .7), ty = H * (.12 + Math.random() * .3); R.push({ x: tx + (Math.random() - .5) * W * .15, y: H + 10, tx, ty, v: (H - ty) / (34 + Math.random() * 10), c: COLS[Math.floor(Math.random() * COLS.length)] }) };
    const boom = (bx, by, col) => {
      const kind = ["peony", "peony", "ring", "star", "willow"][Math.floor(Math.random() * 5)], n = kind === "ring" ? 60 : kind === "willow" ? 90 : 110, sp = big / 160 * (kind === "willow" ? .8 : 1), c2 = COLS[Math.floor(Math.random() * COLS.length)];
      for (let i = 0; i < n; i++) {
        const a = i / n * 6.283 + Math.random() * .05; let v = kind === "ring" ? sp * 1.1 : sp * (.25 + Math.random() * .85);
        if (kind === "star") v = sp * (.45 + .55 * Math.abs(Math.cos(a * 2.5)));
        P.push({ x: bx, y: by, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: 1, fade: kind === "willow" ? .007 : .012 + Math.random() * .008, c: kind === "willow" ? "#ffd34d" : (i % 3 ? col : c2), r: kind === "willow" ? 7 : 9, g: kind === "willow" ? .035 : .05, tw: Math.random() < .3 });
      }
      for (let i = 0; i < 3; i++) P.push({ x: bx, y: by, vx: 0, vy: 0, life: .7, fade: .16, c: "#fff6d6", r: 16 - i * 4, g: 0 }); // quick flash
    };
    let last = 0, raf;
    const step = t => {
      if (!c.isConnected) return cancelAnimationFrame(raf);
      if (host.clientWidth !== W || host.clientHeight !== H) size();
      x.globalCompositeOperation = "destination-out"; x.fillStyle = "rgba(0,0,0,.22)"; x.fillRect(0, 0, W, H); // fading trails
      x.globalCompositeOperation = "lighter";
      if (t < end && t - last > 420 + Math.random() * 500) { last = t; launch(); if (Math.random() < .35) launch() }
      for (let i = R.length - 1; i >= 0; i--) { const k = R[i], dx = k.tx - k.x, dy = k.ty - k.y, d = Math.hypot(dx, dy); if (d < k.v * 1.5) { boom(k.tx, k.ty, k.c); R.splice(i, 1); continue }
        k.x += dx / d * k.v; k.y += dy / d * k.v; x.globalAlpha = 1; x.drawImage(glow("#ffe9a8"), k.x - 6, k.y - 6, 12, 12);
        if (Math.random() < .8) P.push({ x: k.x, y: k.y, vx: (Math.random() - .5) * .6, vy: Math.random() * .8, life: .7, fade: .04, c: "#ffcf70", r: 5, g: .02 }) }
      for (let i = P.length - 1; i >= 0; i--) { const p = P[i]; p.vx *= .985; p.vy = p.vy * .985 + p.g; p.x += p.vx; p.y += p.vy; p.life -= p.fade; if (p.life <= 0) { P.splice(i, 1); continue }
        x.globalAlpha = Math.max(0, Math.min(1, p.life)) * (p.tw && Math.random() < .35 ? .25 : .9); const r = p.r * (.5 + p.life * .5); x.drawImage(glow(p.c), p.x - r, p.y - r, r * 2, r * 2) }
      x.globalAlpha = 1; x.globalCompositeOperation = "source-over";
      if (t < end || P.length || R.length) raf = requestAnimationFrame(step); else c.remove();
    };
    launch(); launch(); raf = requestAnimationFrame(step);
  };
  // the word BINGO! with letters bouncing in one by one
  A.bingoWord = () => `<div class="bingoWord" aria-label="Bingo!">${"BINGO!".split("").map((l, i) => `<span style="animation-delay:${.15 + i * .09}s">${l}</span>`).join("")}</div>`;

  // ---------- overlays shown on every connected screen ----------
  A.overlay = (html, ms) => { $$(".over").forEach(o => o.remove()); const o = document.createElement("div"); o.className = "over"; o.setAttribute("role", "dialog"); o.innerHTML = `<div class="inner">${html}<p style="margin-top:22px"><button class="btn gold" data-close>Continue</button></p></div>`; o.addEventListener("click", e => { if (e.target === o || e.target.closest("[data-close]")) o.remove() }); const esc1 = e => { if (e.key === "Escape") { o.remove(); removeEventListener("keydown", esc1) } }; addEventListener("keydown", esc1); document.body.appendChild(o); if (ms) setTimeout(() => o.remove(), ms); return o };
  A.announceRound = r => {
    const p = r.pattern; TH.sound("round");
    A.overlay(`<div class="kick">New round</div><h1>Round ${r.number}${r.title ? ": " + esc(r.title) : ""}</h1>${r.prize ? `<div class="prizeBig">🎁 ${esc(r.prize)}</div>` : ""}
      <p style="font-size:1.3rem;font-weight:800;margin:18px 0 8px">Winning pattern: ${esc(p.name)}</p>${A.mini(r.size, p.sets.length === 1 ? p.sets[0] : p.sets[0], true)}
      <p style="opacity:.85">${esc(p.hint || "")}${p.sets.length > 1 ? " · any one counts" : ""}</p>`, 12000);
  };
  A.countdown = () => {
    const o = A.overlay(`<div class="kick">Get ready</div><div class="count">3</div>`); const el = o.querySelector(".count"); let n = 3; TH.sound("tick");
    const t = setInterval(() => { n--; if (n > 0) { el.textContent = n; el.style.animation = "none"; el.offsetWidth; el.style.animation = ""; TH.sound("tick") } else { clearInterval(t); el.textContent = "SNAP!"; TH.sound("go"); setTimeout(() => o.remove(), 900) } }, 1000);
  };
  A.announceWinner = async (S, roundId) => {
    const r = (S.rounds || []).find(x => x.id === roundId) || S.round; if (!r || !r.winner_id) return;
    const pl = (S.players || []).find(p => p.id === r.winner_id) || { name: r.winner }, sub = (S.submissions || []).find(s => s.round_id === r.id && s.player_id === r.winner_id && s.status === "approved");
    await A.loadUrls([pl.avatar, sub && sub.card_path]);
    const line = TH.winnerLines[Math.floor(Math.random() * TH.winnerLines.length)];
    const started = S.round && S.round.id === r.id ? S.round.started_at : null, took = started && sub ? Math.max(0, Date.parse(sub.submitted_at) - Date.parse(started)) : null;
    const li = TH.winnerLines.indexOf(line);
    const ov = A.overlay(`${A.bingoWord()}<div class="trophy">🏆</div><div class="kick">${esc(line)}</div><h1 class="winName">${esc(pl.name || r.winner)}</h1>
      ${pl.avatar && A.urls[pl.avatar] ? `<img class="winAv" src="${esc(A.urls[pl.avatar])}" alt="">` : ""}
      ${r.prize ? `<div class="prizeBig">🎁 ${esc(r.prize)}</div>` : ""}
      <p style="font-size:1.1rem;font-weight:800">Round ${r.number} · ${esc(typeof r.pattern === "string" ? r.pattern : r.pattern.name)}${took != null ? ` · finished in ${Math.floor(took / 60000)} min ${Math.round(took / 1000) % 60} s` : ""}</p>
      ${sub && sub.card_path && A.urls[sub.card_path] ? `<img class="winCard" src="${esc(A.urls[sub.card_path])}" alt="Winning bingo card">` : ""}`);
    ov.classList.add("win"); A.fireworks(ov, 9); A.celebrate(6);
    const name = pl.name || r.winner;
    // recorded announcer (fanfare, "Bingo! We have a winner!", crowd cheer), then the winner's name; synth sounds if the clip can't play
    TH.clip("win", li).then(d => setTimeout(() => speak(`Congratulations, ${name}!`), Math.max(1500, d * 1000 - 1300))).catch(() => { TH.sound("winner"); speak(`Bingo! ${name} wins round ${r.number}!`) });
  };
  A.announceAward = a => { const ov = A.overlay(`<div class="trophy">🌟</div><div class="kick">Special award</div><h1>${esc(a.title)}</h1><div class="prizeBig">${esc(a.name)}</div>${a.prize ? `<p style="font-size:1.3rem;font-weight:800">🎁 ${esc(a.prize)}</p>` : ""}`); TH.sound("winner"); A.fireworks(ov, 4); A.celebrate(4) };
  function pickVoice() {
    const vs = (G.speechSynthesis && speechSynthesis.getVoices()) || [], en = vs.filter(v => /^en(-|_|$)/i.test(v.lang));
    const pref = [/natural/i, /neural/i, /google us english/i, /samantha/i, /aria|jenny|ava|allison|zoe/i, /google uk english female/i, /en-us/i];
    for (const rx of pref) { const v = en.find(v => rx.test(v.name) || rx.test(v.lang)); if (v) return v } return en[0] || null;
  }
  function speak(t) { try { if (TH.muted || !store.get("voice", true) || !G.speechSynthesis) return; const u = new SpeechSynthesisUtterance(t), v = pickVoice(); if (v) u.voice = v; u.rate = 1.05; u.pitch = 1.15; u.volume = 1; speechSynthesis.cancel(); speechSynthesis.speak(u) } catch (e) {} }

  // ---------- live connection ----------
  // Every device listens for changes to its event and refetches the state, so nobody has to reload.
  A.connect = async (api, eid) => {
    if (A.eid === eid && A.api === api && A.unsub) return A.refresh();
    A.disconnect(); A.api = api; A.eid = eid; A.seen = store.get("seen-" + eid, {});
    api.onLink = s => { A.linked = s === "SUBSCRIBED"; A.drawLink() };
    A.unsub = api.subscribe(eid, kind => A.refresh(kind));
    A.poll = setInterval(() => A.refresh(), api.demo ? 4000 : 15000);
    await A.refresh();
  };
  A.disconnect = () => { if (A.unsub) A.unsub(); A.unsub = null; clearInterval(A.poll); A.poll = null; A.S = null; A.eid = null };
  let refreshing = null, again = false, lastKind = "";
  A.refresh = async kind => {
    if (kind) lastKind = kind;
    if (refreshing) { again = true; return refreshing }
    refreshing = (async () => {
      do {
        again = false;
        try {
          const S = await A.api.state(A.eid); A.offset = Date.parse(S.now) - Date.now(); A.online = true;
          const prev = A.S; A.S = S;
          const paths = []; (S.players || []).forEach(p => paths.push(p.avatar)); if (S.card) S.card.photos.forEach(p => paths.push(p.path)); if (S.round && S.round.board) S.round.board.forEach(b => paths.push(b.avatar)); if (S.round && S.round.approved) S.round.approved.slice(0, 20).forEach(p => paths.push(p.path));
          await A.loadUrls(paths);
          events(prev, S, lastKind); lastKind = "";
          A.snow(S.event.settings.snow !== false);
          if (A.render) A.render(true);
        } catch (e) { A.online = false; if (/not part|Not allowed|JWT|not found/i.test(e.message)) { A.toast(e.message); A.disconnect(); location.hash = "#/" } }
        A.drawLink();
      } while (again);
      refreshing = null;
    })();
    return refreshing;
  };
  A.drawLink = () => { const l = $("#link"); if (!l) return; l.hidden = !A.eid; l.className = "liveDot" + (A.online === false ? " off" : ""); l.textContent = A.online === false ? "Reconnecting…" : (A.api && A.api.demo ? "Demo" : "Live") };
  function events(prev, S, kind) {
    const r = S.round, key = (k, v) => { if (A.seen[k] === v) return false; A.seen[k] = v; store.set("seen-" + A.eid, A.seen); return true };
    if (!prev) { if (r) { key("round", r.id); key("live", r.id + r.started_at); if (r.winner_id) key("win", r.id + r.winner_id) } (S.awards || []).forEach(a => key("aw" + a.id, 1)); return }
    if (r && r.status !== "draft" && key("round", r.id) && A.view !== "hostsetup") A.announceRound(r);
    if (r && r.status === "live" && r.started_at && key("live", r.id + r.started_at) && (r.options || {}).countdown !== false && A.serverNow() - Date.parse(r.started_at) < 8000) A.countdown();
    if (r && r.winner_id && key("win", r.id + r.winner_id)) A.announceWinner(S, r.id);
    (S.awards || []).forEach(a => { if (key("aw" + a.id, 1)) A.announceAward(a) });
    if (kind && kind.startsWith("announce:winner:")) A.announceWinner(S, kind.split(":")[2]);
    if (prev.card && S.card) { // tell a player when the host rejects one of their photos or answers their bingo
      S.card.photos.forEach(p => { const o = prev.card.photos.find(q => q.cell === p.cell); if (o && o.status !== "rejected" && p.status === "rejected") A.toast("The host asked you to redo a photo: " + (p.note || "see your card"), 5000) });
    }
    (S.submissions || []).forEach(s => { const o = (prev.submissions || []).find(q => q.id === s.id); if (S.role === "player" && s.player_id === S.me && o && o.status !== s.status && s.status !== "approved") A.toast(s.status === "correction" ? "The host needs a change: " + (s.note || "check your card") : "Your bingo was not accepted: " + (s.note || ""), 6000) });
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && A.eid) A.refresh() });
  G.addEventListener("online", () => { if (A.eid) A.refresh(); if (A.flushQueue) A.flushQueue() });

  // ---------- frame + router ----------
  A.frame = (opts = {}) => {
    document.body.classList.toggle("tv", !!opts.tv);
    $("#top").innerHTML = `<a class="brandmini" href="#/" aria-label="Home">${TH.logo(42)}<span><b>${TH.title}</b><small>${TH.subtitle}</small></span></a><span class="sp"></span>
      ${(A.api && A.api.demo && A.eid) ? `<span class="demoTag">DEMO</span>` : ""}<span id="link" hidden></span>
      <button class="icon" id="mute" aria-label="${TH.muted ? "Sound off" : "Sound on"}" title="Sound">${TH.muted ? "🔇" : "🔊"}</button>`;
    $("#mute").onclick = () => { TH.setMuted(!TH.muted); A.frame(opts); A.drawLink(); if (!TH.muted) TH.sound("saved") };
    A.drawLink();
    $("#nav").hidden = !opts.nav; if (opts.nav) $("#nav").innerHTML = opts.nav;
  };
  const routes = {};
  A.route = (name, fn) => routes[name] = fn;
  A.go = h => { if (location.hash === h) router(); else location.hash = h };
  async function router() {
    const parts = location.hash.replace(/^#\/?/, "").split("?")[0].split("/").map(decodeURIComponent), name = parts[0] || "home";
    const q = new URLSearchParams(location.hash.split("?")[1] || location.search);
    $$(".sheet,.over,.zoom").forEach(e => e.remove());
    A.render = null; A.view = name; window.scrollTo(0, 0);
    try { await (routes[name] || routes.home)(parts.slice(1), q) } catch (e) { console.error(e); $("#main").innerHTML = `<div class="card"><h2>Something went wrong</h2><p>${esc(e.message)}</p><a class="btn" href="#/">Home</a></div>` }
  }
  G.addEventListener("hashchange", router);
  A.start = () => {
    lights(); A.snow(true);
    // coming back from the sign-in link in the host's email: finish signing in, then open the host screen
    if (/[?&]code=/.test(location.search) && A.getLive()) { A.getLive().session().then(() => { history.replaceState(null, "", location.pathname + "#/host"); router() }); return }
    router(); if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("sw.js").catch(() => {}) };
  document.body.classList.toggle("big", store.get("big", false));

  // remember the last game on this device so "My Bingo Card" and "Live Leaderboard" open it
  A.remember = o => store.set("last", Object.assign(store.get("last", {}), o));
  A.apiFor = mode => mode === "demo" ? A.getDemo() : A.getLive();

  // ---------- home ----------
  A.route("home", async () => {
    A.disconnect(); A.frame();
    const last = store.get("last", null);
    let st = "";
    if (last && last.eid) {
      try { const api = A.apiFor(last.mode); if (api) { if (api.demo) api.start(last.role === "host" ? "host" : ""); const S = await api.state(last.eid); const r = S.round;
        st = `<div class="status" aria-live="polite"><span>🎄 <b>${esc(S.event.name)}</b></span>${r ? `<span>Round <b>${r.number}</b></span>${r.prize ? `<span>Prize <b>${esc(r.prize)}</b></span>` : ""}<span>Status <b>${{ released: "Cards released", live: "Playing now", paused: "Paused", ended: "Round over" }[r.status] || r.status}</b></span>` : `<span><b>Waiting for the first round</b></span>`}</div>` } } catch (e) {}
    }
    $("#main").innerHTML = `<section class="view"><div class="hero"><div class="logoBig">${TH.logo(150)}</div><h1>${TH.title}</h1><div class="subt">${TH.subtitle}</div><div class="slogan">${TH.slogan}</div><div class="by">${TH.brand} · ${TH.tagline}</div></div>
      ${st}
      <nav class="menu" aria-label="Main menu">
        <a class="btn gold" href="#/host">🎅 Host a Game</a>
        <a class="btn" href="#/join">📸 Join a Game</a>
        <a class="btn green" href="${last && last.role === "player" ? `#/play/${last.eid}` : "#/join"}">🃏 My Bingo Card</a>
        <a class="btn light" href="${last && last.eid ? (last.role === "host" ? `#/host/${last.eid}/live` : `#/play/${last.eid}/leaders`) : "#/join"}">📊 Live Leaderboard</a>
        <a class="btn light" href="${last && last.eid ? `#/gallery/${last.eid}` : "#/join"}">🖼️ Photo Memories</a>
        <a class="btn light" href="#/how">❓ How to Play</a>
        <a class="btn light" href="#/rules">📜 Game Rules</a>
        <a class="btn ghost" style="color:var(--ivory)" href="#/demo">✨ Try the Demo</a>
      </nav>
      <p class="row" style="justify-content:center;color:#cfe3d8"><label class="chk" style="margin:0"><input type="checkbox" id="bigText" ${store.get("big", false) ? "checked" : ""}> Larger text and buttons</label></p>
      <p class="small" style="text-align:center;color:#cfe3d8">© 2026 rldomondon · ${TH.brand}. All rights reserved.</p></section>`;
    $("#bigText").onchange = e => { store.set("big", e.target.checked); document.body.classList.toggle("big", e.target.checked) };
  });

  // ---------- demo picker ----------
  A.route("demo", async () => {
    A.disconnect(); A.frame();
    $("#main").innerHTML = `<section class="view card"><span class="demoTag">DEMO</span><h2 style="margin-top:10px">Try SNAP IT! with sample players</h2>
      <p class="lead">The demo runs only in this browser. Eight sample players (with drawn sample photos) play along, send bingo claims and wait for you to approve them. Nothing here touches real games.</p>
      <div class="grid2"><button class="btn gold" data-demo="host">🎅 Be the host</button><button class="btn" data-demo="player">📸 Be a player</button><button class="btn green" data-demo="tv">📺 TV screen</button><button class="btn light" data-demo="gallery">🖼️ Sample photo gallery</button></div>
      <p class="small muted" style="margin-top:14px">Tip: open the demo in two browser tabs, one as host and one as a player, to see live updates.</p>
      <p><button class="link" data-demo="reset">Start the demo over</button></p></section>`;
    $("#main").onclick = async e => {
      const b = e.target.closest("[data-demo]"); if (!b) return; const d = A.getDemo(), k = b.dataset.demo;
      if (k === "reset") { await d.reset(); return A.toast("Demo reset") }
      if (k === "host") { d.start("host"); A.remember({ eid: "demo-event", mode: "demo", role: "host" }); return A.go("#/host/demo-event/live") }
      if (k === "tv") { d.start(""); await d.joinTv("DEMO25", "demo"); return A.go("#/tv/DEMO25/demo?demo=1") }
      if (k === "gallery") { d.start("host"); return A.go("#/gallery/demo-event?demo=1") }
      d.start(""); A.go("#/join/DEMO25?demo=1");
    };
  });

  // ---------- join ----------
  A.route("join", async (p, q) => {
    A.disconnect(); A.frame();
    const demo = q.get("demo") === "1" || (p[0] || "").toUpperCase() === "DEMO25", api = demo ? A.getDemo() : A.getLive();
    if (!api) { $("#main").innerHTML = setupNeeded(); return }
    if (demo) api.start("");
    let code = (p[0] || q.get("code") || "").toUpperCase(), info = null;
    const draw = (m) => {
      $("#main").innerHTML = `<section class="view card" style="max-width:620px;margin:0 auto">${demo ? `<span class="demoTag">DEMO</span>` : ""}<h2>Join a game</h2>
      ${!info ? `<p class="lead">Type the 6-letter game code from the host's screen, or scan the QR code with your phone camera.</p>
        <form id="f1"><label class="f">Game code<input id="code" class="code" maxlength="6" autocomplete="off" autocapitalize="characters" value="${esc(code)}" required></label><button class="btn wide">Find game</button><p class="msg" role="alert">${esc(m || "")}</p></form>`
      : `<p class="lead">You're joining <b>${esc(info.name)}</b></p>
        <form id="f2">${info.names.length ? `<label class="f">Pick your name<select id="pick"><option value="">${info.register ? "I'm not on the list" : "Choose your name"}</option>${info.names.map(n => `<option value="${n.id}">${esc(n.name)}</option>`).join("")}</select></label>` : ""}
        <label class="f" id="nmRow" ${!info.register ? "hidden" : ""}>Your name <span>First name and last initial is perfect</span><input id="nm" maxlength="40" autocomplete="given-name"></label>
        <fieldset style="border:0;padding:0;margin:8px 0"><legend class="small muted" style="font-weight:800">Photos and privacy</legend>
        <label class="chk"><input type="checkbox" id="c1" required> I agree to play and that the host can see the photos I add. I'll only photograph people who say it's OK.</label>
        <label class="chk"><input type="checkbox" id="c2" checked> My photos may appear in the shared photo gallery and on the TV screen.</label>
        <label class="chk"><input type="checkbox" id="c3"> I am under 18.</label>
        <label class="chk" id="gRow" hidden><input type="checkbox" id="c4"> My parent or guardian is here and agrees to me playing and to the choices above.</label></fieldset>
        <p class="small muted">Prefer not to be in pictures? That's fine: you can photograph decorations, food and willing friends instead, and the host can swap any challenge.</p>
        <button class="btn gold wide">Join the game</button><p class="msg" role="alert">${esc(m || "")}</p><button type="button" class="link" id="back">Use a different code</button></form>`}</section>`;
      const f1 = $("#f1"); if (f1) f1.onsubmit = async e => { e.preventDefault(); code = $("#code").value.trim().toUpperCase(); try { info = await api.lookup(code); if (!info) return draw("We could not find a game with that code. Check the letters and try again.") } catch (er) { return draw(er.message) } draw() };
      const f2 = $("#f2"); if (!f2) return;
      const pick = $("#pick"); if (pick) pick.onchange = () => $("#nmRow").hidden = !!pick.value || !info.register;
      $("#c3").onchange = e => $("#gRow").hidden = !e.target.checked;
      $("#back").onclick = () => { info = null; draw() };
      f2.onsubmit = async e => {
        e.preventDefault(); const btn = f2.querySelector(".btn"); btn.disabled = true;
        const consent = { host_view: $("#c1").checked, share: $("#c2").checked, minor: $("#c3").checked, guardian: $("#c4").checked, at: new Date().toISOString() };
        try { const r = await api.join(code, $("#nm") ? $("#nm").value : "", pick && pick.value || null, consent); A.remember({ eid: r.event_id, mode: demo ? "demo" : "live", role: "player", name: r.name, code }); TH.sound("saved"); A.go(`#/play/${r.event_id}`) }
        catch (er) { btn.disabled = false; f2.querySelector(".msg").textContent = er.message }
      };
    };
    if (code.length === 6) { try { info = await api.lookup(code) } catch (e) {} }
    draw();
  });
  function setupNeeded() { return `<section class="view card"><h2>Almost ready</h2><p>This copy of SNAP IT! isn't connected to its game server yet, so real games can't start. The person who set up the app needs to add the Supabase details to <b>config.js</b> (see the Setup Guide).</p><p>You can still try everything in the demo.</p><a class="btn gold" href="#/demo">Try the demo</a></section>` }
  A.setupNeeded = setupNeeded;

  // ---------- how to play + rules ----------
  A.route("how", async () => { A.disconnect(); A.frame(); $("#main").innerHTML = `<section class="view card"><h2>How to play</h2>
    <ol style="font-size:1.1rem;line-height:1.6;padding-left:1.2em">
    <li><b>Join.</b> Scan the QR code on the TV or type the game code, then pick your name.</li>
    <li><b>Get your card.</b> When the host releases a round, your bingo card appears by itself. Each square is a photo challenge.</li>
    <li><b>Look at the pattern.</b> Squares with a <b style="color:#8a6207">gold border</b> are the ones you need. The others are dimmed but you can still do them.</li>
    <li><b>Snap it.</b> Tap a square, then <b>Take Photo</b> or <b>Upload From Gallery</b>, and tap <b>Confirm Photo</b>. A green tick means it's saved.</li>
    <li><b>Shout BINGO!</b> When your pattern is complete the <b>Submit Bingo</b> button lights up. The game server records the exact time, to the thousandth of a second.</li>
    <li><b>Wait for the host.</b> The host checks your photos. The first valid bingo wins, and everyone's screen celebrates.</li></ol>
    <p class="banner info">Ask before you photograph someone, and never take photos that would embarrass anyone. Every challenge is just for fun.</p><a class="btn" href="#/">Back</a></section>` });
  A.route("rules", async () => { A.disconnect(); A.frame(); $("#main").innerHTML = `<section class="view card"><h2>Game rules</h2>
    <ul style="font-size:1.05rem;line-height:1.6;padding-left:1.2em">
    <li>Every photo must be taken at this event, during the current round, and must match its square's challenge.</li>
    <li>One photo per square. You can't use the same photo on two squares (the host can allow it).</li>
    <li>Everyone in a photo must agree to be photographed. Grandpa's nap counts only if Grandpa says yes.</li>
    <li>The official time of a bingo is the game server's time, not your phone's.</li>
    <li>The host reviews claims in the order they arrived. The first valid claim wins the round's prize, unless the host chose to let everyone who finishes win.</li>
    <li>If a claim needs fixing, the host can ask for a new photo. Your corrected claim gets a new time.</li>
    <li>The host's decision is final. Be kind, be silly, and have fun!</li></ul><a class="btn" href="#/">Back</a></section>` });
})(window);
