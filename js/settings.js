(() => {
"use strict";
const {esc} = ZT, main = document.getElementById("main"), $ = s => document.querySelector(s);
const toast = m => { const t = $("#toast"); t.textContent = m; t.className = "on"; setTimeout(() => t.className = "", 4000); };
let shared = null, st = null, off = "", models = null;
const STATE = {ok: ["Ready", "ok"], limit: ["At its limit", "warn"], signin: ["Not signed in", "warn"], missing: ["Not installed", ""], nomodel: ["No model yet", "warn"]};
function draw(){
  const c = ZAI.cfg(), u = ZAI.usage();
  const row = k => { const x = ZAI.LIST[k], s = k === "geminikey" ? {state: c.geminiKey ? "ok" : "key"} : st ? st[k] : null;
    const [t, cls] = s ? STATE[s.state] || ["Needs a key", ""] : [off ? "Not connected" : "Checking…", ""];
    return `<label class="prov"><input type="radio" name="ai" value="${k}"${c.provider === k ? " checked" : ""}><span><b>${x.name}</b><small>${x.how}</small>${s && s.usage ? `<small>${esc(s.usage)}</small>` : ""}</span><span class="pill ${cls}">${t}</span></label>`; };
  const opts = (list, v) => list.map(x => `<option value="${esc(x[0])}"${x[0] === v ? " selected" : ""}>${esc(x[1])}</option>`).join("");
  main.innerHTML = `<header class="ph"><h1>Settings</h1></header>
  ${ZS.on ? `<section class="card" id="acc"></section>` : ""}
  <section class="card"><h2>Which AI answers</h2>${ZAI.PHONE ? `<p>${off ? esc(off) : st ? "Connected to your computer. Claude and Codex there answer your questions here." : "Looking for your computer…"}</p>${off ? `<div class="inline"><button class="btn" id="again">Try again</button></div>` : ""}` : ZAI.ONLINE && off ? `<p>To use Claude, Codex or your Google plan here, open “Start ZincTutor” on this computer, then connect.</p><div class="inline"><button class="btn" id="conn">Connect this computer</button></div>` : off ? `<p class="msg warn">${esc(off)}</p>` : ""}<div class="provs">${Object.keys(ZAI.LIST).map(row).join("")}</div>
    <div class="fields"><label>Claude model<select id="cm">${opts([["haiku","Haiku (light on your limit)"],["sonnet","Sonnet (recommended)"],["opus","Opus (heavy on your limit)"]], c.claudeModel)}</select></label>
    ${st && st.ollama.models.length ? `<label>Ollama model<select id="om">${opts(st.ollama.models.map(m => [m, m]), c.ollamaModel)}</select></label>` : ""}</div>
    <p class="muted">Every choice here is RM0: your existing plans, Google's free key, or your own computer. There is no pay-per-use option. When a plan reaches its limit, ZincTutor stops and tells you.</p></section>
  ${!ZAI.PHONE && st ? `<section class="card"><h2>Use Claude and Codex on your phone</h2>${st.phone ? `<p>On. On your phone, open ZincTutor and sign in with the same Google account, once. This computer must be on, online and running “Start ZincTutor”.</p><div class="inline"><button class="btn" id="phoff">Stop phone access</button></div>` : !ZAI.ONLINE ? `<p>Turn this on from the website: open vannyz1013.github.io/zinctutor on this computer, then Settings.</p>` : ZS.signedIn() ? `<p>Your phone can ask the Claude and Codex on this computer. Set it up once here, with nothing to type on the phone.</p><div class="inline"><button class="btn pri" id="phon">Let my phone use this computer</button></div>` : `<p>Sign in with Google above first, with the account you use on your phone.</p>`}<p class="muted">Questions travel encrypted through your own ZincTutor account and aren't stored there. They use your normal plan limits.</p></section>` : ""}
  <section class="card"><h2>Gemini free key</h2><p>Get a key at <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> from a project without billing, then paste it here. It stays in this browser and is sent only to Google${ZAI.PHONE ? "" : ", unless you share it with your phone below"}.${ZAI.PHONE && c.geminiShared ? " <b>This phone uses the key from your computer.</b>" : ""}</p>
    <form id="kf" class="inline"><input id="key" type="password" autocomplete="off" placeholder="${c.geminiKey ? "Key saved. Paste a new one to replace it" : "Paste your key"}" aria-label="Gemini key"><button class="btn pri">Save and check</button>${c.geminiKey ? `<button type="button" class="btn" id="kdel">Remove key</button>` : ""}</form>
    ${!ZAI.PHONE && c.geminiKey && shared ? `<p>${shared.gemini ? "Your phone can use this key too, even when this computer is off." : "Use this key on your phone too, even when this computer is off. It is then kept in your private ZincTutor account."}</p><div class="inline"><button class="btn" id="${shared.gemini ? "gmoff" : "gmon"}">${shared.gemini ? "Stop using it on my phone" : "Use this key on my phone too"}</button></div>` : ""}
    ${models ? `<div class="fields"><label>Gemini model<select id="gm">${opts(models.map(m => [m, m]), c.geminiModel)}</select></label></div>` : ""}
    <p class="msg warn">On the free tier, Google may use what you send to improve its products. Don't send private files with this option.</p></section>
  <section class="card"><h2>Used today</h2>${Object.keys(ZAI.LIST).some(k => u[k]) ? `<ul class="rows">${Object.keys(ZAI.LIST).filter(k => u[k]).map(k => `<li><b>${ZAI.LIST[k].name}</b><span>${u[k].n} request${u[k].n === 1 ? "" : "s"}</span><span>${u[k].tokens.toLocaleString("en")} tokens</span></li>`).join("")}</ul>` : `<p class="muted">Nothing yet today.</p>`}</section>
  <section class="card"><h2>Backup</h2><p>Download everything saved in this browser as one file. Do this before clearing browser data if you are not signed in. Restore it on another phone or computer to continue there.</p><div class="inline"><button class="btn" id="bk">Download backup</button><button class="btn" id="rs">Restore a backup</button><input type="file" id="rf" accept=".json" hidden></div><div id="rc"></div></section>`;
  if (typeof account === "function") account();
}
async function check(){ if (ZAI.ONLINE && !ZAI.PHONE && await ZAI.mayAsk() !== "granted"){ off = "not connected"; return draw(); } try { st = await ZAI.status(); off = ""; } catch (e) { off = e.message; } draw(); }
async function listModels(key){ const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models?pageSize=200", {headers: {"x-goog-api-key": key}}); if (!r.ok) throw new Error(r.status === 400 || r.status === 403 ? "Google didn't accept this key." : "Google answered with error " + r.status + "."); const d = await r.json(); return ["gemini-flash-latest", ...(d.models || []).filter(m => (m.supportedGenerationMethods || []).includes("generateContent") && /flash/.test(m.name) && !/image|tts|audio|live/.test(m.name)).map(m => m.name.replace("models/", "")).filter(m => m !== "gemini-flash-latest")]; }
let pending = null;
main.addEventListener("change", async e => {
  if (e.target.name === "ai") ZAI.save({provider: e.target.value});
  if (e.target.id === "cm") ZAI.save({claudeModel: e.target.value});
  if (e.target.id === "om") ZAI.save({ollamaModel: e.target.value});
  if (e.target.id === "gm") ZAI.save({geminiModel: e.target.value});
  if (e.target.id === "rf" && e.target.files[0]){ pending = await e.target.files[0].text(); e.target.value = ""; $("#rc").innerHTML = `<p class="msg warn">Restoring replaces everything now saved in ZincTutor with the backup.</p><div class="inline"><button class="btn danger" id="rgo">Replace with backup</button><button class="btn" id="rno">Cancel</button></div>`; }
});
main.addEventListener("submit", async e => { e.preventDefault(); const k = $("#key").value.trim(); if (!k) return; try { models = await listModels(k); ZAI.save({geminiKey: k, geminiShared: false}); if (shared && shared.gemini){ await ZS.share({gemini: k}); shared.gemini = k; } draw(); toast("Key works and is saved."); } catch (x) { toast(x.message); } });
main.addEventListener("click", async e => {
  const id = e.target.id;
  if (id === "conn"){ try { st = await ZAI.connect(); off = ""; toast("Connected. Choose Claude or Codex above."); } catch (x) { toast(x.message); } draw(); }
  if (id === "again"){ off = ""; st = null; draw(); check(); }
  if (id === "phon" || id === "phoff"){ e.target.disabled = true; try { await ZAI.phoneUse(id === "phon"); toast(id === "phon" ? "Done. Now sign in on your phone." : "Phone access is off."); } catch (x) { toast(x.message); } await check(); }
  if (id === "kdel"){ ZAI.save({geminiKey: "", geminiShared: false}); models = null; draw(); if (shared && shared.gemini) try { await ZS.share({gemini: null}); shared.gemini = null; } catch (x) { toast("Removed here, but not from your phone: " + x.message); } }
  if (id === "gmon" || id === "gmoff"){ e.target.disabled = true; const g = id === "gmon" ? ZAI.cfg().geminiKey : null; try { await ZS.share({gemini: g}); shared.gemini = g; toast(g ? "Done. On your phone, choose Gemini (free key)." : "Your phone will stop using it."); } catch (x) { toast(x.message); } draw(); }
  if (id === "bk"){ e.target.disabled = true; try { await (await claude.use("downloads")).save({filename: `ZincTutor backup ${new Date().toLocaleDateString("en-CA")}.json`, data: await ZD.pack()}); } catch (x) { toast("Couldn't make the backup: " + x.message); } e.target.disabled = false; }
  if (id === "rs") $("#rf").click();
  if (id === "rno"){ pending = null; $("#rc").innerHTML = ""; }
  if (id === "rgo"){ try { await ZD.unpack(pending); toast("Backup restored."); $("#rc").innerHTML = ""; } catch (x) { toast("Nothing was changed: " + x.message); } }
});
const ago = t => t ? new Date(t).toLocaleTimeString("en-GB", {hour: "2-digit", minute: "2-digit"}) : "";
const label = x => ({library: "Library", cards: "Card progress", similar: "Similar questions", mocks: "Mock results"})[x.key] || (x.key.startsWith("notes_") ? "Study notes" : x.key.startsWith("a:") ? "An answer" : "Chat");
let kept = [];
async function account(){
  const el = $("#acc"); if (!el) return; const s = ZS.state, who = s.email ? `Signed in as <b>${esc(s.email)}</b>.` : "";
  if (s.kind === "ok" || s.kind === "newer") kept = await ZS.kept().catch(() => []);
  const out = `<button class="btn" id="zout">Sign out</button>`;
  const body = s.kind === "out" ? `<p>Sign in to use the same slides, notes, papers and answers on your phone and computer. Without it, everything stays in this browser.</p><div class="inline"><button class="btn pri" id="zin">Sign in with Google</button></div><p class="muted">Your files, notes and answers are then also stored in ZincTutor's private cloud, where only your account can open them. Your Gemini key goes there only if you choose to use it on your phone.</p>`
    : s.kind === "other" ? `<p>${who}</p><p class="msg warn">This browser holds another account's work. To use this account here, the work in this browser must be cleared first. Anything the other account hasn't synced is lost, so download a backup below if you are not sure.</p><div class="inline"><button class="btn danger" id="zrep">Clear this browser and load my account</button>${out}</div>`
    : `<p>${who} ${{busy: "Syncing…", wait: "Connecting…", ok: `Synced at ${ago(s.at)}.`, newer: "Your other device has newer work. Close or reload the open tools to load it.", full: "The cloud space is full. New work is safe in this browser but isn't synced.", err: "Not synced yet: " + esc(s.text || "")}[s.kind]}</p>${s.note ? `<p class="msg warn">${esc(s.note)}</p>` : ""}<div class="inline"><button class="btn" id="znow"${s.kind === "busy" ? " disabled" : ""}>Sync now</button>${out}</div>`;
  el.innerHTML = `<h2>Account and sync</h2>${body}${kept.length && s.kind !== "out" ? `<details class="mk"><summary>Older copies (${kept.length})</summary><p class="muted">Two devices changed the same notes or answer. The other version is kept here.</p><ul class="rows">${kept.slice(0, 20).map((x, i) => `<li><b>${label(x)}</b><span>${new Date(x.at).toLocaleString("en-GB", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"})}</span><button class="btn" data-kept="${i}">Use this one</button></li>`).join("")}</ul></details>` : ""}`;
}
main.addEventListener("click", async e => {
  const id = e.target.id, k = e.target.dataset.kept;
  try {
    if (id === "zin"){ e.target.disabled = true; await ZS.signIn(); }
    if (id === "zout") await ZS.signOut();
    if (id === "znow") await ZS.run();
    if (id === "zrep"){ e.target.disabled = true; await ZS.replaceHere(); }
    if (k){ await ZS.useKept(kept[+k]); toast("Done. The version it replaced is kept too."); account(); }
  } catch (x) { toast(x.message); account(); }
});
draw(); if (!ZAI.PHONE) check(); ZS.watch(account);
ZS.finish().catch(x => toast(x.message)).then(() => { if (ZAI.PHONE && !st) check(); if (ZS.signedIn()) (ZAI.PHONE ? ZAI.pullKey() : ZS.shared().then(x => { shared = x; })).then(() => draw()).catch(() => {}); return ZS.start(null); });
})();
