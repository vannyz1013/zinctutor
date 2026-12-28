/* Runs first, so the page never flashes in the wrong theme. "Auto" follows the computer. */
(() => {
  const el = document.documentElement, dark = matchMedia("(prefers-color-scheme: dark)");
  let t = "auto"; try { t = localStorage.getItem("zt.theme") || "auto"; } catch (e) {}
  if (t !== "auto") el.setAttribute("data-user-theme", t);
  const paint = () => { const v = el.getAttribute("data-user-theme") || (dark.matches ? "dark" : "light"); if (el.dataset.zt !== v) el.dataset.zt = v; };
  new MutationObserver(paint).observe(el, {attributes: true, attributeFilter: ["data-user-theme"]});
  dark.addEventListener("change", paint); paint();
})();
