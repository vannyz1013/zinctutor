/* The left rail on every page, and the AI switch in the top bar of the tools. */
(() => {
const here = (location.pathname.split("/").pop() || "index.html"), I = {
  home:'<path d="M4 11l8-7 8 7v9h-5v-6H9v6H4z"/>', slides:'<path d="M4 5h16v11H4zM12 16v4M8 20h8"/>', papers:'<path d="M7 3h8l4 4v14H7zM15 3v4h4M10 12h6M10 16h6"/>',
  practice:'<path d="M4 8h12v11H4zM8 8V5h12v11h-4"/>', settings:'<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'};
const nav = document.createElement("nav"); nav.className = "rail"; nav.setAttribute("aria-label", "Main");
nav.innerHTML = `<a class="rail-logo" href="index.html" aria-label="ZincTutor home"><img src="favicon.svg" alt="" width="40" height="40"></a>` + [["index","home","Home"],["slides","slides","Slides"],["papers","papers","Papers"],["practice","practice","Practice"],["settings","settings","Settings"]]
  .map(([f, i, n]) => `<a class="rail-link" href="${f}.html"${here === f + ".html" ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${I[i]}</svg><span>${n}</span></a>`).join("");
document.body.prepend(nav);
let bar = null;
if (ZAI.ONLINE && navigator.serviceWorker){
  // Pages open from the saved copy at once; a new version is fetched behind them and offered here.
  const had = !!navigator.serviceWorker.controller; let told = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (!had || told) return; told = true;
    const n = document.createElement("div"); n.className = "newer"; n.setAttribute("role", "status"); n.innerHTML = "<span>ZincTutor was updated.</span><button>Load it</button>"; n.querySelector("button").onclick = () => location.reload(); document.body.append(n);
  });
  navigator.serviceWorker.register("sw.js").catch(() => {});
}
if (window.ZS) ZS.watch(s => {
  if (s.kind !== "newer"){ if (bar) bar.remove(); bar = null; return; }
  if (bar) return;
  bar = document.createElement("div"); bar.className = "newer"; bar.setAttribute("role", "status"); bar.innerHTML = "<span>Your other device has newer work.</span><button>Load it</button>"; bar.querySelector("button").onclick = () => location.reload(); document.body.append(bar);
});
const chip = document.getElementById("aiChip");
if (chip){
  const s = document.createElement("select"); s.className = "aiswitch"; s.title = "Choose which AI answers"; s.setAttribute("aria-label", "Choose which AI answers");
  s.innerHTML = Object.entries(ZAI.LIST).map(([k, v]) => `<option value="${k}">${v.name}</option>`).join(""); s.value = ZAI.cfg().provider;
  let was = null; claude.use("sample").then(x => { was = !!x; });
  s.addEventListener("change", async () => { ZAI.save({provider: s.value}); const now = !!(await claude.use("sample")); if (now !== was) location.reload(); });
  chip.before(s);
  // Says it before a question is sent, not after.
  ZAI.status().then(st => { for (const o of s.options){ const x = st[o.value]; if (x && x.state !== "ok") o.textContent += {limit:" · at its limit", signin:" · not signed in", missing:" · not installed", nomodel:" · no model"}[x.state] || ""; } }).catch(() => {});
}
})();
