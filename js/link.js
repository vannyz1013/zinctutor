/* Phone to computer. Both ends open an outgoing connection to ZincTutor's own Supabase project and pass encrypted messages there:
   no open port, nothing public, nothing stored. The key is made on the computer and reaches the phone through the user's own account.
   The phone drives everything: it sends a question in pieces, then asks for the result until it has it, so a locked screen loses nothing.
   The same file runs in the browser (phone end) and in server.mjs (computer end). */
(root => {
"use strict";
const URL_ = "wss://bccnjahtmrrhcaahglgc.supabase.co/realtime/v1/websocket?vsn=1.0.0&apikey=sb_publishable_AX7GS5vnQiAJxPyLrhDjWw_yG5BiNy3"; // the public (publishable) key only
const PIECE = 120000, MAX_PIECES = 400, FRESH = 600000, KEEP = 1200000; // the free plan takes messages up to 256 KB
const wait = ms => new Promise(r => setTimeout(r, ms));
const err = (code, message) => Object.assign(new Error(message), {code});
const b64 = u => { let s = ""; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); return btoa(s); };
const un64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
const newKey = () => b64(crypto.getRandomValues(new Uint8Array(32)));
const okKey = k => typeof k === "string" && /^[A-Za-z0-9+/]{43}=$/.test(k);
// Pictures are plain letters and go in big pieces. Text goes in small ones: a Chinese character takes three bytes.
const cut = s => { const a = []; for (let i = 0; i < s.length;){ let p = s.slice(i, i + PIECE); if (p.replace(/[A-Za-z0-9+/=]/g, "").length > 2000) p = p.slice(0, PIECE / 3); a.push(p); i += p.length; } return a; };

async function box(key){
  const raw = un64(key), aes = await crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
  const name = new Uint8Array(await crypto.subtle.digest("SHA-256", new Uint8Array([...new TextEncoder().encode("zinctutor-topic"), ...raw])));
  return {topic: "zt-" + [...name].map(x => x.toString(16).padStart(2, "0")).join(""),
    async seal(o){ const iv = crypto.getRandomValues(new Uint8Array(12)), c = new Uint8Array(await crypto.subtle.encrypt({name: "AES-GCM", iv}, aes, new TextEncoder().encode(JSON.stringify(o)))), u = new Uint8Array(12 + c.length); u.set(iv); u.set(c, 12); return b64(u); },
    async open(s){ const u = un64(s); return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({name: "AES-GCM", iv: u.subarray(0, 12)}, aes, u.subarray(12)))); }};
}

/* One end of the line. me = "phone" or "computer"; onMsg gets only messages that decrypt, are recent, and come from the other end. */
async function line(key, me, onMsg, {url = URL_, stay = false} = {}){
  const b = await box(key), topic = "realtime:" + b.topic; let ws = null, up = null, beat = 0, alive = true, closed = false, delay = 1000, ref = 1;
  const put = (w, t, event, payload) => w.send(JSON.stringify({topic: t, event, payload, ref: String(++ref), join_ref: "1"}));
  function open(){
    if (up) return up;
    return up = new Promise((res, rej) => {
      const w = ws = new WebSocket(url), late = setTimeout(() => lost(), 10000);
      const lost = () => { clearTimeout(late); if (ws !== w) return; clearInterval(beat); ws = up = null; try { w.close(); } catch (e) {} rej(err("offline", "No internet connection.")); if (stay && !closed){ setTimeout(() => { if (!closed) open().catch(() => {}); }, delay); delay = Math.min(delay * 2, 30000); } };
      w.onopen = () => put(w, topic, "phx_join", {config: {broadcast: {ack: false, self: false}, presence: {key: ""}, postgres_changes: [], private: false}});
      w.onclose = w.onerror = lost;
      w.onmessage = async e => {
        let m; try { m = JSON.parse(e.data); } catch (x) { return; }
        if (m.topic === "phoenix"){ alive = true; return; }
        if (m.topic !== topic) return;
        if (m.event === "phx_reply" && m.payload.status === "ok" && up && !w.joined){ w.joined = true; clearTimeout(late); delay = 1000; alive = true; clearInterval(beat); beat = setInterval(() => { if (!alive) return lost(); alive = false; try { put(w, "phoenix", "heartbeat", {}); } catch (x) { lost(); } }, 25000); if (beat.unref && !stay) beat.unref(); return res(w); }
        if (m.event === "phx_error" || m.event === "phx_close" || (m.event === "phx_reply" && m.payload.status === "error")) return lost();
        if (m.event !== "broadcast") return;
        try { const o = await b.open(m.payload.payload.d); if (o.from !== me && Math.abs(Date.now() - o.now) < FRESH) onMsg(o); } catch (x) {} // not ours
      };
    });
  }
  return {open, send: async o => { const w = await open(), d = await b.seal({...o, from: me, now: Date.now()}); put(w, topic, "broadcast", {type: "broadcast", event: "m", payload: {d}}); },
    drop(){ const w = ws; clearInterval(beat); ws = up = null; if (w) try { w.close(); } catch (e) {} },
    close(){ closed = true; this.drop(); }, get up(){ return !!(ws && ws.joined); }};
}

