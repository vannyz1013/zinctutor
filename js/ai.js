/* One door to every AI. The pages ask window.claude.use("sample"); this file sends it to the AI chosen in Settings.
   RM0: plan sign-in on this computer, Gemini's free key, or Ollama. There is no paid option here. */
(() => {
"use strict";
/* Opened inside Claude (its app or website): Claude itself answers, with the account that is signed in there. */
if (window.claude && typeof window.claude.use === "function"){
  const host = window.claude; document.documentElement.classList.add("in-claude");
  const clean = ({fast, json, ...o} = {}) => o;
  window.ZC = {use: async n => {
    if (n === "tts") return null; // the voice there costs usage
    const x = await host.use(n); if (n !== "sample" || !x) return x;
    const s = (input, o) => x(input, clean(o)); s.limits = () => x.limits();
    s.json = async (input, o = {}) => { const r = await s(input, o); try { return ZT.parseJSON(r.text); } catch (e) { const again = await s(input + "\n\nYour last reply was not valid JSON. Reply with the JSON only.", {...o, cache: false}); return ZT.parseJSON(again.text); } };
    return s;
  }};
  window.ZAI = {prepare(){}};
  return;
}
const get = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
const set = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} };
// The website reaches Claude and Codex through the ZincTutor program on the same computer. Phones use the Gemini key.
const PC = "http://localhost:5290/";
const ONLINE = !["localhost", "127.0.0.1"].includes(location.hostname);
// A phone reaches the same program through the user's own account (js/link.js). It is set up once, on the computer.
const PHONE = ONLINE && (/iPhone|iPad|iPod|Android/i.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
const HERE = PHONE ? "your computer" : "this computer";
let line = null, lineKey = "";
async function findLink(){ // the newest key from the account, kept in this phone for next time
  if (!window.ZS || !ZS.signedIn()) throw err("offline", "Sign in with Google in Settings first. Your phone then finds your computer by itself.");
  let k; try { k = (await ZS.shared()).key || null; } catch (e) { throw err("offline", "Couldn't reach your account. Check your internet connection."); }
  set("zt.link", k); if (!k) throw err("offline", "Phone use isn't turned on yet. On your computer, open ZincTutor's Settings and press “Let my phone use this computer”."); return k;
}
async function far(path, body, onText){
  const saved = get("zt.link", null), go = async k => { if (!line || lineKey !== k){ if (line) (await line).close(); lineKey = k; line = ZL.phone(k); } return (await line).call(path, body, onText); };
  if (!saved || !window.ZS || !ZS.signedIn()) return go(await findLink());
  try { return await go(saved); } catch (e) { if (e.code !== "offline") throw e; const k = await findLink(); if (k === saved) throw e; return go(k); } // the computer was set up again
}
const LIST = {
  claude: {name:"Claude", how:"Your Claude plan, through Claude Code on " + HERE},
  codex: {name:"Codex", how:"Your ChatGPT plan, through Codex on " + HERE},
  gemini: {name:"Gemini", how:"Your Google plan, through Antigravity on " + HERE},
  geminikey: {name:"Gemini (free key)", how:"A free key from Google AI Studio. Also works without the ZincTutor server"},
  ollama: {name:"Ollama", how:"Free, runs on " + HERE + ". Slow, and weaker answers"}
};
LIST.geminikey.how = "Your own free key from Google AI Studio. Works on phones, without a computer";
const err = (code, message) => Object.assign(new Error(message), {code});
const cfg = () => ({provider: ONLINE ? "geminikey" : "claude", claudeModel:"sonnet", geminiModel:"gemini-flash-latest", ollamaModel:"", ...get("zt.ai", {})});
// Chrome asks once before a website may talk to a program on this computer. Ask only after a click.
async function mayAsk(){ if (!ONLINE) return "granted"; for (const name of ["loopback-network", "local-network-access"]) try { return (await navigator.permissions.query({name})).state; } catch (e) {} return "granted"; }
async function api(path, body, onText){
  if (PHONE) return far(path === "connect" ? "status" : path, body, onText);
  if (ONLINE && path !== "connect" && await mayAsk() !== "granted") throw err("offline", "This website isn't connected to your computer yet. Open Settings and press “Connect this computer”.");
  if (path === "connect") path = "status";
  let r; try { r = await fetch((ONLINE ? PC : "") + "api/" + path, {...(ONLINE ? {targetAddressSpace:"loopback"} : {}), method: body ? "POST" : "GET", headers: {"X-ZincTutor":"1", ...(body ? {"Content-Type":"application/json"} : {})}, body: body && JSON.stringify(body)}); }
  catch (e) { throw err("offline", "The ZincTutor program isn't running on this computer. Open it with “Start ZincTutor”, or use the Gemini free key."); }
  if (body && body.stream && r.ok){
    const rd = r.body.getReader(), td = new TextDecoder(); let buf = "", last = null;
    for (;;){ const {done, value} = await rd.read(); buf += done ? "\n" : td.decode(value, {stream:true}); const L = buf.split("\n"); buf = L.pop(); for (const l of L) if (l.trim()){ const o = JSON.parse(l); if (o.delta !== undefined) onText(o.delta); else last = o; } if (done) break; }
    if (!last) throw err("ai_error", "The answer was cut off. Try again."); if (last.code) throw err(last.code, last.message); return last;
  }
  let d; try { d = await r.json(); } catch (e) { throw err("offline", "The ZincTutor server isn't running."); }
  if (!r.ok) throw err(d.code || "ai_error", d.message || "The AI couldn't answer."); return d;
}
const toURL = b => new Promise((res, rej) => { const f = new FileReader(); f.onload = () => res(f.result); f.onerror = rej; f.readAsDataURL(b); });
async function geminiKey(prompt, images, json, c, fast, onText){
  if (!c.geminiKey) throw err("not_ready", "Add your free Gemini key in Settings first.");
  const parts = [...images.map(u => { const m = /^data:([^;]+);base64,(.*)$/.exec(u); return {inline_data:{mime_type:m[1], data:m[2]}}; }), {text:prompt}];
  let think = fast; // less thinking for chat, so the first word comes sooner
  const send = () => fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(c.geminiModel)}:${onText ? "streamGenerateContent?alt=sse" : "generateContent"}`, {method:"POST", headers:{"Content-Type":"application/json","x-goog-api-key":c.geminiKey},
    body: JSON.stringify({contents:[{role:"user", parts}], generationConfig: {...(json ? {responseMimeType:"application/json"} : {}), ...(think ? {thinkingConfig:{thinkingLevel:"LOW"}} : {})}})});
  // The free tier allows only a few requests a minute: wait as long as Google asks, at most twice.
  let r, d;
  for (let i = 0; ; i++){
    try { r = await send(); } catch (e) { throw err("offline", "Couldn't reach Google. Check your internet connection."); }
    if (r.ok && onText){
      const rd = r.body.getReader(), td = new TextDecoder(); let buf = "", text = "", used = 0, end = "";
      for (;;){ const {done, value} = await rd.read(); buf += done ? "\n" : td.decode(value, {stream:true}); const L = buf.split(/\r?\n/); buf = L.pop(); for (const l of L) if (l.startsWith("data:")){ const o = JSON.parse(l.slice(5)), x = (o.candidates || [])[0] || {}, s = ((x.content && x.content.parts) || []).filter(p => !p.thought).map(p => p.text || "").join(""); if (s){ text += s; onText(s); } end = x.finishReason || end; used = (o.usageMetadata && o.usageMetadata.totalTokenCount) || used; } if (done) break; }
      if (!text) throw err("ai_error", "Gemini gave no answer."); if (end === "MAX_TOKENS") throw err("too_large", "The answer was cut off."); return {text, tokens: used};
    }
    d = await r.json().catch(() => ({}));
    if (r.status === 400 && think && /think/i.test((d.error && d.error.message) || "")){ think = false; i--; continue; } // some models have no thinking setting
    if (i === 2 || (r.status !== 429 && r.status !== 503)) break;
    const ask = ((d.error && d.error.details) || []).map(x => parseFloat(x.retryDelay)).find(x => x > 0), s = ask || 8 * (i + 1);
    if (s > 65) break;
    await new Promise(res => setTimeout(res, s * 1000 + 500));
  }
  if (r.status === 429) throw err("rate_limited", "Gemini's free limit is used up for now. Wait, or switch AI in Settings. Nothing is charged.");
  if (!r.ok) throw err("ai_error", (d.error && d.error.message || "Gemini error " + r.status).slice(0, 240));
  const cand = (d.candidates || [])[0], text = ((cand && cand.content && cand.content.parts) || []).filter(p => !p.thought).map(p => p.text || "").join("");
  if (!text) throw err("ai_error", "Gemini gave no answer."); if (cand.finishReason === "MAX_TOKENS") throw err("too_large", "The answer was cut off.");
  return {text, tokens: d.usageMetadata ? d.usageMetadata.totalTokenCount || 0 : 0};
}
function count(p, tokens){ const day = new Date().toLocaleDateString("en-CA"), u = get("zt.usage", {}); const t = u.day === day ? u : {day}; const x = t[p] || {n:0, tokens:0}; t[p] = {n: x.n + 1, tokens: x.tokens + (tokens || 0)}; set("zt.usage", t); }
async function sample(input, opts = {}){
  const c = cfg(), images = await Promise.all((opts.images || []).map(toURL));
  let sofar = ""; const piece = opts.onText && (d => { sofar += d; opts.onText({text: sofar, delta: d}); });
  const r = c.provider === "geminikey" ? await geminiKey(input, images, opts.json, c, opts.fast, piece)
    : await api("ask", {provider:c.provider, prompt:input, images, model: c.provider === "claude" ? c.claudeModel : c.ollamaModel, fast: !!opts.fast, stream: !!piece}, piece);
  count(c.provider, r.tokens); return {text:r.text, truncated:false};
}
sample.json = async (input, opts = {}) => {
  const r = await sample(input, {...opts, json:true});
  try { return ZT.parseJSON(r.text); }
  catch (e) { const again = await sample(input + "\n\nYour last reply was not valid JSON. Reply with the JSON only.", {...opts, json:true}); return ZT.parseJSON(again.text); }
};
sample.limits = async () => ({maxPromptBytes:400000, images:{maxCount:12, maxInputBytes:4000000}});
/* On the phone: take the free Gemini key the user chose to share from the computer. A key typed on the phone itself is left alone. */
async function pullKey(){
  if (!PHONE || !window.ZS || !ZS.signedIn()) return false;
  try { const g = (await ZS.shared()).gemini || "", c = cfg(); if (g && (!c.geminiKey || c.geminiShared)) set("zt.ai", {...c, geminiKey: g, geminiShared: true}); else if (!g && c.geminiShared) set("zt.ai", {...c, geminiKey: "", geminiShared: false}); } catch (e) {}
  return !!cfg().geminiKey;
}
async function ready(){
  const c = cfg(); if (c.provider === "geminikey") return !!c.geminiKey || await pullKey();
  if (PHONE) return !!get("zt.link", null) || findLink().then(() => true, () => false); // don't hold the page up: if the computer is off, the question says so
  try { const s = await api("status"); return s[c.provider].state === "ok" || s[c.provider].state === "limit"; } catch (e) { return false; }
}
const downloads = {async save({filename, data}){ const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], {type:"text/plain;charset=utf-8"})), a = document.createElement("a"); a.href = u; a.download = filename; a.click(); setTimeout(() => URL.revokeObjectURL(u), 5000); }};
// The voice is the browser's own: free, no AI tokens.
const tts = "speechSynthesis" in window ? {speak: t => new Promise(res => { const u = new SpeechSynthesisUtterance(t); u.lang = "en-GB"; u.onend = u.onerror = () => res(); speechSynthesis.cancel(); speechSynthesis.speak(u); }), stop: () => speechSynthesis.cancel()} : null;
window.ZC = window.claude = {use: async n => n === "sample" ? (await ready() ? sample : null) : n === "downloads" ? downloads : n === "tts" ? tts : null};
// Start the AI while the student is still typing (no tokens used).
const prepare = () => { const c = cfg(); if (c.provider === "claude") api("prepare", {provider:"claude", model:c.claudeModel}).catch(() => {}); };
/* On the computer: make a key, give it to the program here and to the user's account. null turns it off in both places. */
async function phoneUse(on){
  if (!on){ let bad = null; try { await api("phone", {key: null}); } catch (e) { bad = e; } await ZS.share({key: null}); if (bad) throw bad; return; }
  const key = ZL.newKey(); await ZS.share({key}); await api("phone", {key});
}
// Only these two send their text while they write; Codex, Antigravity and Ollama send it when finished.
const live = () => ["claude", "geminikey"].includes(cfg().provider);
window.ZAI = {live, pullKey, PHONE, phoneUse, ONLINE, mayAsk, prepare, connect: () => api("connect"), LIST, cfg, save: x => set("zt.ai", {...cfg(), ...x}), status: () => api("status"), sample, usage: () => { const u = get("zt.usage", {}); return u.day === new Date().toLocaleDateString("en-CA") ? u : {}; }};
})();
