/* A real calculator for the numbers an AI writes. It reads "a = b = c" in the working, works out every side that is
   pure numbers, and compares neighbours. Anything it can't read for certain (letters, vectors, phasors) is skipped. No AI. */
(() => {
"use strict";
const PRE = {p:1e-12, n:1e-9, u:1e-6, "µ":1e-6, "μ":1e-6, m:1e-3, c:1e-2, k:1e3, M:1e6, G:1e9, T:1e12};
const BASE = "V|A|W|Wb|H|F|S|C|T|N|J|Hz|Ω|s|m|Np|rad|dB|dBm|bits?|symbols?|kg|K|baud|bps";
const ONE = new RegExp(`^(${Object.keys(PRE).join("|")})?(${BASE})$`), ANY = new RegExp(`^(?:[${Object.keys(PRE).join("")}]?(?:${BASE}))(?:\\^?-?\\d|⁻?[¹²³])?$`);
/* unit text -> scale (1 when plain), or null when it is not a unit. sure=false: compound, so powers of ten aren't trusted. */
function unit(t){
  t = t.replace(/\\[,;:! ]|~|\\cdot|·/g, " ").replace(/\\Omega/g, "Ω").replace(/\\mu\s*/g, "μ").replace(/[{}$]/g, "").trim(); if (!t) return {k: 1, sure: true};
  const m = ONE.exec(t); if (m && !new RegExp(`^(?:${BASE})$`).test(t)) return {k: PRE[m[1]] || 1, sure: true};
  if (new RegExp(`^(?:${BASE})$`).test(t)) return {k: 1, sure: true};
  return t.split(/[\s/]+/).every(x => !x || ANY.test(x)) ? {k: 1, sure: !new RegExp(`(?:^|[\\s/])[${Object.keys(PRE).join("")}](?:${BASE})`).test(t)} : null;
}
class No extends Error {}
/* value of one side; deg: plain numbers inside sin/cos/tan are degrees */
function value(src, deg){
  let s = src.replace(/\\left|\\right|\\displaystyle|\\big[lr]?|\\Big[lr]?|\\bigg[lr]?/g, "").replace(/\\[dtc]frac/g, "\\frac").replace(/\{,\}/g, "").replace(/(\d)(?:,|\\,)(?=\d{3}(?!\d))/g, "$1").replace(/\^\s*\{?\s*\\circ\s*\}?|°/g, "\\deg ").replace(/\\[,;:! ]|~|&/g, " ").trim();
  let i = 0, sure = true, k = 1;
  const sp = () => { while (s[i] === " " || s[i] === "\n") i++; }, at = x => { sp(); return s.startsWith(x, i); }, eat = x => at(x) && (i += x.length, true);
  const group = () => { sp(); if (s[i] !== "{") { if (/\d/.test(s[i] || "")) return s[i++]; const m = /^\\[a-zA-Z]+/.exec(s.slice(i)); if (m){ i += m[0].length; return m[0]; } throw new No(); } let d = 0, a = i + 1; for (; i < s.length; i++){ if (s[i] === "{") d++; else if (s[i] === "}" && !--d) return s.slice(a, i++); } throw new No(); };
  const sub = t => { const r = value(t, deg); if (!r) throw new No(); if (!r.sure) sure = false; if (r.k !== 1) k = r.k; return r.v; };
  const sum = () => { let v = term(); for (;;){ if (eat("+")) v += term(); else if (eat("-") || eat("−")) v -= term(); else return v; } };
  const term = () => { let v = signed(); for (;;){ if (eat("\\times") || eat("\\cdot") || eat("×") || eat("·") || eat("*")) v *= signed(); else if (eat("\\div") || eat("/") || eat("÷")) v /= signed(); else { sp(); const u = units(); if (u){ v *= u; continue; } if (i < s.length && /[\d({\\.\[πe]/.test(s[i]) && !at("\\pm")) v *= power(); else return v; } } };
  const signed = () => eat("-") || eat("−") ? -signed() : eat("+") ? signed() : power();
  const units = () => { // a unit after a number: its prefix counts
    const m = /^(?:\\mu\s*)?\\(?:mathrm|text|textrm|rm|operatorname)\s*\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}(?:\s*\^\s*(?:\{\s*-?\d+\s*\}|-?\d))?|^\\Omega/.exec(s.slice(i)); if (!m) return 0;
    const raw = m[0] === "\\Omega" ? "Ω" : (/^\\mu/.test(m[0]) ? "μ" : "") + m[1], u = unit(raw); if (!u) throw new No(); i += m[0].length;
    if (/\^\s*(?:\{\s*-?\d+\s*\}|-?\d)$/.test(m[0]) || !u.sure){ if (u.k !== 1 || !u.sure) sure = false; return 1; } if (u.k !== 1) k = u.k; return u.k; };
  const power = () => { let v = atom(); while (eat("^")){ const g = group(); v = Math.pow(v, sub(g)); } if (eat("!")) throw new No(); if (eat("\\%") || eat("%")) v /= 100; return v; };
  const FN = {sin: Math.sin, cos: Math.cos, tan: Math.tan, sec: x => 1 / Math.cos(x), csc: x => 1 / Math.sin(x), cot: x => 1 / Math.tan(x), arcsin: Math.asin, arccos: Math.acos, arctan: Math.atan, sinh: Math.sinh, cosh: Math.cosh, tanh: Math.tanh, ln: Math.log, exp: Math.exp, log: Math.log10};
  const atom = () => {
    sp(); const num = /^(?:\d+\.?\d*|\.\d+)/.exec(s.slice(i)); if (num){ if (/^0\d/.test(num[0])) throw new No(); /* a bit pattern such as 0110 */ i += num[0].length; let v = +num[0]; if (eat("\\deg")) v *= Math.PI / 180; return v; }
    for (const [a, b] of [["(", ")"], ["[", "]"], ["\\{", "\\}"]]) if (eat(a)){ if (a === "[" && /^[^\]]*\d\s+\d/.test(s.slice(i))) throw new No(); const v = sum(); if (!eat(b)) throw new No(); return v; }
    if (eat("|")){ const v = sum(); if (!eat("|")) throw new No(); return Math.abs(v); }
    if (s[i] === "{") return sub(group());
    if (eat("\\frac")){ const a = sub(group()), b = sub(group()); return a / b; }
    if (eat("\\sqrt")){ let n = 2; sp(); if (s[i] === "["){ const e = s.indexOf("]", i); n = +s.slice(i + 1, e); i = e + 1; } return Math.pow(sub(group()), 1 / n); }
    if (eat("\\pi") || eat("π")) return Math.PI;
    if (/^e(?![a-zA-Z])/.test(s.slice(i))){ i++; return Math.E; }
    const f = /^\\([a-z]+)/.exec(s.slice(i)); if (f && FN[f[1]]){
      i += f[0].length; let base = 0, pow = 1; if (f[1] === "log" && eat("_")) base = sub(group()); if (eat("^")){ pow = sub(group()); if (pow === -1) throw new No(); }
      sp(); const from = i, bare = s[i] !== "(" && s[i] !== "[" && s[i] !== "{" && s[i] !== "\\", x = bare ? term() : power(), trig = /^(?:sin|cos|tan|sec|csc|cot)$/.test(f[1]), y = trig && deg && !/\\deg|\\pi|π/.test(s.slice(from, i)) ? x * Math.PI / 180 : x;
      let r = FN[f[1]](y); if (base) r = Math.log(x) / Math.log(base); if (/^arc/.test(f[1]) && deg) r *= 180 / Math.PI; return Math.pow(r, pow); }
    throw new No();
  };
  try { if (!/\d/.test(s)) return null; const v = sum(); sp(); return i >= s.length && Number.isFinite(v) ? {v, sure, k} : null; } catch (e) { if (e instanceof No) return null; throw e; }
}
const near = (a, b) => a === b || Math.abs(a - b) <= 0.02 * Math.max(Math.abs(a), Math.abs(b)) || (a === 0 || b === 0) && Math.abs(a - b) < 1e-12;
const dB = (a, b) => near(Math.pow(10, a / 10), b) || near(Math.pow(10, a / 20), b);
function agree(A, B, db){
  if (db && A.some(a => B.some(b => dB(a.v, b.v) || dB(b.v, a.v)))) return true;
  for (const a of A) for (const b of B){
    if (near(a.v, b.v) || near(a.v / a.k, b.v) || near(a.v, b.v / b.k) || near(a.v / a.k, b.v / b.k)) return true;
    if ((!a.sure || !b.sure) && a.v * b.v > 0){ const p = Math.log10(a.v / b.v); if (Math.abs(p - Math.round(p)) < 0.009) return true; }
    if (near(Math.abs(a.v * 180 / Math.PI), Math.abs(b.v)) || near(Math.abs(a.v), Math.abs(b.v * 180 / Math.PI))) return true; // the same angle in rad and degrees
  }
  return false;
}
const sides = t => { const r = [value(t, false), /\\(?:arc)?(?:sin|cos|tan|sec|csc|cot)(?![a-z])/.test(t) ? value(t, true) : null].filter(Boolean); return r.length ? r : null; };
/* cut at the top level only, never inside brackets */
function cut(s, re){ const out = []; let d = 0, a = 0; for (let i = 0; i < s.length; i++){ if ("{([".includes(s[i])) d++; else if ("})]".includes(s[i])) d--; else if (d <= 0){ re.lastIndex = i; const m = re.exec(s); if (m && m[0]){ out.push(s.slice(a, i)); i += m[0].length - 1; a = i + 1; } } } out.push(s.slice(a)); return out; }
/* every comparison in one text: [{left, right, ok}] */
function lines(text){
  const out = [];
  for (const m of String(text || "").matchAll(/\$\$([\s\S]+?)\$\$|\$([^$]+?)\$/g)) for (const eqn of cut((m[1] || m[2]).replace(/\\(?:begin|end)\{(?:aligned|align\*?|gathered)\}/g, ""), /\\\\|,\s+|\\q?quad|\\(?:Rightarrow|implies|therefore|because|to|rightarrow)(?![a-zA-Z])|;/y)){
    const p = cut(eqn, /=|\\(?:approx|simeq|equiv)(?![a-zA-Z])|≈/y).map(x => x.replace(/&/g, "").trim()), v = p.map(sides);
    // "= 382.4$ kbit/s": the unit stands outside the maths, so a power of ten in the last side is fine
    const tail = String(text).slice(m.index + m[0].length); if (/^\s*\\?%/.test(tail) && v.at(-1) && (m[1] || m[2]).trim().endsWith(eqn.trim())) v.at(-1).forEach(x => x.v /= 100); if (v.at(-1) && cut(eqn, /=/y).length && /^(?:\s|\\[,;: ]|\(|<[^>]*>)*(?:[pnuµμmckMGT](?:V|A|W|H|F|S|J|Hz|Ω|m|s|b|B)|k(?![a-z]))/.test(tail) && (m[1] || m[2]).trim().endsWith(eqn.trim())) v.at(-1).forEach(x => x.sure = false);
    for (let i = 1; i < p.length; i++) if (v[i - 1] && v[i] && p[i - 1] !== p[i] && !(/Np/.test(p[i - 1] + p[i]) && /dB|log/.test(p[i - 1] + p[i]))) out.push({left: p[i - 1], right: p[i], ok: agree(v[i - 1], v[i], /\\log|dB/.test(p[i - 1] + p[i])), is: v[i - 1][0].v});
  }
  return out;
}
const check = parts => (Array.isArray(parts) ? parts : []).flatMap(p => [...(p.steps || []).map(s => s && s.text), ...(p.final || [])].flatMap(lines));
const show = v => { const a = Math.abs(v); if (a && (a >= 1e5 || a < 1e-3)){ const [m, e] = v.toExponential(3).split("e"); return `${+m}\\times10^{${+e}}`; } return String(+v.toPrecision(4)); };
function html(parts){
  const all = check(parts); if (!all.length) return ""; const bad = all.filter(x => !x.ok);
  return `<div class="calc${bad.length ? " bad" : ""}"><b>${bad.length ? `Calculator: ${bad.length} of ${all.length} calculations don't match` : `Calculator: ${all.length === 1 ? "the 1 calculation matches" : `all ${all.length} calculations match`}`}</b>${bad.slice(0, 5).map(x => `<div>${ZT.tex(x.left)} gives ${ZT.tex(show(x.is))}, but the answer says ${ZT.tex(x.right)}</div>`).join("")}<small>Worked out by ZincTutor, not by AI. It checks the arithmetic, not whether the method is right.</small></div>`;
}
window.ZCalc = {value, lines, check, html};
})();