/* Computer end. handle(path, body, onText) does the work; every finished answer is kept 20 minutes in memory for a phone that was away. */
async function serve(key, handle, opt = {}){
  const jobs = new Map(), id = x => typeof x === "string" && /^[\w-]{16,40}$/.test(x);
  const say = o => l.send(o).catch(() => {});
  const give = async (i, j) => { for (let k = 0; k < j.out.length; k++) await say({t: "result", id: i, i: k, n: j.out.length, s: j.out[k]}); };
  async function work(i, j){
    j.busy = true; say({t: "busy", id: i}); let r, text = "", sent = 0, timer = 0;
    const flush = () => { timer = 0; const s = text.slice(sent); if (s) say({t: "delta", id: i, at: sent, s}); sent = text.length; };
    try { const q = JSON.parse(j.parts.join("")); j.parts = []; r = {ok: await handle(q.path, q.body, d => { text += d; if (!timer) timer = setTimeout(flush, sent ? 250 : 0); })}; }
    catch (e) { r = {code: e.code || "ai_error", message: String(e.message || e).slice(0, 400)}; }
    clearTimeout(timer); j.out = cut(JSON.stringify(r)); j.at = Date.now(); await give(i, j);
  }
  const l = await line(key, "computer", o => {
    for (const [k, j] of jobs) if (Date.now() - j.at > KEEP && (j.out || !j.busy)) jobs.delete(k);
    if (!id(o.id)) return; let j = jobs.get(o.id);
    if (o.t === "ask"){
      if (!Number.isInteger(o.n) || o.n < 1 || o.n > MAX_PIECES || !Number.isInteger(o.i) || o.i < 0 || o.i >= o.n || typeof o.s !== "string" || o.s.length > PIECE) return;
      if (!j){ if ([...jobs.values()].filter(x => !x.out).length >= 6) return; jobs.set(o.id, j = {parts: Array(o.n).fill(null), n: o.n, at: Date.now()}); }
      if (j.busy || o.n !== j.n) return;
      j.parts[o.i] = o.s; j.at = Date.now(); if (j.parts.every(x => x !== null)) work(o.id, j);
    }
    if (o.t === "poll") !j ? say({t: "missing", id: o.id, all: true}) : j.out ? give(o.id, j) : j.busy ? say({t: "busy", id: o.id}) : say({t: "missing", id: o.id, list: j.parts.flatMap((x, k) => x === null ? [k] : [])});
  }, {...opt, stay: true});
  l.open().catch(() => {}); return l;
}

/* Phone end: call("status"), call("ask", body, onText). */
async function phone(key, opt = {}){
  const on = new Map(), l = await line(key, "phone", o => { const f = on.get(o.id); if (f) f(o); }, opt), {pause = 2500, tries = 4} = opt;
  return {close: () => l.close(), async call(path, body, onText){
    const id = crypto.randomUUID(), parts = cut(JSON.stringify({path, body})), got = []; let text = 0, heard = false, busy = false, resend = null, reply = null, wake = () => {};
    on.set(id, o => {
      heard = true;
      if (o.t === "busy") busy = true;
      if (o.t === "delta"){ busy = true; if (onText && o.at === text){ text += o.s.length; onText(o.s); } }
      if (o.t === "missing"){ if (!busy) resend = o.all ? parts.map((x, i) => i) : o.list; else if (o.all) reply = {code: "offline", message: "ZincTutor on your computer was restarted. Try again."}; }
      if (o.t === "result"){ got[o.i] = o.s; if (Array.from({length: o.n}, (x, i) => got[i]).every(x => x !== undefined)) reply = JSON.parse(got.join("")); }
      if (reply || resend) wake();
    });
    const push = async list => { for (const i of list){ await l.send({t: "ask", id, i, n: parts.length, s: parts[i]}); if (list.length > 1) await wait(40); } };
    try {
      let quiet = 0; resend = parts.map((x, i) => i);
      while (!reply){
        try {
          if (resend){ const r = resend; resend = null; await push(r); } else await l.send({t: "poll", id});
          heard = false;
        } catch (e) { l.drop(); }
        if (!reply && !resend) await Promise.race([new Promise(r => { wake = r; }), wait(busy ? pause * 2 : pause)]);
        // Counted in unanswered tries, not in time: a phone stops all timers while its screen is locked.
        if (heard) quiet = 0; else if (!reply && ++quiet >= tries) throw err("offline", "Your computer didn't answer. Check that it is on, online, and running “Start ZincTutor”."); else if (quiet === 2) l.drop();
      }
      if (reply.code) throw err(reply.code, reply.message); return reply.ok;
    } finally { on.delete(id); }
  }};
}
const api = {newKey, okKey, serve, phone, box};
if (typeof module !== "undefined" && module.exports) module.exports = api; else root.ZL = api;
})(typeof window !== "undefined" ? window : globalThis);
