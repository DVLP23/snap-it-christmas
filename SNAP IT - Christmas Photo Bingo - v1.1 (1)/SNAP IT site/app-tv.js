// SNAP IT! TV presentation mode and Photo Memories gallery.
(function (G) {
  const A = G.SnapApp, { TH, B, M, $, $$, esc, store } = A;
  let api = null, slide = 0, slideT = null, wake = null;

  // ---------- TV ----------
  A.route("tv", async (p, q) => {   // a TV that opened the private TV link
    const demo = q.get("demo") === "1"; api = demo ? A.getDemo() : A.getLive(); if (!api) { $("#main").innerHTML = A.setupNeeded(); return }
    if (demo) api.start("");
    try { const r = await api.joinTv(p[0], p[1]); await tvStart(r.event_id) } catch (e) { A.frame(); $("#main").innerHTML = `<div class="card"><h2>TV link not working</h2><p>${esc(e.message)}</p></div>` }
  });
  A.route("tvhost", async p => {     // the host showing the TV screen on their own device
    const last = store.get("last", {}); api = A.apiFor(p[0] === "demo-event" ? "demo" : last.mode || "live"); if (!api) return; if (api.demo) api.start("host"); await tvStart(p[0]);
  });
  async function tvStart(eid) {
    A.frame({ tv: true }); A.render = () => tvDraw(); A.view = "tv";
    $("#main").innerHTML = `<div class="tvwrap"><p style="color:#fff">Connecting…</p></div>`;
    await A.connect(api, eid);
    clearInterval(slideT); slideT = setInterval(() => { slide++; const s = $(".tvshow"); if (s) tvDraw() }, 7000);
    try { wake = await navigator.wakeLock.request("screen") } catch (e) {}
    document.addEventListener("click", fs, { once: true });
  }
  function fs() { if (A.view === "tv" && !document.fullscreenElement && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => {}) }
  function tvDraw() {
    if (A.view !== "tv" || !A.S) return;
    const S = A.S, r = S.round, set = S.event.settings, url = `${location.origin}${location.pathname}#/join/${S.event.code}${api.demo ? "?demo=1" : ""}`;
    const showPhotos = set.tv_photos !== false, showRanks = set.tv_ranks !== false;
    const head = `<div class="tvhead">${TH.logo(90)}<div><h1>${TH.title} <span style="font:italic 700 .55em 'Playfair Display',serif;color:var(--gold2)">${TH.subtitle}</span></h1><div class="ev">${esc(S.event.name)}</div></div>${api.demo ? `<span class="demoTag" style="margin-left:auto">DEMO</span>` : ""}</div>`;
    const join = big => `<div class="card dark tvjoin">${M.qrSVG(url)}<div><div style="font-weight:800;font-size:${big ? 1.6 : 1.2}em">Scan to join, or go to the game link and type</div><div class="code">${esc(S.event.code)}</div></div></div>`;
    if (!r) {
      $("#main").innerHTML = `<div class="tvwrap"><div class="tvcol">${head}<div class="card dark"><div class="tvbig">Welcome! 🎄</div><p style="font-size:1.3em">Grab your phone and join the Christmas Photo Bingo. The first round starts soon.</p></div>${join(true)}</div>
        <div class="tvcol"><div class="card dark" style="flex:1"><div class="tvbig">${S.players.length} player${S.players.length === 1 ? "" : "s"} joined</div><div class="row" style="margin-top:1vw">${S.players.map(p => `<span class="pill" style="background:#ffffff18;color:#fff;font-size:1em">${A.avatar(p.avatar, p.name)} ${esc(p.name)}</span>`).join("")}</div></div></div></div>`;
      return;
    }
    const ph = (r.approved || []).filter(() => showPhotos), cur = ph.length ? ph[slide % ph.length] : null;
    if (cur) A.loadUrls(ph.slice(0, 20).map(x => x.path));
    const status = { released: "Cards are out! Starting soon", live: "Playing now", paused: "Paused", ended: r.winner_id ? "Round over" : "Round over" }[r.status];
    $("#main").innerHTML = `<div class="tvwrap"><div class="tvcol">${head}
      <div class="card dark"><div class="row" style="justify-content:space-between;align-items:center"><div><div style="color:var(--gold2);font-weight:900;letter-spacing:.2em;text-transform:uppercase">${status}</div><div class="tvbig">Round ${r.number}${r.title ? ": " + esc(r.title) : ""}</div>${r.prize ? `<div style="font:italic 700 1.5em 'Playfair Display',serif;color:var(--gold2)">🎁 ${esc(r.prize)}</div>` : ""}<div style="font-size:1.2em;font-weight:800;margin-top:.4vw">Pattern: ${esc(r.pattern.name)}</div></div>
        <div style="text-align:center">${A.mini(r.size, r.pattern.sets[0], true)}<div style="margin-top:.6vw;font-size:1.6em">${A.timerHTML()}</div></div></div></div>
      ${showRanks && r.board ? `<div class="card dark tv" style="flex:1;overflow:hidden"><div style="font-weight:900;font-size:1.2em;margin-bottom:.8vw">Race to BINGO</div>${A.barsHTML(r.board.slice(0, 10), S, { noPhotos: !showPhotos, legend: false })}</div>` : ""}</div>
      <div class="tvcol">${r.status !== "live" || !cur ? join(false) : ""}
      ${cur && A.urls[cur.path] ? `<figure class="tvshow"><img src="${esc(A.urls[cur.path])}" alt=""><figcaption>${esc(cur.name)} · ${esc(cur.text)}</figcaption></figure>` : `<div class="card dark" style="flex:1;display:grid;place-items:center;text-align:center"><div><div style="font-size:5em">📸</div><div class="tvbig">Photos appear here</div></div></div>`}
      ${r.status === "live" && cur ? `<div class="card dark" style="padding:1vw;font-size:1.1vw">Join: <b style="color:var(--gold2);letter-spacing:.2em">${esc(S.event.code)}</b></div>` : ""}</div></div>`;
  }

  // ---------- Photo Memories ----------
  let gal = [], filter = { k: "all" };
  A.route("gallery", async (p, q) => {
    const eid = p[0], last = store.get("last", {}); api = A.apiFor(eid === "demo-event" || q.get("demo") === "1" ? "demo" : last.mode || "live"); if (!api) { $("#main").innerHTML = A.setupNeeded(); return }
    if (api.demo) api.start();
    A.render = null; A.view = "gallery"; filter = { k: "all" };
    await A.connect(api, eid); if (!A.S) return;
    A.render = soft => { if (!soft) gDraw() };
    await load(); gDraw();
  });
  async function load() { gal = await api.gallery(A.eid); await A.loadUrls(gal.map(x => x.path)) }
  function gDraw() {
    A.frame(); const S = A.S, host = S.role === "host";
    const rounds = [...new Set(gal.map(x => x.round))].sort((a, b) => a - b), players = [...new Map(gal.map(x => [x.player_id, x.name])).entries()], teams = [...new Set(gal.map(x => x.team).filter(Boolean))];
    const list = gal.filter(x => filter.k === "all" || (filter.k === "fav" && x.favorite) || (filter.k === "win" && x.winner) || (filter.k === "r" && x.round === filter.v) || (filter.k === "p" && x.player_id === filter.v) || (filter.k === "t" && x.team === filter.v)).filter(x => !filter.q || (x.text + " " + x.name).toLowerCase().includes(filter.q));
    const chip = (k, v, l) => `<button data-f="${k}" data-v="${esc(v == null ? "" : v)}" aria-pressed="${filter.k === k && (v == null || filter.v == v)}">${esc(l)}</button>`;
    $("#main").innerHTML = `<section class="view"><div class="roundbar"><div><div class="title">🖼️ Photo Memories</div><div class="small" style="opacity:.85">${esc(S.event.name)} · ${gal.length} photo${gal.length === 1 ? "" : "s"}${host ? "" : " · only photos you're allowed to see"}</div></div><span style="flex:1"></span>
      <button class="btn small gold" data-show>▶ Slideshow</button>${host ? `<button class="btn small light" data-collage>Make a collage</button>` : ""}<a class="btn small light" href="${host ? `#/host/${A.eid}` : `#/play/${A.eid}`}">Back to game</a></div>
      <div class="chips">${chip("all", null, "All")}${chip("fav", null, "⭐ Funniest picks")}${chip("win", null, "🏆 Winners")}${rounds.map(r => chip("r", r, "Round " + r)).join("")}${teams.map(t => chip("t", t, "Team " + t)).join("")}${players.map(([id, n]) => chip("p", id, n)).join("")}</div>
      <input id="gq" placeholder="Search by challenge or name" value="${esc(filter.q || "")}" style="margin-bottom:12px">
      <div id="gl">${A.galHTML(list, host)}</div></section>`;
    const m = $("#main");
    m.onclick = async e => {
      const f = e.target.closest("[data-f]"); if (f) { filter = { k: f.dataset.f, v: f.dataset.f === "r" ? +f.dataset.v : f.dataset.v, q: filter.q }; return gDraw() }
      const fv = e.target.closest("[data-fav]"); if (fv) { e.stopPropagation(); await api.host(A.eid, "photo", { id: fv.dataset.fav, favorite: fv.dataset.on !== "1" }); await load(); return gDraw() }
      const dl = e.target.closest("[data-delp]"); if (dl) { e.stopPropagation(); if (await A.confirmBox("<h2>Delete this photo?</h2><p>It's removed from the player's card too.</p>", "Delete", "Keep")) { await api.host(A.eid, "delete_photo", { id: dl.dataset.delp }); await load(); gDraw() } return }
      if (e.target.closest("[data-show]")) return show(list);
      if (e.target.closest("[data-collage]")) return collage(list);
      const z = e.target.closest("[data-zoom]"); if (z && z.dataset.zoom) { A.zoom(z.dataset.zoom, z.dataset.cap); const zz = $(".zoom div"); const a = document.createElement("a"); a.className = "btn small gold"; a.textContent = "Download"; a.href = z.dataset.zoom; a.download = "snap-it-photo.jpg"; a.onclick = ev => ev.stopPropagation(); zz.appendChild(a) }
    };
    $("#gq").oninput = e => { filter.q = e.target.value.toLowerCase(); const host = A.S.role === "host"; $("#gl").innerHTML = A.galHTML(gal.filter(x => !filter.q || (x.text + " " + x.name).toLowerCase().includes(filter.q)), host) };
  }
  function show(list) {
    if (!list.length) return A.toast("No photos to show yet");
    const o = document.createElement("div"); o.className = "zoom"; o.style.cursor = "default"; let i = 0, t = null;
    const paint = () => { const p = list[i % list.length]; o.innerHTML = `<figure class="tvshow" style="width:min(1200px,96vw);height:min(80vh,70vw)"><img src="${esc(A.urls[p.path])}" alt=""><figcaption>${esc(p.name)} · ${esc(p.text)} · Round ${p.round}</figcaption></figure><div class="row" style="justify-content:center;margin-top:12px"><button class="btn small light" data-p>◀</button><button class="btn small gold" data-x>Close</button><button class="btn small light" data-n>▶</button></div>` };
    o.onclick = e => { if (e.target.closest("[data-x]")) { clearInterval(t); o.remove(); document.exitFullscreen && document.fullscreenElement && document.exitFullscreen() } if (e.target.closest("[data-n]")) { i++; paint() } if (e.target.closest("[data-p]")) { i = (i - 1 + list.length) % list.length; paint() } };
    paint(); document.body.appendChild(o); t = setInterval(() => { if (!document.body.contains(o)) return clearInterval(t); i++; paint() }, 5000);
    if (o.requestFullscreen) o.requestFullscreen().catch(() => {});
  }
  // a simple printable keepsake: up to 12 photos on one festive page
  async function collage(list) {
    const pick = list.slice(0, 12); if (!pick.length) return A.toast("No photos yet");
    const W = 2400, H = 3000, c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d");
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#7d0c20"); g.addColorStop(1, "#0a3f2a"); x.fillStyle = g; x.fillRect(0, 0, W, H); x.strokeStyle = "#d9a520"; x.lineWidth = 16; x.strokeRect(30, 30, W - 60, H - 60);
    x.fillStyle = "#fffaf0"; x.textAlign = "center"; x.font = "900 150px Montserrat, sans-serif"; x.fillText(A.S.event.name.slice(0, 26), W / 2, 230); x.font = "italic 700 80px 'Playfair Display', serif"; x.fillStyle = "#f3d27a"; x.fillText("Christmas memories · " + new Date().getFullYear(), W / 2, 340);
    const cols = pick.length > 6 ? 3 : 2, rows = Math.ceil(pick.length / cols), gap = 40, cw = (W - 160 - gap * (cols - 1)) / cols, ch = Math.min(cw, (H - 560 - gap * (rows - 1)) / rows);
    for (let i = 0; i < pick.length; i++) { const im = await M.loadImg(A.urls[pick[i].path]); const X = 80 + (i % cols) * (cw + gap), Y = 420 + Math.floor(i / cols) * (ch + gap); x.fillStyle = "#fffaf0"; x.fillRect(X - 12, Y - 12, cw + 24, ch + 24); if (im) { const s = Math.max(cw / im.width, ch / im.height); x.save(); x.beginPath(); x.rect(X, Y, cw, ch); x.clip(); x.drawImage(im, X + (cw - im.width * s) / 2, Y + (ch - im.height * s) / 2, im.width * s, im.height * s); x.restore() } x.fillStyle = "rgba(0,0,0,.6)"; x.fillRect(X, Y + ch - 70, cw, 70); x.fillStyle = "#fff"; x.font = "800 40px Nunito, sans-serif"; x.fillText(pick[i].name, X + cw / 2, Y + ch - 22) }
    x.font = "700 40px Nunito, sans-serif"; x.fillStyle = "#fffaf0"; x.fillText(`${TH.title} ${TH.subtitle} · ${TH.brand}`, W / 2, H - 70);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", .9)); const u = URL.createObjectURL(blob);
    const o = document.createElement("div"); o.className = "zoom"; o.style.cursor = "default"; o.innerHTML = `<div style="text-align:center"><img src="${u}" alt="Photo collage" style="max-height:74vh"><div class="row" style="justify-content:center;margin-top:12px"><button class="btn small gold" data-a="d">Download</button><button class="btn small green" data-a="s">Share</button><button class="btn small light" data-a="p">Print</button><button class="btn small ghost" style="color:#fff" data-a="x">Close</button></div></div>`;
    o.onclick = e => { const b = e.target.closest("[data-a]"); if (!b) return; const nm = "SNAP IT collage.jpg"; ({ d: () => M.download(blob, nm), s: () => M.share(blob, nm, "Christmas memories"), p: () => M.print(blob, nm), x: () => o.remove() })[b.dataset.a]() };
    document.body.appendChild(o);
  }
})(window);
