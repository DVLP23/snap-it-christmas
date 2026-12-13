// SNAP IT! player screens: the bingo card, photo capture, upload queue, Submit Bingo, leaderboard, results.
(function (G) {
  const A = G.SnapApp, { TH, B, M, $, $$, esc, store } = A;
  const pend = {};        // cell -> {url, status: uploading|waiting|error, msg}
  let tab = "card", api = null;
  const drawn = { tab: null, body: "" }; // what the player screen last showed

  // ---------- offline-safe upload queue ----------
  // Photos are kept on the phone until the server confirms them, so a dropped Wi-Fi signal never loses a picture.
  const Q = (() => {
    let dbp = null; const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open("snapit-queue", 1); r.onupgradeneeded = () => r.result.createObjectStore("q"); r.onsuccess = () => res(r.result); r.onerror = rej }));
    const tx = async (mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction("q", mode), s = t.objectStore("q"), out = fn(s); t.oncomplete = () => res(out && out.result); t.onerror = () => rej(t.error) }) };
    return { put: (k, v) => tx("readwrite", s => s.put(v, k)), del: k => tx("readwrite", s => s.delete(k)), all: async () => { const d = await open(); return new Promise(res => { const out = [], r = d.transaction("q").objectStore("q").openCursor(); r.onsuccess = () => { const c = r.result; if (c) { out.push([c.key, c.value]); c.continue() } else res(out) } }) } };
  })();
  let flushing = false;
  A.flushQueue = async () => {
    if (flushing || !A.S || A.S.role !== "player" || !api) return; flushing = true;
    try {
      for (const [k, v] of await Q.all()) {
        if (v.eid !== A.eid) continue;
        if (!A.S.round || A.S.round.id !== v.round) { await Q.del(k); delete pend[v.cell]; continue }
        pend[v.cell] = Object.assign(pend[v.cell] || {}, { url: pend[v.cell] && pend[v.cell].url || URL.createObjectURL(v.blob), status: "uploading" }); draw();
        try { await api.photo(A.S, v.cell, v.blob, v.hash, v.takenAt); await Q.del(k); delete pend[v.cell]; TH.sound("saved"); await A.refresh() }
        catch (e) {
          const offline = !navigator.onLine || /fetch|network|Failed|timeout/i.test(e.message);
          if (offline) pend[v.cell].status = "waiting"; else { await Q.del(k); pend[v.cell] = { status: "error", msg: e.message }; A.toast(e.message, 5000); setTimeout(() => { delete pend[v.cell]; draw() }, 6000) }
        }
        draw();
      }
    } finally { flushing = false }
  };
  setInterval(() => A.flushQueue(), 15000);

  // ---------- helpers ----------
  const R = () => A.S && A.S.round, C = () => A.S && A.S.card;
  const targetKey = () => "target-" + (R() && R().id);
  function doneCells() { const c = C(); if (!c) return []; const d = new Set(); c.cells.forEach((x, i) => x.free && d.add(i)); c.photos.forEach(p => p.status !== "rejected" && d.add(p.cell)); Object.entries(pend).forEach(([k, v]) => v.status !== "error" && d.add(+k)); return [...d] }
  function prog() { const r = R(); if (!r || !C()) return null; return B.progress(r.pattern.sets, doneCells(), store.get(targetKey(), null)) }
  function serverProg() { const r = R(); if (!r || !C()) return null; const c = C(), d = new Set(); c.cells.forEach((x, i) => x.free && d.add(i)); c.photos.forEach(p => p.status !== "rejected" && d.add(p.cell)); return B.progress(r.pattern.sets, [...d]) }
  const mySub = () => (A.S.submissions || []).filter(s => R() && s.round_id === R().id && s.player_id === A.S.me).pop();
  const photoOf = cell => C() && C().photos.find(p => p.cell === cell);
  function timer() { const r = R(); if (!r) return ""; if (r.status === "paused") return r.remaining != null ? `<span class="timer">⏸ ${fmt(r.remaining)}</span>` : `<span class="timer">⏸ Paused</span>`; if (!r.ends_at || r.status !== "live") return ""; const s = Math.max(0, Math.round((Date.parse(r.ends_at) - A.serverNow()) / 1000)); return `<span class="timer${s < 60 ? " low" : ""}" data-ends="${r.ends_at}">⏱ ${fmt(s)}</span>` }
  const fmt = s => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
  setInterval(() => $$("[data-ends]").forEach(e => { const s = Math.max(0, Math.round((Date.parse(e.dataset.ends) - A.serverNow()) / 1000)); e.textContent = "⏱ " + fmt(s); e.classList.toggle("low", s < 60) }), 1000);
  A.timerHTML = timer;

  // ---------- route ----------
  A.route("play", async (p, q) => {
    const eid = p[0]; tab = p[1] || "card"; const last = store.get("last", {});
    api = A.apiFor(eid === "demo-event" ? "demo" : (last.eid === eid ? last.mode : "live")); if (!api) { $("#main").innerHTML = A.setupNeeded(); return }
    if (api.demo) api.start("");
    A.render = () => draw();
    await A.connect(api, eid); if (!A.S) return;
    if (A.S.role !== "player") { $("#main").innerHTML = `<div class="card"><h2>This device isn't a player in this game</h2><a class="btn" href="#/join">Join the game</a></div>`; return }
    A.flushQueue();
  });
  const NAV = [["card", "🃏", "My card"], ["leaders", "📊", "Leaders"], ["photos", "🖼️", "Photos"], ["results", "🏆", "Results"], ["help", "❓", "Help"]];
  function draw() {
    if (A.view !== "play" || !A.S) return;
    if (document.activeElement && document.activeElement.matches("#main input,#main textarea,#main select") && document.activeElement.type !== "checkbox") return;
    const S = A.S, show = NAV.filter(n => n[0] !== "leaders" || S.event.settings.leaderboard !== false);
    A.frame({ nav: show.map(n => `<button role="tab" aria-selected="${tab === n[0]}" data-tab="${n[0]}"><span aria-hidden="true">${n[1]}</span>${n[2]}</button>`).join("") });
    $("#nav").onclick = e => { const b = e.target.closest("[data-tab]"); if (b) { tab = b.dataset.tab; history.replaceState(null, "", `#/play/${A.eid}/${tab}`); TH.sound("tap"); draw(); scrollTo(0, 0) } };
    const me = S.players.find(p => p.id === S.me) || {};
    const head = `<div class="roundbar">${A.avatar(me.avatar, me.name)}<div><div class="title">${esc(me.name || "")}</div><div class="small" style="opacity:.8">${esc(S.event.name)} · ID ${esc(String(S.me).slice(0, 6).toUpperCase())}</div></div></div>`;
    const html = { card: cardView, leaders: leadersView, photos: photosView, results: resultsView, help: helpView }[tab] || cardView;
    // Redraws from live updates don't replay the fade-in, and nothing is redrawn when nothing changed (no blinking)
    const body = head + html(), same = drawn.tab === tab && $("#main .view[data-pv]");
    if (same && drawn.body === body) return;
    $("#main").innerHTML = `<section class="view${same ? " still" : ""}" data-pv>${body}</section>`; drawn.tab = tab; drawn.body = body;
    bind();
  }

  function cardView() {
    const S = A.S, r = R(), c = C();
    if (!r || !c) return `<div class="card" style="text-align:center"><div style="font-size:4rem">🎄</div><h2>You're in!</h2><p class="lead">Your bingo card will appear here as soon as the host releases the next round. No need to refresh.</p>${S.event.status === "closed" ? `<p class="banner warn">This event has ended.</p>` : ""}</div>`;
    const n = r.size, pr = prog(), sp = serverProg(), sets = r.pattern.sets, tgt = store.get(targetKey(), null);
    const req = new Set(tgt != null && sets[tgt] ? sets[tgt] : sets.length === 1 ? sets[0] : pr.cells), dimOthers = sets.length === 1 || tgt != null;
    const left = pr.need - pr.done, sub = mySub(), live = r.status === "live", canSubmit = live && sp && sp.complete && !(sub && ["pending", "approved"].includes(sub.status)) && !Object.keys(pend).length;
    let banner = "";
    if (r.status === "released") banner = `<div class="banner info">Cards are out! Look over your challenges. Photos open when the host starts the round.</div>`;
    if (r.status === "paused") banner = `<div class="banner warn">⏸ The host paused the game. Photos and bingo claims are on hold.</div>`;
    if (r.status === "ended") banner = r.winner_id ? `<div class="banner good">🏆 This round is over. ${esc(r.winner_id === S.me ? "You won!" : ((S.players.find(p => p.id === r.winner_id) || {}).name || "Someone") + " won.")}</div>` : `<div class="banner warn">This round is over.</div>`;
    if (sub && sub.status === "pending") banner += `<div class="banner info">🎉 Bingo sent at ${A.fmtTime(sub.submitted_at, true)}. The host is checking it now.</div>`;
    if (sub && sub.status === "correction") banner += `<div class="banner bad">The host needs a change: ${esc(sub.note || "check the squares marked Redo")}. Fix it, then submit again.</div>`;
    if (sub && sub.status === "rejected") banner += `<div class="banner bad">Your bingo wasn't accepted${sub.note ? ": " + esc(sub.note) : "."}</div>`;
    if (sub && sub.status === "approved") banner += `<div class="banner good">🏆 The host approved your bingo!</div>`;
    const cells = c.cells.map((x, i) => {
      const ph = photoOf(i), pd = pend[i], url = pd && pd.url || (ph && A.urls[ph.path]), isReq = req.has(i), done = x.free || (ph && ph.status !== "rejected") || (pd && pd.status !== "error");
      const st = pd ? (pd.status === "uploading" ? `<span class="st">Saving…</span>` : pd.status === "waiting" ? `<span class="st">☁ Waiting to sync</span>` : `<span class="st bad">Not saved</span>`) : ph && ph.status === "rejected" ? `<span class="st bad">Redo</span>` : "";
      return `<button class="cell${x.free ? " free" : ""}${url ? " has" : ""}${isReq ? " req" : ""}${dimOthers && !isReq ? " dim" : ""}" data-cell="${i}" aria-label="${esc((x.free ? "Free space" : x.t) + (done ? ", done" : "") + (isReq ? ", needed for the pattern" : ""))}">
        ${url && !x.free ? `<img src="${esc(url)}" alt="" loading="lazy">` : ""}<span class="ic" aria-hidden="true">${x.free ? "⭐" : esc(x.i || "📸")}</span><span class="tx">${x.free ? "FREE" : esc(x.t)}</span>${done && !x.free ? `<span class="tick" aria-hidden="true">✓</span>` : ""}${st}</button>`;
    }).join("");
    const pick = r.pattern.pick && sets.length > 1 ? `<label class="f small">Aim for one line <span>Optional: any finished line still counts</span><select id="target"><option value="">Any line</option>${sets.map((s, i) => `<option value="${i}" ${tgt === i ? "selected" : ""}>${lineName(s, n)}</option>`).join("")}</select></label>` : "";
    return `${banner}<div class="roundbar"><span class="title">Round ${r.number}${r.title ? " · " + esc(r.title) : ""}</span>${r.prize ? `<span class="prize">🎁 ${esc(r.prize)}</span>` : ""}<span class="sp" style="flex:1"></span>${timer()}</div>
      <div class="play"><div><div class="board" style="--n:${n}" data-n="${n}" role="grid" aria-label="Your bingo card">${cells}</div></div>
      <aside class="side"><div class="card"><div class="row" style="justify-content:space-between"><div><div class="small muted" style="font-weight:800">PATTERN</div><b>${esc(r.pattern.name)}</b><div class="small muted">${esc(r.pattern.hint || "")}</div></div>${A.mini(n, [...req])}</div>
        <div style="margin:14px 0 6px" class="row"><span class="bigcount">${pr.done}/${pr.need}</span><span class="muted" style="font-weight:800">${pr.complete || left <= 0 ? "Pattern complete!" : `${left} more photo${left === 1 ? "" : "s"} to go`}</span></div>
        <div class="prog" role="progressbar" aria-valuemin="0" aria-valuemax="${pr.need}" aria-valuenow="${pr.done}"><i style="width:${Math.round(pr.done / pr.need * 100)}%"></i></div>${pick}
        <button class="btn gold submit${canSubmit ? " ready" : ""}" id="bingo" ${canSubmit ? "" : "disabled"} style="margin-top:14px">BINGO!</button>
        <p class="small muted" style="margin:8px 0 0">${sub && sub.status === "pending" ? "Your BINGO is with the host. Hang tight!" : sub && sub.status === "approved" ? "Congratulations!" : !live ? "Bingo opens while the round is running." : canSubmit ? "Your pattern is complete. Tap BINGO to send it to the host!" : Object.keys(pend).length ? "Wait for your photos to finish saving." : "Finish the gold squares to unlock BINGO."}</p></div>
        ${sub && sub.card_path && A.urls[sub.card_path] ? `<div class="card"><h3>Your bingo card</h3><img src="${esc(A.urls[sub.card_path])}" style="width:100%;border-radius:12px;cursor:zoom-in" data-zoom="${esc(A.urls[sub.card_path])}" alt="Your submitted bingo card"><div class="row" style="margin-top:10px"><button class="btn small" data-cardimg="download">Download</button><button class="btn small green" data-cardimg="share">Share</button><button class="btn small light" data-cardimg="print">Print</button></div></div>` : ""}</aside></div>`;
  }
  function lineName(s, n) { const r0 = Math.floor(s[0] / n), c0 = s[0] % n; if (s.every(x => Math.floor(x / n) === r0)) return "Row " + (r0 + 1); if (s.every(x => x % n === c0)) return "Column " + (c0 + 1); if (s.length === n) return s[0] === 0 ? "Diagonal ↘" : "Diagonal ↙"; return "Shape " + (s.join(",")) }

  function leadersView() {
    const r = R(); if (!r || !r.board) return `<div class="card"><h2>Leaderboard</h2><p class="lead">The leaderboard appears when a round starts.</p></div>`;
    return `<div class="card"><h2>Live leaderboard</h2><p class="lead">Round ${r.number} · ${esc(r.pattern.name)}</p>${A.barsHTML(r.board, A.S)}</div>`;
  }
  function photosView() {
    setTimeout(async () => { const g = await api.gallery(A.eid); await A.loadUrls(g.map(x => x.path)); const el = $("#myPhotos"); if (!el) return; const mine = g.filter(x => x.player_id === A.S.me), others = g.filter(x => x.player_id !== A.S.me);
      el.innerHTML = `<h3>My photos (${mine.length})</h3>${A.galHTML(mine)}${others.length ? `<h3 style="margin-top:18px">Shared photos</h3>${A.galHTML(others)}` : ""}<p style="margin-top:14px"><a class="btn light" href="#/gallery/${A.eid}">Open Photo Memories</a></p>` }, 0);
    return `<div class="card"><h2>Photos</h2><div id="myPhotos"><p class="muted">Loading…</p></div></div>`;
  }
  function resultsView() {
    const S = A.S, mine = S.submissions.filter(s => s.player_id === S.me), me = S.players.find(p => p.id === S.me) || {};
    return `<div class="card"><h2>Results</h2><ul class="list">${S.rounds.filter(r => r.status !== "draft").map(r => `<li><span style="font-size:1.6rem">${r.winner_id === S.me ? "🏆" : r.winner ? "🎄" : "⏳"}</span><div class="grow"><b>Round ${r.number}${r.title ? ": " + esc(r.title) : ""}</b><span class="small muted">${esc(r.pattern)} · ${r.prize ? "Prize: " + esc(r.prize) + " · " : ""}${r.winner ? "Winner: " + esc(r.winner) : r.status === "ended" ? "No winner" : "In progress"}</span></div></li>`).join("") || "<li>No rounds yet.</li>"}</ul></div>
      ${S.awards.length ? `<div class="card"><h2>Special awards</h2><ul class="list">${S.awards.map(a => `<li><span style="font-size:1.6rem">🌟</span><div class="grow"><b>${esc(a.title)}</b><span class="small muted">${esc(a.name)}${a.prize ? " · " + esc(a.prize) : ""}</span></div></li>`).join("")}</ul></div>` : ""}
      <div class="card"><h2>My bingo claims</h2><ul class="list">${mine.map(s => `<li><div class="grow"><b>${esc(s.ref)}</b><span class="small muted">Round ${(S.rounds.find(r => r.id === s.round_id) || {}).number || "?"} · ${A.fmtDate(s.submitted_at)} ${A.fmtTime(s.submitted_at, true)}</span></div><span class="pill ${s.status === "approved" ? "purple" : s.status === "pending" ? "gold" : s.status === "correction" ? "red" : ""}">${s.status}</span></li>`).join("") || "<li>None yet.</li>"}</ul></div>
      <div class="card"><h2>My profile</h2><div class="row">${A.avatar(me.avatar, me.name)}<div class="grow"><b>${esc(me.name)}</b><div class="small muted">Player ID ${esc(String(S.me).toUpperCase())}</div></div></div>
      <label class="btn light small" style="margin-top:12px">Add a profile picture<input type="file" accept="image/*" id="avatarIn" hidden></label><p class="small muted">Optional. It shows next to your name on the leaderboard.</p></div>`;
  }
  function helpView() { return `<div class="card"><h2>Quick help</h2><ul style="line-height:1.7"><li>Tap any square to see its full challenge and add a photo.</li><li><b>Gold border</b> = needed for this round's pattern. Dimmed squares still count for fun.</li><li>A <b>green tick</b> means the photo is saved on the game server.</li><li><b>☁ Waiting to sync</b> means you're offline. The photo is safe on your phone and uploads by itself when you're back online.</li><li>When the <b>BINGO!</b> button glows, tap it. The game server records the exact time.</li></ul><p><a class="btn light" href="#/how">How to play</a> <a class="btn light" href="#/rules">Game rules</a></p><p class="small muted">Lost connection? Just reopen this page: your card and photos come back.</p></div>` }

  function bind() {
    const m = $("#main");
    m.onclick = async e => {
      const c = e.target.closest("[data-cell]"); if (c) { TH.sound("tap"); return openSquare(+c.dataset.cell) }
      const z = e.target.closest("[data-zoom]"); if (z) return A.zoom(z.dataset.zoom, z.dataset.cap);
      if (e.target.closest("#bingo")) return submit();
      const ci = e.target.closest("[data-cardimg]"); if (ci) { const s = mySub(); const blob = await (await fetch(A.urls[s.card_path])).blob(); const nm = `SNAP-IT-${s.ref}.jpg`; ({ download: () => M.download(blob, nm), share: () => M.share(blob, nm, "My SNAP IT! bingo card"), print: () => M.print(blob, nm) })[ci.dataset.cardimg]() }
    };
    const t = $("#target"); if (t) t.onchange = () => { store.set(targetKey(), t.value === "" ? null : +t.value); draw() };
    const av = $("#avatarIn"); if (av) av.onchange = async () => { const f = av.files[0]; if (!f) return; try { const p = await M.processPhoto(f, 600, .85); await api.avatar(A.S, p.blob); A.toast("Profile picture saved"); A.refresh() } catch (e) { A.toast(e.message) } };
  }

  // ---------- the square sheet ----------
  function openSquare(i) {
    const r = R(), c = C(), x = c.cells[i]; if (x.free) return A.toast("Free space! It already counts.");
    const ph = photoOf(i), pd = pend[i], live = r.status === "live";
    let picked = null, stream = null;
    const sh = document.createElement("div"); sh.className = "sheet"; sh.setAttribute("role", "dialog"); sh.setAttribute("aria-label", x.t);
    const close = () => { if (stream) stream.getTracks().forEach(t => t.stop()); if (picked) URL.revokeObjectURL(picked.url); sh.remove() };
    const paint = () => {
      const cur = picked ? picked.url : pd && pd.url || (ph && A.urls[ph.path]);
      sh.innerHTML = `<div><button class="icon x" style="background:#0001;color:var(--ink)" data-a="close" aria-label="Close">✕</button>
        <div class="chIcon" aria-hidden="true">${esc(x.i || "📸")}</div><div class="chText">${esc(x.t)}</div>
        ${ph && ph.status === "rejected" ? `<p class="banner bad">The host asked for a new photo${ph.note ? ": " + esc(ph.note) : "."}</p>` : ""}
        <div class="preview">${stream ? `<video autoplay playsinline muted></video>` : cur ? `<img src="${esc(cur)}" alt="Photo for this square" data-a="zoom">` : `<span>No photo yet</span>`}</div>
        ${ph && !picked ? `<p class="small muted" style="margin:-4px 0 10px">Saved ${A.fmtTime(ph.uploaded_at)} (game server time)</p>` : ""}
        ${!live ? `<p class="banner info">${r.status === "released" ? "Photos open when the host starts the round." : r.status === "paused" ? "The game is paused." : "This round is over."}</p>` :
          stream ? `<div class="btns"><button class="btn gold full" data-a="shoot">📸 Snap!</button><button class="btn light full" data-a="stopcam">Cancel</button></div>` :
          picked ? `<div class="btns"><button class="btn green full" data-a="confirm">✓ Confirm Photo</button><button class="btn light" data-a="cam">Retake Photo</button><button class="btn light" data-a="lib">Choose Another</button></div>` :
          `<div class="btns"><button class="btn" data-a="cam">📷 ${ph ? "Retake Photo" : "Take Photo"}</button><button class="btn green" data-a="lib">🖼️ ${ph ? "Replace Photo" : "Upload From Gallery"}</button>
           ${navigator.mediaDevices && navigator.mediaDevices.getUserMedia ? `<button class="btn light full" data-a="live">🎥 Use camera preview</button>` : ""}
           ${ph || pd ? `<button class="btn ghost full" style="color:var(--warn)" data-a="remove">Remove Photo</button>` : ""}</div>`}
        <input type="file" accept="image/*" capture="environment" hidden data-in="cam"><input type="file" accept="image/*" hidden data-in="lib"></div>`;
      const v = sh.querySelector("video"); if (v && stream) v.srcObject = stream;
    };
    const take = async f => { if (!f) return; try { const q = await M.processPhoto(f, A.S.event.settings.quality === "standard" ? 1600 : 2400, .86); if (picked) URL.revokeObjectURL(picked.url); picked = Object.assign(q, { url: URL.createObjectURL(q.blob) }); TH.sound("snap"); paint() } catch (e) { A.toast(e.message) } };
    sh.addEventListener("change", e => { const inp = e.target.closest("[data-in]"); if (inp) take(inp.files[0]) });
    sh.addEventListener("click", async e => {
      if (e.target === sh) return close();
      const b = e.target.closest("[data-a]"); if (!b) return; const a = b.dataset.a;
      if (a === "close") return close();
      if (a === "zoom") return A.zoom(b.src, x.t);
      if (a === "cam" || a === "lib") return sh.querySelector(`[data-in=${a}]`).click();
      if (a === "live") { try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment", width: { ideal: 1920 } }, audio: false }); paint() } catch (er) { A.toast("The camera preview isn't available. Use Take Photo instead.") } return }
      if (a === "stopcam") { stream.getTracks().forEach(t => t.stop()); stream = null; return paint() }
      if (a === "shoot") { const v = sh.querySelector("video"), cv = document.createElement("canvas"); cv.width = v.videoWidth; cv.height = v.videoHeight; cv.getContext("2d").drawImage(v, 0, 0); stream.getTracks().forEach(t => t.stop()); stream = null; const blob = await new Promise(r => cv.toBlob(r, "image/jpeg", .92)); return take(new File([blob], "camera.jpg", { type: "image/jpeg", lastModified: Date.now() })) }
      if (a === "confirm") {
        // a quick duplicate check on the phone (the server checks again)
        if (!A.S.event.settings.dup_photos && C().photos.some(p => p.cell !== i && p.hash === picked.hash && p.status !== "rejected")) return A.toast("You already used this photo on another square. Take a new one.", 4000);
        const k = `${A.eid}:${r.id}:${i}`, url = picked.url; picked.url = null;
        await Q.put(k, { eid: A.eid, round: r.id, cell: i, blob: picked.blob, hash: picked.hash, takenAt: picked.takenAt });
        pend[i] = { url, status: "uploading" }; picked = null; close(); draw(); A.flushQueue(); return;
      }
      if (a === "remove") { try { await Q.del(`${A.eid}:${r.id}:${i}`); delete pend[i]; if (ph) await api.photoRemove(A.S, i); TH.sound("remove"); close(); A.refresh() } catch (er) { A.toast(er.message) } }
    });
    paint(); document.body.appendChild(sh); sh.querySelector("[data-a]").focus();
  }

  // ---------- BINGO! ----------
  async function submit() {
    const r = R(); const ok = await confirmBox(`<div style="font-size:3rem">🎉</div><h2>Shout BINGO?</h2><p>Your ${esc(r.pattern.name.toLowerCase())} is complete. We'll send your card to the host with the official time from the game server.</p>`, "Send my BINGO!");
    if (!ok) return;
    const btn = $("#bingo"); if (btn) btn.disabled = true;
    try {
      const sub = await api.submit(r.id); TH.clip("bingo").catch(() => TH.sound("bingo")); A.celebrate(4);
      A.toast(`BINGO sent at ${A.fmtTime(sub.submitted_at, true)}. Reference ${sub.ref}`, 5000);
      // build the card picture with the server's time and the reference number, then send it to the host
      const c = C(), photos = {}; c.photos.forEach(p => { if (A.urls[p.path]) photos[p.cell] = A.urls[p.path] });
      const me = A.S.players.find(p => p.id === A.S.me);
      const blob = await M.cardImage({ event: A.S.event, player: me.name, round: r, cells: c.cells, photos, required: new Set(r.pattern.sets.length === 1 ? r.pattern.sets[0] : []), best: sub.cells || [], submitted_at: sub.submitted_at, ref: sub.ref });
      try { const path = await api.submissionImage(A.S, sub, blob); A.urls[path] = URL.createObjectURL(blob) } catch (e) { A.toast("Your bingo was sent. The card picture couldn't upload: " + e.message, 5000) }
      await A.refresh();
    } catch (e) { A.toast(e.message, 5000); if (btn) btn.disabled = false }
  }
  A.confirmBox = confirmBox;
  // in-page replacement for prompt(): fields = [{label, value, placeholder}] -> array of values, or null if cancelled
  A.askBox = (title, fields, yes) => new Promise(res => {
    const sh = document.createElement("div"); sh.className = "sheet";
    sh.innerHTML = `<div><h2>${esc(title)}</h2><form>${fields.map((f, i) => `<label class="f">${esc(f.label)}<input data-i="${i}" value="${esc(f.value || "")}" placeholder="${esc(f.placeholder || "")}" maxlength="200"></label>`).join("")}<div class="btns" style="margin-top:12px"><button type="button" class="btn light" data-v="0">Cancel</button><button class="btn gold">${esc(yes || "Save")}</button></div></form></div>`;
    const done = v => { sh.remove(); res(v) };
    sh.querySelector("form").onsubmit = e => { e.preventDefault(); done([...sh.querySelectorAll("input")].map(x => x.value)) };
    sh.onclick = e => { if (e.target === sh || e.target.closest("[data-v='0']")) done(null) };
    document.body.appendChild(sh); sh.querySelector("input").focus();
  });
  function confirmBox(html, yes, no) {
    return new Promise(res => { const sh = document.createElement("div"); sh.className = "sheet"; sh.innerHTML = `<div style="text-align:center">${html}<div class="btns" style="margin-top:16px"><button class="btn light" data-v="0">${esc(no || "Not yet")}</button><button class="btn gold" data-v="1">${esc(yes || "Yes")}</button></div></div>`; sh.onclick = e => { const b = e.target.closest("[data-v]"); if (b || e.target === sh) { sh.remove(); res(b && b.dataset.v === "1") } }; document.body.appendChild(sh); sh.querySelector("[data-v='1']").focus() });
  }

  // ---------- shared pieces: progress bars, gallery grid ----------
  A.barColor = b => b.winner ? "purple" : b.sub === "pending" ? "green" : b.sub === "correction" || b.sub === "rejected" ? "red" : b.done === 0 && !b.photos ? "gray" : b.need - b.done <= 1 ? "gold" : "blue";
  A.barsHTML = (board, S, opts = {}) => {
    const rank = board.slice().sort((a, b) => (b.winner - a.winner) || ((b.sub === "pending") - (a.sub === "pending")) || (b.done / b.need - a.done / a.need) || (a.sub_at || "~").localeCompare(b.sub_at || "~") || a.name.localeCompare(b.name));
    const lab = { gray: "Not started", blue: "In progress", gold: "Almost there", green: "Bingo! Waiting for approval", purple: "Winner", red: "Needs a fix" };
    return `<div class="bars">${rank.map((b, i) => { const c = A.barColor(b), pc = Math.round(b.done / b.need * 100); return `<div class="bar c-${c}"><span class="rk">${i + 1}</span>${opts.noPhotos ? `<span class="av">${esc(A.initials(b.name))}</span>` : A.avatar(b.avatar, b.name)}<span class="nm" title="${esc(b.name)}">${esc(b.name)}${b.player_id === S.me ? " (you)" : ""}</span><span class="tr" role="img" aria-label="${esc(b.name)}: ${b.done} of ${b.need}, ${lab[c]}"><i style="width:${pc}%"></i></span><span class="vl">${b.done}/${b.need} · ${b.need - b.done} left${b.winner ? " 🏆" : b.sub === "pending" ? " 🎉" : ""}</span></div>` }).join("")}</div>
      ${opts.legend === false ? "" : `<div class="legend">${Object.entries({ gray: "#9aa5a0", blue: "#2f6fd6", gold: "#e0a91c", green: "#1d9a5a", purple: "#7a3fc2", red: "#c0392b" }).map(([k, v]) => `<span style="--c:${v}">${lab[k]}</span>`).join("")}</div>`}`;
  };
  A.galHTML = (list, host) => list.length ? `<div class="gal">${list.map(p => `<figure data-zoom="${esc(A.urls[p.path] || "")}" data-cap="${esc(p.name + ": " + p.text)}">${A.urls[p.path] ? `<img src="${esc(A.urls[p.path])}" alt="${esc(p.text)}" loading="lazy">` : ""}${p.favorite ? `<span class="star" aria-label="Favorite">⭐</span>` : ""}<figcaption>${esc(p.name)} · ${esc(p.text)}</figcaption>${host ? `<span style="position:absolute;top:6px;left:6px;display:flex;gap:4px"><button class="icon" style="width:36px;height:36px" data-fav="${p.id}" data-on="${p.favorite ? 1 : 0}" aria-label="Mark as favorite">${p.favorite ? "★" : "☆"}</button><button class="icon" style="width:36px;height:36px" data-delp="${p.id}" aria-label="Delete photo">🗑</button></span>` : ""}</figure>`).join("")}</div>` : `<p class="muted">No photos yet.</p>`;
})(window);
