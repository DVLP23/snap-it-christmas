// Christmas edition: everything that makes this edition look and sound like Christmas.
// A new edition (Halloween, Wedding, Baby Shower...) copies this folder and changes only these values,
// its challenges file and its colors in theme.css. The game itself (core/) stays the same.
(function (G) {
  const logo = (s, id) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200" width="${s}" height="${s}" role="img" aria-label="SNAP IT! logo">
<defs><linearGradient id="lg${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#d81f3c"/><stop offset="1" stop-color="#7d0c20"/></linearGradient>
<linearGradient id="gg${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffe28a"/><stop offset="1" stop-color="#c98d12"/></linearGradient></defs>
<rect x="6" y="6" width="188" height="188" rx="44" fill="url(#lg${id})"/><rect x="6" y="6" width="188" height="188" rx="44" fill="none" stroke="url(#gg${id})" stroke-width="6"/>
<path d="M44 72h26l10-15h40l10 15h26a10 10 0 0 1 10 10v66a10 10 0 0 1-10 10H44a10 10 0 0 1-10-10V82a10 10 0 0 1 10-10z" fill="#fffaf0"/>
<circle cx="100" cy="115" r="35" fill="#0f6b45" stroke="url(#gg${id})" stroke-width="6"/>
<g fill="#fffaf0">${[0, 1, 2].map(r => [0, 1, 2].map(c => `<rect x="${80 + c * 14}" y="${95 + r * 14}" width="11" height="11" rx="2" ${r === 1 && c === 1 ? 'fill="#ffd34d"' : ""}/>`).join("")).join("")}</g>
<circle cx="150" cy="86" r="6" fill="#d81f3c"/>
<path d="M150 24l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" fill="url(#gg${id})"/>
<path d="M32 38c6-10 18-12 24-4-9 1-14 6-16 14-5-2-9-5-8-10z" fill="#1d8a5a"/><circle cx="46" cy="44" r="5" fill="#d81f3c"/></svg>`;

  let ac = null, muted = localStorage.getItem("snapit-muted") === "1";
  const ctx = () => ac || (ac = new (G.AudioContext || G.webkitAudioContext)());
  function tone(f, t0, d, type, vol) { const a = ctx(), o = a.createOscillator(), g = a.createGain(); o.type = type || "sine"; o.frequency.value = f; g.gain.setValueAtTime(0, a.currentTime + t0); g.gain.linearRampToValueAtTime(vol || .12, a.currentTime + t0 + .01); g.gain.exponentialRampToValueAtTime(.0001, a.currentTime + t0 + d); o.connect(g).connect(a.destination); o.start(a.currentTime + t0); o.stop(a.currentTime + t0 + d + .05) }
  const bell = (f, t) => { tone(f, t, .9, "sine", .1); tone(f * 2.76, t, .35, "sine", .03) };
  const N = { C5: 523, D5: 587, E5: 659, F5: 698, G5: 784, A5: 880, B5: 988, C6: 1047, G4: 392, E4: 330 };
  const SOUNDS = {
    tap: () => tone(880, 0, .07, "triangle", .05),
    snap: () => { tone(2400, 0, .03, "square", .04); tone(1200, .04, .05, "square", .03) },
    saved: () => { bell(N.E5, 0); bell(N.G5, .1) },
    remove: () => tone(330, 0, .15, "triangle", .06),
    round: () => [N.E5, N.E5, N.E5, 0, N.E5, N.E5, N.E5, 0, N.E5, N.G5, N.C5, N.D5, N.E5].forEach((f, i) => f && bell(f, i * .14)),
    bingo: () => [N.C5, N.E5, N.G5, N.C6, N.G5, N.C6].forEach((f, i) => tone(f, i * .1, .3, "triangle", .1)),
    winner: () => { [N.G5, N.G5, N.A5, N.G5, N.C6, N.B5].forEach((f, i) => bell(f, i * .22)); [N.C5, N.E5, N.G5].forEach((f, i) => tone(f, 1.5 + i * .05, 1.2, "triangle", .06)) },
    tick: () => tone(1500, 0, .05, "sine", .04),
    go: () => { tone(N.C6, 0, .4, "triangle", .1); tone(N.G5, 0, .4, "triangle", .06) },
  };
  // Recorded announcer clips (AI voices) with fanfare and crowd cheer. Played through Web Audio so they work on phones and TVs.
  const SFX_BASE = "", CLIPS = { bingo: ["sfx-bingo.mp3"], win: ["sfx-win-1.mp3", "sfx-win-2.mp3", "sfx-win-3.mp3", "sfx-win-4.mp3"] }, buf = {};
  const loadClip = f => buf[f] || (buf[f] = fetch(SFX_BASE + f).then(r => { if (!r.ok) throw new Error("clip"); return r.arrayBuffer() }).then(b => new Promise((ok, no) => ctx().decodeAudioData(b, ok, no))));
  // phones only allow sound after a tap: wake the audio on the first tap and fetch the clips in the background
  const wake = () => { try { const a = ctx(); if (a.state === "suspended") a.resume(); Object.values(CLIPS).flat().forEach(f => loadClip(f).catch(() => {})) } catch (e) {} removeEventListener("pointerdown", wake, true); removeEventListener("keydown", wake, true) };
  addEventListener("pointerdown", wake, true); addEventListener("keydown", wake, true);
  G.SnapTheme = {
    id: "christmas-family", brand: "Dceno Innovations", tagline: "Ideas Beyond Expectations",
    title: "SNAP IT!", subtitle: "Christmas Photo Bingo", slogan: "Snap it. Match it. Win it!",
    logo: s => logo(s, Math.random().toString(36).slice(2, 7)),
    logoDataURL: s => "data:image/svg+xml;charset=utf-8," + encodeURIComponent(logo(s, "x")),
    eventNames: ["Christmas Family Celebration", "Christmas Office Party", "Family Christmas Reunion", "Christmas Eve Photo Challenge", "Annual Holiday Party"],
    prizes: ["Candy cane bouquet", "$25 gift card", "First pick of the gift table", "Golden reindeer antlers", "Skip dish duty pass"],
    winnerLines: ["WE HAVE A WINNER!", "CHRISTMAS PHOTO CHAMPION!", "THE ULTIMATE CHRISTMAS SNAP MASTER!", "SANTA APPROVES!"],
    awards: ["Funniest photograph", "Most creative photograph", "Best group photograph", "Best Christmas pose", "Most entertaining player", "Best overall bingo card"],
    categories: { fam: "Funny family moments", shen: "Christmas shenanigans", food: "Food", group: "Group", crea: "Creative", decor: "Decorations hunt", office: "Office party", kids: "Little ones", senior: "Seniors and grandparents" },
    needs: { santa: "Someone dressed as Santa", grand: "Grandparents", kid: "Young children", pet: "Pets", food: "Food and desserts", tree: "A Christmas tree", gift: "Wrapped presents", outside: "Going outside", snow: "Snow" },
    audiences: { F: "Family", K: "Children", T: "Teenagers", A: "Adults", S: "Seniors", O: "Office" },
    sound(name) { if (muted || !SOUNDS[name]) return; try { SOUNDS[name]() } catch (e) {} },
    // play a recorded clip; resolves with its length in seconds, or rejects so the caller can fall back to a synth sound
    async clip(name, i) {
      if (muted) return 0; const list = CLIPS[name]; if (!list) throw new Error("no clip");
      const a = ctx(); if (a.state === "suspended") await a.resume().catch(() => {}); if (a.state !== "running") throw new Error("audio locked");
      const b = await loadClip(list[(i || 0) % list.length]), src = a.createBufferSource(), g = a.createGain(); g.gain.value = .9; src.buffer = b; src.connect(g).connect(a.destination); src.start(); return b.duration;
    },
    get muted() { return muted }, setMuted(m) { muted = m; localStorage.setItem("snapit-muted", m ? "1" : "0") },
  };
})(window);
