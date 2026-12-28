/* Optional Google sign-in and sync, the same idea as ZincPocket. Signed out, nothing here runs and nothing leaves the browser.
   Every record remembers the cloud version it last agreed with (its base), so changes on two devices are merged, not overwritten.
   Merging into a tool's data happens only before that tool starts: a tool that is already open keeps its data in memory. */
(() => {
"use strict";
const CFG = {url: "https://bccnjahtmrrhcaahglgc.supabase.co", key: "sb_publishable_AX7GS5vnQiAJxPyLrhDjWw_yG5BiNy3"}; // the public (publishable) key only
const NAMES = {slides: "zinctutor-slides", papers: "zinctutor-papers", practice: "zinctutor-practice"}, SHORT = Object.fromEntries(Object.entries(NAMES).map(([a, b]) => [b, a]));
const ls = {get: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, set: (k, v) => { try { v == null ? localStorage.removeItem(k) : localStorage.setItem(k, v); } catch (e) {} }};

/* ---- merging: plain functions, tested in tests/sync.test.cjs ---- */
const sorted = v => Array.isArray(v) ? v.map(x => x === undefined ? null : sorted(x)) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().filter(k => v[k] !== undefined).map(k => [k, sorted(v[k])])) : v;
const tidy = s => (s.toWellFormed ? s.toWellFormed() : s).replace(/\u0000/g, ""); // the database refuses these characters
const deep = v => typeof v === "string" ? tidy(v) : Array.isArray(v) ? v.map(deep) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [tidy(k), deep(x)])) : v;
const canon = v => v === undefined ? undefined : JSON.stringify(sorted(deep(v)));
const eq = (a, b) => canon(a) === canon(b);
const isObj = v => !!v && typeof v === "object" && !Array.isArray(v), list = v => Array.isArray(v) && v.every(isObj);
const idOf = x => x.id != null ? "i" + x.id : "c" + canon(x);
const byId = a => new Map((a || []).map(x => [idOf(x), x]));
/* One side deleted this item, the other changed it: keep it only if something new was put inside, and keep only that. */
function onlyNew(now, base){
  let found = false; const out = {};
  for (const [k, v] of Object.entries(now)){
    if (!list(v) || !v.length || v[0].id == null){ out[k] = v; continue; }
    const old = byId(list(base[k]) ? base[k] : []);
    out[k] = v.map(x => old.has(idOf(x)) ? onlyNew(x, old.get(idOf(x))) : x).filter(Boolean); if (out[k].length) found = true;
  }
  return found ? out : null;
}
function merge(b, l, r){
  if (eq(l, r) || eq(r, b)) return l;
  if (eq(l, b)) return r;
  if (list(l) && list(r)){
    const B = byId(list(b) ? b : []), L = byId(l), R = byId(r), out = [];
    for (const [id, x] of R){
      if (L.has(id)) out.push(merge(B.get(id), L.get(id), x));
      else if (!B.has(id)) out.push(x);
      else if (!eq(x, B.get(id))){ const k = onlyNew(x, B.get(id)); if (k) out.push(k); }
    }
    for (const [id, x] of L) if (!R.has(id)){ if (!B.has(id)) out.push(x); else if (!eq(x, B.get(id))){ const k = onlyNew(x, B.get(id)); if (k) out.push(k); } }
    return out;
  }
  if (isObj(l) && isObj(r)){
    const o = {}, base = isObj(b) ? b : {};
    for (const k of new Set([...Object.keys(r), ...Object.keys(l)])){ const v = merge(base[k], l[k], r[k]); if (v !== undefined) o[k] = v; }
    return o;
  }
  return l === undefined ? r : l;
}
const MERGES = /^(library|cards|similar|mocks|mistakes|exams|plan|chat_.*)$/; // notes and answers are one piece of writing: never mixed

/* What to do with one record. b = base, l = here, r = cloud (undefined = not there). */
function settle(key, b, l, r){
  if (eq(l, r)) return {value: l};
  if (eq(l, b)) return {value: r};
  if (eq(r, b)) return {value: l};
  if (l === undefined || r === undefined) return {value: l === undefined ? r : l}; // deleted on one side, changed on the other: keep the work
  if (MERGES.test(key)) return {value: merge(b, l, r)};
  return {value: l, kept: r};
}

