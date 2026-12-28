/* Finds the pages of the user's own lectures that teach what an exam question asks. Done here in the browser, no AI.
   Page texts are read once per file and kept in "zinctutor-index", which is never synced or backed up. */
(root => {
"use strict";
const STOP = new Set("the and for with that this from are was were has have which what when where how why can will its into than then them they their your you not but one two three four all any each per use used using find determine calculate compute show given give state explain describe discuss derive sketch draw write value values question marks mark part answer following below above figure table page assume respectively between hence also should would must may let name list briefly suppose consider".split(" "));
const words = s => (String(s || "").toLowerCase().match(/[a-z]{3,}/g) || []).map(w => w.length > 4 ? w.replace(/(?:ies)$/, "y").replace(/([^s])s$/, "$1") : w).filter(w => !STOP.has(w));
const flat = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, ""), initials = s => (String(s || "").match(/[A-Za-z]+/g) || []).filter(w => !/^(and|of|the|in|for)$/i.test(w)).map(w => w[0]).join("").toLowerCase();
const alike = (a, b) => { const x = flat(a), y = flat(b); return x.length > 1 && y.length > 1 && (x === y || (x.length > 3 && y.includes(x)) || (y.length > 3 && x.includes(y)) || x === initials(b) || y === initials(a)); };
/* pages: [{f, name, subject, p, text}]; q: {focus (summary and topic), text, subject}. Best first, [] when nothing really fits. */
function rank(pages, q, max = 4){
  const own = pages.filter(x => alike(x.subject, q.subject)); if (own.length) pages = own;
  const docs = pages.map(x => { const w = words(x.text), n = new Map(); for (const t of w) n.set(t, (n.get(t) || 0) + 1); return {x, n, len: w.length}; }).filter(d => d.len >= 8);
  if (!docs.length) return [];
  const df = new Map(); for (const d of docs) for (const t of d.n.keys()) df.set(t, (df.get(t) || 0) + 1);
  const avg = docs.reduce((s, d) => s + d.len, 0) / docs.length, focus = new Set(words(q.focus)), ask = new Map([...new Set(words(q.text))].map(t => [t, 1])); for (const t of focus) ask.set(t, 4);
  const need = Math.min(2, focus.size), idf = t => Math.log(1 + (docs.length - df.get(t) + .5) / (df.get(t) + .5));
  const out = docs.map(d => { let s = 0, hit = 0; for (const [t, w] of ask){ const n = d.n.get(t); if (!n) continue; if (focus.has(t)) hit++; s += w * idf(t) * n * 2.2 / (n + 1.2 * (.25 + .75 * d.len / avg)); } return {...d.x, score: s, hit}; }).filter(r => need ? r.hit >= need : false).sort((a, b) => b.score - a.score);
  return out.filter(r => r.score >= out[0].score * .5).slice(0, max);
}

const IDX = "zinctutor-index"; let warming = null;
/* read(blob) gives the text of every page. On a phone, a lecture that was never opened there is not downloaded: its saved notes are used instead. */
const warm = read => warming || (warming = (async () => {
  const pages = [], L = await ZD.lectures();
  for (const l of L){
    const f = l.file; let texts = null;
    try {
      texts = await ZD.get(IDX, "kv", f.id);
      if (!texts){ const b = window.ZAI && ZAI.PHONE ? await ZD.get(ZD.S, "blobs", f.id) : await ZD.file(ZD.S, f.id); if (b){ texts = await read(b); await ZD.put(IDX, "kv", f.id, texts); } }
    } catch (e) { console.warn("lecture", e); }
    const F = l.notes ? ZT.formulas(l.notes) : [], notes = new Map(); for (const x of F) if (x.page) notes.set(+x.page, (notes.get(+x.page) || "") + `\n${x.for}: $${x.tex}$`);
    if (!texts){ texts = []; for (const [p, t] of notes) texts[p - 1] = t; }
    for (let i = 0; i < texts.length; i++) if (texts[i]) pages.push({f: f.id, name: f.name, subject: l.subject, p: i + 1, text: texts[i], notes: notes.get(i + 1) || ""});
  }
  return pages;
})().catch(e => { warming = null; throw e; }));
// null = there are no lectures here, or they are still being read; [] = read, and nothing fits.
async function find(q, read){ const pages = await Promise.race([warm(read), new Promise(r => setTimeout(() => r([]), 6000))]); return pages.length ? rank(pages, q) : null; }
const api = {rank, alike, warm, find}; root.ZLec = api; if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
