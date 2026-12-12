// SNAP IT! host Terms and Conditions, and the app owner's page (#/owner).
(function (G) {
  const A = G.SnapApp, { TH, M, $, esc } = A;
  A.TERMS_VERSION = "snapit-2026.1";
  const CONTACT = "dcenoinnovations@gmail.com";
  const SECTIONS = [
    ["1. Agreement", "These Host Terms and Conditions are an agreement between you and rldomondon, doing business as Dceno Innovations (\"we\" or \"us\"), the creator of SNAP IT! Christmas Photo Bingo (the \"App\"). By typing your name, checking the box and tapping I agree, you accept these terms. You must be at least 18 years old to host."],
    ["2. Host license", "When you buy the App, the email address you bought with gets a personal, non-exclusive, non-transferable license to host games for your own events, for the period of your purchase. Your guests may join and play for free. The license is not a sale of the App."],
    ["3. What you may not do", "You may not resell, share, rent or sublicense your host sign-in or the App, or let other people host with your sign-in. You may not copy, modify or reverse engineer the App to make another product, or remove its copyright notices. You may not use the App for anything unlawful, harmful or harassing."],
    ["4. Ownership", "The App, including its challenges, patterns, text, graphics, sounds and code, is © 2026 rldomondon. All rights reserved. Everything not expressly licensed to you stays with us."],
    ["5. You are responsible for your event", "As host, you are responsible for how the App is used at your events. Make sure everyone who appears in photos agrees to be photographed, get a parent's or guardian's permission for anyone under 18, choose challenges that suit your guests, and remove any photo that someone asks you to remove. Never ask anyone to do something unsafe, embarrassing or against their wishes."],
    ["6. Photos and privacy", "Photos and game details (event name, player names, cards, times and results) are stored online with our hosting providers so that your guests' phones, your dashboard and the TV screen can share them. Photos are kept in private storage. You can see all photos in your events; other players and the TV see a player's photos only if that player allowed sharing and your settings allow it. Location data is removed from photos when they are added. We keep your email address to give you access, and a record that you accepted these terms (your name, email, date and terms version), and we send a copy to you and to us. We do not sell personal information, and we do not use photos for advertising or to train artificial intelligence."],
    ["7. How long photos are kept", "Photos are deleted automatically after the \"keep photos for\" time chosen in your event settings, counted from the event's last activity (30 days unless you change it). Results, winners and awards are kept. You can delete any photo, or a whole event, at any time. Download any photos you want to keep before they are deleted; we cannot recover deleted photos."],
    ["8. Play responsibly", "Play safely, watch your surroundings, respect people who prefer not to be photographed, and follow local laws. Adults are responsible for supervising children during play."],
    ["9. An online service", "The App needs an internet connection and relies on third-party hosting providers. We work to keep it available but do not promise it will work on every device or network, without interruption, or without errors. We may improve or change features over time."],
    ["10. All sales final", "All sales are final and non-refundable, except where the law requires otherwise."],
    ["11. No warranty", "The App is provided \"as is\" and \"as available\", without warranties of any kind."],
    ["12. Limitation of liability", "To the fullest extent the law allows, we are not liable for any indirect, incidental, special or consequential damages, and our total liability for any claim about the App is limited to the amount you paid for it."],
    ["13. Ending the license", "If you break these terms, your license ends automatically and your access may be removed."],
    ["14. Governing law", "These terms are governed by the laws of the State of California, USA, without regard to its conflict-of-law rules."],
    ["15. Changes", "We may update these terms. If we do, the App will ask you to accept the new version."],
    ["Contact", "Questions about these terms: " + CONTACT],
  ];
  const plain = () => "SNAP IT! CHRISTMAS PHOTO BINGO: HOST TERMS AND CONDITIONS\nVersion " + A.TERMS_VERSION + "\n\n" + SECTIONS.map(([h, b]) => h + "\n" + b).join("\n\n");
  const html = () => SECTIONS.map(([h, b]) => `<h3>${esc(h)}</h3><p>${esc(b)}</p>`).join("") + `<p class="small muted">Version ${A.TERMS_VERSION}</p>`;
  const box = `max-height:46vh;overflow:auto;border:2px solid #0f6b4522;border-radius:14px;padding:6px 16px;background:#fff`;

  A.termsView = () => { const sh = document.createElement("div"); sh.className = "sheet"; sh.innerHTML = `<div><h2>Host Terms and Conditions</h2><div style="${box}">${html()}</div><div class="row end" style="margin-top:12px"><button class="btn small light" data-dl>Download a copy</button><button class="btn small gold" data-x>Close</button></div></div>`; sh.onclick = e => { if (e.target === sh || e.target.closest("[data-x]")) sh.remove(); if (e.target.closest("[data-dl]")) M.download(new Blob([plain()], { type: "text/plain" }), "SNAP IT Host Terms.txt") }; document.body.appendChild(sh) };

  A.termsScreen = (api, user, done) => {
    A.frame();
    $("#main").innerHTML = `<section class="view card" style="max-width:760px;margin:0 auto"><h2>Host Terms and Conditions</h2><p class="lead">Please read and accept these before you host. You only do this once.</p>
      <div style="${box}" tabindex="0" aria-label="Terms and Conditions text">${html()}</div>
      <form id="tf" style="margin-top:14px"><label class="f">Full name<input id="tn" maxlength="100" autocomplete="name" required></label>
      <p class="small muted" style="margin-top:-4px">Email: <b>${esc(user.email)}</b></p>
      <label class="chk"><input type="checkbox" id="t18" required> I am 18 or older.</label>
      <label class="chk"><input type="checkbox" id="tok" required> I have read and agree to these Host Terms and Conditions.</label>
      <button class="btn gold wide">I agree</button><p class="msg" role="alert"></p></form><p><button class="link" id="tdl">Download a copy</button></p></section>`;
    $("#tdl").onclick = () => M.download(new Blob([plain()], { type: "text/plain" }), "SNAP IT Host Terms.txt");
    $("#tf").onsubmit = async e => {
      e.preventDefault(); const btn = $("#tf .btn"), msg = $("#tf .msg"), name = $("#tn").value.trim(); btn.disabled = true; msg.textContent = "";
      const body = { name, version: A.TERMS_VERSION, text: plain() }; let res = null;
      try { const r = await fetch("/api/accept-terms", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + await api.token() }, body: JSON.stringify(body) }); if (r.ok) res = await r.json(); else if (![404, 405, 501, 502, 503].includes(r.status)) { const j = await r.json().catch(() => ({})); throw new Error(j.error || "Could not save. Please try again.") } }
      catch (er) { if (!/fetch|network|Failed/i.test(er.message)) { btn.disabled = false; msg.textContent = er.message; return } }
      // the email function isn't set up on this site yet: save the record directly so the host can carry on
      if (!res) { try { await api.rpc("snap_accept_terms", { p_name: name, p_version: A.TERMS_VERSION, p_text: plain() }); res = { saved: true, emailed: false } } catch (er) { btn.disabled = false; msg.textContent = er.message; return } }
      A.toast(res.emailed ? "Thanks! A copy is on its way to " + user.email : "Thanks! Your acceptance is saved.", 4000); done();
    };
  };

  // ---------- owner page ----------
  const mb = b => b >= 1e9 ? (b / 1e9).toFixed(2) + " GB" : (b / 1e6).toFixed(1) + " MB";
  const day = iso => iso ? new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" }) : "";
  let O = null, q = "";
  A.route("owner", async () => {
    A.disconnect(); A.frame();
    const api = A.getLive(); if (!api) { $("#main").innerHTML = A.setupNeeded(); return }
    const u = await api.user(); if (!u || u.anon) { $("#main").innerHTML = `<div class="card"><h2>Owner page</h2><p>Sign in first with your owner email.</p><a class="btn" href="#/host">Sign in</a></div>`; return }
    const load = async () => { O = await api.rpc("snap_owner_overview") };
    try { await load() } catch (e) { $("#main").innerHTML = `<div class="card"><h2>Owner page</h2><p>${esc(e.message)}</p><p class="small muted">Signed in as ${esc(u.email)}. To make this email an owner, run this once in Supabase's SQL Editor:<br><code>insert into public.sn_owners (email) values ('${esc(u.email)}');</code></p></div>`; return }
    const draw = () => {
      const now = Date.now(), evs = O.events, due = evs.filter(e => !e.photos_deleted_at && Date.parse(e.delete_after) < now), hosts = new Set(evs.map(e => e.host)).size;
      const lic = O.licenses.filter(l => !q || (l.email + " " + (l.note || "")).toLowerCase().includes(q));
      $("#main").innerHTML = `<section class="view"><div class="roundbar"><div><div class="title">Owner page</div><div class="small" style="opacity:.85">${esc(u.email)}</div></div><span style="flex:1"></span><button class="btn small light" data-a="refresh">Refresh</button><a class="btn small gold" href="#/host">My events</a></div>
        <div class="stats">${[[hosts, "Hosts"], [evs.length, "Events"], [evs.reduce((a, e) => a + e.photos, 0), "Photos stored"], [mb(O.total_bytes), "Photo storage used"], [O.licenses.length, "Licensed emails"], [due.length, "Due for cleanup"]].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("")}</div>
        <div class="card"><h2>Who can host</h2><label class="chk"><input type="checkbox" id="req" ${O.require_license ? "checked" : ""}> Only licensed emails can host (turn this on before you sell)</label>
          <form id="lf" class="row" style="margin-top:8px"><input id="le" type="email" placeholder="Buyer's email" required style="flex:2;min-width:200px"><input id="ln" placeholder="Note, e.g. Etsy order 1234" maxlength="80" style="flex:2;min-width:160px"><button class="btn green">Add licence</button></form>
          <input id="lq" placeholder="Search licences" value="${esc(q)}" style="margin-top:10px">
          <ul class="list">${lic.map(l => `<li><div class="grow"><b>${esc(l.email)}</b><span class="small muted">${esc(l.note || "")}${l.note ? " · " : ""}added ${day(l.created_at)} · ${l.events} event${l.events == 1 ? "" : "s"}</span></div><button class="btn small ghost" style="color:var(--warn)" data-rml="${esc(l.email)}">Remove</button></li>`).join("") || "<li class='muted'>No licences yet.</li>"}</ul></div>
        <div class="card"><h2>Photo cleanup</h2><p class="lead">Every day, photos are deleted from events whose "keep photos for" time has passed. Results and winners are kept. ${due.length ? `<b>${due.length}</b> event${due.length === 1 ? " is" : "s are"} due now.` : "Nothing is due right now."}</p><button class="btn light" data-a="cleanup" ${due.length ? "" : "disabled"}>Run cleanup now</button></div>
        <div class="card"><h2>All events</h2><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:.9rem"><thead><tr style="text-align:left">${["Event", "Host", "Created", "Players", "Photos", "Storage", "Photos deleted", ""].map(h => `<th style="padding:8px;border-bottom:2px solid #0f6b4522">${h}</th>`).join("")}</tr></thead><tbody>
          ${evs.map(e => `<tr style="border-bottom:1px solid #0001"><td style="padding:8px"><b>${esc(e.name)}</b><div class="small muted">${esc(e.code)} · ${e.rounds} round${e.rounds == 1 ? "" : "s"} · ${e.status}</div></td><td style="padding:8px">${esc(e.host || "")}</td><td style="padding:8px">${day(e.created_at)}</td><td style="padding:8px">${e.players}</td><td style="padding:8px">${e.photos}</td><td style="padding:8px">${mb(e.bytes)}</td>
            <td style="padding:8px">${e.photos_deleted_at ? "Done " + day(e.photos_deleted_at) : (Date.parse(e.delete_after) < now ? "<b>Due now</b>" : "On " + day(e.delete_after)) + `<div class="small muted">keep ${e.retention_days} days</div>`}</td>
            <td style="padding:8px;white-space:nowrap">${!e.photos_deleted_at && e.bytes ? `<button class="btn small light" data-delph="${e.id}">Delete photos</button> ` : ""}<button class="btn small ghost" style="color:var(--warn)" data-delev="${e.id}">Delete event</button></td></tr>`).join("") || `<tr><td colspan="8" style="padding:8px" class="muted">No events yet.</td></tr>`}</tbody></table></div></div>
        <div class="card"><h2>Host Terms accepted</h2><p class="lead">The latest 200. Each host also gets an emailed copy with you on BCC, once the Terms email is set up on Netlify.</p><button class="btn small light" data-a="terms">Download as CSV</button>
          <ul class="list">${O.terms.slice(0, 30).map(t => `<li><div class="grow"><b>${esc(t.name)}</b><span class="small muted">${esc(t.email)} · ${day(t.at)} · ${esc(t.version)}</span></div></li>`).join("") || "<li class='muted'>None yet.</li>"}</ul></div></section>`;
    };
    const purge = async (id, paths) => { if (!paths) paths = await api.rpc("snap_owner", { p_action: "event_files", a: { id } }); for (let i = 0; i < paths.length; i += 100) { const { error } = await api.sb.storage.from("snapit").remove(paths.slice(i, i + 100)); if (error) throw new Error(error.message) } };
    const run = async (fn, ok) => { try { await fn(); if (ok) A.toast(ok); await load(); draw() } catch (e) { A.toast(e.message, 5000) } };
    draw();
    const m = $("#main");
    m.onchange = e => { if (e.target.id === "req") run(() => api.rpc("snap_owner", { p_action: "require_license", a: { on: e.target.checked } }), e.target.checked ? "Only licensed emails can host now" : "Anyone with an email can host now") };
    m.oninput = e => { if (e.target.id === "lq") { q = e.target.value.toLowerCase(); const pos = e.target.selectionStart; draw(); const n = $("#lq"); n.focus(); n.setSelectionRange(pos, pos) } };
    m.onsubmit = e => { e.preventDefault(); if (e.target.id === "lf") run(() => api.rpc("snap_owner", { p_action: "add_license", a: { email: $("#le").value, note: $("#ln").value } }), "Licence added") };
    m.onclick = async e => {
      const t = e.target, a = t.closest("[data-a]");
      if (a && a.dataset.a === "refresh") return run(async () => {}, "Updated");
      if (a && a.dataset.a === "terms") { const qq = v => `"${String(v == null ? "" : v).replace(/"/g, '""')}"`; return M.download(new Blob(["﻿" + [["Name", "Email", "Accepted", "Version"], ...O.terms.map(x => [x.name, x.email, x.at, x.version])].map(r => r.map(qq).join(",")).join("\r\n")], { type: "text/csv" }), "SNAP IT host terms.csv") }
      if (a && a.dataset.a === "cleanup") return run(async () => { const due = await api.rpc("snap_cleanup_list"); for (const ev of due) { await purge(ev.event_id, ev.paths); await api.rpc("snap_cleanup_done", { p_event: ev.event_id }) } }, "Cleanup finished");
      const rl = t.closest("[data-rml]"); if (rl) { if (await A.confirmBox(`<h2>Remove this licence?</h2><p>${esc(rl.dataset.rml)} won't be able to create new events. Their existing events stay.</p>`, "Remove", "Keep")) run(() => api.rpc("snap_owner", { p_action: "remove_license", a: { email: rl.dataset.rml } }), "Licence removed"); return }
      const dp = t.closest("[data-delph]"); if (dp) { if (await A.confirmBox("<h2>Delete this event's photos now?</h2><p>Results and winners are kept. Photos can't be recovered.</p>", "Delete photos", "Cancel")) run(async () => { await purge(dp.dataset.delph); await api.rpc("snap_cleanup_done", { p_event: dp.dataset.delph }) }, "Photos deleted"); return }
      const de = t.closest("[data-delev]"); if (de) { const ev = O.events.find(x => x.id === de.dataset.delev); const v = await A.askBox(`Delete "${ev.name}" for good?`, [{ label: "Everything goes: cards, results and photos. Type DELETE", placeholder: "DELETE" }], "Delete event"); if (v && v[0].trim() === "DELETE") run(async () => { await purge(ev.id); await api.rpc("snap_owner", { p_action: "delete_event", a: { id: ev.id } }) }, "Event deleted") }
    };
  });
})(window);
