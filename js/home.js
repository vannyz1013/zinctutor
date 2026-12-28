(async () => {
"use strict";
const {esc} = ZT, main = document.getElementById("main");
const [L, P, cards] = await Promise.all([ZD.lectures(), ZD.papers(), ZD.get(ZD.X, "kv", "cards")]);
const all = L.flatMap(ZD.cardsOf), st = cards || {}, now = Date.now(), due = all.filter(c => !st[c.id] || st[c.id].due <= now).length;
const solved = P.reduce((n, p) => n + Object.values(p.answers).filter(Boolean).length, 0), qs = P.reduce((n, p) => n + (p.paper.questions || []).length, 0), map = ZD.topicMap(P).slice(0, 8);
const top = Math.max(1, ...map.map(t => t.marks));
main.innerHTML = `<header class="ph"><h1>Study</h1><p>Read the slides, make notes, then practise with past papers.</p></header>
${ZAI.ONLINE && ZAI.cfg().provider === "geminikey" && !ZAI.cfg().geminiKey ? `<section class="card"><h2>First, choose your AI</h2><p>On a phone, add a free Gemini key. On your computer you can also connect Claude or Codex.</p><a class="btn pri" href="settings.html">Open Settings</a></section>` : ""}
<div class="grid3">
  <a class="card go" href="slides.html"><h2>Slides</h2><p>Ask about any page and make notes in your style.</p><b>${L.length} lecture${L.length === 1 ? "" : "s"}, ${L.filter(x => x.notes).length} with notes</b></a>
  <a class="card go" href="papers.html"><h2>Papers</h2><p>Worked answers for past-year questions.</p><b>${solved} of ${qs} questions solved</b></a>
  <a class="card go" href="practice.html"><h2>Practice</h2><p>Formula cards, similar questions and mock exams.</p><b>${due} card${due === 1 ? "" : "s"} to review</b></a>
</div>
<div class="grid2">
<section class="card"><h2>Lectures</h2>${L.length ? `<ul class="rows">${L.map(x => `<li><a href="slides.html?file=${encodeURIComponent(x.file.id)}">${esc(x.file.name)}</a><span>${esc(x.subject)}</span><span class="pill ${x.notes ? "ok" : ""}">${x.notes ? (x.notes.plan && x.notes.topics.length < x.notes.plan.length ? "Notes unfinished" : "Notes ready") : "No notes"}</span></li>`).join("")}</ul>` : `<p class="muted">No lectures yet. Open Slides and add a PDF.</p>`}</section>
<section class="card"><h2>What the papers ask</h2>${map.length ? `<p class="muted">Marks per topic, counted from your ${P.length} paper${P.length === 1 ? "" : "s"}.</p><ul class="bars">${map.map(t => `<li title="${esc([...t.papers].join(", "))}"><span>${esc(t.topic)}</span><i><u style="width:${Math.round(t.marks / top * 100)}%"></u></i><b>${t.marks || "?"} marks</b></li>`).join("")}</ul>` : `<p class="muted">Add past papers in Papers. This then shows which topics carry the most marks.</p>`}</section>
</div>`;
})();
