(async () => {
"use strict";
const {esc} = ZT, main = document.getElementById("main");
await ZS.start(null, 2500);
const [L, P, cards] = await Promise.all([ZD.lectures(), ZD.papers(), ZD.get(ZD.X, "kv", "cards")]);
const all = L.flatMap(ZD.cardsOf), st = cards || {}, now = Date.now(), due = all.filter(c => !st[c.id] || st[c.id].due <= now).length;
const solved = P.reduce((n, p) => n + Object.values(p.answers).filter(Boolean).length, 0), qs = P.reduce((n, p) => n + (p.paper.questions || []).length, 0), map = ZD.topicMap(P).slice(0, 8);
const redo = P.flatMap(p => (p.paper.questions || []).map(q => ({p, q, m: (p.answers[q.id] || {}).mine}))).filter(r => r.m && r.m.got < r.m.full).sort((a, b) => a.m.got / a.m.full - b.m.got / b.m.full);
const ids = new Set(P.flatMap(p => (p.paper.questions || []).map(q => p.paper.id + ":" + q.id))), again = (await ZD.mistakes().catch(() => [])).filter(x => !x.done && x.due <= now && ids.has(x.id)).length;
const top = Math.max(1, ...map.map(t => t.marks));
main.innerHTML = `<header class="ph"><h1>Study</h1><p>Read the slides, make notes, then practise with past papers.</p></header>
${ZAI.ONLINE && ZAI.cfg().provider === "geminikey" && !ZAI.cfg().geminiKey ? `<section class="card"><h2>First, choose your AI</h2><p>Claude and Codex work through your own computer, on your phone too. A free Gemini key works without a computer.</p><a class="btn pri" href="settings.html">Open Settings</a></section>` : ""}
${L.some(x => x.notes) || qs ? `<div class="find"><input id="find" type="search" placeholder="Search your notes and questions" aria-label="Search your notes and questions" autocomplete="off"><div id="found"></div></div>` : ""}
<div class="grid3">
  <a class="card go" href="slides.html"><h2>Slides</h2><p>Ask about any page and make notes in your style.</p><b>${L.length} lecture${L.length === 1 ? "" : "s"}, ${L.filter(x => x.notes).length} with notes</b></a>
  <a class="card go" href="papers.html"><h2>Papers</h2><p>Worked answers for past-year questions.</p><b>${solved} of ${qs} questions solved</b></a>
  <a class="card go" href="practice.html"><h2>Practice</h2><p>Formula cards, similar questions and mock exams.</p><b>${due} card${due === 1 ? "" : "s"} to review</b></a>
</div>
${again ? `<section class="card"><h2>${again} mistake${again === 1 ? "" : "s"} to redo today</h2><a class="btn pri" href="practice.html?tab=mistakes">Open your mistakes</a></section>` : ""}
${redo.length ? `<section class="card"><h2>Questions to redo</h2><p class="muted">You lost marks here when you checked your working.</p><ul class="rows">${redo.slice(0, 6).map(r => `<li><a href="papers.html?paper=${encodeURIComponent(r.p.paper.id)}&q=${encodeURIComponent(r.q.id)}">${esc(r.q.label)}${r.q.topic ? ": " + esc(r.q.topic) : ""}</a><span>${esc(r.p.paper.name)}</span><span class="pill warn">${r.m.got} of ${r.m.full}</span></li>`).join("")}</ul></section>` : ""}
<div class="grid2">
<section class="card"><h2>Lectures</h2>${L.length ? `<ul class="rows">${L.map(x => `<li><a href="slides.html?file=${encodeURIComponent(x.file.id)}">${esc(x.file.name)}</a><span>${esc(x.subject)}</span><span class="pill ${x.notes ? "ok" : ""}">${x.notes ? (x.notes.plan && x.notes.topics.length < x.notes.plan.length ? "Notes unfinished" : "Notes ready") : "No notes"}</span></li>`).join("")}</ul>` : `<p class="muted">No lectures yet. Open Slides and add a PDF.</p>`}</section>
<section class="card"><h2>What the papers ask</h2>${map.length ? `<p class="muted">Marks per topic, counted from your ${P.length} paper${P.length === 1 ? "" : "s"}.</p><ul class="bars">${map.map(t => `<li title="${esc([...t.papers].join(", "))}"><span>${esc(t.topic)}</span><i><u style="width:${Math.round(t.marks / top * 100)}%"></u></i><b>${t.marks || "?"} marks</b></li>`).join("")}</ul>` : `<p class="muted">Add past papers in Papers. This then shows which topics carry the most marks.</p>`}</section>
</div>`;

/* Search: done here in the browser, no AI. Every word must appear. */
const words = v => typeof v === "string" ? v : Array.isArray(v) ? v.map(words).join(" ") : v && typeof v === "object" ? Object.entries(v).filter(([k]) => k !== "type" && k !== "tex").map(([, x]) => words(x)).join(" ") : "";
const items = [
  ...L.flatMap(l => l.notes ? (l.notes.topics || []).flatMap(t => (t.blocks || []).map(b => ({title: b.for || b.heading || b.title || t.heading, tex: b.type === "formula" ? b.tex : "", text: t.heading + " " + words(b), where: `${l.file.name}${b.page ? ", p." + b.page : ""}`, href: `slides.html?file=${encodeURIComponent(l.file.id)}&page=${b.page || 1}`}))) : []),
  ...P.flatMap(p => (p.paper.questions || []).map(q => ({title: `${q.label}${q.summary ? ": " + q.summary : ""}`, text: [q.label, q.summary, q.topic, p.paper.name].join(" "), where: p.paper.name + (p.answers[q.id] ? ", solved" : ""), href: `papers.html?paper=${encodeURIComponent(p.paper.id)}&q=${encodeURIComponent(q.id)}`})))
].map(x => ({...x, low: x.text.toLowerCase()}));
const box = document.getElementById("find");
if (box) box.addEventListener("input", () => {
  const w = box.value.toLowerCase().split(/\s+/).filter(Boolean), out = document.getElementById("found"); if (!w.length || box.value.trim().length < 2) return out.innerHTML = "";
  const hit = items.filter(x => w.every(k => x.low.includes(k)));
  out.innerHTML = hit.length ? `<ul class="card rows">${hit.slice(0, 12).map(x => `<li><a href="${x.href}">${ZT.line(ZT.plainMath(x.title))}</a>${x.tex ? `<span class="fxs">${ZT.tex(x.tex)}</span>` : ""}<span>${esc(x.where)}</span></li>`).join("")}</ul>${hit.length > 12 ? `<p class="muted">${hit.length - 12} more. Add another word to narrow it down.</p>` : ""}` : `<p class="muted">Nothing found.</p>`;
});
})();
