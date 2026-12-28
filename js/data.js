/* Reads what the two tools saved in this browser, for Home, Practice and Backup. */
(() => {
"use strict";
const open = name => new Promise((res, rej) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => { for (const s of ["kv","blobs"]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const DBS = ["zinctutor-slides", "zinctutor-papers", "zinctutor-practice"], cache = {};
const db = n => cache[n] || (cache[n] = open(n));
const wait = q => new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const get = async (n, s, k) => wait((await db(n)).transaction(s).objectStore(s).get(k));
const put = async (n, s, k, v) => { const t = (await db(n)).transaction(s, "readwrite"); t.objectStore(s).put(v, k); return new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); }); };
const all = async (n, s) => { const o = (await db(n)).transaction(s).objectStore(s); const [k, v] = await Promise.all([wait(o.getAllKeys()), wait(o.getAll())]); return k.map((x, i) => [x, v[i]]); };
const S = DBS[0], P = DBS[1], X = DBS[2];

async function lectures(){
  const lib = await get(S, "kv", "library"), out = [];
  for (const s of (lib && lib.subjects) || []) for (const t of s.topics || []) for (const f of t.files || []) if (!f.example){ let n = null; try { n = JSON.parse(await get(S, "kv", "notes_" + f.id) || "null"); } catch (e) {} out.push({subject: s.name, topic: t.name, file: f, notes: n && Array.isArray(n.topics) ? n : null}); }
  return out;
}
async function papers(){
  const lib = await get(P, "kv", "library"), out = [];
  for (const s of (lib && lib.subjects) || []) for (const p of s.papers || []) if (!p.example && !s.example) out.push({subject: s.name, paper: p, answers: Object.fromEntries(await Promise.all((p.questions || []).map(async q => [q.id, await get(P, "kv", `a:${p.id}:${q.id}:en`) || null])))});
  return out;
}
/* Which topics carry the most marks. Counted from the papers by code, not guessed by an AI. */
function topicMap(list){
  const m = new Map();
  for (const {subject, paper} of list) for (const q of paper.questions || []){ const t = (q.topic || "").trim(); if (!t) continue; const k = subject + "|" + t.toLowerCase(), x = m.get(k) || {subject, topic: t, n: 0, marks: 0, unknown: 0, papers: new Set()}; x.n++; q.marks ? x.marks += q.marks : x.unknown++; x.papers.add(paper.name); m.set(k, x); }
  return [...m.values()].sort((a, b) => b.marks - a.marks || b.n - a.n);
}

/* Flashcards made by code from the notes: no AI, no tokens. */
const hash = s => { let h = 5381; for (const c of s) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return h.toString(36); };
const cardsOf = l => l.notes ? ZT.formulas(l.notes).map(f => ({id: l.file.id + ":" + hash(f.tex), f, lecture: l})) : [];
const DAY = 86400000;
/* SM-2 style spacing: a card you know comes back later each time; a missed card comes back in 10 minutes. */
function schedule(c, grade, now = Date.now()){
  const x = {ease: 2.5, days: 0, ...c};
  if (grade === 0) return {ease: Math.max(1.3, x.ease - .2), days: 0, due: now + 600000};
  const ease = Math.max(1.3, x.ease + [0, -.15, 0, .1][grade]), days = x.days < 1 ? [0, 1, 1, 3][grade] : x.days < 2 ? [0, 2, 4, 6][grade] : Math.round(x.days * [0, 1.2, ease, ease * 1.3][grade]);
  return {ease, days, due: now + days * DAY};
}

/* Mistakes notebook. One entry per question: it comes back the next day, and 5 days after it was right once. Right twice = done. */
const CAUSES = {formula: "Wrong formula or method", algebra: "Algebra or calculation", sign: "Sign or direction", unit: "Unit", reading: "Misread the question", incomplete: "Missing step or statement"};
function gradeMistake(x, ok, now = Date.now()){ const right = ok ? (x.right || 0) + 1 : 0; return {...x, right, seen: now, done: right >= 2, due: now + (ok ? 5 : 1) * DAY, times: (x.times || 0) + (ok ? 0 : 1)}; }
/* e = {id, got, full, cause, fix, tip, at}. A right answer to a question that never went wrong is not a mistake. */
function noteMistake(list, e, now = Date.now()){
  const i = list.findIndex(x => x.id === e.id), ok = e.got >= e.full;
  if (i < 0) return ok ? list : [{...gradeMistake(e, false, now)}, ...list];
  if (ok && (list[i].done || (now < list[i].due && dayOf(now) !== dayOf(list[i].due)))) return list; // right again too early proves little: it still comes back on its day
  return list.map((x, k) => k !== i ? x : gradeMistake(ok ? x : {...x, ...e}, ok, now));
}
// Read and written in one go, so Papers and Practice in two tabs don't undo each other.
async function mistakes(change){
  const t = (await db(X)).transaction("kv", change ? "readwrite" : "readonly"), o = t.objectStore("kv"); let out;
  const r = o.get("mistakes"); r.onsuccess = () => { out = Array.isArray(r.result) ? r.result : []; if (change){ const n = change(out); if (n !== out) o.put(out = n, "mistakes"); } };
  return new Promise((res, rej) => { t.oncomplete = () => res(out); t.onerror = t.onabort = () => rej(t.error); });
}

/* Marks lost before the notebook existed are added once. */
const oldMistakes = P => mistakes(l => { const have = new Set(l.map(x => x.id)), add = P.flatMap(p => (p.paper.questions || []).map(q => ({id: p.paper.id + ":" + q.id, a: p.answers[q.id]}))).filter(({id, a}) => !have.has(id) && a && a.mine && a.mine.got < a.mine.full).map(({id, a: {mine: m}}) => ({...gradeMistake({id, got: m.got, full: m.full, cause: "", fix: m.fix, tip: m.tip, at: m.at}, false, m.at)})); return add.length ? [...add, ...l] : l; });

/* What to do today, chosen by code: mistakes that are due (two at most), then new questions from the soonest exam, weak and heavy topics first. */
const dayOf = t => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const daysTo = (at, now) => Math.round((Date.parse(at + "T00:00:00Z") - Date.parse(dayOf(now) + "T00:00:00Z")) / DAY);
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();
function pickToday({papers, wrong, mocks, exams, now, n = 3, skip = []}){
  const days = s => { const d = exams.filter(e => same(e.subject, s)).map(e => daysTo(e.at, now)); return !d.length ? null : d.some(x => x >= 0) ? Math.min(...d.filter(x => x >= 0)) : -1; };
  const Q = papers.flatMap(p => (p.paper.questions || []).map(q => ({id: p.paper.id + ":" + q.id, p, q, left: days(p.subject), t: p.subject.trim().toLowerCase() + "|" + (q.topic || "").trim().toLowerCase()}))).filter(x => x.left !== -1), by = new Map(Q.map(x => [x.id, x]));
  const out = wrong.filter(x => !x.done && x.due <= now && by.has(x.id) && !skip.includes(x.id)).sort((a, b) => (by.get(a.id).left ?? 999) - (by.get(b.id).left ?? 999) || a.due - b.due).slice(0, Math.max(0, Math.min(2, n))).map(x => ({id: x.id, kind: "again"}));
  const T = {}, add = (t, got, full) => { if (!full) return; const x = T[t] = T[t] || {got: 0, full: 0}; x.got += got; x.full += full; }, tried = new Set(wrong.map(x => x.id));
  for (const x of Q){ const m = (x.p.answers[x.q.id] || {}).mine; if (m){ tried.add(x.id); add(x.t, m.got, m.full); } for (const k of mocks) if (k.paper === x.p.paper.name) for (const r of k.rows) if (r.label === x.q.label){ tried.add(x.id); add(x.t, r.got, r.full); } }
  const marks = {}, total = {}; for (const x of Q){ const m = x.q.marks || 5; marks[x.t] = (marks[x.t] || 0) + m; total[x.p.subject] = (total[x.p.subject] || 0) + m; }
  const used = {}, fresh = Q.filter(x => !tried.has(x.id) && !skip.includes(x.id)), score = x => { const k = T[x.t], weak = k ? 1 - k.got / k.full : .6; return (weak + .05) * (marks[x.t] / total[x.p.subject] + .1) / ((x.left ?? 60) + 3) * Math.pow(.3, used[x.t] || 0); };
  while (out.length < n && fresh.length){ fresh.sort((a, b) => score(b) - score(a)); const x = fresh.shift(); used[x.t] = (used[x.t] || 0) + 1; out.push({id: x.id, kind: "new"}); }
  return out;
}

/* Backup: everything except keys, as one file. */
const b64 = b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(b); });
async function pack(){
  const out = {app: "ZincTutor", v: 1, at: new Date().toISOString(), db: {}};
  for (const n of DBS){ const blobs = []; for (const [k, b] of await all(n, "blobs")) blobs.push([k, await b64(b)]); out.db[n] = {kv: await all(n, "kv"), blobs}; }
  return new Blob([JSON.stringify(out)], {type: "application/json"});
}
async function unpack(text){
  const d = JSON.parse(text); if (d.app !== "ZincTutor" || !d.db) throw new Error("This is not a ZincTutor backup.");
  const ready = []; // read everything first, so a damaged file changes nothing
  for (const n of DBS) for (const s of ["kv", "blobs"]) for (const [k, v] of (d.db[n] || {})[s] || []) if (s === "blobs" && !/^data:[^,]*,/.test(v)) throw new Error("The backup file is damaged."); else ready.push([n, s, k, s === "blobs" ? await (await fetch(v)).blob() : v]);
  for (const n of DBS) for (const s of ["kv", "blobs"]){ const t = (await db(n)).transaction(s, "readwrite"), o = t.objectStore(s); o.clear(); for (const r of ready) if (r[0] === n && r[1] === s) o.put(r[3], r[2]); await new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); }); }
}
/* A file saved on another device is fetched the first time it is needed. */
const file = async (n, k) => await get(n, "blobs", k) || (window.ZS ? ZS.blob(n.slice(10), k) : null);
window.ZD = {oldMistakes, dayOf, daysTo, pickToday, CAUSES, gradeMistake, noteMistake, mistakes, file, get, put, all, lectures, papers, topicMap, cardsOf, schedule, pack, unpack, S, P, X, DAY};
})();
