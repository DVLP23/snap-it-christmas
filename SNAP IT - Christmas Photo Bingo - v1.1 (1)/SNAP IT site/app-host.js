// SNAP IT! host screens: sign-in, event list, and the host dashboard.
(function (G) {
  const A = G.SnapApp, { TH, B, M, $, $$, esc, store, CH } = A;
  let api = null, tab = "live", D = null, openSub = null;

  // ---------- sign in + my events ----------
  A.route("host", async (p, q) => {
    if (p[0]) return dashboard(p[0], p[1] || "live", q);
    A.disconnect(); A.frame();
    const live = A.getLive();
    if (!live) { $("#main").innerHTML = A.setupNeeded(); return }
    api = live; const u = await api.user();
    if (!u || u.anon) return signIn();
    let access = { licensed: true, owner: false };
    try { const ts = await api.rpc("snap_terms_status", { p_version: A.TERMS_VERSION }); if (!ts.accepted) return A.termsScreen(api, u, () => A.go("#/host")); access = await api.rpc("snap_host_access") } catch (e) {}
    let evs = []; try { evs = await api.myEvents() } catch (e) {}
    $("#main").innerHTML = `<section class="view"><div class="card"><h2>Host a game</h2><p class="lead">Signed in as <b>${esc(u.email)}</b>. <button class="link" id="out">Sign out</button></p>
      <form id="nf"><label class="f">Event name<input id="en" list="names" maxlength="60" placeholder="${esc(TH.eventNames[0])}" required><datalist id="names">${TH.eventNames.map(n => `<option value="${esc(n)}">`).join("")}</datalist></label>
      <label class="chk"><input type="checkbox" id="agree" required> I'll only run this game with people who agree to be photographed, and I'll get a parent's or guardian's OK for children.</label>
      <button class="btn gold">🎄 Create event</button><p class="msg" role="alert"></p></form></div>
      ${!access.licensed ? `<div class="card"><p class="banner warn">This email doesn't have a host licence yet. Use the email you bought SNAP IT! with, or contact the seller.</p></div>` : ""}
      ${access.owner ? `<div class="card"><h2>App owner</h2><p class="lead">Manage buyer licences, see every host's events and storage, and run photo cleanup.</p><a class="btn gold" href="#/owner">Open the owner page</a></div>` : ""}
      <div class="card"><p class="small muted" style="margin:0">You accepted the Host Terms and Conditions. <button class="link" id="viewTerms">View them</button></p></div>
      ${evs.length ? `<div class="card"><h2>My events</h2><ul class="list">${evs.map(e => `<li><div class="grow"><b>${esc(e.name)}</b><span class="small muted">Code ${esc(e.code)} · ${e.players} players · ${A.fmtDate(e.created_at)}</span></div><a class="btn small" href="#/host/${e.id}">Open</a></li>`).join("")}</ul></div>` : ""}</section>`;
    $("#out").onclick = async () => { await api.signOut(); A.go("#/host") };
    $("#viewTerms").onclick = () => A.termsView();
    $("#nf").onsubmit = async e => { e.preventDefault(); try { const r = await api.createEvent($("#en").value.trim()); A.remember({ eid: r.id, mode: "live", role: "host", code: r.code }); A.go(`#/host/${r.id}/players`) } catch (er) { $("#nf .msg").textContent = er.message } };
  });
  function signIn(sent, email, m) {
    $("#main").innerHTML = `<section class="view card" style="max-width:560px;margin:0 auto"><h2>Host sign-in</h2><p class="lead">Hosts sign in with their email. Players never need an account.</p>
      ${!sent ? `<form id="sf"><label class="f">Email<input type="email" id="em" autocomplete="email" required value="${esc(email || "")}"></label><button class="btn wide">Send my sign-in code</button><p class="msg" role="alert">${esc(m || "")}</p></form>`
      : `<form id="vf"><p>We sent a code to <b>${esc(email)}</b>. Type it below, or tap the link in the email.</p><label class="f">Code<input id="tk" class="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></label><button class="btn gold wide">Sign in</button><p class="msg" role="alert">${esc(m || "")}</p><button type="button" class="link" id="again">Use a different email</button></form>`}</section>`;
    const sf = $("#sf"); if (sf) sf.onsubmit = async e => { e.preventDefault(); const em = $("#em").value.trim(); try { await api.sendCode(em); signIn(true, em) } catch (er) { signIn(false, em, er.message) } };
    const vf = $("#vf"); if (vf) { $("#again").onclick = () => signIn(false, email); vf.onsubmit = async e => { e.preventDefault(); try { await api.verifyCode(email, $("#tk").value.trim()); A.go("#/host") } catch (er) { signIn(true, email, er.message) } } }
  }

  // ---------- dashboard ----------
  const TABS = [["players", "👥 Players"], ["setup", "🎲 New round"], ["live", "📊 Live"], ["review", "✅ Review"], ["winners", "🏆 Winners"], ["settings", "⚙️ Settings"]];
  async function dashboard(eid, t, q) {
    tab = t; const last = store.get("last", {});
    api = A.apiFor(eid === "demo-event" ? "demo" : (last.eid === eid && last.mode) || "live"); if (!api) { $("#main").innerHTML = A.setupNeeded(); return }
    if (api.demo) api.start("host");
    A.remember({ eid, mode: api.demo ? "demo" : "live", role: "host" });
    A.render = soft => draw(soft); A.view = "host";
    await A.connect(api, eid); if (!A.S) return;
    if (A.S.role !== "host") { $("#main").innerHTML = `<div class="card"><h2>Only the host can open this</h2><a class="btn" href="#/">Home</a></div>`; return }
  }
  function draw(soft) {
    if (A.view !== "host" || !A.S) return;
    const ae = document.activeElement; if (soft && ae && ae.closest && ae.closest("#main") && ae.matches("input:not([type=checkbox]):not([type=radio]),textarea,select")) return;
    if (soft && $$(".sheet").length) { const s = $("#revBody"); if (s && openSub) drawReview(); }
    const S = A.S, pending = S.submissions.filter(s => s.status === "pending" && S.round && s.round_id === S.round.id).length;
    A.frame();
    const y = scrollY;
    $("#main").innerHTML = `<section class="${soft ? "" : "view"}"><div class="roundbar"><div><div class="title">${esc(S.event.name)}</div><div class="small" style="opacity:.85">Game code <b style="letter-spacing:2px;color:var(--gold2)">${esc(S.event.code)}</b> · ${S.players.length} player${S.players.length === 1 ? "" : "s"}${S.round ? ` · Round ${S.round.number}: ${({ released: "cards released", live: "playing", paused: "paused", ended: "over" })[S.round.status]}` : ""}</div></div><span style="flex:1"></span>
      <a class="btn small gold" href="#/tvhost/${S.event.id}">📺 TV screen</a><a class="btn small light" href="#/gallery/${S.event.id}">🖼️ Photo memories</a></div>
      <div class="tabs" role="tablist">${TABS.map(([k, l]) => `<button role="tab" aria-selected="${tab === k}" data-tab="${k}">${l}${k === "review" && pending ? `<span class="badge">${pending}</span>` : ""}</button>`).join("")}</div>
      <div id="tabBody">${({ players: playersTab, setup: setupTab, live: liveTab, review: reviewTab, winners: winnersTab, settings: settingsTab })[tab]()}</div></section>`;
    if (soft) scrollTo(0, y);
    $(".tabs").onclick = e => { const b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; history.replaceState(null, "", `#/host/${A.eid}/${tab}`); TH.sound("tap"); draw() } };
    bindAll(); fillLatecomers();
  }
  const host = async (action, a, okMsg) => { try { const r = await api.host(A.eid, action, a); if (okMsg) A.toast(okMsg); await A.refresh(); return r } catch (e) { A.toast(e.message, 5000); throw e } };
  const joinUrl = () => `${location.origin}${location.pathname}#/join/${A.S.event.code}${api.demo ? "?demo=1" : ""}`;
  const tvUrl = () => `${location.origin}${location.pathname}#/tv/${A.S.event.code}/${A.S.event.tv_key}${api.demo ? "?demo=1" : ""}`;

  // ---------- players ----------
  function playersTab() {
    const S = A.S, set = S.event.settings;
    return `<div class="grid2"><div class="card"><h2>Invite players</h2><p class="lead">Players scan this with their phone camera, or go to the link and type the code.</p>
      <div class="row" style="align-items:flex-start"><div style="width:180px">${M.qrSVG(joinUrl())}</div><div class="grow" style="flex:1;min-width:180px"><div class="code" style="text-align:left;color:var(--red2)">${esc(S.event.code)}</div>
      <p class="small" style="word-break:break-all">${esc(joinUrl())}</p><button class="btn small light" data-copy="${esc(joinUrl())}">Copy link</button></div></div>
      <label class="chk" style="margin-top:12px"><input type="checkbox" data-set="register" ${set.register !== false ? "checked" : ""}> Players can add their own names</label></div>
      <div class="card"><h2>TV screen</h2><p class="lead">Open this link on the TV's web browser (or a laptop connected to the TV). It shows the join code, the live chart, photos and winners. Keep this link private.</p>
      <div class="row"><div style="width:130px">${M.qrSVG(tvUrl())}</div><div class="grow" style="flex:1;min-width:160px"><button class="btn small light" data-copy="${esc(tvUrl())}">Copy TV link</button> <a class="btn small" href="#/tvhost/${S.event.id}">Show TV here</a><p class="small muted">Shared the link by mistake? <button class="link" data-act="newtv">Make a new TV link</button></p></div></div></div></div>
      <div class="card"><h2>Players (${S.players.length})</h2>
      <form id="addP" class="row"><input id="pn" placeholder="Name" maxlength="40" style="flex:2;min-width:160px" required><input id="pt" placeholder="Team (optional)" maxlength="20" style="flex:1;min-width:120px"><button class="btn green">Add player</button></form>
      <ul class="list">${S.players.map(p => `<li>${A.avatar(p.avatar, p.name)}<div class="grow"><b>${esc(p.name)}</b><span class="small muted">${p.joined ? "✓ Joined" : "Waiting to join"}${p.team ? " · Team " + esc(p.team) : ""}${p.consent && p.consent.minor ? " · Under 18 (guardian OK)" : ""}${p.consent && p.joined && !p.consent.share ? " · Photos private" : ""} · ID ${esc(p.id.slice(0, 6).toUpperCase())}</span></div>
        <button class="btn small light" data-edit="${p.id}">Edit</button><label class="btn small light" title="Profile picture">📷<input type="file" accept="image/*" hidden data-avatar="${p.id}"></label><button class="btn small ghost" style="color:var(--warn)" data-rm="${p.id}" aria-label="Remove ${esc(p.name)}">✕</button></li>`).join("") || `<li class="muted">No players yet. Add names here, or share the code so people can join.</li>`}</ul></div>`;
  }

  // ---------- new round ----------
  const defaults = () => ({ title: "", prize: "", size: 5, pattern: "line", random: false, customCells: [], free: true, distribution: "random", shuffle: false, aud: ["F"], d: ["e", "m", "c"], cats: [], type: "any", seated: false,
    have: { santa: false, grand: true, kid: true, pet: true, food: true, tree: true, gift: true, outside: false, snow: false }, removed: [], custom: [], base: [], time: 0, mode: "classic", auto: false, multi: false, countdown: true });
  const loadD = () => { D = Object.assign(defaults(), store.get("draft-" + A.eid, {})); return D };
  const saveD = () => store.set("draft-" + A.eid, D);
  const pool = () => B.filterPool(CH, { aud: D.aud, d: D.d, cats: D.cats, type: D.type, seated: D.seated, have: D.have, removed: D.removed, custom: D.custom });
  function setupTab() {
    loadD(); const S = A.S, n = D.size, need = n * n - (D.free && !B.patternFor(D.pattern, n).noFree ? 1 : 0), P = pool(), nextNo = Math.max(0, ...S.rounds.map(r => r.number)) + 1;
    const pat = B.patternsFor(n);
    return `<div class="card"><h2>Set up round ${nextNo}</h2>${S.round && ["released", "live", "paused"].includes(S.round.status) ? `<p class="banner warn">Releasing new cards ends round ${S.round.number}, which is still going. Its cards and photos are kept.</p>` : ""}
      <div class="grid2"><label class="f">Round title<input data-d="title" value="${esc(D.title)}" placeholder="Main event" maxlength="50"></label><label class="f">Prize<input data-d="prize" value="${esc(D.prize)}" list="prizes" placeholder="${esc(TH.prizes[1])}" maxlength="80"><datalist id="prizes">${TH.prizes.map(p => `<option value="${esc(p)}">`).join("")}</datalist></label></div>
      <h3>Card size</h3><div class="seg" role="group">${[[3, "3 × 3 Quick"], [4, "4 × 4 Standard"], [5, "5 × 5 Classic"], [6, "6 × 6 Ultimate"]].map(([k, l]) => `<button data-size="${k}" aria-pressed="${D.size === k}">${l}</button>`).join("")}</div>
      <label class="chk"><input type="checkbox" data-dc="free" ${D.free ? "checked" : ""}> FREE SPACE in the middle</label>
      <h3>Winning pattern</h3><div class="patterns"><button data-pat="random" aria-pressed="${D.random}"><span style="font-size:2rem">🎲</span>Surprise me</button>${pat.map(p => { const sh = B.patternFor(p.key, n, D.customCells); return `<button data-pat="${p.key}" aria-pressed="${!D.random && D.pattern === p.key}" title="${esc(p.hint)}">${A.mini(n, sh.sets[0] || [])}${esc(p.name)}</button>` }).join("")}</div>
      ${!D.random && D.pattern === "custom" ? `<p style="margin-top:12px"><b>Tap squares to draw your pattern</b></p><div class="editor" style="grid-template-columns:repeat(${n},auto)">${Array.from({ length: n * n }, (_, i) => `<button class="${D.customCells.includes(i) ? "on" : ""}" data-cc="${i}" aria-label="Square ${i + 1}" aria-pressed="${D.customCells.includes(i)}"></button>`).join("")}</div>` : ""}
      ${!D.random && D.pattern === "center" && D.free && n % 2 ? `<p class="banner info">With "Center square" the free space is turned off, so there's something to photograph.</p>` : ""}</div>
      <div class="card"><h2>Challenges</h2><p class="lead"><b>${P.length}</b> challenges match. Each card needs ${need}.${P.length < need && D.distribution !== "custom" ? ` <span style="color:var(--warn)">Pick more options or a smaller card.</span>` : ""}</p>
      <h3>Who's playing?</h3><div class="seg">${Object.entries(TH.audiences).map(([k, l]) => `<label class="opt"><input type="checkbox" data-aud="${k}" ${D.aud.includes(k) ? "checked" : ""}>${l}</label>`).join("")}</div>
      <h3 style="margin-top:14px">Difficulty</h3><div class="seg">${[["e", "Easy"], ["m", "Moderate"], ["c", "Challenging"]].map(([k, l]) => `<label class="opt"><input type="checkbox" data-diff="${k}" ${D.d.includes(k) ? "checked" : ""}>${l}</label>`).join("")}</div>
      <h3 style="margin-top:14px">Categories <span class="small muted">(none ticked = all)</span></h3><div class="seg">${Object.entries(TH.categories).map(([k, l]) => `<label class="opt"><input type="checkbox" data-cat="${k}" ${D.cats.includes(k) ? "checked" : ""}>${l}</label>`).join("")}</div>
      <h3 style="margin-top:14px">Type</h3><div class="seg">${[["any", "Any"], ["I", "Individual"], ["G", "Group"]].map(([k, l]) => `<button data-type="${k}" aria-pressed="${D.type === k}">${l}</button>`).join("")}</div>
      <label class="chk"><input type="checkbox" data-dc="seated" ${D.seated ? "checked" : ""}> Seated or limited-mobility friendly only</label>
      <h3 style="margin-top:14px">At this party we have…</h3><p class="small muted" style="margin-top:-6px">Untick anything you don't have, and challenges that need it are left out.</p><div class="seg">${Object.entries(TH.needs).map(([k, l]) => `<label class="opt"><input type="checkbox" data-have="${k}" ${D.have[k] !== false ? "checked" : ""}>${l}</label>`).join("")}</div>
      <details style="margin-top:14px"><summary style="font-weight:900;cursor:pointer">Review or remove individual challenges (${D.removed.length} removed)</summary><input id="chSearch" placeholder="Search challenges" style="margin:10px 0"><div class="chList" id="chList">${chList("")}</div></details>
      <details style="margin-top:10px" ${D.custom.length ? "open" : ""}><summary style="font-weight:900;cursor:pointer">Add your own challenges (${D.custom.length})</summary><form id="addC" class="row" style="margin-top:10px"><input id="cT" placeholder="e.g. Find someone wearing Tito Ben's famous hat" maxlength="90" style="flex:3;min-width:200px" required><input id="cI" placeholder="Emoji" maxlength="4" style="flex:0 0 90px"><button class="btn green small">Add</button></form>
      <ul class="list">${D.custom.map((c, i) => `<li><span style="font-size:1.4rem">${esc(c.i || "⭐")}</span><span class="grow">${esc(c.t)}</span><button class="btn small ghost" style="color:var(--warn)" data-rmc="${i}">✕</button></li>`).join("")}</ul></details></div>
      <div class="card"><h2>Cards</h2><div class="seg" role="group">${[["random", "Different for everyone"], ["shuffle", "Same challenges, mixed up"], ["same", "Identical cards"], ["custom", "I'll design the card"]].map(([k, l]) => `<button data-dist="${k}" aria-pressed="${D.distribution === k}">${l}</button>`).join("")}</div>
      ${D.distribution === "custom" ? designer() : ""}
      <h2 style="margin-top:18px">Play</h2><div class="grid2"><label class="f">Game mode<select data-d="mode"><option value="classic" ${D.mode === "classic" ? "selected" : ""}>Classic: play at your own pace</option><option value="speed" ${D.mode === "speed" ? "selected" : ""}>Speed bingo: race the clock</option><option value="family" ${D.mode === "family" ? "selected" : ""}>Family challenge: mix the generations</option><option value="senior" ${D.mode === "senior" ? "selected" : ""}>Senior-friendly: easy and seated</option></select></label>
      <label class="f">Time limit<select data-d="time">${[[0, "No time limit"], [300, "5 minutes"], [600, "10 minutes"], [900, "15 minutes"], [1200, "20 minutes"], [1800, "30 minutes"], [2700, "45 minutes"], [3600, "1 hour"]].map(([v, l]) => `<option value="${v}" ${+D.time === v ? "selected" : ""}>${l}</option>`).join("")}</select></label></div>
      <label class="chk"><input type="checkbox" data-dc="countdown" ${D.countdown ? "checked" : ""}> Show a 3-2-1 countdown on every screen when the round starts</label>
      <label class="chk"><input type="checkbox" data-dc="multi" ${D.multi ? "checked" : ""}> Everyone who finishes this round wins (otherwise the first valid bingo wins)</label>
      <label class="chk"><input type="checkbox" data-dc="auto" ${D.auto ? "checked" : ""}> Approve bingos automatically (no photo check: the first complete card wins)</label>
      <div class="row end" style="margin-top:16px"><button class="btn light" data-act="preview">Preview a card</button><button class="btn gold" data-act="release" ${A.S.players.length ? "" : "disabled"}>🎁 Release new bingo cards</button></div>
      ${A.S.players.length ? "" : `<p class="small muted" style="text-align:right">Add players or let them join first.</p>`}<div id="prev"></div></div>`;
  }
  function chList(qs) { const P = B.filterPool(CH, { aud: D.aud, d: D.d, cats: D.cats, type: D.type, seated: D.seated, have: D.have }); const s = qs.toLowerCase(); return P.filter(c => !s || c.t.toLowerCase().includes(s)).map(c => `<label><input type="checkbox" data-keep="${c.id}" ${D.removed.includes(c.id) ? "" : "checked"}>${esc(c.i)} ${esc(c.t)}</label>`).join("") || "<p class='muted'>Nothing matches.</p>" }
  function designer() {
    const n = D.size, fc = B.freeCell(n), free = D.free && !B.patternFor(D.pattern, n).noFree;
    return `<p style="margin-top:12px"><b>Tap a square to choose its challenge.</b> ${D.base.filter(Boolean).length}/${n * n - (free ? 1 : 0)} filled. <button class="link" data-act="autofill">Fill the empty ones for me</button></p>
      <div class="design" style="--n:${n}">${Array.from({ length: n * n }, (_, i) => free && i === fc ? `<button disabled style="background:#ffe28a">⭐ FREE</button>` : `<button class="${D.base[i] ? "set" : ""}" data-design="${i}">${D.base[i] ? esc(D.base[i].i + " " + D.base[i].t) : "+"}</button>`).join("")}</div>
      <label class="chk"><input type="checkbox" data-dc="shuffle" ${D.shuffle ? "checked" : ""}> Mix up the order on each player's card</label>`;
  }
  function roundConfig() {
    const n = D.size; let key = D.pattern;
    if (D.random) { const opts = B.patternsFor(n).filter(p => !["custom", "blackout", "double"].includes(p.key)); key = opts[Math.floor(Math.random() * opts.length)].key }
    const pattern = B.patternFor(key, n, D.customCells); if (!pattern.sets.length) throw new Error("Tap at least one square to make your custom pattern.");
    const free = D.free && !pattern.noFree;
    let base = []; if (D.distribution === "custom") { const fc = B.freeCell(n); for (let i = 0; i < n * n; i++) if (!(free && i === fc)) { if (!D.base[i]) throw new Error("Fill in every square of your custom card first."); base.push(D.base[i]) } }
    let filters = { aud: D.aud, d: D.d, cats: D.cats, type: D.type, seated: D.seated, have: D.have, removed: D.removed, custom: D.custom };
    if (D.mode === "senior") filters = Object.assign({}, filters, { d: ["e"], seated: true });
    return { n, pattern, free, base, filters };
  }
  async function release() {
    const S = A.S, cfg = roundConfig(), ids = S.players.map(p => p.id), P = B.filterPool(CH, cfg.filters);
    if (D.mode === "speed" && !+D.time) throw new Error("Speed bingo needs a time limit.");
    const seed = Date.now() % 1e9, cards = B.makeCards(ids, P, { size: cfg.n, free: cfg.free, noFree: cfg.pattern.noFree, distribution: D.distribution, shuffle: D.shuffle, base: cfg.base, seed });
    const ok = await A.confirmBox(`<h2>Release round ${Math.max(0, ...S.rounds.map(r => r.number)) + 1}?</h2><p><b>${esc(cfg.pattern.name)}</b> on a ${cfg.n} × ${cfg.n} card for ${ids.length} player${ids.length === 1 ? "" : "s"}${D.prize ? `, playing for <b>${esc(D.prize)}</b>` : ""}.</p><p class="small muted">Every player's screen updates by itself. Photos open when you press Start.</p>`, "Release cards", "Cancel");
    if (!ok) return;
    const r = await api.host(A.eid, "save_round", { title: D.title, prize: D.prize, size: cfg.n, pattern: cfg.pattern, free_space: cfg.free, distribution: D.distribution, mode: D.mode, time_limit: +D.time || 0, auto_approve: D.auto,
      options: { multi_winner: D.multi, countdown: D.countdown, gen: { filters: cfg.filters, distribution: D.distribution, shuffle: D.shuffle, base: cfg.base, seed } } });
    await api.host(A.eid, "release", { round_id: r.id, cards });
    TH.sound("round"); A.toast("Cards released to every player!"); D.title = ""; saveD(); tab = "live"; history.replaceState(null, "", `#/host/${A.eid}/live`); await A.refresh();
  }
  // players who join after the cards went out get a card of the same kind automatically
  let filling = false; const tried = new Set();
  async function fillLatecomers() {
    const S = A.S, r = S.round; if (filling || !r || !["released", "live", "paused"].includes(r.status) || !r.board) return;
    const has = new Set(r.board.map(b => b.player_id)), miss = S.players.filter(p => !has.has(p.id) && !tried.has(r.id + p.id)).map(p => p.id); if (!miss.length) return;
    filling = true; miss.forEach(id => tried.add(r.id + id));
    try {
      const g = (r.options || {}).gen || {}, P = B.filterPool(CH, g.filters || {});
      let cards;
      if ((g.distribution === "same" || g.distribution === "shuffle" || g.distribution === "custom") && r.board.length) {
        const any = await api.card(r.id, r.board[0].player_id), base = any.cells.filter(c => !c.free);
        cards = B.makeCards(miss, P, { size: r.size, free: r.free_space, distribution: "custom", shuffle: g.distribution !== "same" && (g.distribution === "shuffle" || g.shuffle), base, seed: Date.now() % 1e9 });
      } else cards = B.makeCards(miss, P, { size: r.size, free: r.free_space, distribution: "random", seed: Date.now() % 1e9 });
      await api.host(A.eid, "add_cards", { round_id: r.id, cards }); A.toast(`Gave cards to ${miss.length} new player${miss.length === 1 ? "" : "s"}`); A.refresh();
    } catch (e) { console.warn(e) } finally { filling = false }
  }

  // ---------- live ----------
  function liveTab() {
    const S = A.S, r = S.round;
    if (!r) return `<div class="card" style="text-align:center"><div style="font-size:3rem">🎁</div><h2>No round yet</h2><p class="lead">Set up the first round and release the cards.</p><button class="btn gold" data-tab2="setup">Set up round 1</button></div>`;
    const b = r.board || [], now = A.serverNow(), active = S.players.filter(p => p.seen_at && now - Date.parse(p.seen_at) < 5 * 60e3).length;
    const appr = S.submissions.filter(s => s.status === "approved" && s.round_id === r.id)[0], fastest = appr && r.started_at ? Math.round((Date.parse(appr.submitted_at) - Date.parse(r.started_at)) / 1000) : null;
    const stats = [[S.players.length, "Registered players"], [active, "Active now"], [b.filter(x => x.complete).length, "Completed cards"], [b.reduce((a, x) => a + x.photos, 0), "Photos uploaded"], [b.filter(x => !x.complete && x.need - x.done <= 1).length, "One photo away"], [fastest != null ? `${Math.floor(fastest / 60)}:${String(fastest % 60).padStart(2, "0")}` : "–", "Fastest approved bingo"]];
    const ctl = { released: `<button class="btn gold" data-ctl="start">▶ Start round</button>`, live: `<button class="btn light" data-ctl="pause">⏸ Pause</button>${r.ends_at ? `<button class="btn light" data-ctl="add_time">+5 min</button>` : ""}<button class="btn ghost" data-ctl="end">End round</button>`, paused: `<button class="btn gold" data-ctl="resume">▶ Resume</button><button class="btn ghost" data-ctl="end">End round</button>`, ended: `<button class="btn gold" data-tab2="setup">Set up the next round</button>` }[r.status];
    return `<div class="card"><div class="row" style="justify-content:space-between"><div><h2 style="margin:0">Round ${r.number}${r.title ? ": " + esc(r.title) : ""}</h2><div class="muted" style="font-weight:800">${esc(r.pattern.name)} · ${r.size}×${r.size}${r.prize ? " · 🎁 " + esc(r.prize) : ""}${r.mode && r.mode !== "classic" ? " · " + esc(r.mode) + " mode" : ""}</div></div>${A.mini(r.size, r.pattern.sets[0])}${A.timerHTML()}</div>
      <div class="row" style="margin-top:14px">${ctl}</div>${r.winner_id ? `<p class="banner good" style="margin-top:12px">🏆 Winner: ${esc((S.players.find(p => p.id === r.winner_id) || {}).name)}</p>` : ""}</div>
      <div class="stats">${stats.map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("")}</div>
      <div class="card"><h2>Progress toward the pattern</h2>${b.length ? A.barsHTML(b, S) : "<p class='muted'>No cards yet.</p>"}</div>`;
  }

  // ---------- review ----------
  function reviewTab() {
    const S = A.S, subs = S.submissions.slice().sort((a, b) => a.submitted_at.localeCompare(b.submitted_at) || a.seq - b.seq), cur = S.round && S.round.id;
    const forRound = id => subs.filter(s => s.round_id === id), firstPending = subs.find(s => s.status === "pending" && s.round_id === cur);
    const item = s => `<div class="sub${firstPending && s.id === firstPending.id ? " first" : ""}"><div class="row"><div class="grow" style="flex:1"><div class="when">${A.fmtTime(s.submitted_at, true)}</div><b>${esc(s.name)}</b> <span class="small muted">· ${esc(s.ref)} · ${A.fmtDate(s.submitted_at)}</span>${s.note ? `<div class="small">Note: ${esc(s.note)}</div>` : ""}</div>
      <span class="pill ${s.status === "approved" ? "purple" : s.status === "pending" ? "gold" : "red"}">${firstPending && s.id === firstPending.id ? "Review first · " : ""}${s.status}</span><button class="btn small${s.status === "pending" ? " gold" : " light"}" data-open="${s.id}">${s.status === "pending" ? "Review" : "View"}</button></div></div>`;
    return `<div class="card"><h2>Bingo claims</h2><p class="lead">In the order the game server received them. The first valid claim wins${S.round && (S.round.options || {}).multi_winner ? " (this round: everyone who finishes wins)" : ""}.</p>
      ${cur ? forRound(cur).map(item).join("") || "<p class='muted'>No claims yet this round.</p>" : "<p class='muted'>No round yet.</p>"}</div>
      ${S.rounds.filter(r => r.id !== cur && forRound(r.id).length).map(r => `<div class="card"><h3>Round ${r.number}</h3>${forRound(r.id).map(item).join("")}</div>`).join("")}`;
  }
  async function openReview(id) {
    openSub = id; const sh = document.createElement("div"); sh.className = "sheet"; sh.innerHTML = `<div style="width:min(1000px,100%)" id="revBody"><p>Loading…</p></div>`; sh.onclick = e => { if (e.target === sh) { sh.remove(); openSub = null } }; document.body.appendChild(sh); await drawReview();
  }
  async function drawReview() {
    const S = A.S, s = S.submissions.find(x => x.id === openSub), el = $("#revBody"); if (!s || !el) return;
    const card = await api.card(s.round_id, s.player_id); await A.loadUrls([...card.photos.map(p => p.path), s.card_path]);
    const g = card.progress || { best: [], complete: false }, need = new Set(g.best || []);
    const photos = card.photos.slice().sort((a, b) => (need.has(b.cell) - need.has(a.cell)) || a.cell - b.cell);
    el.innerHTML = `<button class="icon x" style="background:#0001;color:var(--ink)" data-close aria-label="Close">✕</button><h2>${esc(s.name)}</h2>
      <p class="lead">Submitted <b>${A.fmtDate(s.submitted_at)} ${A.fmtTime(s.submitted_at, true)}</b> (game server time) · Reference <b>${esc(s.ref)}</b> · Pattern ${g.complete ? "✅ complete" : "❌ not complete any more"}</p>
      ${s.card_path && A.urls[s.card_path] ? `<details><summary style="font-weight:900;cursor:pointer">Their bingo card picture</summary><img src="${esc(A.urls[s.card_path])}" style="width:100%;max-width:640px;border-radius:12px;cursor:zoom-in" data-zoom="${esc(A.urls[s.card_path])}" alt="Submitted card"></details>` : ""}
      <h3 style="margin-top:12px">Photos (squares needed for the pattern first)</h3><div class="photoRev">${photos.map(p => { const c = card.cells[p.cell]; return `<figure class="${p.status === "rejected" ? "rej" : p.status === "approved" ? "app" : ""}">${A.urls[p.path] ? `<img src="${esc(A.urls[p.path])}" alt="" data-zoom="${esc(A.urls[p.path])}" data-cap="${esc(c.t)}">` : ""}
        <figcaption>${need.has(p.cell) ? "⭐ " : ""}${esc(c.i)} ${esc(c.t)}<div class="small muted">${A.fmtTime(p.uploaded_at)}${p.status !== "ok" ? " · " + p.status : ""}${p.note ? " · " + esc(p.note) : ""}</div>
        <div class="row" style="margin-top:6px"><button class="btn small green" data-ph="approved" data-id="${p.id}">✓</button><button class="btn small" data-ph="rejected" data-id="${p.id}" style="background:var(--warn)">Redo</button><button class="btn small light" data-fav="${p.id}" data-on="${p.favorite ? 1 : 0}" aria-label="Favorite">${p.favorite ? "★" : "☆"}</button></div></figcaption></figure>` }).join("")}</div>
      <label class="f" style="margin-top:14px">Note to the player <span>Shown on their phone if you ask for a fix or reject</span><input id="revNote" maxlength="200" value="${esc(s.note || "")}"></label>
      <div class="row end"><button class="btn light" data-dec="correction">Ask for a fix</button><button class="btn ghost" style="color:var(--warn)" data-dec="reject">Reject claim</button><button class="btn gold" data-dec="approve" ${s.status === "approved" ? "disabled" : ""}>🏆 Approve and declare winner</button></div>`;
    el.onclick = async e => {
      if (e.target.closest("[data-close]")) { el.parentElement.remove(); openSub = null; return }
      const z = e.target.closest("[data-zoom]"); if (z) return A.zoom(z.dataset.zoom, z.dataset.cap);
      const ph = e.target.closest("[data-ph]"); if (ph) { let note; if (ph.dataset.ph === "rejected") { const v = await A.askBox("Why does this photo need redoing?", [{ label: "Shown on the player's phone", value: "Please retake this one" }], "Ask for a redo"); if (!v) return; note = v[0] } await host("photo", Object.assign({ id: ph.dataset.id, status: ph.dataset.ph }, note != null ? { note } : {})); return drawReview() }
      const fv = e.target.closest("[data-fav]"); if (fv) { await host("photo", { id: fv.dataset.fav, favorite: fv.dataset.on !== "1" }); return drawReview() }
      const d = e.target.closest("[data-dec]"); if (!d) return;
      if (d.dataset.dec === "approve" && !g.complete && !await A.confirmBox("<h2>Approve anyway?</h2><p>This card no longer completes the pattern (a photo was redone or removed).</p>", "Approve", "Go back")) return;
      try { await api.host(A.eid, "review", { id: s.id, decision: d.dataset.dec, note: $("#revNote").value }); el.parentElement.remove(); openSub = null; A.toast(d.dataset.dec === "approve" ? "Winner declared on every screen!" : "Sent to the player"); await A.refresh() } catch (er) { A.toast(er.message, 5000) }
    };
  }

  // ---------- winners + awards ----------
  function winnersTab() {
    const S = A.S;
    return `<div class="card"><h2>Round winners</h2><ul class="list">${S.rounds.filter(r => r.status !== "draft").map(r => `<li><span style="font-size:1.6rem">${r.winner ? "🏆" : "⏳"}</span><div class="grow"><b>Round ${r.number}${r.title ? ": " + esc(r.title) : ""}</b><span class="small muted">${esc(r.pattern)}${r.prize ? " · " + esc(r.prize) : ""} · ${r.winner ? "Winner: " + esc(r.winner) : r.status === "ended" ? "No winner" : "In progress"}</span></div>${r.winner ? `<button class="btn small light" data-again="${r.id}">Show on all screens</button>` : ""}</li>`).join("") || "<li class='muted'>No rounds yet.</li>"}</ul></div>
      <div class="card"><h2>Special awards</h2><form id="awF" class="grid2"><label class="f">Award<select id="awT">${TH.awards.map(a => `<option>${esc(a)}</option>`).join("")}<option value="_">Something else…</option></select><input id="awO" placeholder="Name your award" hidden maxlength="60"></label>
      <label class="f">Goes to<select id="awP" required>${S.players.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join("")}</select></label><label class="f">Prize (optional)<input id="awZ" maxlength="80"></label><div style="align-self:end"><button class="btn gold wide">🌟 Give award</button></div></form>
      <ul class="list">${S.awards.map(a => `<li><span style="font-size:1.5rem">🌟</span><div class="grow"><b>${esc(a.title)}</b><span class="small muted">${esc(a.name)}${a.prize ? " · " + esc(a.prize) : ""}</span></div><button class="btn small ghost" style="color:var(--warn)" data-rmaw="${a.id}">✕</button></li>`).join("")}</ul></div>`;
  }

  // ---------- settings ----------
  function settingsTab() {
    const s = A.S.event.settings, T = (k, l, d) => `<label class="chk"><input type="checkbox" data-set="${k}" ${s[k] !== undefined ? (s[k] ? "checked" : "") : (d ? "checked" : "")}> ${l}</label>`;
    return `<div class="grid2"><div class="card"><h2>Event</h2><form id="evF"><label class="f">Event name<input id="evN" value="${esc(A.S.event.name)}" maxlength="60" list="names"><datalist id="names">${TH.eventNames.map(n => `<option value="${esc(n)}">`).join("")}</datalist></label><button class="btn small green">Save name</button></form>
      <h3 style="margin-top:16px">Players can see</h3>${T("leaderboard", "The live leaderboard", true)}${T("gallery", "Shared photos from players who allowed it", true)}
      <h3 style="margin-top:16px">TV screen shows</h3>${T("tv_photos", "Photos (only from players who allowed sharing)", true)}${T("tv_ranks", "Player rankings and progress", true)}
      <h3 style="margin-top:16px">Photos</h3>${T("dup_photos", "Allow the same photo on more than one square", false)}<label class="f">Upload quality<select data-sel="quality"><option value="high" ${s.quality !== "standard" ? "selected" : ""}>High (best for printing)</option><option value="standard" ${s.quality === "standard" ? "selected" : ""}>Standard (faster on slow Wi-Fi)</option></select></label>
      <label class="f">Keep photos for <span>Photos are deleted automatically this long after the event's last activity. Results and winners are kept. Download any photos you want to keep before then.</span><select data-sel="retention_days">${[[7, "1 week"], [30, "30 days"], [90, "90 days"], [365, "1 year"]].map(([v, l]) => `<option value="${v}" ${+s.retention_days === v ? "selected" : ""}>${l}</option>`).join("")}</select></label>
      <h3 style="margin-top:16px">Fun</h3>${T("snow", "Falling snow", true)}${T("sounds", "Sound effects", true)}</div>
      <div class="card"><h2>Results</h2><p class="lead">Download every round, claim (with server times), winner and award.</p><div class="row"><button class="btn green" data-exp="csv">Download results (CSV)</button><button class="btn light" data-exp="json">Full data (JSON)</button></div>
      <h2 style="margin-top:22px">Event status</h2><p class="lead">${A.S.event.status === "open" ? "Open: players can join and upload." : "Closed: nobody can join or upload. Results and photos are kept."}</p><button class="btn light" data-act="${A.S.event.status === "open" ? "close" : "reopen"}">${A.S.event.status === "open" ? "Close the event" : "Reopen the event"}</button>
      <h2 style="margin-top:22px;color:var(--warn)">Delete</h2><p class="lead">Deletes the event, every card, result and photo for good. This can't be undone.</p><button class="btn ghost" style="color:var(--warn)" data-act="delete">Delete event and all photos</button></div></div>`;
  }

  // ---------- events ----------
  function bindAll() {
    const m = $("#main");
    m.onclick = async e => {
      const t = e.target;
      const tb = t.closest("[data-tab2]"); if (tb) { tab = tb.dataset.tab2; history.replaceState(null, "", `#/host/${A.eid}/${tab}`); return draw() }
      const cp = t.closest("[data-copy]"); if (cp) { try { await navigator.clipboard.writeText(cp.dataset.copy); A.toast("Copied") } catch (er) { A.askBox("Copy this link", [{ label: "Link", value: cp.dataset.copy }], "Done") } return }
      const rm = t.closest("[data-rm]"); if (rm) { const p = A.S.players.find(x => x.id === rm.dataset.rm); if (await A.confirmBox(`<h2>Remove ${esc(p.name)}?</h2><p>They leave the game. Their photos so far are kept.</p>`, "Remove", "Keep")) host("remove_player", { id: p.id }, "Removed"); return }
      const ed = t.closest("[data-edit]"); if (ed) { const p = A.S.players.find(x => x.id === ed.dataset.edit), v = await A.askBox("Edit player", [{ label: "Name", value: p.name }, { label: "Team (leave empty for none)", value: p.team || "" }]); if (!v) return; host("edit_player", { id: p.id, name: v[0].trim() || p.name, team: v[1].trim() }, "Saved"); return }
      const ac = t.closest("[data-act]"); if (ac) return act(ac.dataset.act);
      const ctl = t.closest("[data-ctl]"); if (ctl) { const c = ctl.dataset.ctl; if (c === "end" && !await A.confirmBox("<h2>End this round?</h2><p>Players can't add photos or claim bingo after this.</p>", "End round", "Keep playing")) return; return host(c, { round_id: A.S.round.id, secs: 300 }, { start: "Round started!", pause: "Paused", resume: "Resumed", end: "Round ended", add_time: "Added 5 minutes" }[c]) }
      const op = t.closest("[data-open]"); if (op) return openReview(op.dataset.open);
      const ag = t.closest("[data-again]"); if (ag) return host("announce", { what: "winner:" + ag.dataset.again }, "Showing on every screen");
      const ra = t.closest("[data-rmaw]"); if (ra) return host("remove_award", { id: ra.dataset.rmaw });
      const ex = t.closest("[data-exp]"); if (ex) return exportRes(ex.dataset.exp);
      // round setup
      const sz = t.closest("[data-size]"); if (sz) { D.size = +sz.dataset.size; D.customCells = []; D.base = []; if (!B.patternsFor(D.size).some(p => p.key === D.pattern)) D.pattern = "line"; saveD(); return draw() }
      const pt = t.closest("[data-pat]"); if (pt) { if (pt.dataset.pat === "random") D.random = true; else { D.random = false; D.pattern = pt.dataset.pat } saveD(); return draw() }
      const cc = t.closest("[data-cc]"); if (cc) { const i = +cc.dataset.cc; D.customCells = D.customCells.includes(i) ? D.customCells.filter(x => x !== i) : [...D.customCells, i]; saveD(); return draw() }
      const ty = t.closest("[data-type]"); if (ty) { D.type = ty.dataset.type; saveD(); return draw() }
      const di = t.closest("[data-dist]"); if (di) { D.distribution = di.dataset.dist; saveD(); return draw() }
      const rc = t.closest("[data-rmc]"); if (rc) { D.custom.splice(+rc.dataset.rmc, 1); saveD(); return draw() }
      const dz = t.closest("[data-design]"); if (dz) return pickChallenge(+dz.dataset.design);
    };
    m.onchange = async e => {
      const t = e.target;
      if (t.dataset.set) return host("event", { settings: { [t.dataset.set]: t.checked } }, "Saved");
      if (t.dataset.sel) return host("event", { settings: { [t.dataset.sel]: t.dataset.sel === "retention_days" ? +t.value : t.value } }, "Saved");
      if (t.dataset.avatar) { const f = t.files[0]; if (!f) return; try { const p = await M.processPhoto(f, 600, .85); await api.hostAvatar(A.eid, t.dataset.avatar, p.blob); A.toast("Picture saved"); A.refresh() } catch (er) { A.toast(er.message) } return }
      if (!D) return;
      if (t.dataset.d) { D[t.dataset.d] = t.value; saveD(); if (t.tagName === "SELECT") draw(); return }
      if (t.dataset.dc) { D[t.dataset.dc] = t.checked; saveD(); return draw() }
      const tog = (arr, v, on) => on ? [...new Set([...arr, v])] : arr.filter(x => x !== v);
      if (t.dataset.aud) { D.aud = tog(D.aud, t.dataset.aud, t.checked); saveD(); return draw() }
      if (t.dataset.diff) { D.d = tog(D.d, t.dataset.diff, t.checked); saveD(); return draw() }
      if (t.dataset.cat) { D.cats = tog(D.cats, t.dataset.cat, t.checked); saveD(); return draw() }
      if (t.dataset.have) { D.have[t.dataset.have] = t.checked; saveD(); return draw() }
      if (t.dataset.keep) { D.removed = tog(D.removed, t.dataset.keep, !t.checked); saveD(); return }
    };
    m.oninput = e => { if (e.target.id === "chSearch") $("#chList").innerHTML = chList(e.target.value); if (e.target.dataset.d && D) { D[e.target.dataset.d] = e.target.value; saveD() } };
    m.onsubmit = async e => {
      e.preventDefault(); const f = e.target;
      if (f.id === "addP") { try { await host("add_player", { name: $("#pn").value.trim(), team: $("#pt").value.trim() }, "Added"); } catch (er) {} return }
      if (f.id === "addC") { D.custom.push({ t: $("#cT").value.trim(), i: $("#cI").value.trim() || "⭐", d: "m" }); saveD(); return draw() }
      if (f.id === "evF") return host("event", { name: $("#evN").value }, "Saved");
      if (f.id === "awF") { const ti = $("#awT").value === "_" ? $("#awO").value.trim() : $("#awT").value; if (!ti) return; return host("award", { player_id: $("#awP").value, title: ti, prize: $("#awZ").value.trim(), round_id: A.S.round ? A.S.round.id : "" }, "Award announced on every screen!") }
    };
    const aw = $("#awT"); if (aw) aw.onchange = () => $("#awO").hidden = aw.value !== "_";
  }
  async function act(a) {
    try {
      if (a === "release") return await release();
      if (a === "preview") { const cfg = roundConfig(), c = B.makeCards(["x"], B.filterPool(CH, cfg.filters), { size: cfg.n, free: cfg.free, distribution: D.distribution, base: cfg.base, seed: Date.now() % 1e9 }).x, req = new Set(cfg.pattern.sets[0]);
        $("#prev").innerHTML = `<h3 style="margin-top:16px">Sample card · ${esc(cfg.pattern.name)}</h3><div class="board" style="--n:${cfg.n};max-width:560px" data-n="${cfg.n}">${c.map((x, i) => `<div class="cell${x.free ? " free" : ""}${cfg.pattern.sets.length === 1 && req.has(i) ? " req" : ""}"><span class="ic">${x.free ? "⭐" : esc(x.i)}</span><span class="tx">${x.free ? "FREE" : esc(x.t)}</span></div>`).join("")}</div>`; return }
      if (a === "autofill") { const P = B.shuffle(pool(), Math.random), used = new Set(D.base.filter(Boolean).map(c => c.id)), n = D.size, fc = B.freeCell(n), free = D.free && !B.patternFor(D.pattern, n).noFree; let j = 0; for (let i = 0; i < n * n; i++) { if (free && i === fc) continue; if (!D.base[i]) { while (j < P.length && used.has(P[j].id)) j++; if (P[j]) { D.base[i] = { id: P[j].id, t: P[j].t, i: P[j].i, d: P[j].d }; used.add(P[j].id); j++ } } } saveD(); return draw() }
      if (a === "newtv") { if (await A.confirmBox("<h2>Make a new TV link?</h2><p>The old link stops working. Open the new one on your TV.</p>", "Make new link", "Cancel")) await host("new_tv_key", {}, "New TV link ready"); return }
      if (a === "close" || a === "reopen") return await host(a, {}, a === "close" ? "Event closed" : "Event reopened");
      if (a === "delete") { const v = await A.askBox("Type DELETE to remove this event and every photo for good", [{ label: "Type DELETE", placeholder: "DELETE" }], "Delete forever"); if (!v || v[0].trim() !== "DELETE") return; await api.deleteEventFiles(A.eid); await api.host(A.eid, "delete_event", {}); store.set("last", {}); A.toast("Event deleted"); A.disconnect(); A.go(api.demo ? "#/demo" : "#/host"); return }
    } catch (e) { A.toast(e.message, 5000) }
  }
  function pickChallenge(i) {
    const P = pool(), sh = document.createElement("div"); sh.className = "sheet";
    sh.innerHTML = `<div><h2>Square ${i + 1}</h2><input id="pq" placeholder="Search or type your own challenge" maxlength="90"><div class="chList" style="margin-top:10px" id="pl"></div><div class="row end" style="margin-top:12px"><button class="btn light" data-x>Cancel</button><button class="btn green" data-own>Use what I typed</button>${D.base[i] ? `<button class="btn ghost" data-clear>Clear</button>` : ""}</div></div>`;
    const list = q => sh.querySelector("#pl").innerHTML = P.filter(c => !q || c.t.toLowerCase().includes(q.toLowerCase())).slice(0, 80).map(c => `<label style="cursor:pointer" data-pick="${c.id}">${esc(c.i)} ${esc(c.t)}</label>`).join("");
    list(""); sh.querySelector("#pq").oninput = e => list(e.target.value);
    sh.onclick = e => {
      const set = v => { D.base[i] = v; saveD(); sh.remove(); draw() };
      if (e.target === sh || e.target.closest("[data-x]")) return sh.remove();
      if (e.target.closest("[data-clear]")) return set(null);
      if (e.target.closest("[data-own]")) { const v = sh.querySelector("#pq").value.trim(); if (v) set({ id: "own" + Date.now().toString(36), t: v, i: "⭐", d: "m" }); return }
      const p = e.target.closest("[data-pick]"); if (p) { const c = P.find(x => x.id === p.dataset.pick); set({ id: c.id, t: c.t, i: c.i, d: c.d }) }
    };
    document.body.appendChild(sh); sh.querySelector("#pq").focus();
  }
  async function exportRes(kind) {
    const x = await api.exportData(A.eid), name = (A.S.event.name || "event").replace(/[^\w -]+/g, "").trim();
    if (kind === "json") return M.download(new Blob([JSON.stringify(x, null, 2)], { type: "application/json" }), `SNAP IT results - ${name}.json`);
    const q = v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`, rows = [["Section", "Round", "Player", "Detail", "Status", "Server time", "Reference"]];
    x.rounds.forEach(r => { rows.push(["Round", r.number, r.winner || "", `${r.title || ""} | ${r.pattern} | ${r.size}x${r.size} | Prize: ${r.prize || ""}`, r.status, r.ended_at || "", ""]); (r.cards || []).forEach(c => rows.push(["Progress", r.number, c.player, `${c.done}/${c.need} pattern squares, ${c.photos} photos`, c.complete ? "complete" : "", "", ""])) });
    x.submissions.forEach(s => rows.push(["Bingo claim", s.round, s.player, s.note || "", s.status, s.submitted_at, s.ref]));
    x.awards.forEach(a => rows.push(["Award", "", a.player, a.title + (a.prize ? " | " + a.prize : ""), "", "", ""]));
    M.download(new Blob(["﻿" + rows.map(r => r.map(q).join(",")).join("\r\n")], { type: "text/csv" }), `SNAP IT results - ${name}.csv`);
  }
})(window);
