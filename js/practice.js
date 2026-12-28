(async () => {
"use strict";
const {esc} = ZT, main = document.getElementById("main"), $ = s => document.querySelector(s);
const toast = m => { const t = $("#toast"); t.textContent = m; t.className = "on"; setTimeout(() => t.className = "", 5000); };
await ZS.start("practice");
const [L, P] = await Promise.all([ZD.lectures(), ZD.papers()]);
let st = await ZD.get(ZD.X, "kv", "cards") || {}, sims = await ZD.get(ZD.X, "kv", "similar") || [], marks = await ZD.get(ZD.X, "kv", "mocks") || [];
const all = L.flatMap(ZD.cardsOf), params = new URLSearchParams(location.search);
let tab = params.get("similar") ? "similar" : "cards", lec = "", card = null, shown = false, busy = false, exam = null, tick = null;
const solved = P.flatMap(p => (p.paper.questions || []).filter(q => p.answers[q.id]).map(q => ({key: `${p.paper.id}:${q.id}:en`, p, q, a: p.answers[q.id]})));
const pool = () => all.filter(c => !lec || c.lecture.file.id === lec), dueNow = () => pool().filter(c => !st[c.id] || st[c.id].due <= Date.now());
const pages = (q) => (q.pages || []).join(", ");

function cardsView(){
  if (!all.length) return `<section class="card"><p class="muted">No cards yet. Make study notes in Slides first: each formula becomes a card, without using any AI.</p><a class="btn" href="slides.html">Open Slides</a></section>`;
  const due = dueNow(); if (!card || !due.includes(card)) { card = due[0] || null; shown = false; }
  const next = pool().map(c => st[c.id] && st[c.id].due).filter(Boolean).sort((a, b) => a - b)[0];
  return `<div class="inline"><select id="lec" aria-label="Lecture"><option value="">All lectures</option>${L.filter(l => l.notes).map(l => `<option value="${esc(l.file.id)}"${l.file.id === lec ? " selected" : ""}>${esc(l.file.name)}</option>`).join("")}</select><span class="muted">${due.length} to review, ${pool().length} in total</span></div>
  ${card ? `<section class="card flash"><p class="muted">${ZT.line(card.f.topic)}</p><h2>Formula for: ${ZT.line(card.f.for)}</h2>${card.f.tag !== "GENERAL" ? `<p><span class="pill">${esc(card.f.tag)}</span></p>` : ""}
    ${shown ? `<div class="sheet"><div class="nz">${ZT.blockHTML(card.f, ["GENERAL", card.f.tag])}</div></div>
    <div class="inline"><button class="btn" data-g="0">Forgot</button><button class="btn" data-g="1">Hard</button><button class="btn pri" data-g="2">Knew it</button><button class="btn" data-g="3">Easy</button><a class="btn ghost" href="slides.html?file=${encodeURIComponent(card.lecture.file.id)}&page=${card.f.page || 1}">See slide ${card.f.page || ""}</a></div>` : `<p>Write it on paper first.</p><button class="btn pri" id="show">Show answer</button>`}</section>`
  : `<section class="card"><h2>All reviewed</h2><p class="muted">${next ? "Next card: " + new Date(next).toLocaleString("en-GB", {day: "numeric", month: "short", hour: "2-digit", minute: "2-digit"}) + "." : ""}</p></section>`}`;
}
function similarView(){
  const want = params.get("similar");
  return `<section class="card"><h2>Same method, new numbers</h2><p>Pick a solved question. The AI writes a new one that needs the same method, so you can't just remember the answer.</p>
  ${solved.length ? `<div class="inline"><select id="simq" aria-label="Question">${solved.map(s => `<option value="${esc(s.key)}"${s.key === want ? " selected" : ""}>${esc(s.p.paper.name)} · ${esc(s.q.label)}</option>`).join("")}</select><button class="btn pri" id="simgo"${busy ? " disabled" : ""}>${busy ? "Writing…" : "Make a question"}</button></div>` : `<p class="muted">Solve a question in Papers first.</p>`}</section>
  ${sims.map((s, i) => `<section class="card"><div class="split"><p class="muted">From ${esc(s.from)}</p><button class="btn ghost" data-simdel="${i}">Remove</button></div><div class="sheet"><div class="an"><div class="an-q">${ZT.md(s.question)}</div></div>${s.open ? ZT.answerHTML(s.parts) : ""}</div>${s.open ? ZCalc.html(s.parts) : ""}<div class="inline"><button class="btn" data-simopen="${i}">${s.open ? "Hide answer" : "Show answer"}</button><span class="muted">Written and solved by AI, not checked against an answer sheet.</span></div></section>`).join("")}`;
}
const clock = s => { const a = Math.abs(s); return (s < 0 ? "-" : "") + Math.floor(a / 60) + ":" + String(a % 60).padStart(2, "0"); };
function mockView(){
  if (exam && !exam.done) return `<section class="card"><div class="split"><h2>${esc(exam.p.paper.name)}</h2><b class="clock" id="clock"></b></div><p>Answer on paper. Answers stay hidden until you finish.</p><div class="inline"><button class="btn pri" id="mkend">Finish and mark</button><button class="btn ghost" id="mkstop">Leave without marking</button></div></section><div class="stagebox" id="mkpages"></div>`;
  if (exam) return `<section class="card"><h2>Mark your answers</h2><p class="muted">Time used: ${clock(exam.used)}. Type the marks you earned.</p>${exam.qs.map(q => { const a = exam.p.answers[q.id]; return `<div class="mk"><div class="split"><b>${esc(q.label)}</b><span><input type="number" min="0" step="0.5" ${q.marks ? `max="${q.marks}"` : ""} data-mk="${esc(q.id)}" aria-label="Marks for ${esc(q.label)}"> of ${q.marks || `<input type="number" min="1" data-full="${esc(q.id)}" aria-label="Full marks for ${esc(q.label)}">`}</span></div>${a ? `<details><summary>Worked answer</summary><div class="sheet">${ZT.answerHTML(a.parts)}</div></details>` : `<p class="muted">Not solved yet. <a href="papers.html?paper=${encodeURIComponent(exam.p.paper.id)}&q=${encodeURIComponent(q.id)}">Solve it in Papers</a></p>`}</div>`; }).join("")}<button class="btn pri" id="mksave">Save result</button></section>`;
  const T = {}; for (const m of marks) for (const r of m.rows) if (r.full){ const k = r.topic || "No topic"; (T[k] = T[k] || {got: 0, full: 0}); T[k].got += r.got; T[k].full += r.full; }
  const weak = Object.entries(T).map(([t, x]) => [t, Math.round(x.got / x.full * 100)]).sort((a, b) => a[1] - b[1]);
  const usable = P.filter(p => (p.paper.questions || []).length);
  return `<section class="card"><h2>Timed mock exam</h2>${usable.length ? `<div class="inline"><select id="mkp" aria-label="Paper">${usable.map((p, i) => `<option value="${i}">${esc(p.paper.name)}</option>`).join("")}</select><label>Minutes <input id="mkm" type="number" min="1" max="300" value="120"></label><button class="btn pri" id="mkgo">Start</button></div>` : `<p class="muted">Add a paper in Papers first.</p>`}</section>
  ${weak.length ? `<section class="card"><h2>Weakest topics first</h2><ul class="bars">${weak.map(([t, n]) => `<li><span>${esc(t)}</span><i><u style="width:${n}%"></u></i><b>${n}%</b></li>`).join("")}</ul></section><section class="card"><h2>Past mocks</h2><ul class="rows">${marks.map(m => { const f = m.rows.reduce((n, r) => n + r.full, 0); return `<li><b>${esc(m.paper)}</b><span>${new Date(m.at).toLocaleDateString("en-GB")}</span><span>${m.rows.reduce((n, r) => n + r.got, 0)} of ${f} marks</span></li>`; }).join("")}</ul></section>` : ""}`;
}
function draw(){
  main.innerHTML = `<header class="ph"><h1>Practice</h1></header><div class="tabs2" role="tablist">${[["cards","Formula cards"],["similar","Similar questions"],["mock","Mock exam"]].map(([k, n]) => `<button role="tab" aria-selected="${tab === k}" data-tab="${k}">${n}</button>`).join("")}</div>${tab === "cards" ? cardsView() : tab === "similar" ? similarView() : mockView()}`;
  if (tab === "mock" && exam && !exam.done){ showPages(); time(); }
}
function time(){ clearInterval(tick); const f = () => { const c = $("#clock"); if (!c || !exam) return clearInterval(tick); const left = Math.round((exam.end - Date.now()) / 1000); c.textContent = clock(left); c.classList.toggle("late", left < 0); }; f(); tick = setInterval(f, 1000); }
async function showPages(){
  const box = $("#mkpages"), f = exam.p.paper.q;
  try {
    if (f.kind !== "pdf"){ for (let i = 0; i < f.pages; i++){ const b = await ZD.file(ZD.P, f.id + "#" + i); if (b){ const im = new Image(); im.src = URL.createObjectURL(b); im.alt = "Page " + (i + 1); box.append(im); } } return; }
    pdfjsLib.GlobalWorkerOptions.workerSrc = "vendor/pdf.worker.min.js";
    const d = await pdfjsLib.getDocument({data: new Uint8Array(await (await ZD.file(ZD.P, f.id)).arrayBuffer()), isEvalSupported: false}).promise;
    for (let n = 1; n <= d.numPages && box.isConnected; n++){ const pg = await d.getPage(n), v = pg.getViewport({scale: 1.6}), c = document.createElement("canvas"); c.width = v.width; c.height = v.height; box.append(c); await pg.render({canvasContext: c.getContext("2d"), viewport: v}).promise; }
  } catch (e) { box.innerHTML = `<p class="msg warn">Couldn't show the paper. Open it in Papers.</p>`; }
}
async function similar(key){
  const s = solved.find(x => x.key === key); if (!s) return; busy = true; draw();
  try {
    const ai = await claude.use("sample"); if (!ai) throw new Error("The chosen AI is not ready. Open Settings to pick one.");
    const r = await ai.json(`Write ONE new exam question that needs the same method as this one, with different numbers (and a slightly different situation if natural), then solve it.
Question ${s.q.label} (${s.q.summary}). What it gave: ${s.a.read}
Its parts and worked answer:\n${(s.a.parts || []).map(p => `${p.label || ""} ${p.question || ""}`).join("\n")}\n${String(s.a.answer).slice(0, 6000)}

Rules: the question must be complete in words, with no figure needed, and possible to solve. Choose numbers with sensible answers. Work it out step by step, check it by substituting back, and only then write it.
Reply with JSON only: {"question": str, "parts": [{"label": str, "question": str, "marks": str, "steps": [{"text": str, "why": str}], "table": null, "final": [str], "star": [str]}]}
"text" = English working, every step. "why" = one short line in Simplified Chinese with English technical terms, "" if obvious. "star" = 0 to 2 traps students fall into, in Simplified Chinese with English terms; never repeat the final answers.
${ZT.RULES}`);
    if (!r.question || !Array.isArray(r.parts)) throw new Error("The AI's reply was incomplete. Try again.");
    sims.unshift({from: s.p.paper.name + " · " + s.q.label, question: String(r.question), parts: r.parts, at: Date.now()}); sims = sims.slice(0, 40); await ZD.put(ZD.X, "kv", "similar", sims);
  } catch (e) { toast(e.message); }
  busy = false; draw();
}
main.addEventListener("change", e => { if (e.target.id === "lec"){ lec = e.target.value; card = null; draw(); } });
main.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return; const d = b.dataset;
  if (d.action === "note-page") location.href = `slides.html?file=${encodeURIComponent(card.lecture.file.id)}&page=${d.p}`;
  else if (d.tab){ tab = d.tab; draw(); }
  else if (b.id === "show"){ shown = true; draw(); }
  else if (d.g){ st[card.id] = ZD.schedule(st[card.id], +d.g); card = null; draw(); await ZD.put(ZD.X, "kv", "cards", st); }
  else if (b.id === "simgo") similar($("#simq").value);
  else if (d.simopen){ sims[d.simopen].open = !sims[d.simopen].open; draw(); }
  else if (d.simdel){ sims.splice(+d.simdel, 1); draw(); await ZD.put(ZD.X, "kv", "similar", sims); }
  else if (b.id === "mkgo"){ const p = P.filter(p => (p.paper.questions || []).length)[+$("#mkp").value], m = Math.max(1, +$("#mkm").value || 120); exam = {p, qs: p.paper.questions, start: Date.now(), end: Date.now() + m * 60000}; draw(); }
  else if (b.id === "mkstop"){ exam = null; draw(); }
  else if (b.id === "mkend"){ exam.used = Math.round((Date.now() - exam.start) / 1000); exam.done = true; clearInterval(tick); draw(); }
  else if (b.id === "mksave"){
    const val = (k, id) => { const i = main.querySelector(`[data-${k}="${CSS.escape(id)}"]`); return i && i.value !== "" ? Math.max(0, +i.value) : null; };
    const rows = exam.qs.map(q => { const full = q.marks || val("full", q.id) || 0, got = val("mk", q.id); return {label: q.label, topic: q.topic || "", full, got}; }).filter(r => r.full && r.got !== null).map(r => ({...r, got: Math.min(r.got, r.full)}));
    if (!rows.length) return toast("Type the marks for at least one question.");
    marks.unshift({paper: exam.p.paper.name, at: Date.now(), used: exam.used, rows}); await ZD.put(ZD.X, "kv", "mocks", marks); exam = null; draw();
  }
});
draw();
})();
