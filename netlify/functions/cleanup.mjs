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

// SNAP IT! daily photo cleanup. Deletes the photos of events whose "keep photos for" time has passed
// (counted from the event's last activity). Results, winners and awards are kept.
// Netlify environment variables:
//   SUPABASE_URL          your project URL
//   SUPABASE_SECRET_KEY   Supabase > Project Settings > API keys > Secret key (sb_secret_...).
//                         Only ever paste it here in Netlify. Never in a file, never in chat or email.
//   GMAIL_USER, GMAIL_APP_PASSWORD, OWNER_EMAIL     optional: a short report to you when photos were deleted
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
  const GU = env("GMAIL_USER"), GP = env("GMAIL_APP_PASSWORD"), OWNER = env("OWNER_EMAIL");
  if (done.length && GU && GP && OWNER) {
    const t = "Photos deleted after their keep-photos time:\n\n" + done.join("\n");
    await sendGmail({ user: GU, pass: GP.replace(/\s+/g, ""), fromName: "SNAP IT! by Dceno Innovations", to: [OWNER], subject: `SNAP IT! photo cleanup: ${done.length} event(s)`, text: t, html: "<pre>" + t.replace(/[<&]/g, c => ({ "<": "&lt;", "&": "&amp;" }[c])) + "</pre>" }).catch(e => console.log("report email failed:", e.message));
  }
};