/* ---- this browser ---- */
const conns = {};
const open = name => conns[name] || (conns[name] = new Promise((res, rej) => { const r = indexedDB.open(name, 1); r.onupgradeneeded = () => { for (const s of ["kv", "blobs"]) if (!r.result.objectStoreNames.contains(s)) r.result.createObjectStore(s); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
const META = "zinctutor-sync";
const req = q => new Promise((res, rej) => { q.onsuccess = () => res(q.result); q.onerror = () => rej(q.error); });
const done = t => new Promise((res, rej) => { t.oncomplete = res; t.onerror = t.onabort = () => rej(t.error); });
const all = async (n, s) => { const o = (await open(n)).transaction(s).objectStore(s), [k, v] = await Promise.all([req(o.getAllKeys()), req(o.getAll())]); return new Map(k.map((x, i) => [x, v[i]])); };
const keys = async (n, s) => req((await open(n)).transaction(s).objectStore(s).getAllKeys());
const getOne = async (n, s, k) => req((await open(n)).transaction(s).objectStore(s).get(k));
let mute = 0;
const write = async (n, s, pairs) => { const t = (await open(n)).transaction(s, "readwrite"), o = t.objectStore(s); mute++; try { for (const [k, v] of pairs) v === undefined ? o.delete(k) : o.put(v, k); } finally { mute--; } return done(t); };
const putMeta = pairs => write(META, "kv", pairs);

/* Any save by any page asks for a sync soon. Deleted files are written down at once, so closing the page doesn't lose it. */
const gone = () => { try { return JSON.parse(ls.get("zt.sync.gone")) || []; } catch (e) { return []; } };
if (window.IDBObjectStore) for (const m of ["put", "delete", "clear"]){
  const own = IDBObjectStore.prototype[m];
  IDBObjectStore.prototype[m] = function (...a){
    const db = SHORT[this.transaction.db.name];
    if (db && !mute && signedIn()){ if (m === "delete" && this.name === "blobs") ls.set("zt.sync.gone", JSON.stringify([...gone(), [db, a[0]]])); soon(); }
    return own.apply(this, a);
  };
}

/* ---- the account ---- */
const AUTH = "zinctutor-auth", back = () => location.origin + location.pathname.replace(/[^/]*$/, "settings.html");
const signedIn = () => !!CFG.url && !!ls.get(AUTH);
let sbP = null;
const client = () => sbP || (sbP = new Promise((res, rej) => {
  const s = document.createElement("script"); s.src = "vendor/supabase.js"; s.onerror = () => { sbP = null; rej(new Error("Couldn't load the sign-in part. Check your internet.")); };
  s.onload = () => res(window.supabase.createClient(CFG.url, CFG.key, {auth: {storageKey: AUTH, flowType: "pkce", detectSessionInUrl: true, persistSession: true, autoRefreshToken: true}})); document.head.append(s);
}));
const user = async () => { const {data} = await (await client()).auth.getSession(); return data.session ? data.session.user : null; };
const must = ({data, error}) => { if (error) throw Object.assign(new Error(error.message || "The cloud didn't answer."), {code: error.code || error.statusCode}); return data; };

let state = {kind: signedIn() ? "wait" : "out"}; const subs = new Set();
const tell = s => { state = {...s, at: s.kind === "ok" ? Date.now() : state.at}; for (const f of subs) f(state); };
const path = (uid, db, k) => `${uid}/${db}/${String(k).replace(/#/g, "@")}`;

/* What the computer shares with the phone: the key to this computer and, only if the user chose it, the free Gemini key. It lives in the account only, never among the synced study data or in a backup. */
const LINK = "_link";
async function linkRow(){ if (!await user()) throw new Error("Sign in with Google first."); return must(await (await client()).from("zinctutor_items").select("value,rev").eq("db", "practice").eq("key", LINK).maybeSingle()); }
async function share(change){ // null removes a part
  for (let i = 0; i < 3; i++){
    const row = await linkRow(), value = Object.fromEntries(Object.entries({...(row && row.value), ...change}).filter(([, v]) => v)), at = {db: "practice", key: LINK, base: row ? row.rev : 0};
    const [r] = must(await (await client()).rpc("zinctutor_save", {items: [Object.keys(value).length ? {...at, value} : {...at, deleted: true}]})); if (!r.conflict) return;
  }
  throw new Error("Couldn't save to your account. Try again.");
}

let mine = null, started = false, timer = 0, again = false;
const soon = (ms = 4000) => { if (!signedIn()) return; clearTimeout(timer); timer = setTimeout(() => run(), ms); };
const locked = (name, opt, fn) => navigator.locks ? navigator.locks.request(name, opt, fn) : fn({});
/* May this page change that tool's stored data now? Not while the tool is open anywhere. */
const whenClosed = (db, fn) => locked("zt-" + db, {ifAvailable: true}, l => l && !(started && db === mine) ? fn() : null);

function run(){ return locked("zt-sync", {ifAvailable: true}, l => l ? once() : (soon(3000), null)).catch(fail); }
function fail(e){ console.warn("sync", e); tell(e.code === "53100" ? {kind: "full"} : {kind: "err", text: navigator.onLine === false ? "Offline. It will sync when you're back online." : e.message}); }

async function once(){
  const u = await user(); if (!u) return tell({kind: "out"});
  const email = u.email, sb = await client(), owner = ls.get("zt.sync.owner");
  if (owner && owner !== u.id) return tell({kind: "other", email});
  tell({kind: "busy", email});
  const index = new Map();
  for (let from = 0; ; from += 1000){ const rows = must(await sb.from("zinctutor_items").select("db,key,rev").order("db").order("key").range(from, from + 999)); for (const r of rows) if (r.key !== LINK) index.set(r.db + "|" + r.key, r.rev); if (rows.length < 1000) break; }
  const meta = await all(META, "kv"), push = []; let newer = false, note = "";
  for (const db in NAMES){
    const local = await all(NAMES[db], "kv"), base = k => meta.get(`b|${db}|${k}`);
    if (!local.size) for (const k of [...meta.keys()]) if (k.startsWith(`b|${db}|`)) meta.delete(k); // an emptied browser is not a request to delete the cloud copy
    const names = new Set(local.keys()); for (const k of [...index.keys(), ...[...meta.keys()].filter(k => k.startsWith("b|")).map(k => k.slice(2))]) if (k.startsWith(db + "|")) names.add(k.slice(db.length + 1));
    names.delete(LINK);
    const moved = [...names].filter(k => index.has(db + "|" + k) && index.get(db + "|" + k) !== (base(k) || {}).rev), held = new Set(moved);
    if (moved.length){
      const cloud = new Map();
      for (let i = 0; i < moved.length; i += 40) for (const r of must(await sb.from("zinctutor_items").select("key,value,rev").eq("db", db).in("key", moved.slice(i, i + 40)))) cloud.set(r.key, r);
      const ok = await whenClosed(db, async () => {
        const t = (await open(NAMES[db])).transaction("kv", "readwrite"), o = t.objectStore("kv"), bases = [], kept = [], fin = done(t);
        await Promise.all([...cloud].map(async ([k, r]) => {
          const now = await req(o.get(k)), b = base(k), rv = r.value === null ? undefined : r.value, s = settle(k, b && b.v !== undefined ? JSON.parse(b.v) : undefined, now, rv);
          if (!eq(s.value, now)){ mute++; try { s.value === undefined ? o.delete(k) : o.put(s.value, k); } finally { mute--; } }
          if (s.kept !== undefined) kept.push([`k|${Date.now()}|${db}|${k}`, s.kept]);
          s.value === undefined ? local.delete(k) : local.set(k, s.value); bases.push([`b|${db}|${k}`, {rev: r.rev, v: canon(rv)}]); held.delete(k);
        }));
        await fin; await putMeta([...kept, ...bases]); for (const [k, v] of bases) meta.set(k, v); // the losing copy is stored before the base moves on
        return true;
      });
      if (!ok) newer = true;
    }
    for (const k of names){
      if (held.has(k)) continue;
      const b = base(k), v = canon(local.get(k)), known = b && index.has(db + "|" + k);
      if (v === (known ? b.v : undefined)) continue;
      if (v && new Blob([v]).size > 1900000){ note = "One very large item stays in this browser only."; continue; }
      push.push({db, key: k, base: known ? b.rev : 0, v});
    }
  }
  while (push.length){
    const part = []; let size = 0; while (push.length && part.length < 100 && (!part.length || size + (push[0].v || "").length < 900000)){ const p = push.shift(); size += (p.v || "").length; part.push(p); }
    const res = must(await sb.rpc("zinctutor_save", {items: part.map(p => p.v === undefined ? {db: p.db, key: p.key, base: p.base, deleted: true} : {db: p.db, key: p.key, base: p.base, value: JSON.parse(p.v)})}));
    await putMeta(res.map((r, i) => r.conflict ? null : [`b|${part[i].db}|${part[i].key}`, {rev: r.rev, v: part[i].v}]).filter(Boolean));
    if (res.some(r => r.conflict)) again = true;
  }
  ls.set("zt.sync.owner", u.id);
  note = await files(sb, u.id, meta) || note;
  tell({kind: newer ? "newer" : "ok", email, note});
  if (again){ again = false; soon(1500); }
}

/* PDFs and photos: each has its own id and never changes, so a file is sent once and fetched when it is first opened. */
async function files(sb, uid, meta){
  const box = sb.storage.from("zinctutor"), del = gone(); let note = "";
  if (del.length){ must(await box.remove(del.map(([db, k]) => path(uid, db, k)))); await putMeta(del.map(([db, k]) => [`f|${db}|${k}`, undefined])); ls.set("zt.sync.gone", JSON.stringify(gone().slice(del.length))); }
  for (const db in NAMES) for (const k of await keys(NAMES[db], "blobs")){
    const id = `f|${db}|${k}`, was = meta.get(id); if (was === 1) continue;
    const b = await getOne(NAMES[db], "blobs", k); if (!b) continue;
    if (b.size > 26214400 || !/^(application\/pdf|image\/(png|jpeg|webp|gif))$/.test(b.type)){ note = "A file over 25 MB, or of a type the cloud doesn't take, stays in this browser only."; continue; }
    const {error} = await box.upload(path(uid, db, k), b, {contentType: b.type});
    if (!error || /exists|duplicate/i.test(error.message) || String(error.statusCode) === "409") await putMeta([[id, 1]]);
    else if (/row-level/i.test(error.message)){ note = "Cloud file space is full. New files stay in this browser only."; break; }
    else throw new Error(error.message);
  }
  return note;
}
async function blob(db, k){
  if (!signedIn()) return null;
  try { const u = await user(); if (!u || ls.get("zt.sync.owner") !== u.id) return null; const b = must(await (await client()).storage.from("zinctutor").download(path(u.id, db, k))); if (b){ await write(NAMES[db], "blobs", [[k, b]]); await putMeta([[`f|${db}|${k}`, 1]]); } return b || null; }
  catch (e) { console.warn("file", e); return null; }
}

/* A page calls this before it reads its data. It waits a little for newer work from other devices, never long. */
async function start(db, ms = 5000){
  mine = db;
  if (signedIn() && navigator.onLine === false) tell({kind: "err", text: "Offline. It will sync when you're back online."});
  else if (signedIn()) await Promise.race([run(), new Promise(r => setTimeout(r, ms))]);
  started = true;
  if (db && navigator.locks) await new Promise(res => navigator.locks.request("zt-" + db, {mode: "shared"}, () => { res(); return new Promise(() => {}); }).catch(res));
}
document.addEventListener("visibilitychange", () => soon(document.hidden ? 0 : 500)); addEventListener("online", () => soon(500));
setInterval(() => { if (!document.hidden) soon(0); }, 180000);

window.ZS = {shared: async () => { const r = await linkRow(); return (r && r.value) || {}; }, share, on: !!CFG.url, start, blob, run, merge, settle, canon, signedIn, get state(){ return state; }, watch: f => { subs.add(f); f(state); },
  async signIn(){ const {error} = await (await client()).auth.signInWithOAuth({provider: "google", options: {redirectTo: back(), queryParams: {prompt: "select_account"}}}); if (error) throw error; },
  async finish(){ const q = new URLSearchParams(location.search); if (!CFG.url || !(q.has("code") || q.has("error"))) return; if (q.has("error")){ history.replaceState(null, "", location.pathname); throw new Error(q.get("error") === "access_denied" ? "Sign-in was cancelled." : "Google sign-in didn't finish: " + (q.get("error_description") || q.get("error"))); } await user(); if (new URLSearchParams(location.search).has("code")) history.replaceState(null, "", location.pathname); return run(); },
  async signOut(){ await (await client()).auth.signOut({scope: "local"}); ls.set(AUTH, null); ls.set("zt.link", null); try { const a = JSON.parse(ls.get("zt.ai")); if (a.geminiShared) ls.set("zt.ai", JSON.stringify({...a, geminiKey: "", geminiShared: false})); } catch (e) {} tell({kind: "out"}); },
  /* Another account's work is in this browser: empty it, then take this account's copy. */
  async replaceHere(){ for (const db in NAMES) if (!await locked("zt-" + db, {ifAvailable: true}, l => !!l)) throw new Error("Close the other ZincTutor tabs first."); mute++; try { for (const n of [...Object.values(NAMES), META]) for (const s of ["kv", "blobs"]){ const t = (await open(n)).transaction(s, "readwrite"); t.objectStore(s).clear(); await done(t); } } finally { mute--; } ls.set("zt.sync.gone", null); ls.set("zt.sync.owner", null); return run(); },
  async kept(){ return [...await all(META, "kv")].filter(([k]) => k.startsWith("k|")).map(([k, value]) => { const [, at, db, ...key] = k.split("|"); return {id: k, at: +at, db, key: key.join("|"), value}; }).sort((a, b) => b.at - a.at); },
  async useKept(x){ if (!await whenClosed(x.db, async () => { const now = await getOne(NAMES[x.db], "kv", x.key); await putMeta([[x.id, undefined], ...(now === undefined ? [] : [[`k|${Date.now()}|${x.db}|${x.key}`, now]])]); await write(NAMES[x.db], "kv", [[x.key, x.value]]); return true; })) throw new Error("Close that tool's tab first."); soon(0); }
};
})();
