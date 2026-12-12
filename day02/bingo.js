// 配信ビンゴ — shared logic for the streamer page and the viewer page.
// Cards are not stored anywhere: a card is calculated from (bingo id + name),
// so the viewer's phone and the streamer's check always produce the same card.
window.Bingo = (function () {
  const LET = ['B', 'I', 'N', 'G', 'O'];

  const b64e = o => { const b = new TextEncoder().encode(typeof o === 'string' ? o : JSON.stringify(o)); let s = ''; b.forEach(c => { s += String.fromCharCode(c); }); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  const b64d = s => { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; const t = new TextDecoder().decode(Uint8Array.from(atob(s), c => c.charCodeAt(0))); return t[0] === '{' ? JSON.parse(t) : t; };
  // the same name always gives the same card: ignore width, case and spaces
  const norm = s => String(s || '').normalize('NFKC').toLowerCase().replace(/\s+/g, '').trim();
  function hash32(str) {
    let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
    for (const ch of str) { const c = ch.codePointAt(0); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677); }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
    return (h1 ^ h2) >>> 0;
  }
  function prng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuffle(arr, rnd) { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
  const rand = () => { const u = new Uint32Array(1); crypto.getRandomValues(u); return u[0] / 4294967296; };
  const newId = () => Array.from({ length: 8 }, () => 'abcdefghjkmnpqrstuvwxyz23456789'[Math.floor(rand() * 31)]).join('');
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // NOTE: short URLs store indexes into SAMPLE_WORDS. Only ever ADD words at the end; never reorder or delete.
  const SAMPLE_WORDS = ['噛む', 'コメントで「草」', '「えっ」と言う', '笑いすぎてむせる', '機材トラブル', '飲み物を飲む', '初見さんが来る',
    '「かわいい」コメント', 'スーパーチャット', '歌い出す', '独り言を言う', '時間を確認する', 'BGMを変える', '名前を間違える', '「ちょっと待って」',
    'あくびする', '物を落とす', '推しの話をする', 'お腹が鳴る', '「次で最後」と言う', '「おつ」コメント', 'ゲームで負ける', '同じ話を2回する', '音量が大きすぎる',
    '「ありがとう」を連発', '言い間違える'];

  // game = { id, title, mode: 'num' | 'word', size: 3 | 5, words: [] }
  // URL form: "id|n|title" or "id|w3|<base36 indexes or *>|title" when every word is a sample word,
  // otherwise JSON (custom words have to travel inside the URL, so it gets long).
  function encodeGame(g) {
    const title = g.title || '';
    if (g.mode === 'num') return b64e(`${g.id}|n|${title}`);
    const idx = g.words.map(w => SAMPLE_WORDS.indexOf(w));
    if (idx.every(i => i >= 0 && i < 36)) {
      const all = idx.length === SAMPLE_WORDS.length && idx.every((v, i) => v === i);
      return b64e(`${g.id}|w${g.size === 3 ? 3 : 5}|${all ? '*' : idx.map(i => i.toString(36)).join('')}|${title}`);
    }
    return b64e({ id: g.id, title, mode: 'word', size: g.size, words: g.words });
  }
  function decodeGame(s) {
    const text = b64d(s);
    if (typeof text === 'object') return text;
    const p = text.split('|'), id = p[0], m = p[1];
    if (m === 'n') return { id, mode: 'num', size: 5, words: [], title: p.slice(2).join('|') };
    const k = p[2];
    const words = k === '*' ? SAMPLE_WORDS.slice() : [...k].map(c => SAMPLE_WORDS[parseInt(c, 36)]).filter(Boolean);
    return { id, mode: 'word', size: m === 'w3' ? 3 : 5, words, title: p.slice(3).join('|') };
  }

  const sizeOf = g => (g.mode === 'num' ? 5 : (g.size === 3 ? 3 : 5));
  const need = g => sizeOf(g) * sizeOf(g) - 1;   // centre is FREE
  function makeCard(g, name) {
    const rnd = prng(hash32(g.id + '|' + norm(name)));
    const S = sizeOf(g), cells = [];
    if (g.mode === 'num') {
      const cols = LET.map((_, c) => shuffle(Array.from({ length: 15 }, (_, i) => c * 15 + i + 1), rnd).slice(0, 5));
      for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) cells.push(r === 2 && c === 2 ? { free: true } : { v: cols[c][r] });
    } else {
      const pick = shuffle(g.words.map((_, i) => i), rnd).slice(0, need(g));
      let k = 0; const mid = (S * S - 1) / 2;
      for (let i = 0; i < S * S; i++) cells.push(i === mid ? { free: true } : { v: pick[k++] });
    }
    return cells;
  }
  function judge(S, marked) {
    const L = [];
    for (let r = 0; r < S; r++) L.push(Array.from({ length: S }, (_, c) => r * S + c));
    for (let c = 0; c < S; c++) L.push(Array.from({ length: S }, (_, r) => r * S + c));
    L.push(Array.from({ length: S }, (_, i) => i * S + i));
    L.push(Array.from({ length: S }, (_, i) => i * S + (S - 1 - i)));
    const done = [], reach = [];
    for (const l of L) { const miss = l.filter(i => !marked.has(i)).length; if (!miss) done.push(l); else if (miss === 1) reach.push(l); }
    return { done, reach };
  }
  const label = (g, v) => g.mode === 'num' ? String(v) : (g.words[v] || '');
  const letterOf = n => LET[Math.min(4, Math.floor((n - 1) / 15))];

  function renderCard(el, g, name, marked, opts) {
    opts = opts || {};
    const S = sizeOf(g), cells = makeCard(g, name);
    const onLine = new Set(judge(S, marked).done.flat());
    el.innerHTML = '';
    const box = document.createElement('div');
    box.className = 'bcard' + (S === 3 ? ' s3' : '');
    box.style.setProperty('--cols', S);
    box.innerHTML = '<div class="bhead"><div class="t"></div><div class="who"></div></div>';
    box.querySelector('.t').textContent = g.title || '配信ビンゴ';
    box.querySelector('.who').textContent = name ? name + ' さんのカード' : '';
    if (g.mode === 'num') { const lt = document.createElement('div'); lt.className = 'letters'; lt.innerHTML = LET.map(l => `<div>${l}</div>`).join(''); box.appendChild(lt); }
    const grid = document.createElement('div'); grid.className = 'cells'; if (g.mode !== 'num') grid.style.marginTop = '10px';
    cells.forEach((c, i) => {
      const d = document.createElement('div');
      d.className = 'cell' + (g.mode === 'num' ? '' : ' word') + (c.free ? ' free' : '') + (marked.has(i) && !c.free ? ' m' : '') +
        (onLine.has(i) ? ' line' : '') + (opts.dimMissing && !marked.has(i) ? ' miss' : '');
      d.textContent = c.free ? 'FREE' : label(g, c.v);
      if (opts.onTap && !c.free) d.onclick = () => opts.onTap(i);
      grid.appendChild(d);
    });
    box.appendChild(grid);
    el.appendChild(box);
    return { cells, S };
  }

  // live sync (streamer page -> OBS display, same PC)
  const liveKey = id => 'bingo-live-' + id;
  const chan = id => { try { return new BroadcastChannel('bingo-' + id); } catch (_) { return null; } };

  return { LET, b64e, b64d, norm, rand, newId, esc, SAMPLE_WORDS, encodeGame, decodeGame, sizeOf, need, makeCard, judge, label, letterOf, renderCard, liveKey, chan };
})();
