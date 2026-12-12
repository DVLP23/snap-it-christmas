// ---- Send email through Gmail (no extra packages) ----
// Netlify environment variables: GMAIL_USER (the Gmail address) and GMAIL_APP_PASSWORD (a Google app password, secret).
import tls from "node:tls";
const b64 = s => Buffer.from(String(s), "utf8").toString("base64");
const hdr = s => /^[\x20-\x7e]*$/.test(s) ? s : `=?UTF-8?B?${b64(s)}?=`;
const wrap = s => s.replace(/.{1,76}/g, "$&\r\n");
async function sendGmail({ user, pass, fromName, to, bcc = [], replyTo, subject, text, html }) {
  const host = Netlify.env.get("SMTP_HOST") || "smtp.gmail.com", port = +(Netlify.env.get("SMTP_PORT") || 465);
  const sock = tls.connect({ host, port, servername: host, rejectUnauthorized: Netlify.env.get("SMTP_TEST_INSECURE") !== "1" });
  sock.setEncoding("utf8"); sock.setTimeout(15000, () => sock.destroy(new Error("SMTP timeout")));
  let buf = "", waiters = [];
  sock.on("data", d => { buf += d; let m; while ((m = buf.match(/^(\d{3})[ ](.*)\r?\n/m))) { const i = buf.indexOf(m[0]) + m[0].length, block = buf.slice(0, i); buf = buf.slice(i); const w = waiters.shift(); if (w) w.res({ code: +m[1], text: block }) } });
  sock.on("error", e => waiters.splice(0).forEach(w => w.rej(e)));
  const read = () => new Promise((res, rej) => waiters.push({ res, rej }));
  const cmd = async (line, ok) => { if (line != null) sock.write(line + "\r\n"); const r = await read(); if (!ok.includes(r.code)) throw new Error(`SMTP ${r.code}: ${r.text.trim().slice(0, 200)}`); return r };
  try {
    await cmd(null, [220]); await cmd("EHLO netlify", [250]);
    await cmd("AUTH LOGIN", [334]); await cmd(b64(user), [334]); await cmd(b64(pass), [235]);
    await cmd(`MAIL FROM:<${user}>`, [250]);
    for (const r of [...to, ...bcc]) await cmd(`RCPT TO:<${r}>`, [250, 251]);
    await cmd("DATA", [354]);
    const bd = "b" + Math.random().toString(36).slice(2);
    const msg = [`From: ${hdr(fromName)} <${user}>`, `To: ${to.join(", ")}`, ...(replyTo ? [`Reply-To: ${replyTo}`] : []), `Subject: ${hdr(subject)}`,
      `Date: ${new Date().toUTCString()}`, `Message-ID: <${Date.now()}.${Math.random().toString(36).slice(2)}@${user.split("@")[1]}>`, "MIME-Version: 1.0",
      `Content-Type: multipart/alternative; boundary="${bd}"`, "", `--${bd}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", wrap(b64(text)),
      `--${bd}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", wrap(b64(html)), `--${bd}--`, ""].join("\r\n");
    await cmd(msg + "\r\n.", [250]); await cmd("QUIT", [221]).catch(() => {});
    return true;
  } finally { sock.end() }
}
// ---- end of Gmail sender ----

// SNAP IT! host Terms: saves the acceptance in Supabase and emails a copy to the host, with the seller on BCC.
// Netlify environment variables (Site configuration > Environment variables):
//   SUPABASE_URL, SUPABASE_ANON_KEY  same two values as config.js (the publishable key is fine)
//   GMAIL_USER, GMAIL_APP_PASSWORD   the Gmail account that sends the copies (app password: secret, scope Functions)
//   OWNER_EMAIL                      the seller's address: gets a copy of every acceptance
//   (optional instead of Gmail: RESEND_API_KEY + TERMS_FROM_EMAIL)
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
  const OWNER = env("OWNER_EMAIL"), line = `Accepted by ${name} <${rec.email}> on ${rec.accepted_at} (UTC). Terms version ${version}.`;
  const subject = "Your copy: SNAP IT! Christmas Photo Bingo Host Terms and Conditions";
  const textBody = `Hi ${name},\n\nThanks for accepting the SNAP IT! Host Terms and Conditions. Here is your copy.\n${line}\n\n${text}\n`;
  const htmlBody = `<p>Hi ${esc(name)},</p><p>Thanks for accepting the <b>SNAP IT! Christmas Photo Bingo</b> Host Terms and Conditions. Here is your copy.</p><p>${esc(line)}</p><pre style="white-space:pre-wrap;font-family:Arial,sans-serif;font-size:14px">${esc(text)}</pre>`;
  const GU = env("GMAIL_USER"), GP = env("GMAIL_APP_PASSWORD"), RESEND = env("RESEND_API_KEY"), FROM = env("TERMS_FROM_EMAIL");
  try {
    if (GU && GP) emailed = await sendGmail({ user: GU, pass: GP.replace(/\s+/g, ""), fromName: "SNAP IT! by Dceno Innovations", to: [rec.email], bcc: OWNER && OWNER.toLowerCase() !== rec.email.toLowerCase() ? [OWNER] : [], replyTo: OWNER || GU, subject, text: textBody, html: htmlBody });
    else if (RESEND && FROM) emailed = (await fetch("https://api.resend.com/emails", { method: "POST", headers: { Authorization: `Bearer ${RESEND}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [rec.email], ...(OWNER ? { bcc: [OWNER], reply_to: OWNER } : {}), subject, text: textBody, html: htmlBody }) })).ok;
  } catch (e) { console.log("terms email failed:", e.message) }
  return json({ saved: true, emailed, email: rec.email, accepted_at: rec.accepted_at });
};
export const config = { path: "/api/accept-terms" };
