// SNAP IT! game logic: winning patterns, card generation, progress. No theme or screen code in here,
// so every future edition (Halloween, Wedding, ...) reuses it unchanged.
(function (G) {
  const range = n => [...Array(n).keys()];
  const idx = (n, r, c) => r * n + c;
  const mids = n => n % 2 ? [n >> 1] : [n / 2 - 1, n / 2];
  const mask = rows => { const n = rows.length, out = []; rows.forEach((s, r) => [...s].forEach((ch, c) => ch === "X" && out.push(idx(n, r, c)))); return out };
  const uniq = a => [...new Set(a)].sort((x, y) => x - y);
  const rows = n => range(n).map(r => range(n).map(c => idx(n, r, c)));
  const cols = n => range(n).map(c => range(n).map(r => idx(n, r, c)));
  const diags = n => [range(n).map(i => idx(n, i, i)), range(n).map(i => idx(n, i, n - 1 - i))];
  const ring = (n, d) => uniq(range(n).flatMap(r => range(n).filter(c => (r === d || r === n - 1 - d || c === d || c === n - 1 - d) && r >= d && r <= n - 1 - d && c >= d && c <= n - 1 - d).map(c => idx(n, r, c))));

  const MASKS = {
    tree: { 3: [".X.", "XXX", ".X."], 4: [".XX.", ".XX.", "XXXX", ".XX."], 5: ["..X..", ".XXX.", "XXXXX", "..X..", "..X.."], 6: ["..XX..", ".XXXX.", ".XXXX.", "XXXXXX", "..XX..", "..XX.."] },
    star: { 4: [".XX.", "XXXX", ".XX.", "X..X"], 5: ["..X..", "XXXXX", ".XXX.", ".X.X.", "X...X"], 6: ["..XX..", "XXXXXX", ".XXXX.", "..XX..", ".X..X.", "X....X"] },
    cross: { 4: [".XX.", "XXXX", ".XX.", ".XX."], 5: ["..X..", "XXXXX", "..X..", "..X..", "..X.."], 6: ["..XX..", "XXXXXX", "..XX..", "..XX..", "..XX..", "..XX.."] },
    diamond: { 3: [".X.", "X.X", ".X."], 4: [".XX.", "X..X", "X..X", ".XX."], 5: ["..X..", ".X.X.", "X...X", ".X.X.", "..X.."], 6: ["..XX..", ".X..X.", "X....X", "X....X", ".X..X.", "..XX.."] },
  };

  // Each pattern returns its allowed shapes: completing ANY one of them wins.
  const PATTERNS = [
    { key: "line", name: "Any line", hint: "Any row, column or diagonal", sets: n => [...rows(n), ...cols(n), ...diags(n)], pick: true },
    { key: "row", name: "Any horizontal line", hint: "Any full row", sets: rows, pick: true },
    { key: "col", name: "Any vertical line", hint: "Any full column", sets: cols, pick: true },
    { key: "diag", name: "Any diagonal line", hint: "Corner to corner", sets: diags, pick: true },
    { key: "corners", name: "Four corners", hint: "Just the four corners", sets: n => [[0, n - 1, n * (n - 1), n * n - 1]] },
    { key: "x", name: "Letter X", hint: "Both diagonals", sets: n => [uniq(diags(n).flat())] },
    { key: "t", name: "Letter T", hint: "Top row and the middle going down", sets: n => [uniq([...rows(n)[0], ...mids(n).flatMap(c => cols(n)[c])])] },
    { key: "l", name: "Letter L", hint: "Left column and bottom row", sets: n => [uniq([...cols(n)[0], ...rows(n)[n - 1]])] },
    { key: "h", name: "Letter H", hint: "Both sides and the middle", sets: n => [uniq([...cols(n)[0], ...cols(n)[n - 1], ...mids(n).flatMap(r => rows(n)[r])])] },
    { key: "u", name: "Letter U", hint: "Both sides and the bottom", sets: n => [uniq([...cols(n)[0], ...cols(n)[n - 1], ...rows(n)[n - 1]])] },
    { key: "z", name: "Letter Z", hint: "Top, bottom and the diagonal between", sets: n => [uniq([...rows(n)[0], ...rows(n)[n - 1], ...diags(n)[1]])] },
    { key: "plus", name: "Plus sign", hint: "Middle row and middle column", sets: n => [uniq([...mids(n).flatMap(r => rows(n)[r]), ...mids(n).flatMap(c => cols(n)[c])])] },
    { key: "center", name: "Center square", hint: "Only the middle", sets: n => [uniq(mids(n).flatMap(r => mids(n).map(c => idx(n, r, c))))], noFree: true },
    { key: "border", name: "Outside border", hint: "All the way around the edge", sets: n => [ring(n, 0)] },
    { key: "inner", name: "Inside border", hint: "The ring just inside the edge", sets: n => [ring(n, 1)], min: 5 },
    { key: "diamond", name: "Diamond", hint: "A diamond shape", sets: n => [mask(MASKS.diamond[n])] },
    { key: "tree", name: "Christmas tree", hint: "A tree with a trunk", sets: n => [mask(MASKS.tree[n])] },
    { key: "star", name: "Christmas star", hint: "A five-point star", sets: n => [mask(MASKS.star[n])], min: 4 },
    { key: "cross", name: "Christmas cross", hint: "A cross shape", sets: n => [mask(MASKS.cross[n])], min: 4 },
    { key: "double", name: "Double bingo", hint: "Any two lines", sets: n => { const L = [...rows(n), ...cols(n), ...diags(n)], o = []; L.forEach((a, i) => L.slice(i + 1).forEach(b => o.push(uniq([...a, ...b])))); return o } },
    { key: "blackout", name: "Blackout (full card)", hint: "Every square", sets: n => [range(n * n)] },
    { key: "custom", name: "Custom pattern", hint: "Your own shape", sets: (n, cells) => [uniq(cells || [])] },
  ];
  const patternFor = (key, n, cells) => { const p = PATTERNS.find(q => q.key === key) || PATTERNS[0]; return { key: p.key, name: p.name, hint: p.hint, pick: !!p.pick, noFree: !!p.noFree, sets: p.sets(n, cells).filter(s => s.length) } };
  const patternsFor = n => PATTERNS.filter(p => !p.min || n >= p.min);
  const freeCell = n => n % 2 ? (n * n) >> 1 : idx(n, n / 2 - 1, n / 2 - 1);

  // ---- challenges ----
  function parseChallenges(txt) {
    return txt.split("\n").filter(l => l.trim() && !l.startsWith("#")).map((l, i) => {
      const [cat, d, aud, type, needs, icon, text] = l.split("|");
      return { id: "x" + (i + 1), cat, d, aud: aud.split(""), group: type.includes("G"), seated: type.includes("X"), needs: needs ? needs.split(",") : [], i: icon, t: text.trim() };
    });
  }
  // f: {aud:[...], d:[...], cats:[...], type:"any|I|G", seated:bool, have:{santa:false,...}, removed:[ids], custom:[{t,i,d}] }
  function filterPool(all, f) {
    f = f || {};
    const have = f.have || {}, removed = new Set(f.removed || []);
    let pool = all.filter(c => !removed.has(c.id)
      && (!f.aud || !f.aud.length || f.aud.some(a => c.aud.includes(a)))
      && (!f.d || !f.d.length || f.d.includes(c.d))
      && (!f.cats || !f.cats.length || f.cats.includes(c.cat))
      && (!f.type || f.type === "any" || (f.type === "G") === c.group)
      && (!f.seated || c.seated)
      && c.needs.every(nd => have[nd] !== false));
    (f.custom || []).forEach((c, i) => pool.push({ id: "u" + i, cat: "custom", d: c.d || "m", aud: [], group: false, seated: true, needs: [], i: c.i || "⭐", t: c.t }));
    return pool;
  }
  const rnd = seed => { let s = seed >>> 0 || 1; return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296 };
  const shuffle = (a, r) => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1));[a[i], a[j]] = [a[j], a[i]] } return a };
  // pick k challenges with the same easy/moderate/challenging mix every time, so cards are fair
  function balancedPick(pool, k, r) {
    const by = { e: [], m: [], c: [] }; pool.forEach(c => (by[c.d] || by.m).push(c));
    const tot = pool.length, want = {}; let left = k;
    ["e", "m", "c"].forEach(d => { want[d] = Math.floor(k * by[d].length / tot); left -= want[d] });
    ["m", "e", "c"].forEach(d => { while (left > 0 && want[d] < by[d].length) { want[d]++; left--; break } });
    while (left > 0) { const d = ["e", "m", "c"].find(d => want[d] < by[d].length); if (!d) break; want[d]++; left-- }
    return shuffle(["e", "m", "c"].flatMap(d => shuffle(by[d], r).slice(0, want[d])), r);
  }
  const cell = c => ({ id: c.id, t: c.t, i: c.i, d: c.d });
  // returns {playerId: cells[]}; base = host-designed card (cells) for "custom"
  function makeCards(players, pool, o) {
    const n = o.size, free = o.free && !o.noFree, fc = freeCell(n), k = n * n - (free ? 1 : 0), seed = o.seed || Date.now();
    if (pool.length < k && o.distribution !== "custom") throw new Error(`Only ${pool.length} challenges match your choices, and this card needs ${k}. Pick more categories or a smaller card.`);
    const place = list => { const out = []; let j = 0; for (let i = 0; i < n * n; i++) out.push(free && i === fc ? { free: true, t: "FREE SPACE", i: "⭐" } : cell(list[j++])); return out };
    const r0 = rnd(seed), shared = o.distribution === "custom" ? (o.base || []).filter(c => !c.free) : balancedPick(pool, k, r0);
    if (o.distribution === "custom" && shared.length < k) throw new Error("Fill in every square of your custom card first.");
    const cards = {};
    players.forEach((p, pi) => {
      const r = rnd(seed + 7919 * (pi + 1));
      if (o.distribution === "same" || (o.distribution === "custom" && !o.shuffle)) cards[p] = place(shared);
      else if (o.distribution === "shuffle" || o.distribution === "custom") cards[p] = place(shuffle(shared, r));
      else cards[p] = place(balancedPick(pool, k, r));
    });
    return cards;
  }
  // progress toward a pattern: done cells = free + photographed; best shape = closest to finished
  function progress(sets, done, target) {
    const D = new Set(done); let best = null;
    for (const s of sets) {
      const got = s.filter(c => D.has(c)).length, sc = got / s.length;
      if (!best || sc > best.sc || (sc === best.sc && s.length < best.need)) best = { done: got, need: s.length, cells: s, sc };
      if (got === s.length) { best.complete = true; best = { done: got, need: s.length, cells: s, sc: 1, complete: true }; break }
    }
    if (best && !best.complete && target != null) { const t = sets[target]; if (t) { const got = t.filter(c => D.has(c)).length; best = { done: got, need: t.length, cells: t, sc: got / t.length, targeted: true } } }
    return best || { done: 0, need: 1, cells: [], sc: 0 };
  }
  const required = sets => new Set(sets.length === 1 ? sets[0] : sets.flat());
  G.Bingo = { PATTERNS, patternFor, patternsFor, freeCell, parseChallenges, filterPool, makeCards, progress, required, shuffle, rnd, balancedPick };
})(typeof window !== "undefined" ? window : globalThis);
