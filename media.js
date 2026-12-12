// SNAP IT! photos: resize + strip location data, duplicate check, demo pictures, the bingo card image, QR codes, sharing.
(function (G) {
  const T = () => G.SnapTheme;
  // Photos are redrawn onto a fresh canvas: that turns them the right way up and drops ALL hidden data (GPS location, camera details).
  async function processPhoto(file, maxSide, quality) {
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: "from-image" }) }
    catch (e) { bmp = await new Promise((res, rej) => { const u = URL.createObjectURL(file), i = new Image(); i.onload = () => { res(i) }; i.onerror = () => rej(new Error("That file isn't a photo we can open. Try a JPG or PNG.")); i.src = u }) }
    const w0 = bmp.width, h0 = bmp.height, k = Math.min(1, (maxSide || 2048) / Math.max(w0, h0)), w = Math.round(w0 * k), h = Math.round(h0 * k);
    const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d"); x.imageSmoothingQuality = "high"; x.drawImage(bmp, 0, 0, w, h);
    const blob = await new Promise(r => c.toBlob(r, "image/jpeg", quality || .86));
    return { blob, w, h, hash: aHash(c), takenAt: new Date(file.lastModified || Date.now()).toISOString() };
  }
  // a tiny fingerprint of the picture: the same photo used twice gives the same fingerprint
  function aHash(src) {
    const c = document.createElement("canvas"); c.width = c.height = 8; const x = c.getContext("2d"); x.drawImage(src, 0, 0, 8, 8);
    const d = x.getImageData(0, 0, 8, 8).data, g = []; for (let i = 0; i < 64; i++) g.push(d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11);
    const m = g.reduce((a, b) => a + b) / 64; let bits = ""; g.forEach(v => bits += v > m ? 1 : 0);
    return bits.match(/.{4}/g).map(b => parseInt(b, 2).toString(16)).join("");
  }
  async function loadImg(url) {
    if (!url) return null;
    try { if (url.startsWith("data:") || url.startsWith("blob:")) { const i = new Image(); i.src = url; await i.decode(); return i } const r = await fetch(url); return await createImageBitmap(await r.blob()) } catch (e) { return null }
  }

  // ---- demo pictures: original illustrations, clearly marked as samples ----
  const phCache = new Map();
  function hashStr(s) { let h = 2166136261; for (const ch of s) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return h >>> 0 }
  function placeholder(path, db) {
    if (phCache.has(path)) return phCache.get(path);
    const h = hashStr(path), r = G.Bingo.rnd(h), c = document.createElement("canvas"), S = 640; c.width = c.height = S; const x = c.getContext("2d");
    const pal = [["#0f6b45", "#0a4a30"], ["#b3122e", "#7d0c20"], ["#1d3b6b", "#10244a"], ["#6b3fa0", "#43246b"], ["#a8661a", "#6b3f0d"]];
    if (path.startsWith("gen:avatar:")) {
      const i = +path.split(":")[2], [a, b] = pal[i % pal.length], g = x.createLinearGradient(0, 0, S, S); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, S, S);
      person(x, S / 2, S * .62, S * .28, ["#f1c7a3", "#c68b5e", "#8d5a3b", "#e8b48f"][i % 4], i % 2 ? "#d61f2f" : "#1d8a5a", true);
      const u = c.toDataURL("image/jpeg", .85); phCache.set(path, u); return u;
    }
    const [, pid, rid, cell] = path.split(":"); let icon = "📸", text = "";
    try { const card = db.cards.find(k => k.round_id === rid && k.player_id === pid); icon = card.cells[+cell].i; text = card.cells[+cell].t } catch (e) {}
    const [a, b] = pal[h % pal.length], g = x.createLinearGradient(0, 0, 0, S); g.addColorStop(0, a); g.addColorStop(1, b); x.fillStyle = g; x.fillRect(0, 0, S, S);
    // string of lights across the top
    x.strokeStyle = "rgba(255,255,255,.35)"; x.lineWidth = 3; x.beginPath(); x.moveTo(0, 40); for (let i = 0; i <= 8; i++) x.quadraticCurveTo(i * 80 + 40, 75, i * 80 + 80, 40); x.stroke();
    ["#ffd34d", "#ff5a6e", "#7cf2a6", "#7cc4ff"].forEach((col, k) => { for (let i = k; i < 9; i += 4) { x.fillStyle = col; x.shadowColor = col; x.shadowBlur = 18; x.beginPath(); x.ellipse(i * 80 + 40, 66, 9, 13, 0, 0, 7); x.fill() } }); x.shadowBlur = 0;
    const n = 1 + (h % 3), skins = ["#f1c7a3", "#c68b5e", "#8d5a3b", "#e8b48f"], shirts = ["#d61f2f", "#1d8a5a", "#e8b53c", "#3a6fd6", "#fffaf0"];
    for (let i = 0; i < n; i++) person(x, S * (n === 1 ? .5 : .28 + i * (.44 / (n - 1))), S * .8, S * (n === 1 ? .2 : .15), skins[(h >> i) % 4], shirts[(h >> (i + 2)) % 5], r() < .6);
    x.font = `${S * .22}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; x.textAlign = "center"; x.textBaseline = "middle"; x.fillText(icon, S * .5, S * .3);
    x.fillStyle = "rgba(0,0,0,.55)"; x.fillRect(0, S - 64, S, 64); x.fillStyle = "#fff"; x.font = "800 26px Nunito, sans-serif"; x.fillText("DEMO SAMPLE PHOTO", S / 2, S - 32);
    const u = c.toDataURL("image/jpeg", .82); phCache.set(path, u); return u;
  }
  function person(x, cx, by, s, skin, shirt, hat) {
    x.fillStyle = shirt; x.beginPath(); x.ellipse(cx, by + s * .55, s * .78, s * .75, 0, Math.PI, 0); x.fill();
    x.fillStyle = skin; x.beginPath(); x.arc(cx, by - s * .55, s * .5, 0, 7); x.fill();
    x.fillStyle = "#2a1a12"; x.beginPath(); x.arc(cx - s * .17, by - s * .6, s * .05, 0, 7); x.arc(cx + s * .17, by - s * .6, s * .05, 0, 7); x.fill();
    x.strokeStyle = "#2a1a12"; x.lineWidth = s * .05; x.lineCap = "round"; x.beginPath(); x.arc(cx, by - s * .5, s * .2, .2 * Math.PI, .8 * Math.PI); x.stroke();
    if (hat) { x.fillStyle = "#d61f2f"; x.beginPath(); x.moveTo(cx - s * .5, by - s * .85); x.quadraticCurveTo(cx, by - s * 1.7, cx + s * .65, by - s * 1.15); x.lineTo(cx + s * .5, by - s * .85); x.fill();
      x.fillStyle = "#fffaf0"; x.fillRect(cx - s * .56, by - s * .95, s * 1.12, s * .18); x.beginPath(); x.arc(cx + s * .65, by - s * 1.15, s * .13, 0, 7); x.fill() }
  }

  // ---- the bingo card image sent to the host ----
  // o: {event, player, round, cells, photos: {cell: url}, required:Set, best:[cells], submitted_at, ref}
  async function cardImage(o) {
    const n = o.round.size, W = 1800, pad = 70, head = 330, foot = 230, gap = 14, cw = Math.floor((W - 2 * pad - gap * (n - 1)) / n), H = head + n * cw + (n - 1) * gap + foot + 40;
    const c = document.createElement("canvas"); c.width = W; c.height = H; const x = c.getContext("2d"), th = T();
    const g = x.createLinearGradient(0, 0, 0, H); g.addColorStop(0, "#7d0c20"); g.addColorStop(.5, "#0a3f2a"); g.addColorStop(1, "#06281b"); x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.strokeStyle = "#d9a520"; x.lineWidth = 10; x.strokeRect(22, 22, W - 44, H - 44);
    const logo = await loadImg(th.logoDataURL(240)); if (logo) x.drawImage(logo, pad, 46, 240, 240);
    x.fillStyle = "#fffaf0"; x.textBaseline = "alphabetic";
    x.font = "900 92px Montserrat, sans-serif"; x.fillText("SNAP IT!", pad + 270, 140);
    x.font = "italic 700 46px 'Playfair Display', serif"; x.fillStyle = "#f3d27a"; x.fillText("Christmas Photo Bingo", pad + 274, 200);
    x.font = "800 40px Nunito, sans-serif"; x.fillStyle = "#fffaf0"; x.fillText(clip(x, o.event.name, W - pad * 2 - 280), pad + 274, 262);
    x.textAlign = "right"; x.font = "800 34px Nunito, sans-serif"; x.fillStyle = "#f3d27a"; x.fillText(`Round ${o.round.number} · ${o.round.pattern.name}`, W - pad, 100);
    x.fillStyle = "#fffaf0"; x.font = "900 58px Montserrat, sans-serif"; x.fillText(clip(x, o.player, 700), W - pad, 300); x.textAlign = "left";
    const imgs = {}; await Promise.all(Object.entries(o.photos || {}).map(async ([k, u]) => imgs[k] = await loadImg(u)));
    const best = new Set(o.best || []);
    for (let i = 0; i < n * n; i++) {
      const r = Math.floor(i / n), col = i % n, X = pad + col * (cw + gap), Y = head + r * (cw + gap), cell = o.cells[i], req = o.required.has(i);
      x.save(); rr(x, X, Y, cw, cw, 18); x.clip(); x.fillStyle = cell.free ? "#d9a520" : "#123d2c"; x.fillRect(X, Y, cw, cw);
      const im = imgs[i]; if (im) { const s = Math.max(cw / im.width, cw / im.height), w = im.width * s, h = im.height * s; x.drawImage(im, X + (cw - w) / 2, Y + (cw - h) / 2, w, h) }
      if (!req && !best.has(i)) { x.fillStyle = "rgba(0,0,0,.45)"; x.fillRect(X, Y, cw, cw) }
      const fs = Math.max(15, Math.round(cw * .075)); x.font = `800 ${fs}px Nunito, sans-serif`;
      const lines = wrap(x, cell.free ? "FREE SPACE" : cell.t, cw - 20).slice(0, 3), bh = lines.length * fs * 1.2 + 16;
      if (im || cell.free) { x.fillStyle = cell.free ? "rgba(122,74,0,.0)" : "rgba(0,0,0,.62)"; x.fillRect(X, Y + cw - bh, cw, bh) }
      x.fillStyle = cell.free ? "#3b2300" : "#fffaf0"; x.textAlign = "center";
      if (!im && !cell.free) { x.font = `${Math.round(cw * .28)}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`; x.fillText(cell.i || "📸", X + cw / 2, Y + cw * .45); x.font = `800 ${fs}px Nunito, sans-serif` }
      if (cell.free) { x.font = `${Math.round(cw * .3)}px sans-serif`; x.fillText("⭐", X + cw / 2, Y + cw * .48); x.font = `900 ${fs * 1.2}px Montserrat, sans-serif`; x.fillText("FREE", X + cw / 2, Y + cw * .8) }
      else lines.forEach((l, j) => x.fillText(l, X + cw / 2, Y + cw - bh + 8 + fs * (j + .95)));
      x.textAlign = "left"; x.restore();
      if (req || best.has(i)) { x.strokeStyle = best.has(i) ? "#ffd34d" : "rgba(255,211,77,.6)"; x.lineWidth = best.has(i) ? 9 : 5; rr(x, X + 3, Y + 3, cw - 6, cw - 6, 16); x.stroke() }
      if (im || cell.free) { x.fillStyle = "#1d9a5a"; x.beginPath(); x.arc(X + cw - 34, Y + 34, 24, 0, 7); x.fill(); x.strokeStyle = "#fff"; x.lineWidth = 6; x.beginPath(); x.moveTo(X + cw - 45, Y + 34); x.lineTo(X + cw - 37, Y + 43); x.lineTo(X + cw - 22, Y + 25); x.stroke() }
    }
    const fy = head + n * cw + (n - 1) * gap + 70, t = new Date(o.submitted_at);
    x.fillStyle = "#fffaf0"; x.font = "800 40px Nunito, sans-serif"; x.fillText("Submitted " + t.toLocaleDateString(undefined, { weekday: "long", year: "numeric", month: "long", day: "numeric" }), pad, fy);
    x.font = "900 54px Montserrat, sans-serif"; x.fillStyle = "#f3d27a"; x.fillText(t.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" }) + "." + String(t.getMilliseconds()).padStart(3, "0"), pad, fy + 66);
    x.textAlign = "right"; x.font = "800 34px Nunito, sans-serif"; x.fillStyle = "#fffaf0"; x.fillText("Reference", W - pad, fy); x.font = "900 48px Montserrat, sans-serif"; x.fillText(o.ref, W - pad, fy + 60);
    x.font = "700 24px Nunito, sans-serif"; x.fillStyle = "rgba(255,250,240,.7)"; x.textAlign = "center"; x.fillText("Official time from the game server · " + th.brand + " · " + th.tagline, W / 2, H - 50);
    return new Promise(r => c.toBlob(r, "image/jpeg", .9));
  }
  function rr(x, l, t, w, h, r) { x.beginPath(); x.moveTo(l + r, t); x.arcTo(l + w, t, l + w, t + h, r); x.arcTo(l + w, t + h, l, t + h, r); x.arcTo(l, t + h, l, t, r); x.arcTo(l, t, l + w, t, r); x.closePath() }
  function wrap(x, t, max) { const w = String(t).split(/\s+/), L = []; let l = ""; w.forEach(s => { const n = l ? l + " " + s : s; if (x.measureText(n).width > max && l) { L.push(l); l = s } else l = n }); if (l) L.push(l); return L }
  function clip(x, t, max) { t = String(t || ""); while (t.length > 3 && x.measureText(t).width > max) t = t.slice(0, -2); return t }

  function qrSVG(text, dark) { const q = G.qrcode(0, "M"); q.addData(text); q.make(); const n = q.getModuleCount(); let d = ""; for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (q.isDark(r, c)) d += `M${c + 4} ${r + 4}h1v1h-1z`; return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 8} ${n + 8}" shape-rendering="crispEdges" role="img" aria-label="QR code to join"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="${dark || "#0a2b1c"}"/></svg>` }
  function download(blob, name) { const u = URL.createObjectURL(blob), a = document.createElement("a"); a.href = u; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 4000) }
  async function share(blob, name, title) { const f = new File([blob], name, { type: blob.type }); if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title }); return true } catch (e) { if (e.name === "AbortError") return true } } download(blob, name); return false }
  function print(blob, title) { const u = URL.createObjectURL(blob), w = window.open("", "_blank"); if (!w) { download(blob, title + ".jpg"); return } w.document.write(`<title>${title}</title><style>@page{margin:10mm}body{margin:0;display:grid;place-items:center}img{max-width:100%;max-height:100vh}</style><img src="${u}" onload="setTimeout(()=>print(),300)">`); w.document.close() }
  G.SnapMedia = { processPhoto, aHash, loadImg, placeholder, cardImage, qrSVG, download, share, print, wrap };
})(window);
