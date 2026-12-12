// SNAP IT! daily photo cleanup. Deletes the photos of events whose "keep photos for" time has passed
// (counted from the event's last activity). Results, winners and awards are kept.
// Netlify environment variables:
//   SUPABASE_URL          your project URL
//   SUPABASE_SECRET_KEY   Supabase > Project Settings > API keys > Secret key (sb_secret_...).
//                         Only ever paste it here in Netlify. Never in a file, never in chat or email.
//   RESEND_API_KEY, TERMS_FROM_EMAIL, OWNER_EMAIL   optional: a short report when photos were deleted
export default async () => {
  const env = k => Netlify.env.get(k);
  const URL_ = env("SUPABASE_URL"), SECRET = env("SUPABASE_SECRET_KEY");
  if (!URL_ || !SECRET) { console.log("cleanup: SUPABASE_URL or SUPABASE_SECRET_KEY not set"); return }
  const H = { apikey: SECRET, "Content-Type": "application/json" };
  const rpc = async (fn, body) => { const r = await fetch(`${URL_}/rest/v1/rpc/${fn}`, { method: "POST", headers: H, body: JSON.stringify(body || {}) }); const t = await r.text(); if (!r.ok) throw new Error(fn + ": " + t); return t ? JSON.parse(t) : null };
  const due = await rpc("snap_cleanup_list");
  const done = [];
  for (const ev of due || []) {
    try {
      for (let i = 0; i < ev.paths.length; i += 100) {
        const r = await fetch(`${URL_}/storage/v1/object/snapit`, { method: "DELETE", headers: H, body: JSON.stringify({ prefixes: ev.paths.slice(i, i + 100) }) });
        if (!r.ok) throw new Error("storage: " + await r.text());
      }
      await rpc("snap_cleanup_done", { p_event: ev.event_id });
      done.push(`${ev.name}: ${ev.paths.length} files`);
    } catch (e) { console.log("cleanup failed for", ev.event_id, e.message) }
  }
  console.log("cleanup:", done.length ? done.join("; ") : "nothing due");
  const RESEND = env("RESEND_API_KEY"), FROM = env("TERMS_FROM_EMAIL"), OWNER = env("OWNER_EMAIL");
  if (done.length && RESEND && FROM && OWNER) {
    await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [OWNER], subject: `SNAP IT! photo cleanup: ${done.length} event(s)`, text: "Photos deleted after their keep-photos time:\n\n" + done.join("\n") }) }).catch(() => {});
  }
};
export const config = { schedule: "@daily" };
