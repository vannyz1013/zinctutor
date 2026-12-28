(async () => {
"use strict";
const {esc} = ZT, main = document.getElementById("main");
await ZS.start(null, 2500);
const [L, P, cards] = await Promise.all([ZD.lectures(), ZD.papers(), ZD.get(ZD.X, "kv", "cards")]);
const all = L.flatMap(ZD.cardsOf), st = cards || {}, now = Date.now(), due = all.filter(c => !st[c.id] || st[c.id].due <= now).length;
const solved = P.reduce((n, p) => n + Object.values(p.answers).filter(Boolean).length, 0), qs = P.reduce((n, p) => n + (p.paper.questions || []).length, 0), map = ZD.topicMap(P).slice(0, 8);
const byQ = new Map(P.flatMap(p => (p.paper.questions || []).map(q => [p.paper.id + ":" + q.id, {p, q, a: p.answers[q.id]}])));
const wrong = await ZD.oldMistakes(P), mocks = await ZD.get(ZD.X, "kv", "mocks") || [], day = ZD.dayOf(now);
let exams = await ZD.get(ZD.X, "kv", "exams") || [], plan = await ZD.get(ZD.X, "kv", "plan");
const pick = (n, skip) => ZD.pickToday({papers: P, wrong, mocks, exams, now, n, skip});
const newPlan = async () => { const done = plan && plan.day === day ? plan.items.filter(isDone) : []; plan = {day, items: [...done, ...pick(Math.max(0, 3 - done.length), done.map(x => x.id))], ticked: plan && plan.day === day ? plan.ticked : {}}; await ZD.put(ZD.X, "kv", "plan", plan); };
// Ticked by hand, or marked today in Papers, Mistakes or a mock exam.
function isDone(x){ const m = wrong.find(w => w.id === x.id), a = (byQ.get(x.id) || {}).a; return !!(plan.ticked || {})[x.id] || !!(m && m.seen && ZD.dayOf(m.seen) === day) || !!(a && a.mine && ZD.dayOf(a.mine.at) === day); }
if (P.length && (!plan || plan.day !== day || (!plan.items.some(x => byQ.has(x.id)) && pick(1, []).length))) await newPlan();
const over = exams.some(e => e.at < day) && !exams.some(e => e.at >= day);
const subs = [...new Map([...P, ...L].map(x => [x.subject.trim().toLowerCase(), x.subject.trim()])).values()];
function todayHTML(){
  const items = plan ? plan.items.filter(x => byQ.has(x.id)) : [], next = exams.filter(e => e.at >= day).sort((a, b) => a.at < b.at ? -1 : 1), left = items.filter(x => !isDone(x)).length;
  return `<section class="card"><h2>Today</h2>${items.length ? `<ul class="rows today">${items.map(x => { const {p, q} = byQ.get(x.id), d = isDone(x); return `<li class="${d ? "did" : ""}"><a href="papers.html?paper=${encodeURIComponent(p.paper.id)}&q=${encodeURIComponent(q.id)}">${esc(q.label)}${q.summary ? ": " + esc(q.summary) : ""}</a><span>${esc(p.paper.name)}</span><span class="pill ${d ? "ok" : x.kind === "again" ? "warn" : ""}">${d ? "Done" : x.kind === "again" ? "Mistake to redo" : "New"}</span>${d ? "" : x.kind === "again" ? `<a class="btn" href="practice.html?tab=mistakes">Right or wrong?</a>` : `<button class="btn" data-tick="${esc(x.id)}">Done</button>`}</li>`; }).join("")}</ul>${left ? "" : `<div class="inline"><b>All done for today.</b><button class="btn" id="more">One more question</button></div>`}` : `<p class="muted">${over ? "That exam is over. Add the next exam date to get new questions." : P.length && !qs ? "No questions found yet. Open your paper in Papers first." : P.length ? "Every question has been tried. Make a new one in Practice, under Similar questions." : "Add a past paper in Papers. This then picks your questions for each day."}</p>`}</section>
<section class="card"><h2>Exams</h2>${next.length ? `<ul class="rows">${next.map(e => { const n = ZD.daysTo(e.at, now), has = P.some(p => p.subject.trim().toLowerCase() === e.subject.trim().toLowerCase()); return `<li><b>${esc(e.subject)}</b><span>${new Date(e.at + "T00:00:00").toLocaleDateString("en-GB", {weekday: "short", day: "numeric", month: "short"})}${has ? "" : ", no papers added yet"}</span><span class="pill ${n <= 7 ? "warn" : ""}">${n === 0 ? "Today" : n === 1 ? "Tomorrow" : n + " days"}</span><button class="btn ghost" data-exdel="${esc(e.id)}" aria-label="Remove ${esc(e.subject)}">Remove</button></li>`; }).join("")}</ul>` : `<p class="muted">Add your exam dates. The nearest exam then comes first in Today.</p>`}
  <form class="inline" id="exf"><input id="exs" list="exl" placeholder="Subject" aria-label="Subject" maxlength="60" required><datalist id="exl">${subs.map(s => `<option value="${esc(s)}">`).join("")}</datalist><input id="exd" type="date" min="${day}" aria-label="Exam date" required><button class="btn">Add</button></form></section>`;
}
const top = Math.max(1, ...map.map(t => t.marks));
main.innerHTML = `<header class="ph"><h1>Study</h1><p>Read the slides, make notes, then practise with past papers.</p></header>
${ZAI.ONLINE && ZAI.cfg().provider === "geminikey" && !ZAI.cfg().geminiKey ? `<section class="card"><h2>First, choose your AI</h2><p>Claude and Codex work through your own computer, on your phone too. A free Gemini key works without a computer.</p><a class="btn pri" href="settings.html">Open Settings</a></section>` : ""}
${L.some(x => x.notes) || qs ? `<div class="find"><input id="find" type="search" placeholder="Search your notes and questions" aria-label="Search your notes and questions" autocomplete="off"><div id="found"></div></div>` : ""}
<div class="grid3">
  <a class="card go" href="slides.html"><h2>Slides</h2><p>Ask about any page and make notes in your style.</p><b>${L.length} lecture${L.length === 1 ? "" : "s"}, ${L.filter(x => x.notes).length} with notes</b></a>
  <a class="card go" href="papers.html"><h2>Papers</h2><p>Worked answers for past-year questions.</p><b>${solved} of ${qs} questions solved</b></a>
  <a class="card go" href="practice.html"><h2>Practice</h2><p>Formula cards, similar questions and mock exams.</p><b>${due} card${due === 1 ? "" : "s"} to review</b></a>
</div>
<div id="today" class="grid2 even">${todayHTML()}</div>
<div class="grid2">
<section class="card"><h2>Lectures</h2>${L.length ? `<ul class="rows">${L.map(x => `<li><a href="slides.html?file=${encodeURIComponent(x.file.id)}">${esc(x.file.name)}</a><span>${esc(x.subject)}</span><span class="pill ${x.notes ? "ok" : ""}">${x.notes ? (x.notes.plan && x.notes.topics.length < x.notes.plan.length ? "Notes unfinished" : "Notes ready") : "No notes"}</span></li>`).join("")}</ul>` : `<p class="muted">No lectures yet. Open Slides and add a PDF.</p>`}</section>
<section class="card"><h2>What the papers ask</h2>${map.length ? `<p class="muted">Marks per topic, counted from your ${P.length} paper${P.length === 1 ? "" : "s"}.</p><ul class="bars">${map.map(t => `<li title="${esc([...t.papers].join(", "))}"><span>${esc(t.topic)}</span><i><u style="width:${Math.round(t.marks / top * 100)}%"></u></i><b>${t.marks || "?"} marks</b></li>`).join("")}</ul>` : `<p class="muted">Add past papers in Papers. This then shows which topics carry the most marks.</p>`}</section>
</div>`;

const today = document.getElementById("today"), show = () => today.innerHTML = todayHTML();
const saveExams = async () => { await ZD.put(ZD.X, "kv", "exams", exams); if (P.length) await newPlan(); show(); };
today.addEventListener("submit", e => { e.preventDefault(); const subject = document.getElementById("exs").value.trim(), at = document.getElementById("exd").value; if (!subject || !at) return; const same = subs.find(s => s.toLowerCase() === subject.toLowerCase()) || subject; exams = [...exams.filter(x => x.at >= day && !(x.subject === same && x.at === at)), {id: Date.now().toString(36), subject: same, at}]; saveExams(); });
today.addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return;
  if (b.dataset.tick){ plan.ticked = {...plan.ticked, [b.dataset.tick]: Date.now()}; await ZD.put(ZD.X, "kv", "plan", plan); show(); }
  else if (b.dataset.exdel){ exams = exams.filter(x => x.id !== b.dataset.exdel); saveExams(); }
  else if (b.id === "more"){ const add = pick(1, plan.items.map(x => x.id)); if (add.length){ plan.items = [...plan.items, ...add]; await ZD.put(ZD.X, "kv", "plan", plan); show(); } else b.textContent = "No more new questions"; }
});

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
