// SNAP IT! data layer. Two backends with the same calls:
//  LiveAPI  - Supabase: real multiplayer across devices (database, private photo storage, live updates)
//  DemoAPI  - everything stays in this browser, clearly labeled DEMO, with 8 sample players
(function (G) {
  const B = G.Bingo;
  const err = e => { const m = (e && (e.message || e.error_description || e.msg)) || String(e); return new Error(m.replace(/^.*?P0001:\s*/, "")) };
  const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, c => { const r = Math.random() * 16 | 0; return (c === "x" ? r : (r & 3 | 8)).toString(16) }));

  // ---------------- live (Supabase) ----------------
  function LiveAPI(cfg) {
    const sb = G.supabase.createClient(cfg.url, cfg.key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce", storageKey: "snapit-auth" } });
    const urlCache = new Map();
    const rpc = async (fn, args) => { const { data, error } = await sb.rpc(fn, args); if (error) throw err(error); return data };
    const api = {
      mode: "live", sb, rpc,
      async token() { const s = await api.session(); return s && s.access_token },
      async session() { const { data } = await sb.auth.getSession(); return data.session },
      async user() { const s = await api.session(); return s && { id: s.user.id, email: s.user.email, anon: !!s.user.is_anonymous } },
      async ensureGuest() { const s = await api.session(); if (s) return s.user; const { data, error } = await sb.auth.signInAnonymously(); if (error) throw err(error.message.includes("disabled") ? "Guest sign-in is turned off. The host needs to turn on anonymous sign-ins in Supabase." : error); return data.user },
      async sendCode(email) { const { error } = await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: true, emailRedirectTo: location.origin + location.pathname } }); if (error) throw err(error) },
      async verifyCode(email, token) { const { error } = await sb.auth.verifyOtp({ email, token, type: "email" }); if (error) throw err(error) },
      async signOut() { await sb.auth.signOut() },
      createEvent: (name, settings) => rpc("snap_create_event", { p_name: name, p_settings: settings || {} }),
      myEvents: () => rpc("snap_host_events"),
      lookup: async code => { await api.ensureGuest(); return rpc("snap_lookup", { p_code: code }) },
      join: async (code, name, playerId, consent) => { await api.ensureGuest(); return rpc("snap_join", { p_code: code, p_name: name || "", p_player: playerId || null, p_consent: consent }) },
      joinTv: async (code, key) => { await api.ensureGuest(); return rpc("snap_join_tv", { p_code: code, p_key: key }) },
      state: id => rpc("snap_state", { p_event: id }),
      card: (roundId, playerId) => rpc("snap_card", { p_round: roundId, p_player: playerId }),
      gallery: id => rpc("snap_gallery", { p_event: id }),
      exportData: id => rpc("snap_export", { p_event: id }),
      host: (id, action, a) => rpc("snap_host", { p_event: id, p_action: action, a: a || {} }),
      async upload(path, blob) { const { error } = await sb.storage.from("snapit").upload(path, blob, { contentType: blob.type || "image/jpeg", upsert: true }); if (error) throw err(error) },
      async photo(st, cell, blob, hash, takenAt) {
        const path = `${st.event.id}/${st.me}/${st.round.id.slice(0, 8)}-${cell}-${Date.now().toString(36)}.jpg`;
        await api.upload(path, blob);
        return rpc("snap_photo", { p_round: st.round.id, p_cell: cell, p_path: path, p_hash: hash, p_taken: takenAt });
      },
      async photoRemove(st, cell) { const p = await rpc("snap_photo_remove", { p_round: st.round.id, p_cell: cell }); if (p) sb.storage.from("snapit").remove([p]).catch(() => {}) },
      submit: roundId => rpc("snap_submit", { p_round: roundId }),
      async submissionImage(st, sub, blob) { const path = `${st.event.id}/${st.me}/bingo-${sub.ref}.jpg`; await api.upload(path, blob); await rpc("snap_submission_image", { p_sub: sub.id, p_path: path }); return path },
      async avatar(st, blob) { const path = `${st.event.id}/${st.me}/avatar-${Date.now().toString(36)}.jpg`; await api.upload(path, blob); await rpc("snap_avatar", { p_event: st.event.id, p_path: path }) },
      async hostAvatar(eventId, playerId, blob) { const path = `${eventId}/host/avatar-${playerId}-${Date.now().toString(36)}.jpg`; await api.upload(path, blob); await api.host(eventId, "edit_player", { id: playerId, avatar: path }) },
      async urls(paths) {
        const need = [...new Set(paths.filter(p => p && !urlCache.has(p)))];
        for (let i = 0; i < need.length; i += 100) {
          const { data } = await sb.storage.from("snapit").createSignedUrls(need.slice(i, i + 100), 3600 * 6);
          (data || []).forEach(d => d.signedUrl && urlCache.set(d.path, d.signedUrl));
        }
        return Object.fromEntries(paths.filter(Boolean).map(p => [p, urlCache.get(p)]));
      },
      async deleteEventFiles(eventId) {
        const st = sb.storage.from("snapit"), all = [];
        const walk = async pre => { const { data } = await st.list(pre, { limit: 1000 }); for (const f of data || []) { if (f.id) all.push(pre + "/" + f.name); else await walk(pre + "/" + f.name) } };
        await walk(eventId); for (let i = 0; i < all.length; i += 100) await st.remove(all.slice(i, i + 100));
      },
      subscribe(eventId, cb) {
        const ch = sb.channel("ev-" + eventId).on("postgres_changes", { event: "*", schema: "public", table: "sn_pulse", filter: "event_id=eq." + eventId }, p => cb((p.new && p.new.kind) || "")).subscribe(s => api.onLink && api.onLink(s));
        return () => sb.removeChannel(ch);
      },
    };
    return api;
  }

  // ---------------- demo (this browser only) ----------------
  function DemoAPI(challenges) {
    const KEY = "snapit-demo-db", bc = "BroadcastChannel" in G ? new BroadcastChannel("snapit-demo") : null, subs = new Set();
    let uid = sessionStorage.getItem("snapit-demo-uid"); if (!uid) { uid = uuid(); sessionStorage.setItem("snapit-demo-uid", uid) }
    const HOST = "demo-host", urlCache = new Map();
    let db = load();
    function load() { try { return JSON.parse(localStorage.getItem(KEY)) || null } catch (e) { return null } }
    function save(kind) { localStorage.setItem(KEY, JSON.stringify(db)); bc && bc.postMessage(kind || "x"); subs.forEach(f => setTimeout(() => f(kind || ""), 30)) }
    bc && (bc.onmessage = e => { db = load(); subs.forEach(f => f(e.data)) });
    G.addEventListener("storage", e => { if (e.key === KEY) db = load() });
    const photos = idb();
    function idb() {
      let dbp = null; const open = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open("snapit-demo-photos", 1); r.onupgradeneeded = () => r.result.createObjectStore("p"); r.onsuccess = () => res(r.result); r.onerror = rej }));
      return {
        put: async (k, v) => { const d = await open(); await new Promise((res, rej) => { const t = d.transaction("p", "readwrite"); t.objectStore("p").put(v, k); t.oncomplete = res; t.onerror = rej }) },
        get: async k => { const d = await open(); return new Promise(res => { const q = d.transaction("p").objectStore("p").get(k); q.onsuccess = () => res(q.result); q.onerror = () => res(null) }) },
        clear: async () => { const d = await open(); await new Promise(res => { const t = d.transaction("p", "readwrite"); t.objectStore("p").clear(); t.oncomplete = res }) },
      };
    }
    const now = () => new Date().toISOString();
    const fail = m => { throw new Error(m) };
    const me = () => uid === HOST || sessionStorage.getItem("snapit-demo-role") === "host" ? HOST : uid;
    const ev = id => db && db.events.find(e => e.id === id);
    const role = e => { const m = db.members.find(m => m.event_id === e && m.user_id === me()); return m ? m.role : null };
    const myPlayer = e => { const m = db.members.find(m => m.event_id === e && m.user_id === me() && m.role === "player"); return m ? m.player_id : null };
    const done = c => { const out = []; c.cells.forEach((x, i) => x.free && out.push(i)); db.photos.filter(p => p.card_id === c.id && p.status !== "rejected").forEach(p => out.push(p.cell)); return [...new Set(out)] };
    const prog = c => { const r = db.rounds.find(r => r.id === c.round_id), g = B.progress(r.pattern.sets, done(c)); return { done: g.done, need: g.need, complete: !!g.complete, best: g.cells } };
    const bump = (e, k) => save(k);

    const sampleNames = [["Grandma Rose", "Red"], ["Uncle Joe", "Green"], ["Maya", "Red"], ["Leo", "Green"], ["Auntie Grace", "Red"], ["Sam", "Green"], ["Tita Nena", "Red"], ["Carlos", "Green"]];
    function seed() {
      const E = "demo-event", players = sampleNames.map(([n, t], i) => ({ id: "demo-p" + i, event_id: E, name: n, team: t, avatar_path: "gen:avatar:" + i, user_id: "sim-" + i, consent: { host_view: true, share: true }, removed: false, created_at: now(), sim: true }));
      db = { events: [{ id: E, code: "DEMO25", name: "Smith Family Christmas (Demo)", host_id: HOST, tv_key: "demo", status: "open", created_at: now(),
        settings: { leaderboard: true, gallery: true, register: true, sounds: true, snow: true, tv_photos: true, tv_ranks: true, dup_photos: false, quality: "high", retention_days: 30 } }],
        members: [{ event_id: E, user_id: HOST, role: "host" }, ...players.map(p => ({ event_id: E, user_id: p.user_id, role: "player", player_id: p.id }))],
        players, rounds: [], cards: [], photos: [], submissions: [], awards: [], seq: 0 };
      // round 1 already finished, so results and the gallery have something in them
      const pool = B.filterPool(challenges, { aud: ["F"] });
      const r1 = mkRound(E, 1, { title: "Warm-up round", prize: "Candy cane bouquet", size: 3, pattern: B.patternFor("line", 3), free_space: true });
      const cards = B.makeCards(players.map(p => p.id), pool, { size: 3, free: true, distribution: "random", seed: 11 });
      Object.entries(cards).forEach(([pid, cells]) => db.cards.push({ id: uuid(), round_id: r1.id, player_id: pid, cells }));
      const t0 = Date.now() - 3600e3;
      db.cards.forEach((c, k) => { const cells = k === 2 ? [0, 8] : [0, 1, 2, 3, 5].slice(0, 1 + (k % 4)); cells.forEach((cell, j) => db.photos.push({ id: uuid(), card_id: c.id, round_id: r1.id, player_id: c.player_id, cell, path: `gen:${c.player_id}:${r1.id}:${cell}`, hash: null, uploaded_at: new Date(t0 + (k * 3 + j) * 60e3).toISOString(), status: "ok", favorite: k === 5 && j === 0 })) });
      const w = db.cards[2];
      db.submissions.push({ id: uuid(), seq: ++db.seq, round_id: r1.id, player_id: w.player_id, ref: "SN-DEMO-A1B2C3", submitted_at: new Date(t0 + 900e3).toISOString(), card_path: null, status: "approved", reviewed_at: new Date(t0 + 960e3).toISOString() });
      db.photos.filter(p => p.card_id === w.id).forEach(p => p.status = "approved");
      Object.assign(r1, { status: "ended", released_at: new Date(t0).toISOString(), started_at: new Date(t0).toISOString(), ended_at: new Date(t0 + 960e3).toISOString(), winner_id: w.player_id });
      db.awards.push({ id: uuid(), event_id: E, round_id: r1.id, player_id: "demo-p5", title: "Funniest photograph", prize: "Golden reindeer antlers", created_at: now() });
      // round 2 is live, with the sample players filling in their cards
      const r2 = mkRound(E, 2, { title: "Main event", prize: "$25 gift card", size: 5, pattern: B.patternFor("line", 5), free_space: true });
      Object.entries(B.makeCards(players.map(p => p.id), pool, { size: 5, free: true, distribution: "random", seed: 22 })).forEach(([pid, cells]) => db.cards.push({ id: uuid(), round_id: r2.id, player_id: pid, cells }));
      Object.assign(r2, { status: "live", released_at: now(), started_at: now() });
      db.cards.filter(c => c.round_id === r2.id).forEach((c, k) => { const g = r2.pattern.sets[k % r2.pattern.sets.length]; g.slice(0, 1 + (k % 3)).filter(x => !c.cells[x].free).forEach(cell => db.photos.push({ id: uuid(), card_id: c.id, round_id: r2.id, player_id: c.player_id, cell, path: `gen:${c.player_id}:${r2.id}:${cell}`, uploaded_at: now(), status: "ok" })) });
      save("seed");
    }
    function mkRound(E, number, o) { const r = Object.assign({ id: uuid(), event_id: E, number, title: "", prize: "", size: 5, pattern: B.patternFor("line", 5), free_space: true, distribution: "random", mode: "classic", time_limit: null, auto_approve: false, options: {}, status: "draft", created_at: now() }, o); db.rounds.push(r); return r }
    function curRound(E) { return db.rounds.filter(r => r.event_id === E && r.status !== "draft").sort((a, b) => b.number - a.number)[0] || null }

    // the sample players keep playing while the demo is open (one tab drives them)
    function simulate() {
      if (!db) return; const lock = +localStorage.getItem("snapit-demo-sim") || 0;
      if (Date.now() - lock < 6000 && localStorage.getItem("snapit-demo-simby") !== uid) return;
      localStorage.setItem("snapit-demo-sim", Date.now()); localStorage.setItem("snapit-demo-simby", uid);
      if (autoHost()) return;
      const r = curRound("demo-event"); if (!r || r.status !== "live") return;
      const sims = db.cards.filter(c => c.round_id === r.id && db.players.find(p => p.id === c.player_id && p.sim));
      const c = sims[Math.floor(Math.random() * sims.length)]; if (!c) return;
      const pr = prog(c);
      if (pr.complete) {
        if (!db.submissions.some(s => s.round_id === r.id && s.player_id === c.player_id) && Math.random() < .5) {
          db.submissions.push({ id: uuid(), seq: ++db.seq, round_id: r.id, player_id: c.player_id, ref: "SN-DEMO-" + Math.random().toString(16).slice(2, 8).toUpperCase(), submitted_at: now(), status: "pending" }); bump(r.event_id, "submission");
        }
        return;
      }
      if (Math.random() < (hostAway() ? .7 : .55)) return; // they don't all move at once (slower when the demo host is running, so you can win)
      const D = new Set(done(c)), target = pr.best.filter(x => !D.has(x));
      const cell = target.length ? target[0] : c.cells.findIndex((x, i) => !x.free && !D.has(i)); if (cell < 0) return;
      db.photos.push({ id: uuid(), card_id: c.id, round_id: r.id, player_id: c.player_id, cell, path: `gen:${c.player_id}:${r.id}:${cell}`, uploaded_at: now(), status: "ok" }); bump(r.event_id, "photo");
    }
    let simT = null;
    // Pretend host: when nobody has the host screen open, it starts quick rounds and approves bingo claims,
    // so "Be a player" works on its own. A real host tab (seen in the last 20 seconds) takes over.
    function hostAway() { return Date.now() - (+localStorage.getItem("snapit-demo-hostseen") || 0) > 20000 }
    function autoHost(joining) {
      if (!hostAway()) return false; const E = "demo-event";
      const real = db.players.some(p => !p.sim && !p.removed && p.user_id && db.members.some(m => m.event_id === E && m.player_id === p.id)); if (!real) return false;
      const r = curRound(E), t = now();
      if (r && r.status === "released") { r.status = "live"; r.started_at = r.started_at || t; bump(E, "start"); return true }
      if (r && r.status === "paused") { r.status = "live"; bump(E, "resume"); return true }
      if (r && r.status === "live") {
        const s = db.submissions.filter(x => x.round_id === r.id && x.status === "pending" && Date.now() - Date.parse(x.submitted_at) > 5000).sort((a, b) => a.seq - b.seq)[0];
        if (s) { s.status = "approved"; s.reviewed_at = t; db.photos.filter(p => p.round_id === r.id && p.player_id === s.player_id && p.status === "ok").forEach(p => p.status = "approved");
          r.winner_id = s.player_id; r.status = "ended"; r.ended_at = t; bump(E, "winner"); return true }
        return false;
      }
      if (!joining && r && r.status === "ended" && Date.now() - Date.parse(r.ended_at || t) < 15000) return false; // let everyone see the winner first
      db.rounds.filter(x => x.event_id === E && x.status === "draft").forEach(x => x.status = "ended");
      const n = Math.max(0, ...db.rounds.filter(x => x.event_id === E).map(x => x.number)) + 1;
      const nr = mkRound(E, n, { title: "Quick demo round", prize: "Candy cane bouquet", size: 3, pattern: B.patternFor("line", 3), free_space: true });
      const ids = db.players.filter(p => !p.removed).map(p => p.id), pool = B.filterPool(challenges, { aud: ["F"] });
      Object.entries(B.makeCards(ids, pool, { size: 3, free: true, distribution: "random", seed: Date.now() })).forEach(([pid, cells]) => db.cards.push({ id: uuid(), round_id: nr.id, player_id: pid, cells }));
      Object.assign(nr, { status: "live", released_at: t, started_at: t }); bump(E, "release"); return true;
    }

    const api = {
      mode: "demo", demo: true, rpc: async () => { fail("Not available in the demo.") },
      start(asRole) { if (!db) seed(); if (asRole !== undefined) sessionStorage.setItem("snapit-demo-role", asRole || ""); if (!simT) simT = setInterval(simulate, 3500); return db.events[0] },
      async reset() { localStorage.removeItem(KEY); await photos.clear(); db = null; seed(); },
      async user() { return { id: me(), email: me() === HOST ? "host@demo" : null, anon: me() !== HOST } },
      async ensureGuest() { return { id: me() } }, async sendCode() {}, async verifyCode() {}, async signOut() {},
      async createEvent() { fail("The demo has one sample event. Use the real app to create your own.") },
      async myEvents() { return db ? [{ id: "demo-event", code: "DEMO25", name: db.events[0].name, players: db.players.length }] : [] },
      async lookup(code) { const e = db && db.events.find(e => e.code === String(code).toUpperCase().trim()); if (!e) return null; return { id: e.id, name: e.name, register: e.settings.register, names: db.players.filter(p => !p.user_id && !p.removed).map(p => ({ id: p.id, name: p.name })) } },
      async join(code, name, playerId, consent) {
        const e = db.events.find(e => e.code === String(code).toUpperCase().trim()); if (!e) fail("We could not find a game with that code.");
        if (!consent || !consent.host_view) fail("Please agree to the photo terms to join.");
        if (consent.minor && !consent.guardian) fail("A parent or guardian needs to agree for players under 18.");
        const m = db.members.find(m => m.event_id === e.id && m.user_id === me());
        if (m && m.role === "host") fail("You are the host of this game. Use a different device or browser to play.");
        if (m && m.role === "player") { const p = db.players.find(p => p.id === m.player_id); p.consent = consent; save("players"); return { event_id: e.id, player_id: p.id, name: p.name } }
        let p; name = (name || "").trim();
        if (playerId) { p = db.players.find(x => x.id === playerId && !x.user_id); if (!p) fail("That name was just taken. Please pick another."); p.user_id = me(); p.consent = consent }
        else { if (!name) fail("Please enter your name."); if (db.players.some(x => !x.removed && x.name.toLowerCase() === name.toLowerCase())) fail(`Someone already has that name. Add an initial, like "${name} B."`); p = { id: uuid(), event_id: e.id, name, team: null, user_id: me(), consent, removed: false, created_at: now() }; db.players.push(p) }
        db.members = db.members.filter(m => !(m.event_id === e.id && m.user_id === me())); db.members.push({ event_id: e.id, user_id: me(), role: "player", player_id: p.id });
        // a demo player who joins mid-round gets a card straight away
        const r = curRound(e.id); if (r && r.status !== "ended" && !db.cards.some(c => c.round_id === r.id && c.player_id === p.id)) { const pool = B.filterPool(challenges, { aud: ["F"] }); db.cards.push({ id: uuid(), round_id: r.id, player_id: p.id, cells: B.makeCards([p.id], pool, { size: r.size, free: r.free_space, distribution: "random", seed: Date.now() })[p.id] }) }
        try { autoHost(true) } catch (err) {} // no host in the demo? start a quick round right away
        save("players"); return { event_id: e.id, player_id: p.id, name: p.name };
      },
      async joinTv() { db.members.push({ event_id: "demo-event", user_id: me(), role: "viewer" }); save("tv"); return { event_id: "demo-event" } },
      async state(E) {
        if (!db) fail("Demo not started."); const e = ev(E), rl = role(E); if (!rl) fail("You are not part of this game."); const host = rl === "host", mp = myPlayer(E), S = e.settings;
        if (host) localStorage.setItem("snapit-demo-hostseen", Date.now());
        const lb = host || (rl === "viewer" && S.tv_ranks !== false) || (rl === "player" && S.leaderboard !== false), tvp = rl !== "viewer" || S.tv_photos !== false, gal = host || S.gallery !== false;
        const r = curRound(E); let round = null, card = null;
        const pname = id => (db.players.find(p => p.id === id) || {}).name;
        if (r) {
          round = Object.assign({}, r);
          if (rl === "player") { const c = db.cards.find(c => c.round_id === r.id && c.player_id === mp); if (c) card = { id: c.id, cells: c.cells, photos: db.photos.filter(p => p.card_id === c.id), progress: prog(c) } }
          if (lb || rl === "player") round.board = db.cards.filter(c => c.round_id === r.id).map(c => { const p = db.players.find(p => p.id === c.player_id); if (!p || p.removed) return null; if (!lb && p.id !== mp) return null; const g = prog(c), subs = db.submissions.filter(s => s.round_id === r.id && s.player_id === p.id).sort((a, b) => b.seq - a.seq);
            return { player_id: p.id, name: p.name, team: p.team, avatar: p.avatar_path, done: g.done, need: g.need, complete: g.complete, photos: db.photos.filter(x => x.card_id === c.id && x.status !== "rejected").length, sub: subs[0] && subs[0].status, sub_at: subs[0] && subs[0].submitted_at, winner: r.winner_id === p.id } }).filter(Boolean).sort((a, b) => b.done / b.need - a.done / a.need || a.name.localeCompare(b.name));
          if (tvp) round.approved = db.photos.filter(p => p.round_id === r.id && p.status !== "rejected").filter(p => { const pl = db.players.find(x => x.id === p.player_id); return host || (pl && pl.consent && pl.consent.share) }).filter(() => host || gal || rl === "viewer").sort((a, b) => b.uploaded_at.localeCompare(a.uploaded_at)).slice(0, 60).map(p => ({ path: p.path, name: pname(p.player_id), cell: p.cell, text: (db.cards.find(c => c.id === p.card_id).cells[p.cell] || {}).t }));
        }
        let draft = null; if (host) { const d = db.rounds.filter(x => x.event_id === E && x.status === "draft").pop(); if (d) draft = d }
        return { now: now(), role: rl, me: mp, round, card, draft,
          event: Object.assign({ id: e.id, code: e.code, name: e.name, status: e.status, settings: e.settings }, host ? { tv_key: e.tv_key } : {}),
          players: db.players.filter(p => !p.removed).map(p => Object.assign({ id: p.id, name: p.name, team: p.team, avatar: p.avatar_path, joined: !!p.user_id }, host ? { consent: p.consent, seen_at: p.created_at } : {})),
          rounds: db.rounds.filter(x => x.event_id === E && (host || x.status !== "draft")).sort((a, b) => a.number - b.number).map(x => ({ id: x.id, number: x.number, title: x.title, prize: x.prize, status: x.status, pattern: x.pattern.name, size: x.size, winner: pname(x.winner_id), winner_id: x.winner_id, ended_at: x.ended_at })),
          awards: db.awards.filter(a => a.event_id === E).map(a => ({ id: a.id, title: a.title, prize: a.prize, name: pname(a.player_id), player_id: a.player_id, round_id: a.round_id })),
          submissions: db.submissions.filter(s => { const x = db.rounds.find(r => r.id === s.round_id); const p = db.players.find(p => p.id === s.player_id); return x && x.event_id === E && (host || s.player_id === mp || (s.status === "approved" && p.consent && p.consent.share)) }).sort((a, b) => a.submitted_at.localeCompare(b.submitted_at) || a.seq - b.seq).map(s => Object.assign({}, s, { name: pname(s.player_id) })) };
      },
      async card(R, P) { const c = db.cards.find(c => c.round_id === R && c.player_id === P); if (!c) fail("No card."); return { id: c.id, cells: c.cells, progress: prog(c), photos: db.photos.filter(p => p.card_id === c.id) } },
      async gallery(E) { const rl = role(E), host = rl === "host", mp = myPlayer(E), S = ev(E).settings; return db.photos.filter(p => p.status !== "rejected").map(p => { const r = db.rounds.find(r => r.id === p.round_id), pl = db.players.find(x => x.id === p.player_id), c = db.cards.find(c => c.id === p.card_id); return { id: p.id, path: p.path, player_id: pl.id, name: pl.name, team: pl.team, round: r.number, round_id: r.id, cell: p.cell, text: c.cells[p.cell].t, icon: c.cells[p.cell].i, uploaded_at: p.uploaded_at, favorite: !!p.favorite, status: p.status, winner: r.winner_id === pl.id, _share: pl.consent && pl.consent.share } }).filter(p => host || p.player_id === mp || (p._share && S.gallery !== false)) },
      async exportData(E) { const st = await api.state(E); return { event: st.event, players: st.players, rounds: db.rounds.filter(r => r.event_id === E).map(r => ({ number: r.number, title: r.title, prize: r.prize, pattern: r.pattern.name, size: r.size, status: r.status, winner: (db.players.find(p => p.id === r.winner_id) || {}).name, cards: db.cards.filter(c => c.round_id === r.id).map(c => Object.assign({ player: db.players.find(p => p.id === c.player_id).name, photos: db.photos.filter(p => p.card_id === c.id).length }, prog(c))) })), submissions: st.submissions, awards: st.awards } },
      async host(E, action, a) {
        if (role(E) !== "host") fail("Only the host can do that."); a = a || {}; const e = ev(E), t = now(); let r;
        const R = id => db.rounds.find(x => x.id === id && x.event_id === E);
        switch (action) {
          case "event": if (a.name) e.name = a.name; Object.assign(e.settings, a.settings || {}); break;
          case "add_player": { if (db.players.some(p => !p.removed && p.name.toLowerCase() === String(a.name).trim().toLowerCase())) fail("That name is already on the list."); const p = { id: uuid(), event_id: E, name: a.name.trim(), team: a.team || null, user_id: null, consent: {}, removed: false, created_at: t }; db.players.push(p); bump(E, action); return { id: p.id } }
          case "edit_player": { const p = db.players.find(p => p.id === a.id); if (a.name) p.name = a.name; if ("team" in a) p.team = a.team || null; if ("avatar" in a) p.avatar_path = a.avatar; break }
          case "remove_player": { const p = db.players.find(p => p.id === a.id); p.removed = true; db.members = db.members.filter(m => m.player_id !== a.id); break }
          case "save_round": { r = db.rounds.filter(x => x.event_id === E && x.status === "draft").pop() || mkRound(E, Math.max(0, ...db.rounds.filter(x => x.event_id === E).map(x => x.number)) + 1, {}); Object.assign(r, { title: a.title, prize: a.prize, size: a.size || r.size, pattern: a.pattern || r.pattern, free_space: a.free_space !== false, distribution: a.distribution || r.distribution, mode: a.mode || "classic", time_limit: +a.time_limit || null, auto_approve: !!a.auto_approve, options: a.options || {} }, a.number ? { number: +a.number } : {}); bump(E, action); return { id: r.id } }
          case "release": { r = R(a.round_id); if (!r || r.status !== "draft") fail("Set up a new round first."); db.rounds.filter(x => x.event_id === E && ["released", "live", "paused"].includes(x.status)).forEach(x => { x.status = "ended"; x.ended_at = x.ended_at || t }); Object.entries(a.cards).forEach(([pid, cells]) => db.cards.push({ id: uuid(), round_id: r.id, player_id: pid, cells })); r.status = "released"; r.released_at = t; bump(E, action); return { cards: Object.keys(a.cards).length } }
          case "add_cards": r = R(a.round_id); Object.entries(a.cards).forEach(([pid, cells]) => { if (!db.cards.some(c => c.round_id === r.id && c.player_id === pid)) db.cards.push({ id: uuid(), round_id: r.id, player_id: pid, cells }) }); break;
          case "start": r = R(a.round_id); if (r.status === "released") { r.status = "live"; r.started_at = r.started_at || t; r.ends_at = r.time_limit ? new Date(Date.now() + r.time_limit * 1e3).toISOString() : null } break;
          case "pause": r = R(a.round_id); if (r.status === "live") { r.status = "paused"; r.remaining = r.ends_at ? Math.max(0, Math.round((Date.parse(r.ends_at) - Date.now()) / 1e3)) : null; r.ends_at = null } break;
          case "resume": r = R(a.round_id); if (r.status === "paused") { r.status = "live"; r.ends_at = r.remaining != null ? new Date(Date.now() + r.remaining * 1e3).toISOString() : null; r.remaining = null } break;
          case "add_time": r = R(a.round_id); if (r.ends_at) r.ends_at = new Date(Date.parse(r.ends_at) + a.secs * 1e3).toISOString(); break;
          case "end": r = R(a.round_id); if (r.status !== "ended") { r.status = "ended"; r.ended_at = t } break;
          case "photo": { const p = db.photos.find(p => p.id === a.id); if (a.status) p.status = a.status; if ("note" in a) p.note = a.note; if ("favorite" in a) p.favorite = a.favorite; break }
          case "delete_photo": db.photos = db.photos.filter(p => p.id !== a.id); break;
          case "review": { const s = db.submissions.find(s => s.id === a.id); r = R(s.round_id); if (a.decision === "approve") { if (r.winner_id && r.winner_id !== s.player_id && !(r.options || {}).multi_winner) fail("This round already has a winner."); s.status = "approved"; s.reviewed_at = t; s.note = a.note; db.photos.filter(p => p.round_id === r.id && p.player_id === s.player_id && p.status === "ok").forEach(p => p.status = "approved"); r.winner_id = r.winner_id || s.player_id; if (!(r.options || {}).multi_winner) { r.status = "ended"; r.ended_at = t } bump(E, "winner"); return { ok: true } } s.status = a.decision === "correction" ? "correction" : "rejected"; s.note = a.note; s.reviewed_at = t; break }
          case "award": db.awards.push({ id: uuid(), event_id: E, round_id: a.round_id || null, player_id: a.player_id, title: a.title, prize: a.prize || null, created_at: t }); bump(E, "award"); return {};
          case "remove_award": db.awards = db.awards.filter(x => x.id !== a.id); break;
          case "announce": bump(E, "announce:" + (a.what || "")); return {};
          case "close": e.status = "closed"; break; case "reopen": e.status = "open"; break;
          case "new_tv_key": break;
          case "delete_event": await api.reset(); return {};
          default: fail("Unknown action " + action);
        }
        bump(E, action); return {};
      },
      async photo(st, cell, blob, hash, takenAt) {
        const r = db.rounds.find(r => r.id === st.round.id); if (r.status !== "live") fail("Photos open when the host starts the round.");
        if (r.ends_at && Date.now() > Date.parse(r.ends_at)) fail("Time is up for this round.");
        const c = db.cards.find(c => c.round_id === r.id && c.player_id === st.me); if (c.cells[cell].free) fail("That is the free space.");
        if (hash && !ev(r.event_id).settings.dup_photos && db.photos.some(p => p.card_id === c.id && p.cell !== cell && p.hash === hash && p.status !== "rejected")) fail("You already used this photo on another square. Take a new one.");
        const path = `${r.event_id}/${st.me}/${r.id.slice(0, 8)}-${cell}-${Date.now().toString(36)}.jpg`;
        await photos.put(path, blob);
        db = load(); db.photos = db.photos.filter(p => !(p.card_id === c.id && p.cell === cell));
        const p = { id: uuid(), card_id: c.id, round_id: r.id, player_id: st.me, cell, path, hash, taken_at: takenAt, uploaded_at: now(), status: "ok" }; db.photos.push(p); bump(r.event_id, "photo"); return { cell, path, uploaded_at: p.uploaded_at };
      },
      async photoRemove(st, cell) { const c = db.cards.find(c => c.round_id === st.round.id && c.player_id === st.me); db.photos = db.photos.filter(p => !(p.card_id === c.id && p.cell === cell)); bump(st.event.id, "photo") },
      async submit(R) {
        const r = db.rounds.find(r => r.id === R), mp = myPlayer(r.event_id); if (r.status !== "live") fail("The round is not running right now.");
        if (db.submissions.some(s => s.round_id === R && s.player_id === mp && s.status === "pending")) fail("Your bingo is already waiting for the host.");
        const c = db.cards.find(c => c.round_id === R && c.player_id === mp), g = prog(c); if (!g.complete) fail("Your card does not match the pattern yet.");
        const s = { id: uuid(), seq: ++db.seq, round_id: R, player_id: mp, ref: "SN-" + new Date().toISOString().slice(5, 10).replace("-", "") + "-" + Math.random().toString(16).slice(2, 8).toUpperCase(), submitted_at: now(), status: "pending" };
        db.submissions.push(s);
        if (r.auto_approve && !r.winner_id) { s.status = "approved"; s.reviewed_at = now(); r.winner_id = mp; r.status = "ended"; r.ended_at = now() }
        bump(r.event_id, s.status === "approved" ? "winner" : "submission"); return { id: s.id, ref: s.ref, submitted_at: s.submitted_at, status: s.status, cells: g.best };
      },
      async submissionImage(st, sub, blob) { const path = `${st.event.id}/${st.me}/bingo-${sub.ref}.jpg`; await photos.put(path, blob); const s = db.submissions.find(s => s.id === sub.id); s.card_path = path; bump(st.event.id, "submission"); return path },
      async avatar(st, blob) { const path = `${st.event.id}/${st.me}/avatar-${Date.now()}.jpg`; await photos.put(path, blob); db.players.find(p => p.id === st.me).avatar_path = path; bump(st.event.id, "players") },
      async hostAvatar(E, pid, blob) { const path = `${E}/host/avatar-${pid}-${Date.now()}.jpg`; await photos.put(path, blob); db.players.find(p => p.id === pid).avatar_path = path; bump(E, "players") },
      async urls(paths) {
        const out = {};
        for (const p of paths) { if (!p) continue; if (urlCache.has(p)) { out[p] = urlCache.get(p); continue } let u = null; if (p.startsWith("gen:")) u = G.SnapMedia.placeholder(p, db); else { const b = await photos.get(p); if (b) u = URL.createObjectURL(b) } if (u) { urlCache.set(p, u); out[p] = u } }
        return out;
      },
      async deleteEventFiles() {},
      subscribe(E, cb) { subs.add(cb); return () => subs.delete(cb) },
    };
    return api;
  }
  G.SnapAPI = { LiveAPI, DemoAPI, uuid };
})(window);
