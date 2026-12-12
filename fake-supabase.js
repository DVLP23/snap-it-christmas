// Test double for supabase-js: same calls the app makes, sent to the local bridge (tests only).
window.supabase = { createClient() {
  const B = "http://127.0.0.1:8899", bc = new BroadcastChannel("fake-rt");
  const load = () => { try { return JSON.parse(localStorage.getItem("fake-session")) } catch (e) { return null } };
  let session = load();
  const save = s => { session = s; localStorage.setItem("fake-session", JSON.stringify(s)) };
  const claims = () => session ? { sub: session.user.id, role: "authenticated", is_anonymous: !!session.user.is_anonymous, email: session.user.email || null } : {};
  const H = () => ({ "Content-Type": "application/json", "X-Claims": JSON.stringify(claims()) });
  const uid = () => crypto.randomUUID();
  const READ = /^snap_(state|lookup|card|gallery|export|host_events|terms_status|host_access|owner_overview|cleanup_list)$/;
  return {
    auth: {
      async getSession() { return { data: { session } } },
      async signInAnonymously() { save({ access_token: "anon", user: { id: uid(), is_anonymous: true } }); return { data: { user: session.user } } },
      async signInWithOtp() { return { error: null } },
      async verifyOtp({ email, token }) { if (token !== "123456") return { error: { message: "Token has expired or is invalid" } }; const ids = JSON.parse(localStorage.getItem("fake-ids") || "{}"); ids[email] = ids[email] || uid(); localStorage.setItem("fake-ids", JSON.stringify(ids)); save({ access_token: "tok-" + email, user: { id: ids[email], email, is_anonymous: false } }); return { error: null } },
      async signOut() { save(null) },
    },
    async rpc(fn, args) { const r = await fetch(B + "/rpc/" + fn, { method: "POST", headers: H(), body: JSON.stringify(args || {}) }); const j = await r.json(); if (!READ.test(fn) && r.ok) bc.postMessage(fn); return r.ok ? { data: j, error: null } : { data: null, error: { message: j.message } } },
    storage: { from: () => ({
      async upload(path, blob) { const r = await fetch(B + "/storage/upload?path=" + encodeURIComponent(path), { method: "POST", headers: { "X-Claims": JSON.stringify(claims()) }, body: blob }); return r.ok ? { error: null } : { error: { message: (await r.json()).message } } },
      async createSignedUrls(paths) { return { data: paths.map(p => ({ path: p, signedUrl: B + "/file/" + encodeURIComponent(p) })) } },
      async remove(paths) { const r = await fetch(B + "/storage/remove", { method: "POST", headers: H(), body: JSON.stringify(paths) }); return { data: await r.json(), error: null } },
      async list(prefix) { const r = await fetch(B + "/storage/list?prefix=" + encodeURIComponent(prefix), { headers: H() }); const names = await r.json(); return { data: names.map(n => ({ id: n, name: n.slice(prefix.length + 1) })) } },
    }) },
    channel() { const ch = { on(_, __, cb) { bc.addEventListener("message", () => cb({ new: { kind: "" } })); return ch }, subscribe(cb) { cb && cb("SUBSCRIBED"); return ch } }; return ch },
    removeChannel() {},
  };
} };
