// SNAP IT! host Terms: saves the acceptance in Supabase and emails a copy to the host, with the seller on BCC.
// Netlify environment variables (Site configuration > Environment variables):
//   SUPABASE_URL, SUPABASE_ANON_KEY  same two values as config.js (the publishable key is fine)
//   RESEND_API_KEY                   from resend.com > API Keys
//   TERMS_FROM_EMAIL                 a sender on a domain verified in Resend, e.g. "SNAP IT! <terms@yourdomain.com>"
//   OWNER_EMAIL                      the seller's address: gets a copy of every acceptance
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export default async (req) => {
  if (req.method !== "POST") return json({ error: "method" }, 405);
  const env = k => Netlify.env.get(k);
  const URL_ = env("SUPABASE_URL"), KEY = env("SUPABASE_ANON_KEY");
  const token = (req.headers.get("authorization") || "").replace(/^Bearer\s+/i, "");
  if (!token || !URL_ || !KEY) return json({ error: "setup" }, 503);
  let b; try { b = await req.json() } catch { return json({ error: "bad request" }, 400) }
  const name = String(b.name || "").trim().slice(0, 100), version = String(b.version || "").slice(0, 40), text = String(b.text || "").slice(0, 30000);
  if (name.length < 2) return json({ error: "Please type your full name." }, 400);

  // 1. Save the record as the signed-in host (the database checks who they are, so the email can't be faked)
  const r = await fetch(`${URL_}/rest/v1/rpc/snap_accept_terms`, {
    method: "POST", headers: { Authorization: `Bearer ${token}`, apikey: KEY, "Content-Type": "application/json" },
    body: JSON.stringify({ p_name: name, p_version: version, p_text: text, p_ip: req.headers.get("x-nf-client-connection-ip") || "", p_ua: (req.headers.get("user-agent") || "").slice(0, 300) }),
  });
  const rec = await r.json().catch(() => ({}));
  if (!r.ok) return json({ error: rec.message || "Could not save your acceptance." }, r.status === 401 ? 401 : 400);

  // 2. Email the host a copy, seller on BCC
  let emailed = false;
  const RESEND = env("RESEND_API_KEY"), FROM = env("TERMS_FROM_EMAIL"), OWNER = env("OWNER_EMAIL");
  if (RESEND && FROM) {
    const line = `Accepted by ${name} <${rec.email}> on ${rec.accepted_at} (UTC). Terms version ${version}.`;
    try {
      const m = await fetch("https://api.resend.com/emails", {
        method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: FROM, to: [rec.email], ...(OWNER ? { bcc: [OWNER], reply_to: OWNER } : {}),
          subject: "Your copy: SNAP IT! Christmas Photo Bingo Host Terms and Conditions",
          text: `Hi ${name},\n\nThanks for accepting the SNAP IT! Host Terms and Conditions. Here is your copy.\n${line}\n\n${text}\n`,
          html: `<p>Hi ${esc(name)},</p><p>Thanks for accepting the <b>SNAP IT! Christmas Photo Bingo</b> Host Terms and Conditions. Here is your copy.</p><p>${esc(line)}</p><pre style="white-space:pre-wrap;font-family:Arial,sans-serif;font-size:14px">${esc(text)}</pre>` }),
      });
      emailed = m.ok;
    } catch (_) {}
  }
  return json({ saved: true, emailed, email: rec.email, accepted_at: rec.accepted_at });
};
export const config = { path: "/api/accept-terms" };
