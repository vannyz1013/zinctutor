(() => {
"use strict";
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const ICON = {
  trash:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
  plus:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M5 12h14"/></svg>',
  caret:'<svg class="caret" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><path d="m6 9 6 6 6-6"/></svg>',
  pdf:'<svg class="pdf" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
  upload:'<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 16V4m0 0-4 4m4-4 4 4M5 20h14"/></svg>',
  prev:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m15 6-6 6 6 6"/></svg>',
  next:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="m9 6 6 6-6 6"/></svg>',
  expand:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>',
  shrink:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5"/></svg>',
  spark:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/></svg>'
};
const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
/* Markdown with maths: LaTeX between $...$ / $$...$$ (or \( \) / \[ \]) is drawn as real equations (MathML, no stylesheet needed). */
const md = ZT.md;
function toast(msg, ms = 3800){
  const t = document.createElement("div"); t.className = "toast"; t.setAttribute("role","status"); t.textContent = msg;
  document.body.appendChild(t); setTimeout(() => t.remove(), ms);
}
function withTimeout(p, ms){ return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), ms))]); }

/* ---------- PDF engine: pdf.js in a background worker, falling back to the page if workers are blocked ---------- */
const PDF = window.pdfjsLib || null;
const PDF_WORKER_SRC = new URL("vendor/pdf.worker.min.js", location.href).href;
let pdfWorkerReady = null;
function pdfWorker(){
  if (pdfWorkerReady) return pdfWorkerReady;
  pdfWorkerReady = new Promise(resolve => {
    let w = null, done = false, timer = null;
    const fallback = () => {
      if (done) return; done = true; clearTimeout(timer);
      try { w && w.terminate(); } catch (e) {}
      if (window.pdfjsWorker){ resolve(null); return; }
      const s = document.createElement("script"); s.src = PDF_WORKER_SRC;
      s.onload = s.onerror = () => resolve(null);
      document.head.appendChild(s);
    };
    try {
      const url = URL.createObjectURL(new Blob(["importScripts(" + JSON.stringify(PDF_WORKER_SRC) + ");"], {type: "text/javascript"}));
      w = new Worker(url);
      timer = setTimeout(fallback, 15000);
      w.addEventListener("error", fallback);
      w.addEventListener("message", function onReady(ev){
        const d = ev.data;
        if (!d || d.action !== "ready") return;
        w.removeEventListener("message", onReady);
        if (done) return; done = true; clearTimeout(timer);
        try { resolve(new PDF.PDFWorker({port: w})); } catch (e) { done = false; fallback(); }
      });
    } catch (e) { fallback(); }
  });
  return pdfWorkerReady;
}
async function openPdf(bytes){
  if (!PDF) throw new Error("The PDF reader didn't load. Check your connection and reload the page.");
  const worker = await pdfWorker();
  // verbosity 0 = errors only: pdf.js stays quiet about which way it is reading the file.
  const opts = {data: bytes, isEvalSupported: false, verbosity: 0};
  if (worker) opts.worker = worker;
  return PDF.getDocument(opts).promise;
}
async function extractPages(doc, onProgress){
  const out = [];
  for (let i = 1; i <= doc.numPages; i++){
    const page = await doc.getPage(i);
    const tc = await page.getTextContent();
    let s = "";
    for (const it of tc.items){
      if (typeof it.str !== "string") continue;
      s += it.str;
      if (it.hasEOL) s += "\n";
    }
    s = s.replace(/[ \t]+\n/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/[ \t]{2,}/g, " ").trim();
    out.push(s);
    onProgress && onProgress(i, doc.numPages);
  }
  return out;
}
async function pageToBlob(doc, n, maxW = 1400){
  const page = await doc.getPage(n);
  const vp1 = page.getViewport({scale:1});
  const scale = Math.min(2, maxW / vp1.width);
  const vp = page.getViewport({scale});
  const c = document.createElement("canvas"); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  await page.render({canvasContext: ctx, viewport: vp}).promise;
  return new Promise(res => c.toBlob(b => res(b), "image/png"));
}

/* ---------- Example lecture (not saved; shown until removed) ---------- */
const SAMPLE_B64 = "JVBERi0xLjMKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwKL0YxIDIgMCBSIC9GMiAzIDAgUgo+PgplbmRvYmoKMiAwIG9iago8PAovQmFzZUZvbnQgL0hlbHZldGljYSAvRW5jb2RpbmcgL1dpbkFuc2lFbmNvZGluZyAvTmFtZSAvRjEgL1N1YnR5cGUgL1R5cGUxIC9UeXBlIC9Gb250Cj4+CmVuZG9iagozIDAgb2JqCjw8Ci9CYXNlRm9udCAvSGVsdmV0aWNhLUJvbGQgL0VuY29kaW5nIC9XaW5BbnNpRW5jb2RpbmcgL05hbWUgL0YyIC9TdWJ0eXBlIC9UeXBlMSAvVHlwZSAvRm9udAo+PgplbmRvYmoKNCAwIG9iago8PAovQ29udGVudHMgMTIgMCBSIC9NZWRpYUJveCBbIDAgMCA5NjAgNTQwIF0gL1BhcmVudCAxMSAwIFIgL1Jlc291cmNlcyA8PAovRm9udCAxIDAgUiAvUHJvY1NldCBbIC9QREYgL1RleHQgL0ltYWdlQiAvSW1hZ2VDIC9JbWFnZUkgXQo+PiAvUm90YXRlIDAgL1RyYW5zIDw8Cgo+PiAKICAvVHlwZSAvUGFnZQo+PgplbmRvYmoKNSAwIG9iago8PAovQ29udGVudHMgMTMgMCBSIC9NZWRpYUJveCBbIDAgMCA5NjAgNTQwIF0gL1BhcmVudCAxMSAwIFIgL1Jlc291cmNlcyA8PAovRm9udCAxIDAgUiAvUHJvY1NldCBbIC9QREYgL1RleHQgL0ltYWdlQiAvSW1hZ2VDIC9JbWFnZUkgXQo+PiAvUm90YXRlIDAgL1RyYW5zIDw8Cgo+PiAKICAvVHlwZSAvUGFnZQo+PgplbmRvYmoKNiAwIG9iago8PAovQ29udGVudHMgMTQgMCBSIC9NZWRpYUJveCBbIDAgMCA5NjAgNTQwIF0gL1BhcmVudCAxMSAwIFIgL1Jlc291cmNlcyA8PAovRm9udCAxIDAgUiAvUHJvY1NldCBbIC9QREYgL1RleHQgL0ltYWdlQiAvSW1hZ2VDIC9JbWFnZUkgXQo+PiAvUm90YXRlIDAgL1RyYW5zIDw8Cgo+PiAKICAvVHlwZSAvUGFnZQo+PgplbmRvYmoKNyAwIG9iago8PAovQ29udGVudHMgMTUgMCBSIC9NZWRpYUJveCBbIDAgMCA5NjAgNTQwIF0gL1BhcmVudCAxMSAwIFIgL1Jlc291cmNlcyA8PAovRm9udCAxIDAgUiAvUHJvY1NldCBbIC9QREYgL1RleHQgL0ltYWdlQiAvSW1hZ2VDIC9JbWFnZUkgXQo+PiAvUm90YXRlIDAgL1RyYW5zIDw8Cgo+PiAKICAvVHlwZSAvUGFnZQo+PgplbmRvYmoKOCAwIG9iago8PAovQ29udGVudHMgMTYgMCBSIC9NZWRpYUJveCBbIDAgMCA5NjAgNTQwIF0gL1BhcmVudCAxMSAwIFIgL1Jlc291cmNlcyA8PAovRm9udCAxIDAgUiAvUHJvY1NldCBbIC9QREYgL1RleHQgL0ltYWdlQiAvSW1hZ2VDIC9JbWFnZUkgXQo+PiAvUm90YXRlIDAgL1RyYW5zIDw8Cgo+PiAKICAvVHlwZSAvUGFnZQo+PgplbmRvYmoKOSAwIG9iago8PAovUGFnZU1vZGUgL1VzZU5vbmUgL1BhZ2VzIDExIDAgUiAvVHlwZSAvQ2F0YWxvZwo+PgplbmRvYmoKMTAgMCBvYmoKPDwKL0F1dGhvciAoYW5vbnltb3VzKSAvQ3JlYXRpb25EYXRlIChEOjIwMjYxMTA0MDQ0MDI2KzA4JzAwJykgL0NyZWF0b3IgKGFub255bW91cykgL0tleXdvcmRzICgpIC9Nb2REYXRlIChEOjIwMjYxMTA0MDQ0MDI2KzA4JzAwJykgL1Byb2R1Y2VyIChSZXBvcnRMYWIgUERGIExpYnJhcnkgLSBcKG9wZW5zb3VyY2VcKSkgCiAgL1N1YmplY3QgKHVuc3BlY2lmaWVkKSAvVGl0bGUgKEVDT04xMDEgV2VlayAzIC0gU3VwcGx5IGFuZCBEZW1hbmQpIC9UcmFwcGVkIC9GYWxzZQo+PgplbmRvYmoKMTEgMCBvYmoKPDwKL0NvdW50IDUgL0tpZHMgWyA0IDAgUiA1IDAgUiA2IDAgUiA3IDAgUiA4IDAgUiBdIC9UeXBlIC9QYWdlcwo+PgplbmRvYmoKMTIgMCBvYmoKPDwKL0ZpbHRlciBbIC9BU0NJSTg1RGVjb2RlIC9GbGF0ZURlY29kZSBdIC9MZW5ndGggMjUwCj4+CnN0cmVhbQpHYXJXcjRccnNMJ1NZTC9eWihkcTw1U0ZBOidgKUBBYD9BNCZwJVRSJnVfQUInYStJVy0tXTczRkpVYzY0bSouak5EL1JdWDtrPTlKZiVhTj1DbElfQ2c8WTpBUGZmXG10cnNQRF5uSXEyKicjOSQ9VVRbLmppKT9sVlQoNjxBYi43MnBWYnBBdVJYP0VrX0puTEFfV3FYQCRnUHFaWkMkXCFbJ1EtY1YxLFdFJm8jQScxUlFcVS9jPC9cTC1zcS80aT8iK0FAJmtBcV9tVERJNDkiJ2ldSSNbXS5fbVtTVERvW1svYlgqQUpGQFpzUkAnWWFdODgjP34+ZW5kc3RyZWFtCmVuZG9iagoxMyAwIG9iago8PAovRmlsdGVyIFsgL0FTQ0lJODVEZWNvZGUgL0ZsYXRlRGVjb2RlIF0gL0xlbmd0aCA0MTQKPj4Kc3RyZWFtCkdhdCZHNXUzK2UnRjQraFRBa0BVKDRwQlBDajtKcWUnbzcsXV4zTW4xIiJDM1E+TiljaT0zI0ZgSzZJYDolSmtebiw8LEMoYDdMRVZCbXBXRVYkdV4ibF5NLEg0b2BcTXFJUFo0OTg0XjBPJSV1NW1AYHBhOkwnQzY5XUJLUlVycCY5Kms8dStYSFlrLVhuLWhxSlpRR0VsSlpXKHU4LFlXLC5GZiI3YDJTLGdsITgyMz9zUFJSVmtLciIsVV8oM2UpI1M4bUhsR1UqJzxoajM4ciFHYyc5XG5IX1JmaGckRUstLDcsUlNUaGAtOmQ4PmcjKC5oTVJDciE5WzROJykwVi9TK11kNXMvbV47RHFQXlY+VixXWC0vPzZXJlMlVypnI1A8THQxPTY+VGUtQEhwZU1wW2BwRUhmRWshVW9oXF51UVlAckc1QzwwdVs/MTZidVpYKEU/K0ciR0NHW1RbPXAiYXNDOGVrJy5cQVItX08yMFV0VURfaCU/T1UzWjtPWFkuaUFDcGFYOmNYcTFSZ1RfTzA+b1dKQmB+PmVuZHN0cmVhbQplbmRvYmoKMTQgMCBvYmoKPDwKL0ZpbHRlciBbIC9BU0NJSTg1RGVjb2RlIC9GbGF0ZURlY29kZSBdIC9MZW5ndGggMzM2Cj4+CnN0cmVhbQpHYXNjP11rWUc9J1NiVCY9N004ZSNqT0ZVcjc8WUxTTyxEK2Qlc0JNTmFrIy5ELz1wJ2QjMFE+O1xGdEMrPGUsVUduND9xI2pmbGIla0s3UVNmK1Y8JGE8SjRHKGxiJSdMUVJfJzs9OmYlMSI6KUEyLDVQb1JeTmYwTVxcKyMrajBJYyYiLU1kUEovNGs3L15cUiQ7IlFcNkMmZFk1Wi5qcklnYTtQLzRbLlcvNTVrVyRJOThLZWA1QC9ZPz9WUWwsVCFoRilNbXJBRDRwT0ZNUSdbMyZBRztoSEVNMEg5K3Q6KGpXZD9ZQmZVcytlPU4xQF4nJVFXPCI/KyErOTpoOCxmTlgnQ0I+U0UvY09FcFAmcSljc0dsMExzU0FUOVshUklbSz5ebW5TNkAxRWUjLEIhbVhSTHFxLVtJQy9BT0gpXSNRTD5XbCIhLjxUfj5lbmRzdHJlYW0KZW5kb2JqCjE1IDAgb2JqCjw8Ci9GaWx0ZXIgWyAvQVNDSUk4NURlY29kZSAvRmxhdGVEZWNvZGUgXSAvTGVuZ3RoIDM4MQo+PgpzdHJlYW0KR2Fybz1idGMvMSY7OU0kTUUrITVCJUw/OmNGJEtZKz1QYDsldTpWPzxlVms1T1hfdEc0UnU6JS0mUS8jWDNLaFxSMTRkNmk6TUk9SjZCXCwyMWxAVCJ0V3BoREQ7WW8xVU1dS0xNPGVZJkIjMVdRSSQ7QjIpXkcnYCtSZigsW2soLDhkSy08LFxFYW9ANXJqYDY1WFoicyNmWkFdOWQ1VShzV2BNJlhrT09PTyRlbUtWXztFbF5dQldfQSg4PHFgPywvXjRGZ1xyO2lCW1c8UTIxcTA4WUNePTNFXSJBXWs0K1tqc209Z3UiSmAzL2ZpYk1bVmpLSmBuJU9PYik0JGNDKiNzKDEyVmJoL1lSKkU7aV5iXCglZUorSydcXG9LN1RVLlM6ZEovbC1vNElkYSVuJV9CUWxANmE8KzEmJjEtXDRDNG4+PFFdNHVqSm1OJlY1YlY5NC4rYTFeJGozX3BeTEgtVy1FbTZ1PSdrQiE6N0piZkM/SVpNR34+ZW5kc3RyZWFtCmVuZG9iagoxNiAwIG9iago8PAovRmlsdGVyIFsgL0FTQ0lJODVEZWNvZGUgL0ZsYXRlRGVjb2RlIF0gL0xlbmd0aCAzNDIKPj4Kc3RyZWFtCkdhdCZHY1ZLMEkocmwpLUomVi5rVTVOR3U5LFdoaUxILkttIiYwRl4/NURgXzwxJSohOV9RTEdAMFIzJ1w/b3VIKnI6L1I8JDtPSTQ3YGdBUUthcixDJFoxPEkiVCpbW0BYU2syODBCMmVtPT5ENjZWYSdNOW40XycyUy8xUl5MYFpSX1xoNjdmPCRIYmo/UUQmSUtqI0NyTFxOUGRyJTs+amc8JDBBQ0VSLmksOWtmIzdnZCpCV042JUs2OmRPIy5qSDslaV48Ymc6YytITWQ/NTcpOXBOU2JqUG5ZMkxjb1xzSiZQXUNKIUg8XiUuSlVtS3Q8J1RvNCJYdVhaYWJCaVAoQ1J0cDJqI0olXnJSM14zXztBbmlAYT5KamZEajhGPSIpNWYwVjVHKipxWTVucHREJFY5QkZtUFtRIy9SQDZAcmtMIj5ZRiZWQmBaXTEuZFJ+PmVuZHN0cmVhbQplbmRvYmoKeHJlZgowIDE3CjAwMDAwMDAwMDAgNjU1MzUgZiAKMDAwMDAwMDA2MSAwMDAwMCBuIAowMDAwMDAwMTAyIDAwMDAwIG4gCjAwMDAwMDAyMDkgMDAwMDAgbiAKMDAwMDAwMDMyMSAwMDAwMCBuIAowMDAwMDAwNTE2IDAwMDAwIG4gCjAwMDAwMDA3MTEgMDAwMDAgbiAKMDAwMDAwMDkwNiAwMDAwMCBuIAowMDAwMDAxMTAxIDAwMDAwIG4gCjAwMDAwMDEyOTYgMDAwMDAgbiAKMDAwMDAwMTM2NSAwMDAwMCBuIAowMDAwMDAxNjUzIDAwMDAwIG4gCjAwMDAwMDE3MzcgMDAwMDAgbiAKMDAwMDAwMjA3OCAwMDAwMCBuIAowMDAwMDAyNTgzIDAwMDAwIG4gCjAwMDAwMDMwMTAgMDAwMDAgbiAKMDAwMDAwMzQ4MiAwMDAwMCBuIAp0cmFpbGVyCjw8Ci9JRCAKWzwyYmQ1OTFkNmU2YmE0ZjlkYzA4M2JkYTczOGVjODk4MD48MmJkNTkxZDZlNmJhNGY5ZGMwODNiZGE3MzhlYzg5ODA+XQolIFJlcG9ydExhYiBnZW5lcmF0ZWQgUERGIGRvY3VtZW50IC0tIGRpZ2VzdCAob3BlbnNvdXJjZSkKCi9JbmZvIDEwIDAgUgovUm9vdCA5IDAgUgovU2l6ZSAxNwo+PgpzdGFydHhyZWYKMzkxNQolJUVPRgo=";
function sampleBlob(){ const bin = atob(SAMPLE_B64); const u = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) u[i]=bin.charCodeAt(i); return new Blob([u], {type:"application/pdf"}); }
const EXAMPLE = {id:"ex-subject", name:"ECON101 Microeconomics", example:true, topics:[
  {id:"ex-topic", name:"Week 3 · Supply & Demand", example:true, files:[{id:"ex-file", name:"ECON101-week3-supply-demand.pdf", pages:5, size:4469, example:true}]}
]};

/* ---------- Storage: account (db + assets) → this browser (IndexedDB) → this visit only ---------- */
const IDB = {
  db:null,
  open(){ return new Promise((res, rej) => {
    let r; try { r = indexedDB.open("zinctutor-slides", 1); } catch (e) { return rej(e); }
    r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains("kv")) d.createObjectStore("kv"); if (!d.objectStoreNames.contains("blobs")) d.createObjectStore("blobs"); };
    r.onsuccess = () => { this.db = r.result; res(this.db); };
    r.onerror = () => rej(r.error); r.onblocked = () => rej(new Error("blocked"));
  }); },
  tx(store, mode, fn){ return new Promise((res, rej) => {
    try { const t = this.db.transaction(store, mode); const req = fn(t.objectStore(store));
      t.oncomplete = () => res(req && req.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
    } catch (e) { rej(e); }
  }); },
  get(s, k){ return this.db ? this.tx(s, "readonly", o => o.get(k)) : Promise.resolve(undefined); },
  put(s, k, v){ return this.db ? this.tx(s, "readwrite", o => o.put(v, k)) : Promise.reject(new Error("no idb")); },
  del(s, k){ return this.db ? this.tx(s, "readwrite", o => o.delete(k)) : Promise.resolve(); }
};
const Store = {
  mode:"memory", ready:false, lib:{v:1, subjects:[], hideExample:false},
  blobs:new Map(), notes:new Map(), db:null, uid:null, assets:null, libRef:null, saveTimer:null,
  async init(){
    const cl = window.ZC;
    if (cl && typeof cl.use === "function"){
      try {
        const [db, user, assets] = await Promise.all(["db","user","assets"].map(n => cl.use(n).catch(() => null)));
        if (db && user){
          const id = await user.id();
          if (id){
            this.db = db; this.uid = id; this.assets = assets;
            this.libRef = db.doc("data/users/" + id + "/library");
            const snap = await withTimeout(this.libRef.get(), 10000);
            if (snap.exists){ try { const d = JSON.parse(snap.data().json || "{}"); if (d && Array.isArray(d.subjects)) this.lib = d; } catch (e) {} }
            this.mode = "cloud";
          }
        }
      } catch (e) { console.warn("account storage unavailable", e); this.db = null; }
    }
    try { await IDB.open(); } catch (e) { IDB.db = null; }
    if (this.mode === "memory" && IDB.db){
      try { const l = await IDB.get("kv", "library"); if (l && Array.isArray(l.subjects)) this.lib = l; this.mode = "local"; } catch (e) {}
    }
    this.ready = true;
    setSaveChip();
  },
  save(){
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(async () => {
      try {
        if (this.mode === "cloud") await this.libRef.set({json: JSON.stringify(this.lib), updated: Date.now()});
        else if (this.mode === "local") await IDB.put("kv", "library", JSON.parse(JSON.stringify(this.lib)));
        setSaveChip();
      } catch (e) { console.warn(e); setSaveChip("err"); }
    }, 350);
  },
  async putFile(rec, blob){
    this.blobs.set(rec.id, blob);
    if (this.mode === "cloud" && this.assets){
      try { const r = await this.assets.upload(blob, {type:"application/pdf"}); rec.asset = {id:r.id, url:r.url}; return; }
      catch (e) { console.warn("asset upload failed, keeping in this browser", e); }
    }
    if (IDB.db){ try { await IDB.put("blobs", rec.id, blob); rec.local = true; return; } catch (e) {} }
    rec.session = true;
  },
  async getFile(rec){
    if (this.blobs.has(rec.id)) return this.blobs.get(rec.id);
    let b = null;
    if (rec.example) b = sampleBlob();
    else if (rec.asset){
      for (const u of [rec.asset.url, "/_blob/" + rec.asset.id]){
        try { const r = await fetch(u); if (r.ok){ b = await r.blob(); break; } } catch (e) {}
      }
    } else if (rec.local){ try { b = await IDB.get("blobs", rec.id); } catch (e) {} if (!b && window.ZS) b = await ZS.blob("slides", rec.id); }
    if (b) this.blobs.set(rec.id, b);
    return b;
  },
  async dropFile(rec){
    this.blobs.delete(rec.id); this.notes.delete(rec.id);
    if (rec.asset && this.assets){ try { await this.assets.delete(rec.asset.id); } catch (e) {} }
    if (rec.local){ try { await IDB.del("blobs", rec.id); } catch (e) {} }
    try {
      if (this.mode === "cloud") await this.db.doc("data/users/" + this.uid + "/notes_" + rec.id).delete();
      else if (IDB.db) await IDB.del("kv", "notes_" + rec.id);
    } catch (e) {}
    await this.delKV("chat_" + rec.id);
  },
  async getKV(name){
    try {
      if (this.mode === "cloud"){ const s = await this.db.doc("data/users/" + this.uid + "/" + name).get(); return s.exists ? JSON.parse(s.data().json || "null") : null; }
      if (IDB.db) return (await IDB.get("kv", name)) ?? null;
    } catch (e) {}
    return null;
  },
  async setKV(name, val){
    try {
      if (this.mode === "cloud") await this.db.doc("data/users/" + this.uid + "/" + name).set({json: JSON.stringify(val), updated: Date.now()});
      else if (IDB.db) await IDB.put("kv", name, JSON.parse(JSON.stringify(val)));
    } catch (e) { console.warn(e); }
  },
  async delKV(name){
    try {
      if (this.mode === "cloud") await this.db.doc("data/users/" + this.uid + "/" + name).delete();
      else if (IDB.db) await IDB.del("kv", name);
    } catch (e) {}
  },
  async getNotes(id){
    if (this.notes.has(id)) return this.notes.get(id);
    let v = null;
    try {
      if (this.mode === "cloud"){ const s = await this.db.doc("data/users/" + this.uid + "/notes_" + id).get(); if (s.exists) v = s.data().md || null; }
      if (!v && IDB.db) v = (await IDB.get("kv", "notes_" + id)) || null;
    } catch (e) {}
    if (v) this.notes.set(id, v);
    return v;
  },
  async setNotes(id, mdText){
    this.notes.set(id, mdText);
    try {
      if (this.mode === "cloud") await this.db.doc("data/users/" + this.uid + "/notes_" + id).set({md: mdText, updated: Date.now()});
      else if (IDB.db) await IDB.put("kv", "notes_" + id, mdText);
    } catch (e) { console.warn(e); if (this.mode === "cloud" && IDB.db) await IDB.put("kv", "notes_" + id, mdText).catch(() => {}); }
  }
};
function setSaveChip(state){
  const chip = $("#saveChip"), t = $("#saveText");
  chip.className = "chip";
  if (state === "err"){ chip.classList.add("err"); t.textContent = "Couldn't save the last change"; return; }
  if (!Store.ready){ t.textContent = "Loading your library…"; return; }
  if (Store.mode === "cloud"){ chip.classList.add("cloud"); t.textContent = "Saved to your account"; }
  else if (Store.mode === "local"){ chip.classList.add("local"); t.textContent = window.ZS && ZS.signedIn() ? "Saved · syncs to your account" : "Saved in this browser"; }
  else { chip.classList.add("err"); t.textContent = "Not saved — resets when you reload"; }
}

/* ---------- App state ---------- */
const ui = {
  fileId:null, page:1, view:"page", tab:"tutor", closed:new Set(), confirm:null, adding:null, busy:{},
  doc:null, docFor:null, texts:{}, chats:{}, notesBusy:false, notesDraft:"",
  zoom:1, keepScroll:false, autoOn: lsGet("zt.slides.autoexplain") === "1", autoTimer:null, confirmClear:false
};
let SAMPLE = undefined, SAMPLE_LIMITS = null, DOWNLOADS = null;
function subjects(){ return (Store.lib.hideExample ? [] : [EXAMPLE]).concat(Store.lib.subjects); }
function findFile(id){
  for (const s of subjects()) for (const t of s.topics) for (const f of t.files) if (f.id === id) return {s, t, f};
  return null;
}
function findTopic(id){ for (const s of subjects()) for (const t of s.topics) if (t.id === id) return {s, t}; return null; }
const curFile = () => ui.fileId ? findFile(ui.fileId)?.f : null;

/* ---------- Library rendering ---------- */
function renderLib(){
  const el = $("#lib"), list = subjects();
  let h = "";
  if (ui.adding && ui.adding.kind === "subject"){
    h += `<form class="inline-form" data-form="subject"><input id="newSubjectName" placeholder="Subject name, e.g. BIO201 Cell Biology" maxlength="80" autocomplete="off"><button class="btn primary" type="submit">Add</button><button class="btn ghost" type="button" data-action="cancel-add">Cancel</button></form>`;
  }
  if (!list.length && !ui.adding){
    h += `<div class="lib-empty">No subjects yet. Add one, then add a topic and drop its lecture PDF in.</div>`;
  }
  for (const s of list){
    const closed = ui.closed.has(s.id);
    const nFiles = s.topics.reduce((a, t) => a + t.files.length, 0);
    h += `<div class="subject${closed ? " closed" : ""}" data-subject="${s.id}">
      <div class="subj-row">
        <span class="subj-name" data-action="toggle" data-id="${s.id}" role="button" tabindex="0" aria-expanded="${!closed}">${ICON.caret}<span style="overflow:hidden;text-overflow:ellipsis">${esc(s.name)}</span>${s.example ? '<span class="tag">Example</span>' : ""}</span>
        ${s.example ? "" : `<button class="iconbtn" title="Add a topic" aria-label="Add a topic to ${esc(s.name)}" data-action="add-topic" data-id="${s.id}">${ICON.plus}</button>`}
        <button class="iconbtn del" title="Delete subject" aria-label="Delete ${esc(s.name)}" data-action="ask-del" data-kind="subject" data-id="${s.id}">${ICON.trash}</button>
      </div>`;
    if (ui.confirm && ui.confirm.id === s.id){
      h += confirmBox(s.example ? `Remove the example subject? You can't bring it back.` : `Delete “${esc(s.name)}” with its ${s.topics.length} topic${s.topics.length === 1 ? "" : "s"} and ${nFiles} file${nFiles === 1 ? "" : "s"}?`);
    }
    h += `<div class="topics">`;
    if (ui.adding && ui.adding.kind === "topic" && ui.adding.sid === s.id){
      h += `<form class="inline-form" data-form="topic" data-sid="${s.id}"><input id="newTopicName" placeholder="Topic, e.g. Week 4 · Elasticity" maxlength="80" autocomplete="off"><button class="btn primary" type="submit">Add</button><button class="btn ghost" type="button" data-action="cancel-add">Cancel</button></form>`;
    }
    if (!s.topics.length && !(ui.adding && ui.adding.sid === s.id)) h += `<div class="busy">No topics yet — use + to add one.</div>`;
    for (const t of s.topics){
      h += `<div class="topic${t.example ? " ex" : ""}" ${t.example ? "" : `data-drop-topic="${t.id}"`}>
        <div class="topic-row"><span class="topic-name" title="${esc(t.name)}">${esc(t.name)}</span>
          ${t.example ? "" : `<button class="iconbtn" title="Add PDF" aria-label="Add a PDF to ${esc(t.name)}" data-action="browse" data-id="${t.id}">${ICON.upload}</button>
          <button class="iconbtn del" title="Delete topic" aria-label="Delete topic ${esc(t.name)}" data-action="ask-del" data-kind="topic" data-id="${t.id}">${ICON.trash}</button>`}
        </div>`;
      if (ui.confirm && ui.confirm.id === t.id) h += confirmBox(`Delete topic “${esc(t.name)}” and its ${t.files.length} file${t.files.length === 1 ? "" : "s"}?`);
      h += `<div class="files">`;
      for (const f of t.files){
        h += `<div class="file${f.id === ui.fileId ? " active" : ""}" data-action="open" data-id="${f.id}" role="button" tabindex="0" title="${esc(f.name)}">${ICON.pdf}<span class="fname">${esc(f.name)}</span><span class="meta">${f.pages}p</span>
          ${f.example ? "" : `<button class="iconbtn del" title="Delete file" aria-label="Delete ${esc(f.name)}" data-action="ask-del" data-kind="file" data-id="${f.id}">${ICON.trash}</button>`}</div>`;
        if (ui.confirm && ui.confirm.id === f.id) h += confirmBox(`Delete “${esc(f.name)}” and its study notes?`);
      }
      h += `</div>`;
      if (ui.busy[t.id]) h += `<div class="busy"><span class="spin"></span>${esc(ui.busy[t.id])}</div>`;
      if (!t.example) h += `<button class="dropline" type="button" data-action="browse" data-id="${t.id}">${ICON.upload}<span>Drop a PDF here or <b>browse</b></span></button>`;
      h += `</div>`;
    }
    h += `</div></div>`;
  }
  el.innerHTML = h;
  const inp = $("#newSubjectName") || $("#newTopicName"); if (inp) inp.focus();
  $("#newSubjectBtn").disabled = !Store.ready;
}
function confirmBox(text){
  return `<div class="confirm" role="alertdialog"><span>${text}</span><div class="acts"><button class="btn danger" data-action="do-del">Delete</button><button class="btn ghost" data-action="cancel-del">Cancel</button></div></div>`;
}

/* ---------- Viewer ---------- */
let renderToken = 0;
function renderViewerHead(){
  const f = curFile(), h = $("#vhead");
  const ex = document.body.classList.contains("expanded");
  const expBtn = `<button class="btn ghost" data-action="expand" aria-pressed="${ex}" title="${ex ? "Exit full screen (Esc)" : "Full screen: slide and tutor side by side"}">${ex ? ICON.shrink + "Exit" : ICON.expand + "Expand"}</button>`;
  if (!f){ h.innerHTML = `<h2>Viewer</h2><span class="spacer"></span>`; $("#pstrip").hidden = true; return; }
  const n = f.pages || 1;
  const zoomCtl = ui.view === "page" ? `<span class="zoom" role="group" aria-label="Zoom"><button data-action="zout" aria-label="Zoom out">−</button><span class="zp" id="zp">${Math.round(ui.zoom * 100)}%</span><button data-action="zin" aria-label="Zoom in">+</button><button class="fit" data-action="zfit">Fit</button></span>` : "";
  h.innerHTML = `<div class="vtools">
    ${f.example ? `<span class="vtitle" title="${esc(f.name)}">${esc(f.name)}</span>` : `<input class="vtitle-in" id="fileName" value="${esc(f.name)}" maxlength="120" aria-label="File name (click to rename)" title="Click to rename">`}
    <div class="pager">
      <button class="iconbtn" data-action="prev" aria-label="Previous page" ${ui.page <= 1 ? "disabled" : ""}>${ICON.prev}</button>
      <input id="pageInput" inputmode="numeric" value="${ui.page}" aria-label="Page number"><span>/ ${n}</span>
      <button class="iconbtn" data-action="next" aria-label="Next page" ${ui.page >= n ? "disabled" : ""}>${ICON.next}</button>
    </div>
    <div class="seg" role="group" aria-label="View">
      <button data-action="view" data-view="page" aria-pressed="${ui.view === "page"}">Page</button>
      <button data-action="view" data-view="text" aria-pressed="${ui.view === "text"}">Extracted text</button>
    </div>${zoomCtl}${expBtn}</div>`;
  renderStrip();
}
function coveredPages(id){
  const s = new Set();
  for (const m of (ui.chats[id] || [])) if (m.role === "ai" && !m.pending && !m.error) s.add(m.page);
  return s;
}
function renderStrip(){
  const f = curFile(), el = $("#pstrip");
  if (!f || !ui.doc || ui.docFor !== f.id){ el.hidden = true; return; }
  const n = f.pages || 1, done = coveredPages(f.id);
  let h = `<span class="pl" title="Pages you've asked the tutor about are highlighted">${done.size} of ${n} asked</span>`;
  for (let i = 1; i <= n; i++) h += `<button type="button" class="${i === ui.page ? "cur" : done.has(i) ? "done" : ""}" data-action="goto" data-p="${i}" aria-label="Page ${i}${done.has(i) ? ", asked about" : ""}"${i === ui.page ? ' aria-current="page"' : ""}>${i}</button>`;
  el.innerHTML = h; el.hidden = false;
  const cur = el.querySelector(".cur");
  if (cur){ const l = cur.offsetLeft - el.clientWidth / 2 + cur.offsetWidth / 2; el.scrollLeft = Math.max(0, l); }
}
async function renderStage(){
  const st = $("#stage"), f = curFile();
  const token = ++renderToken;
  if (!f){
    st.innerHTML = `<div class="empty"><h3>Open a lecture to start</h3><p>Pick a PDF from your subjects, or drop one onto a topic. Each page shows here exactly as your lecturer made it.</p></div>`;
    return;
  }
  if (!ui.doc || ui.docFor !== f.id){
    st.innerHTML = `<div class="empty"><div class="thinking" style="justify-content:center"><span class="spin"></span>Opening ${esc(f.name)}…</div></div>`;
    return;
  }
  const texts = ui.texts[f.id] || [];
  const txt = texts[ui.page - 1] ?? "";
  if (ui.view === "text"){
    st.innerHTML = (txt.length < 20 ? `<div class="notice">Page ${ui.page} has little or no selectable text — it's probably a diagram or a scanned image. The tutor reads the page image instead.</div>` : "") +
      `<div class="pagetext"><span class="ph">PAGE ${ui.page} · ${txt.length} CHARACTERS EXTRACTED</span>${esc(txt) || "<em>(no text on this page)</em>"}</div>`;
    return;
  }
  const page = await ui.doc.getPage(ui.page);
  if (token !== renderToken) return;
  const avail = Math.max(240, st.clientWidth - 36);
  const vp1 = page.getViewport({scale:1});
  const scale = Math.min(avail / vp1.width, 2.2) * ui.zoom;
  const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5, 7000 / (vp1.width * scale)));
  const cx = st.scrollWidth > st.clientWidth ? (st.scrollLeft + st.clientWidth / 2) / st.scrollWidth : .5;
  const cy = st.scrollHeight > st.clientHeight ? (st.scrollTop + st.clientHeight / 2) / st.scrollHeight : 0;
  const vp = page.getViewport({scale: scale * dpr});
  const c = document.createElement("canvas");
  c.width = Math.floor(vp.width); c.height = Math.floor(vp.height);
  c.style.width = Math.floor(vp.width / dpr) + "px";
  c.setAttribute("role","img"); c.setAttribute("aria-label", `Page ${ui.page} of ${f.name}`);
  const ctx = c.getContext("2d"); ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, c.width, c.height);
  try { await page.render({canvasContext: ctx, viewport: vp}).promise; } catch (e) { if (token === renderToken) st.innerHTML = `<div class="err">Couldn't draw page ${ui.page}.</div>`; return; }
  if (token !== renderToken) return;
  st.innerHTML = ""; st.appendChild(c);
  st.classList.toggle("zoomed", ui.zoom > 1);
  if (ui.keepScroll){ st.scrollLeft = cx * st.scrollWidth - st.clientWidth / 2; st.scrollTop = cy ? cy * st.scrollHeight - st.clientHeight / 2 : 0; ui.keepScroll = false; }
  else if (ui.zoom > 1) st.scrollLeft = (st.scrollWidth - st.clientWidth) / 2;
}
async function openFile(id){
  const hit = findFile(id); if (!hit) return;
  ui.fileId = id; ui.page = 1; ui.confirm = null; ui.zoom = 1; ui.confirmClear = false; clearTimeout(ui.autoTimer);
  renderLib(); renderViewerHead(); renderStage(); renderTutor(); renderNotes();
  try {
    if (ui.docFor !== id){
      const blob = await Store.getFile(hit.f);
      if (!blob) throw new Error("missing");
      const doc = await openPdf(new Uint8Array(await blob.arrayBuffer()));
      if (ui.fileId !== id){ doc.destroy(); return; }
      if (ui.doc) try { ui.doc.destroy(); } catch (e) {}
      ui.doc = doc; ui.docFor = id;
      if (hit.f.pages !== doc.numPages && !hit.f.example){ hit.f.pages = doc.numPages; Store.save(); }
      if (!ui.texts[id]) ui.texts[id] = await extractPages(doc);
    }
    if (!ui.chats[id] && !hit.f.example){ const saved = await Store.getKV("chat_" + id); if (Array.isArray(saved) && !ui.chats[id]) ui.chats[id] = saved; }
  } catch (e) {
    console.warn(e);
    $("#stage").innerHTML = `<div class="empty"><h3>Couldn't open this file</h3><p>${e.message === "missing" ? "The PDF isn't stored here any more (it may have been saved only for an earlier visit). Upload it again to this topic." : esc(e.message || "The PDF may be damaged or password-protected.")}</p></div>`;
    return;
  }
  if (ui.fileId !== id) return;
  renderViewerHead(); renderStage(); renderTutor(); renderNotes(); scheduleAuto();
}
function goPage(n){
  const f = curFile(); if (!f) return;
  n = Math.max(1, Math.min(f.pages || 1, n|0));
  if (n === ui.page){ renderViewerHead(); return; }
  ui.page = n; ui.confirmClear = false; renderViewerHead(); renderStage(); renderTutor(); scheduleAuto();
}

/* ---------- Upload & drag-and-drop ---------- */
let uploadTarget = null;
function isPdfName(f){ return /\.pdf$/i.test(f.name) || f.type === "application/pdf"; }
function convertHelp(names){
  const isPpt = names.some(n => /\.(pptx?|key|odp)$/i.test(n));
  const isDoc = names.some(n => /\.(docx?|odt|rtf|pages)$/i.test(n));
  const what = isPpt ? "PowerPoint" : isDoc ? "Word" : "that";
  modal(`<h3>ZincTutor reads PDF files only</h3>
    <p>${esc(names.join(", "))} ${names.length > 1 ? "aren't PDFs" : "isn't a PDF"}. Export ${what} file as a PDF, then drop the PDF here. Your pages will look exactly like the original.</p>
    <ol>
      <li><b>PowerPoint or Word:</b> <span class="kbd">File → Export → PDF</span> (or <span class="kbd">Save As → PDF</span>)</li>
      <li><b>Google Slides or Docs:</b> <span class="kbd">File → Download → PDF document</span></li>
      <li><b>Keynote or Pages:</b> <span class="kbd">File → Export To → PDF</span></li>
    </ol>
    <div class="acts"><button class="btn primary" data-action="close-modal">Got it</button></div>`);
}
function modal(html){
  const root = $("#overlayRoot");
  root.innerHTML = `<div class="modal-bg" data-action="close-modal-bg"><div class="modal" role="dialog" aria-modal="true">${html}</div></div>`;
  const b = root.querySelector(".modal .btn"); b && b.focus();
}
async function handleFiles(fileList, topicId){
  const files = Array.from(fileList || []);
  const tp = findTopic(topicId);
  if (!tp || tp.t.example){ toast("Drop the PDF onto one of your own topics. Add a subject and topic first if you haven't."); return; }
  const bad = files.filter(f => !isPdfName(f)).map(f => f.name);
  const good = files.filter(isPdfName);
  if (bad.length) convertHelp(bad);
  let firstNew = null;
  for (const f of good){
    ui.busy[topicId] = `Reading ${f.name}…`; renderLib();
    try {
      const buf = new Uint8Array(await f.arrayBuffer());
      const head = String.fromCharCode(...buf.slice(0, 5));
      if (head !== "%PDF-") throw new Error(`${f.name} is named .pdf but isn't a real PDF file. Export it again as PDF.`);
      const doc = await openPdf(buf.slice());
      const rec = {id: uid(), name: f.name, pages: doc.numPages, size: f.size, added: Date.now()};
      ui.texts[rec.id] = await extractPages(doc, (i, n) => { ui.busy[topicId] = `Reading ${f.name} — page ${i} of ${n}`; renderBusy(topicId); });
      try { doc.destroy(); } catch (e) {}
      ui.busy[topicId] = `Saving ${f.name}…`; renderBusy(topicId);
      await Store.putFile(rec, new Blob([buf], {type:"application/pdf"}));
      tp.t.files.push(rec);
      Store.save();
      if (!firstNew) firstNew = rec.id;
      const empty = ui.texts[rec.id].filter(t => t.length < 20).length;
      toast(`Added ${f.name} · ${rec.pages} page${rec.pages === 1 ? "" : "s"}` + (empty ? ` · ${empty} without text (diagrams or scans)` : ""));
      if (rec.session) toast("This file is kept for this visit only — your browser blocked storage.");
    } catch (e) {
      console.warn(e);
      const msg = /password/i.test(e.message || "") ? `${f.name} is password-protected. Remove the password and export it again.` : (e.message && /isn't a real PDF|didn't load/.test(e.message) ? e.message : `Couldn't read ${f.name}. It may be damaged — try exporting it to PDF again.`);
      toast(msg, 5200);
    }
  }
  delete ui.busy[topicId];
  ui.closed.delete(tp.s.id);
  renderLib();
  if (firstNew) openFile(firstNew);
}
function renderBusy(tid){
  const el = document.querySelector(`[data-drop-topic="${tid}"] .busy`);
  if (el) el.innerHTML = `<span class="spin"></span>${esc(ui.busy[tid] || "")}`; else renderLib();
}
// Drag and drop: stop the browser's default (opening the file) everywhere, then route drops to the topic under the pointer.
let dragDepth = 0;
const hasFiles = e => !!e.dataTransfer && Array.from(e.dataTransfer.types || []).includes("Files");
function clearOver(){ document.querySelectorAll(".topic.over").forEach(x => x.classList.remove("over")); $("#viewerCol").classList.remove("drop-ok"); }
document.addEventListener("dragenter", e => { if (!hasFiles(e)) return; e.preventDefault(); dragDepth++; document.body.classList.add("dragging"); });
document.addEventListener("dragover", e => {
  if (!hasFiles(e)) return; e.preventDefault();
  const t = e.target.closest && e.target.closest("[data-drop-topic]");
  const onViewer = !t && e.target.closest && e.target.closest("#viewerCol") && curFile() && !curFile().example;
  clearOver();
  if (t) t.classList.add("over"); else if (onViewer) $("#viewerCol").classList.add("drop-ok");
  e.dataTransfer.dropEffect = (t || onViewer) ? "copy" : "none";
});
document.addEventListener("dragleave", e => { if (!hasFiles(e)) return; dragDepth = Math.max(0, dragDepth - 1); if (!dragDepth){ document.body.classList.remove("dragging"); clearOver(); } });
document.addEventListener("drop", e => {
  if (!hasFiles(e)) return; e.preventDefault();
  dragDepth = 0; document.body.classList.remove("dragging");
  const t = e.target.closest && e.target.closest("[data-drop-topic]");
  const onViewer = !t && e.target.closest && e.target.closest("#viewerCol");
  clearOver();
  if (!Store.ready){ toast("Your library is still loading — try again in a moment."); return; }
  if (t) return handleFiles(e.dataTransfer.files, t.getAttribute("data-drop-topic"));
  if (onViewer && curFile() && !curFile().example) return handleFiles(e.dataTransfer.files, findFile(ui.fileId).t.id);
  const names = Array.from(e.dataTransfer.files).map(f => f.name);
  const nonPdf = names.filter(n => !/\.pdf$/i.test(n));
  if (nonPdf.length && nonPdf.length === names.length) return convertHelp(nonPdf);
  toast("Drop the PDF onto a topic in your Subjects list.");
});
$("#fileInput").addEventListener("change", e => { const t = uploadTarget; const fl = Array.from(e.target.files || []); e.target.value = ""; if (t && fl.length) handleFiles(fl, t); });

/* ---------- Tutor ---------- */
const COVER = {covered:"Slide covers this", partial:"Slide covers part of this", thin:"Slide is thin here · added explanation"};
function renderTutorTools(){
  const f = curFile(), el = $("#tutorTools");
  const ready = !!(f && ui.doc && ui.docFor === f.id && ui.texts[f.id] && SAMPLE);
  const hasChat = !!(f && (ui.chats[f.id] || []).length);
  if (ui.confirmClear && hasChat){
    el.innerHTML = `<div class="confirm" role="alertdialog"><span>Clear every tutor message for this lecture?</span><div class="acts"><button class="btn danger sm" data-action="clear-chat">Clear</button><button class="btn ghost" data-action="cancel-clear">Cancel</button></div></div>`;
    return;
  }
  el.innerHTML = `<button class="btn primary sm" data-action="auto-explain" ${ready ? "" : "disabled"} title="Explain the page you're on, in full">${ICON.spark}Auto explanation</button>
    <label class="switch" title="Explain each page by itself after you've stayed on it for 2 seconds. Uses your AI plan for every new page."><input type="checkbox" id="autoSw" ${ui.autoOn ? "checked" : ""} ${SAMPLE ? "" : "disabled"}>Auto-explain each page</label>
    <span class="spacer"></span>
    ${hasChat ? `<button class="btn ghost sm" data-action="ask-clear">Clear chat</button>` : ""}`;
}
function renderTutorCtx(){
  renderTutorTools();
  const f = curFile(), ctx = $("#tutorCtx");
  if (!f){ ctx.innerHTML = `<span>Open a lecture, then ask about any page.</span>`; return; }
  const t = (ui.texts[f.id] || [])[ui.page - 1] || "";
  ctx.innerHTML = `<span>Asking about</span><span class="pg">page ${ui.page}</span><span>of ${esc(f.name)}</span>${t.length < 20 && ui.texts[f.id] ? '<span class="tag">image page</span>' : ""}`;
}
function renderTutor(){
  renderTutorCtx();
  const f = curFile(), box = $("#msgs");
  const ready = !!(f && ui.doc && ui.docFor === f.id && ui.texts[f.id]);
  $("#askInput").disabled = !ready || !SAMPLE; $("#askBtn").disabled = !ready || !SAMPLE;
  $("#askHint").textContent = !SAMPLE ? (SAMPLE === null ? "The chosen AI is not ready. Open Settings to pick one. Viewing slides still works." : "Connecting to the AI tutor…") : "Answers start from this page, then fill any gaps the slide leaves.";
  const sug = $("#suggest");
  sug.innerHTML = ready && SAMPLE ? ["What should I remember from this?", "Give me an example"].map(q => `<button type="button" data-action="suggest" data-q="${esc(q)}">${esc(q)}</button>`).join("") : "";
  if (!f){ box.innerHTML = `<div class="empty" style="margin:30px auto"><h3>Ask about any page</h3><p>The tutor answers from the slide first, then explains properly when the slide is too brief.</p></div>`; return; }
  const chat = ui.chats[f.id] || [];
  if (!chat.length){ box.innerHTML = `<div class="empty" style="margin:30px auto"><h3>Ask about page ${ui.page}</h3><p>Type a question below, or press <b>Auto explanation</b> for a full walkthrough of this page. You'll get what the slide says, plus a clear explanation of anything it skips.</p></div>`; return; }
  box.innerHTML = chat.map((m, i) => {
    if (m.role === "user") return `<div class="q${m.auto ? " auto" : ""}"><span class="qp">p. ${m.page}</span>${esc(m.text)}</div>`;
    if (m.pending) return `<div class="a" data-ai="${i}"><div class="thinking"><span class="spin"></span>${m.mode === "auto" ? "Explaining" : "Reading"} page ${m.page}…</div></div>`;
    if (m.error) return `<div class="a"><div class="err">${esc(m.error)}</div></div>`;
    const cov = COVER[m.coverage] ? m.coverage : "partial";
    return `<div class="a" data-ai="${i}">
      <span class="badge ${cov}">${m.mode === "auto" ? "Auto explanation · " : ""}${COVER[cov]}</span>
      <div class="layer slide"><div class="lh">From your slide · p. ${m.page}</div><div class="md">${md(m.from)}</div></div>
      ${m.gap && m.gap.trim() ? `<div class="layer gap"><div class="lh">Filling the gap · AI explanation</div><div class="md">${md(m.gap)}</div></div>` : ""}
      <div class="a-acts">
        <button class="btn ghost" data-action="copy-ans" data-i="${i}">Copy</button>
        <button class="btn ghost" data-action="simpler" data-i="${i}">Simpler, please</button>
        ${m.mode !== "beyond" ? `<button class="btn ghost" data-action="beyond" data-i="${i}">Explain beyond the slide</button>` : ""}
        ${m.page !== ui.page ? `<button class="btn ghost" data-action="goto" data-p="${m.page}">Go to p. ${m.page}</button>` : ""}
      </div></div>`;
  }).join("");
  const sc = $("#msgScroll"); sc.scrollTop = sc.scrollHeight;
}
function saveChat(id){
  const f = findFile(id); if (!f || f.f.example) return;
  const chat = ui.chats[id] || [], out = [];
  for (let i = 0; i < chat.length; i++){
    const m = chat[i], n = chat[i + 1];
    if (m.role === "user" && n && n.role === "ai" && !n.pending && !n.error){ out.push(m, n); i++; }
  }
  Store.setKV("chat_" + id, out.slice(-80));
}
function hasAuto(id, page){ return (ui.chats[id] || []).some(m => m.role === "ai" && m.mode === "auto" && m.page === page && !m.error); }
function showAuto(id, page){
  const chat = ui.chats[id] || [];
  const i = chat.findIndex(m => m.role === "ai" && m.mode === "auto" && m.page === page && !m.error);
  const el = i >= 0 && document.querySelector(`#msgs [data-ai="${i}"]`);
  if (el){ el.scrollIntoView({block: "start", behavior: "smooth"}); el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1600); }
}
function autoExplain(){
  const f = curFile(); if (!f || !SAMPLE || !ui.doc || ui.docFor !== f.id) return;
  if (hasAuto(f.id, ui.page)){ showAuto(f.id, ui.page); return; }
  askTutor("Explain this whole page", "auto");
}
function scheduleAuto(){
  getReady();
  clearTimeout(ui.autoTimer);
  const f = curFile();
  if (!ui.autoOn || !f || !SAMPLE || !ui.doc || ui.docFor !== f.id || hasAuto(f.id, ui.page)) return;
  const id = f.id, page = ui.page;
  ui.autoTimer = setTimeout(() => { if (ui.autoOn && curFile() && curFile().id === id && ui.page === page && !hasAuto(id, page)) askTutor("Explain this whole page", "auto"); }, 2000);
}
async function copyAnswer(i){
  const f = curFile(); const m = f && (ui.chats[f.id] || [])[i]; if (!m || m.role !== "ai") return;
  const q = (ui.chats[f.id] || [])[i - 1];
  const text = `${f.name} · p. ${m.page}${q && q.role === "user" ? " · " + q.text : ""}\n\nFrom your slide:\n${m.from || ""}` + (m.gap && m.gap.trim() ? `\n\nFilling the gap (AI explanation):\n${m.gap}` : "") + "\n";
  try { await navigator.clipboard.writeText(text); toast("Answer copied."); }
  catch (e) { const el = document.querySelector(`#msgs [data-ai="${i}"]`); if (el){ const r = document.createRange(); r.selectNodeContents(el); const s = getSelection(); s.removeAllRanges(); s.addRange(r); } toast("Answer selected — press Ctrl+C (⌘C) to copy."); }
}
function aiError(e){
  const c = e && e.code;
  if (["limit","not_ready","offline"].includes(c) || (c === "rate_limited" && e.message)) return e.message;
  if (c === "not_granted") return "AI access wasn't allowed for this page. Allow it from the page's Permissions menu, then ask again.";
  if (c === "rate_limited") return "That's a lot of questions in a short time. Wait a minute, then try again.";
  if (c === "invalid_json") return "The answer came back in an unexpected format. Ask again, or rephrase the question.";
  if (c === "too_large") return "This page has too much text to send at once. Ask about a smaller part of it.";
  return (e && e.message) ? `The tutor couldn't answer: ${e.message}` : "The tutor couldn't answer. Try again.";
}
/* Drawn when a page opens, not when a question is asked. */
let ready1 = null;
function pageImage(doc, id, page){ const k = id + ":" + page; if (!ready1 || ready1.k !== k) ready1 = {k, p: pageToBlob(doc, page, 1100)}; return ready1.p; }
function getReady(){ const f = curFile(); if (SAMPLE && f && ui.doc && ui.docFor === f.id) pageImage(ui.doc, f.id, ui.page).catch(() => { ready1 = null; }); }
/* Shows the answer while it is being written. Follows the text until the student scrolls up. */
let liveAt = 0;
function live(id, i, raw){
  if (ui.fileId !== id || Date.now() - liveAt < 90) return; liveAt = Date.now();
  const a = ZT.partial(raw, "from_slide"), g = ZT.partial(raw, "gap"), el = document.querySelector(`#msgs [data-ai="${i}"]`); if (!a || !el) return;
  const sc = $("#msgScroll"), stick = sc.scrollHeight - sc.scrollTop - sc.clientHeight < 60, m = ui.chats[id][i];
  el.innerHTML = `<div class="layer slide"><div class="lh">From your slide · p. ${m.page}</div><div class="md">${md(a)}</div></div>${g && g.trim() ? `<div class="layer gap"><div class="lh">Filling the gap · AI explanation</div><div class="md">${md(g)}</div></div>` : ""}<div class="thinking"><span class="spin"></span>Writing…</div>`;
  if (stick) sc.scrollTop = sc.scrollHeight;
}
async function askTutor(question, mode = "normal", basePage){
  const f = curFile(); if (!f || !SAMPLE || !ui.doc) return;
  const id = f.id, doc = ui.doc, page = basePage || ui.page, N = f.pages;
  const texts = ui.texts[id] || [];
  const chat = ui.chats[id] = ui.chats[id] || [];
  const shown = mode === "simpler" ? "Simpler, please" : mode === "beyond" ? "Explain beyond the slide" : mode === "auto" ? "Auto explanation" : question;
  const prior = chat.filter(m => m.role === "ai" && !m.pending && !m.error).slice(-2);
  chat.push({role:"user", text: shown, page, auto: mode === "auto"});
  const msg = {role:"ai", page, q: question, mode, pending:true};
  chat.push(msg); renderTutor(); if (ui.fileId === id) renderStrip();
  const pageText = (texts[page - 1] || "").slice(0, 6000);
  const prev = page > 1 ? (texts[page - 2] || "").slice(0, 1200) : "";
  const next = page < N ? (texts[page] || "").slice(0, 1200) : "";
  let images;
  try { if (SAMPLE_LIMITS && SAMPLE_LIMITS.images){ const b = await pageImage(doc, id, page); if (b && b.size <= (SAMPLE_LIMITS.images.maxInputBytes || Infinity)) images = [b]; } } catch (e) {}
  const modeText = mode === "beyond" ? `\nThe student pressed "Explain beyond the slide": always write a full "gap" explanation, even if the page covers the basics.`
    : mode === "auto" ? `\nThe student pressed "Auto explanation" for this page. Give a complete walkthrough of the page. In "from_slide", go through what the page says, point by point, in plain words. In "gap", always explain it properly: what it means and why it matters, define each key term in **bold**, and give one short concrete example. You may use up to 450 words in total.`
    : mode === "simpler" ? `\nThe student found the last answer hard to follow and pressed "Simpler, please". Re-explain the same question far more simply, as you would to a curious 12-year-old: everyday words, one everyday analogy, and define any term you can't avoid. Keep both parts.` : "";
  const history = prior.length ? `\nEarlier in this chat:\n` + prior.map(m => `Q (p. ${m.page}): ${m.q}\nA: ${(m.from + " " + (m.gap || "")).slice(0, 700)}`).join("\n") + "\n" : "";
  const prompt = `You are a patient, accurate tutor helping a university student understand one page of their lecturer's material.

Lecture file: "${f.name}" (${N} pages). The student is on page ${page}.
Text extracted from page ${page}:
"""
${pageText || "(no selectable text on this page)"}
"""
${images ? "An image of this page is attached; use it for diagrams, charts, equations and anything the text misses." : ""}
${prev ? `Previous page text, for context only:\n"""\n${prev}\n"""` : ""}
${next ? `Next page text, for context only:\n"""\n${next}\n"""` : ""}
${history}
Student's question: ${question}
${modeText}

Reply with JSON only, in exactly this shape:
{"coverage": "covered" | "partial" | "thin", "from_slide": "string", "gap": "string"}

- "coverage": how well this page on its own answers the question. "covered" = a student could understand the answer from the page alone. "partial" = the page touches it but skips definitions, steps or reasoning. "thin" = the page only names it as a keyword or fragment, or doesn't cover it.
- "from_slide": what this page actually says that is relevant, restated in plain words, with key phrases quoted from the page. Add nothing from outside knowledge here. If the page says nothing relevant, say so in one sentence.
- "gap": "" when coverage is "covered" (unless told to always explain). Otherwise explain properly from your own knowledge: missing definitions, the reasoning or steps, and one short concrete example. Stay consistent with the lecture's notation, and note briefly if textbooks commonly use a different convention.
Use Markdown inside the strings: short paragraphs, bullet lists, **bold** key terms, ==double equals== around the one or two points to remember. No headings. Keep the whole reply under 350 words.
Language: write the sentences of BOTH "from_slide" and "gap" in Simplified Chinese (简体中文), never a whole part in English, but keep every technical term, symbol name and quoted slide phrase in English.
${ZT.RULES}`;
  try {
    const r = await SAMPLE.json(prompt, {images, modelTier:"default", fast:true, onText: x => live(id, chat.indexOf(msg), x.text)});
    msg.coverage = ["covered","partial","thin"].includes(r && r.coverage) ? r.coverage : "partial";
    msg.from = String((r && r.from_slide) || "The slide doesn't say anything specific about this.");
    msg.gap = String((r && r.gap) || "");
    if (mode === "beyond" && !msg.gap.trim()) msg.gap = "_The tutor had nothing to add beyond the slide for this question._";
  } catch (e) { console.warn(e); msg.error = aiError(e); }
  msg.pending = false;
  if (!msg.error) saveChat(id);
  if (ui.fileId === id){ renderTutor(); renderStrip(); }
}
$("#askForm").addEventListener("submit", e => {
  e.preventDefault();
  const v = $("#askInput").value.trim(); if (!v) return;
  $("#askInput").value = ""; autoGrow();
  askTutor(v);
});
const autoGrow = () => { const t = $("#askInput"); t.style.height = "auto"; t.style.height = Math.min(140, t.scrollHeight + 2) + "px"; };
$("#askInput").addEventListener("input", autoGrow);
$("#askInput").addEventListener("keydown", e => { if (e.key === "Enter" && !e.shiftKey){ e.preventDefault(); $("#askForm").requestSubmit(); } });

/* ---------- Study notes ---------- */
const readNotes = s => { try { const n = JSON.parse(s); return n && Array.isArray(n.topics) ? n : null; } catch (e) { return null; } };
const unfinished = n => !!n && Array.isArray(n.plan) && n.topics.length < n.plan.length;
async function renderNotes(){
  const f = curFile(), box = $("#notes");
  const gen = $("#genBtn"), dl = $("#dlBtn"), cp = $("#copyBtn"), pr = $("#printBtn"), st = $("#notesStatus");
  const fb = $("#fullBtn"); fb.disabled = !document.body.classList.contains("notesfull");
  if (!f){ box.innerHTML = `<div class="empty"><h3>Notes in your own style</h3><p>Open a lecture, then generate notes grouped by topic, with every formula, its unit and what each symbol means.</p></div>`; gen.disabled = dl.disabled = cp.disabled = pr.disabled = true; st.textContent = ""; return; }
  const ready = !!(ui.doc && ui.docFor === f.id && ui.texts[f.id]);
  const n = ui.notesBusy && ui.notesFor === f.id ? ui.notesDraft : readNotes(await Store.getNotes(f.id));
  if (curFile() !== f) return;
  const busyHere = ui.notesBusy && ui.notesFor === f.id, has = !!(n && n.topics.length);
  gen.disabled = !ready || !SAMPLE || ui.notesBusy;
  $("#genLabel").textContent = unfinished(n) ? "Continue notes" : has ? "Regenerate notes" : "Generate study notes";
  dl.disabled = cp.disabled = pr.disabled = !has || busyHere; if (has) fb.disabled = false;
  if (!busyHere) st.textContent = !SAMPLE ? (SAMPLE === null ? "Choose an AI in Settings first." : "Connecting…") : ui.notesBusy ? "Writing notes for another file…" : unfinished(n) ? `${n.topics.length} of ${n.plan.length} topics written.` : "";
  box.innerHTML = has ? ZT.notesHTML(n) : busyHere ? `<div class="thinking"><span class="spin"></span>Reading the whole lecture and planning the topics…</div>` : `<div class="empty"><h3>No notes yet for this lecture</h3><p>Generate notes from all ${f.pages} pages. Finished topics are saved one by one, so a stop never loses them.</p></div>`;
}
function setNotesFull(on){
  document.body.classList.toggle("notesfull", on);
  $("#fullLabel").textContent = on ? "Back to slides" : "Read full width";
  $("#fullBtn").setAttribute("aria-pressed", String(on));
  if (!on){ renderNotes(); setTimeout(renderStage, 60); }
  else $("#notes").parentElement.scrollTop = 0;
}
const NOTE_STYLE = `STYLE (follow exactly):
- English only. Simple English. Short phrases, not sentences.
- Write ordinary words in full. Put the full name beside every abbreviation, e.g. PSD (Power Spectral Density).
- Keep every formula and every table. Never merge a complex form and its magnitude: separate formulas.
- One symbol = one meaning.
- Explanations you add are simple: one arrow chain (cause → effect) plus at most 2 short bullets, nothing beyond the course.
- **bold** for key terms, ==double equals== around the point an exam would ask for.
${ZT.RULES}`;
const planPrompt = (name, N, pages) => `Plan study notes for the lecture "${name}" (${N} pages). Group by TOPIC, not by page order: put related formulas together even when their pages are far apart. Text of each page:

${pages}

Reply with JSON only: {"title": str, "topics": [{"heading": str, "pages": [int]}]}
- 3 to 10 topics in the best order to learn. Every page with content belongs to at least one topic. Leave out title and contents pages.
- At most 14 pages per topic; split a bigger topic into two with clear names.`;
const topicPrompt = (name, plan, t, pages, sent, done) => `Write one topic of a student's study notes from the lecture "${name}".
All topics: ${plan.map(x => x.heading).join("; ")}.
Write ONLY this topic: "${t.heading}" (pages ${t.pages.join(", ")}).
${sent.length ? `Images of pages ${sent.join(", ")} are attached in that order. Trust the image over the text for formulas, figures and handwriting.` : ""}
Text of the pages:
${pages}

${NOTE_STYLE}
${done.length ? `- These formulas are already in the notes. Do not write them again: ${done.map(f => f.tex).join(" ; ")}
- Tags used so far: ${[...new Set(done.map(f => f.tag))].join(", ")}. Reuse a tag when it means the same case.` : ""}

Reply with JSON only: {"idea": str, "blocks": [ ... ]}
"idea": one everyday sentence saying what this topic IS.
Blocks, in learning order, each with "page" (int):
{"type":"points","heading":str,"page":int,"items":[str]}
{"type":"formula","page":int,"tex":LaTeX without $,"unit":unit of the answer in plain text such as "V/m", or "-","for":what it calculates,"tag":when it applies in capitals (GENERAL if always; otherwise 1 to 3 words, e.g. LOSSLESS, PERIODIC, COAXIAL),"where":[{"sym":LaTeX without $,"meaning":str,"unit":str}],"added":true only if it is not on the slides}
{"type":"table","heading":str,"page":int,"columns":[str],"rows":[[str]]}
{"type":"trap","page":int,"text":a mistake students make}
{"type":"check","page":int,"text":an error you are sure is on the slide, and the right version}
{"type":"added","page":int,"text":a short explanation that is not on the slide}
{"type":"example","page":int,"question":str,"steps":[str],"answer":str}
- "where" must explain EVERY symbol in the formula, on both sides, even if explained before.
- Check each formula against the page and by its units before writing it.
- When two or more cases are compared, use a table with one column per case and a real formula in each cell, not words.
- Leave examples out unless the page has handwriting on it or the topic cannot be understood without one.`;
const comparePrompt = (name, F) => `These are all the formulas in a student's notes on "${name}":
${F.map(f => `- [${f.tag}] ${f.topic}: ${f.tex} (${f.for}; unit ${f.unit || "-"}; p.${f.page || "?"})`).join("\n")}

Find the cases a student mixes up (same job, different formula). Make 0 to 3 side-by-side tables from these formulas only; invent nothing.
Reply with JSON only: {"compare":[{"title":str,"line":one plain sentence saying what each case is,"cases":[str],"rows":[{"job":str,"cells":[str]}]}]}
- One column per case, one job per row, a formula in $...$ with its unit in every cell. Write "none" where a case has no such formula.
${ZT.RULES} English only.`;
async function generateNotes(){
  const f = curFile(); if (!f || !SAMPLE || !ui.doc || ui.notesBusy) return;
  const id = f.id, doc = ui.doc, texts = ui.texts[id] || [], say = m => { if (curFile() && curFile().id === id) $("#notesStatus").textContent = m; };
  const old = readNotes(await Store.getNotes(id));
  let n = unfinished(old) ? old : {v:1, title: f.name.replace(/\.pdf$/i, ""), plan: null, topics: [], compare: null};
  ui.notesBusy = true; ui.notesFor = id; ui.notesDraft = n; renderNotes();
  const block = (list, cap) => list.map(p => `=== Page ${p} ===\n${(texts[p - 1] || "").slice(0, cap) || "(no text: see the image)"}`).join("\n\n");
  try {
    if (!n.plan){
      say("Planning the topics…");
      const all = texts.map((_, i) => i + 1), cap = Math.min(3000, Math.floor(150000 / Math.max(1, all.length)));
      const r = await SAMPLE.json(planPrompt(f.name, f.pages, block(all, cap)), {modelTier:"default"});
      const plan = (Array.isArray(r.topics) ? r.topics : []).map(t => ({heading: String(t.heading || "Topic"), pages: [...new Set((t.pages || []).map(Number).filter(p => p >= 1 && p <= f.pages))].sort((a, b) => a - b)})).filter(t => t.pages.length);
      if (!plan.length) throw new Error("the AI found no topics in this file");
      n.title = String(r.title || n.title); n.plan = plan;
      n.missed = all.filter(p => texts[p - 1].length > 60 && !plan.some(t => t.pages.includes(p)));
    }
    while (n.topics.length < n.plan.length){
      const t = n.plan[n.topics.length];
      say(`Writing topic ${n.topics.length + 1} of ${n.plan.length}: ${t.heading}`);
      const images = [], sent = [];
      if (SAMPLE_LIMITS && SAMPLE_LIMITS.images) for (const p of t.pages.slice(0, SAMPLE_LIMITS.images.maxCount || 1)){ try { const b = await pageToBlob(doc, p, 1000); if (b && b.size <= (SAMPLE_LIMITS.images.maxInputBytes || Infinity)){ images.push(b); sent.push(p); } } catch (e) {} }
      const r = await SAMPLE.json(topicPrompt(f.name, n.plan, t, block(t.pages, 6000), sent, ZT.formulas(n)), {images, modelTier:"default"});
      n.topics.push({heading: t.heading, idea: String(r.idea || ""), blocks: Array.isArray(r.blocks) ? r.blocks.filter(b => b && typeof b === "object") : []});
      await Store.setNotes(id, JSON.stringify(n));
      if (curFile() && curFile().id === id) await renderNotes();
    }
    if (!n.compare){
      say("Comparing the formulas side by side…");
      const F = ZT.formulas(n);
      if (F.length > 3){ try { const r = await SAMPLE.json(comparePrompt(f.name, F), {modelTier:"default"}); n.compare = Array.isArray(r.compare) ? r.compare.slice(0, 3) : []; } catch (e) { console.warn(e); } }
      await Store.setNotes(id, JSON.stringify(n));
    }
    ui.notesBusy = false;
    if (curFile() && curFile().id === id){ await renderNotes(); say(n.missed && n.missed.length ? `Notes ready. Not covered: p. ${n.missed.join(", ")}.` : "Notes ready."); }
  } catch (e) {
    console.warn(e); ui.notesBusy = false;
    if (curFile() && curFile().id === id){ await renderNotes(); $("#notes").insertAdjacentHTML("afterbegin", `<div class="err" style="margin-bottom:12px">${esc(aiError(e).replace("The tutor couldn't answer", "Couldn't finish the notes"))}${n.topics.length ? " Finished topics are saved. Press Continue notes to go on." : ""}</div>`); }
  }
}
async function downloadNotes(){
  const f = curFile(); if (!f) return;
  const n = readNotes(await Store.getNotes(f.id)); if (!n || !DOWNLOADS) return;
  await DOWNLOADS.save({filename: f.name.replace(/\.pdf$/i, "") + " - study notes.md", data: ZT.notesMD(n)});
}
function printNotes(){ const was = document.body.classList.contains("notesfull"); if (!was) setNotesFull(true); setTimeout(() => { window.print(); if (!was) setNotesFull(false); }, 80); }
async function copyNotes(){
  const f = curFile(); if (!f) return;
  const n = readNotes(await Store.getNotes(f.id)); if (!n) return; const text = ZT.notesMD(n);
  try { await navigator.clipboard.writeText(text); toast("Notes copied."); }
  catch (e) { const r = document.createRange(); r.selectNodeContents($("#notes")); const s = getSelection(); s.removeAllRanges(); s.addRange(r); toast("Notes selected — press Ctrl+C (⌘C) to copy."); }
}

/* ---------- Actions ---------- */
document.addEventListener("click", e => {
  const a = e.target.closest("[data-action]"); if (!a) return;
  const act = a.dataset.action, id = a.dataset.id;
  switch (act){
    case "new-subject": ui.adding = {kind:"subject"}; ui.confirm = null; renderLib(); break;
    case "add-topic": ui.adding = {kind:"topic", sid:id}; ui.confirm = null; ui.closed.delete(id); renderLib(); break;
    case "cancel-add": ui.adding = null; renderLib(); break;
    case "toggle": if (e.target.closest(".iconbtn")) break; ui.closed.has(id) ? ui.closed.delete(id) : ui.closed.add(id); renderLib(); break;
    case "browse": e.stopPropagation(); if (!Store.ready){ toast("Your library is still loading."); break; } uploadTarget = id; $("#fileInput").click(); break;
    case "open": if (e.target.closest(".iconbtn")) break; openFile(id); break;
    case "ask-del": e.stopPropagation(); ui.confirm = {kind:a.dataset.kind, id}; ui.adding = null; renderLib(); break;
    case "cancel-del": ui.confirm = null; renderLib(); break;
    case "do-del": doDelete(); break;
    case "prev": goPage(ui.page - 1); break;
    case "next": goPage(ui.page + 1); break;
    case "goto": goPage(+a.dataset.p); break;
    case "view": ui.view = a.dataset.view; renderViewerHead(); renderStage(); break;
    case "notes-full": setNotesFull(!document.body.classList.contains("notesfull")); break;
    case "note-page": { const p = +a.dataset.p; if (document.body.classList.contains("notesfull")) setNotesFull(false); goPage(p); if (window.innerWidth <= 1180) $("#viewerCol").scrollIntoView({block: "start", behavior: "smooth"}); toast("Showing page " + p + "."); break; }
    case "tab": if (a.dataset.tab !== "notes" && document.body.classList.contains("notesfull")) setNotesFull(false); ui.tab = a.dataset.tab; for (const t of ["tutor","notes"]){ $("#tab-" + t).setAttribute("aria-selected", String(t === ui.tab)); $("#pane-" + t).hidden = t !== ui.tab; } if (ui.tab === "notes") renderNotes(); break;
    case "suggest": askTutor(a.dataset.q); break;
    case "simpler": case "beyond": { const f = curFile(); const m = f && (ui.chats[f.id] || [])[+a.dataset.i]; if (m) askTutor(m.q, act, m.page); break; }
    case "gen-notes": generateNotes(); break;
    case "download": downloadNotes(); break;
    case "copy-notes": copyNotes(); break;
    case "print-notes": printNotes(); break;
    case "close-modal": $("#overlayRoot").innerHTML = ""; break;
    case "theme": setTheme(a.dataset.v); break;
    case "about": showGate("info"); break;
    case "g-agree": lsSet("zt.slides.disclaimer", DISC_V); hideGate(); break;
    case "g-close": hideGate(); break;
    case "g-disagree": showGate("declined"); break;
    case "g-again": showGate("ask"); break;
    case "zin": setZoom(ui.zoom * 1.25); break;
    case "zout": setZoom(ui.zoom / 1.25); break;
    case "zfit": setZoom(1); break;
    case "expand": setExpanded(!document.body.classList.contains("expanded")); break;
    case "auto-explain": autoExplain(); break;
    case "copy-ans": copyAnswer(+a.dataset.i); break;
    case "ask-clear": ui.confirmClear = true; renderTutorTools(); break;
    case "cancel-clear": ui.confirmClear = false; renderTutorTools(); break;
    case "clear-chat": { const f = curFile(); ui.confirmClear = false; if (f){ ui.chats[f.id] = []; if (!f.example) Store.delKV("chat_" + f.id); renderTutor(); renderStrip(); toast("Chat cleared."); } break; }
    case "close-modal-bg": if (e.target === a) $("#overlayRoot").innerHTML = ""; break;
  }
});
document.addEventListener("keydown", e => {
  if (!$("#gate").hidden){ if (e.key === "Escape" && $("#gate").querySelector('[data-action="g-close"]')) hideGate(); return; }
  if (e.key === "Escape" && $("#overlayRoot").innerHTML){ $("#overlayRoot").innerHTML = ""; return; }
  if (e.key === "Escape" && document.body.classList.contains("notesfull")){ setNotesFull(false); return; }
  if (e.key === "Escape" && document.body.classList.contains("expanded")){ setExpanded(false); return; }
  const tag = (e.target.tagName || "").toLowerCase();
  if ((e.key === "Enter" || e.key === " ") && e.target.matches && e.target.matches('[role="button"][data-action]')){ e.preventDefault(); e.target.click(); return; }
  if (tag === "input" || tag === "textarea" || tag === "select") return;
  if (document.body.classList.contains("notesfull")) return;
  if (e.key === "ArrowRight" || e.key === "PageDown") goPage(ui.page + 1);
  if (e.key === "ArrowLeft" || e.key === "PageUp") goPage(ui.page - 1);
});
document.addEventListener("change", e => {
  if (e.target.id === "pageInput") goPage(parseInt(e.target.value, 10) || ui.page);
  else if (e.target.id === "fileName"){ const f = curFile(), v = e.target.value.trim(); if (f && !f.example){ if (v){ f.name = v; Store.save(); renderLib(); renderTutorCtx(); toast("Renamed."); } else e.target.value = f.name; } }
  else if (e.target.id === "autoSw"){ ui.autoOn = e.target.checked; lsSet("zt.slides.autoexplain", ui.autoOn ? "1" : "0"); if (ui.autoOn){ toast("Auto-explain is on. Each new page you stay on for 2 seconds uses your AI plan."); scheduleAuto(); } else clearTimeout(ui.autoTimer); }
});
document.addEventListener("submit", e => {
  const form = e.target.closest("[data-form]"); if (!form) return;
  e.preventDefault();
  const inp = form.querySelector("input"); const name = inp.value.trim(); if (!name) return;
  if (form.dataset.form === "subject"){ const s = {id: uid(), name, topics: []}; Store.lib.subjects.push(s); ui.adding = {kind:"topic", sid:s.id}; }
  else { const s = Store.lib.subjects.find(x => x.id === form.dataset.sid); if (s){ s.topics.push({id: uid(), name, files: []}); } ui.adding = null; }
  Store.save(); renderLib();
});
async function doDelete(){
  const c = ui.confirm; if (!c) return; ui.confirm = null;
  const filesToDrop = [];
  if (c.kind === "subject"){
    if (c.id === EXAMPLE.id){ Store.lib.hideExample = true; filesToDrop.push(...EXAMPLE.topics[0].files); }
    else { const i = Store.lib.subjects.findIndex(s => s.id === c.id); if (i >= 0){ for (const t of Store.lib.subjects[i].topics) filesToDrop.push(...t.files); Store.lib.subjects.splice(i, 1); } }
  } else if (c.kind === "topic"){
    for (const s of Store.lib.subjects){ const i = s.topics.findIndex(t => t.id === c.id); if (i >= 0){ filesToDrop.push(...s.topics[i].files); s.topics.splice(i, 1); } }
  } else {
    for (const s of Store.lib.subjects) for (const t of s.topics){ const i = t.files.findIndex(f => f.id === c.id); if (i >= 0){ filesToDrop.push(t.files[i]); t.files.splice(i, 1); } }
  }
  Store.save();
  if (filesToDrop.some(f => f.id === ui.fileId)){
    clearTimeout(ui.autoTimer); if (document.body.classList.contains("notesfull")) setNotesFull(false); ui.fileId = null; if (ui.doc) try { ui.doc.destroy(); } catch (e) {} ui.doc = null; ui.docFor = null;
    renderViewerHead(); renderStage(); renderTutor(); renderNotes();
  }
  renderLib();
  for (const f of filesToDrop){ delete ui.chats[f.id]; delete ui.texts[f.id]; if (!f.example) Store.dropFile(f); }
  toast(c.kind === "file" ? "File deleted." : c.kind === "topic" ? "Topic deleted." : "Subject deleted.");
}
let rsTimer; new ResizeObserver(() => { clearTimeout(rsTimer); rsTimer = setTimeout(() => { if (ui.view === "page") renderStage(); }, 150); }).observe($("#stage"));

/* ---------- Zoom and pan ---------- */
let zoomT;
function setZoom(z, now){
  z = Math.max(.5, Math.min(5, z)); if (Math.abs(z - 1) < .04) z = 1;
  ui.zoom = z; const zp = $("#zp"); if (zp) zp.textContent = Math.round(z * 100) + "%";
  clearTimeout(zoomT); zoomT = setTimeout(() => { ui.keepScroll = true; renderStage(); }, now ? 0 : 140);
}
$("#stage").addEventListener("wheel", e => { if ((!e.ctrlKey && !e.metaKey) || ui.view !== "page" || !curFile()) return; e.preventDefault(); setZoom(ui.zoom * Math.exp(-e.deltaY * .0025)); }, {passive: false});
let pinch = null;
$("#stage").addEventListener("touchstart", e => { if (e.touches.length === 2 && ui.view === "page") pinch = {d: Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY), z: ui.zoom}; }, {passive: true});
$("#stage").addEventListener("touchmove", e => { if (!pinch || e.touches.length !== 2) return; e.preventDefault(); const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); pinch.next = Math.max(.5, Math.min(5, pinch.z * d / pinch.d)); const zp = $("#zp"); if (zp) zp.textContent = Math.round(pinch.next * 100) + "%"; }, {passive: false});
$("#stage").addEventListener("touchend", e => { if (pinch && e.touches.length < 2){ if (pinch.next) setZoom(pinch.next, true); pinch = null; } });
let pan = null;
$("#stage").addEventListener("pointerdown", e => { const st = $("#stage"); if (ui.zoom <= 1 || ui.view !== "page" || e.pointerType === "touch" || e.button !== 0 || e.target.closest("button")) return; pan = {x: e.clientX, y: e.clientY, l: st.scrollLeft, t: st.scrollTop}; st.classList.add("panning"); try { st.setPointerCapture(e.pointerId); } catch (x) {} });
$("#stage").addEventListener("pointermove", e => { if (!pan) return; const st = $("#stage"); st.scrollLeft = pan.l - (e.clientX - pan.x); st.scrollTop = pan.t - (e.clientY - pan.y); });
const endPan = () => { pan = null; $("#stage").classList.remove("panning"); };
$("#stage").addEventListener("pointerup", endPan); $("#stage").addEventListener("pointercancel", endPan);

/* ---------- Full screen: slide and tutor side by side, with a draggable divider ---------- */
function setExpanded(on){
  document.body.classList.toggle("expanded", on);
  if (on){ try { const r = document.documentElement.requestFullscreen && document.documentElement.requestFullscreen(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
  else if (document.fullscreenElement){ try { const r = document.exitFullscreen(); if (r && r.catch) r.catch(() => {}); } catch (e) {} }
  renderViewerHead(); setTimeout(renderStage, 60);
}
document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && document.body.classList.contains("expanded")) setExpanded(false); });
let drag = null;
const setTW = px => { const cols = $(".cols"), W = cols.getBoundingClientRect().width; px = Math.max(300, Math.min(W - 360, px)); cols.style.setProperty("--tw", Math.round(px) + "px"); };
$("#divider").addEventListener("pointerdown", e => { drag = {right: $(".cols").getBoundingClientRect().right}; try { $("#divider").setPointerCapture(e.pointerId); } catch (x) {} e.preventDefault(); });
$("#divider").addEventListener("pointermove", e => { if (drag) setTW(drag.right - e.clientX - 6); });
$("#divider").addEventListener("pointerup", () => { if (drag){ drag = null; renderStage(); } });
$("#divider").addEventListener("keydown", e => { if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return; e.preventDefault(); const cur = $(".panel-col").getBoundingClientRect().width; setTW(cur + (e.key === "ArrowLeft" ? 40 : -40)); renderStage(); });

/* ---------- Theme: Auto follows Claude or the computer ---------- */
function setTheme(v){
  v = v === "light" || v === "dark" ? v : "auto";
  if (v === "auto") document.documentElement.removeAttribute("data-user-theme"); else document.documentElement.setAttribute("data-user-theme", v);
  lsSet("zt.theme", v);
  document.querySelectorAll("#themeSeg button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.v === v)));
}
setTheme(lsGet("zt.theme") || "auto");

/* ---------- About & disclaimer ---------- */
const DISC_V = "1";
const ABOUT = `<p><b>Slides</b> helps you study from your own lecture PDFs: ask about any page, and make notes in your own style.</p>
  <ul>
    <li>Blue <b>From your slide</b> is what your lecturer wrote. Yellow <b>Filling the gap</b> is the AI's own explanation.</li>
    <li>In the notes, a red <b>! check</b> line means a symbol is not explained, or the slide may have an error.</li>
    <li>AI features use the AI you chose in Settings and count toward that plan's limits.</li>
  </ul>`;
const DISC = `<div class="disc"><b>Disclaimer:</b> ZincTutor is a study aid, not an official course resource. It simply speeds up what many students already do: paste a slide into an AI chat and ask what it means. Its AI explanations can contain mistakes, so check anything important against your lecture materials, textbook or lecturer. Your files stay in this browser; the pages you ask about are sent to the AI you chose. ZincTutor is not affiliated with or endorsed by the university. Follow the university's rules on using AI in your coursework.</div>`;
function showGate(mode){
  const g = $("#gate");
  g.innerHTML = mode === "declined"
    ? `<div class="gcard"><h3 id="gTitle">ZincTutor can't be used without agreeing</h3><p>That's fine. You can close this page now.</p><p style="color:var(--muted)">Changed your mind? Read it again.</p><div class="acts"><button class="btn" data-action="g-again">Read it again</button></div></div>`
    : `<div class="gcard"><h3 id="gTitle">${mode === "info" ? "About Slides" : "Before you use Slides"}</h3>${ABOUT}${DISC}<div class="acts">${mode === "info" ? `<button class="btn primary" data-action="g-close">Close</button>` : `<button class="btn" data-action="g-disagree">I don't agree</button><button class="btn primary" data-action="g-agree">I understand and agree</button>`}</div></div>`;
  g.hidden = false; const b = g.querySelector(".btn.primary") || g.querySelector(".btn"); b && b.focus();
}
function hideGate(){ $("#gate").hidden = true; $("#gate").innerHTML = ""; }
if (lsGet("zt.slides.disclaimer") !== DISC_V) showGate("ask");

/* ---------- AI status ---------- */
function setAIChip(){
  const c = $("#aiChip"), t = $("#aiText");
  c.className = "chip " + (SAMPLE ? "cloud" : SAMPLE === null ? "err" : "");
  t.textContent = SAMPLE ? "AI ready" : SAMPLE === null ? "AI off · see Settings" : "Connecting to AI…";
}
setAIChip();

$("#askInput").addEventListener("focus", () => ZAI.prepare());

/* ---------- Boot ---------- */
renderLib(); renderViewerHead(); renderStage(); renderTutor(); renderNotes(); setSaveChip();
if (!new URLSearchParams(location.search).get("file")) openFile(EXAMPLE.topics[0].files[0].id);
(async () => {
  const want = new URLSearchParams(location.search), wantId = want.get("file");
  const cl = window.ZC;
  const capP = (cl && typeof cl.use === "function")
    ? Promise.all([cl.use("sample").catch(() => null), cl.use("downloads").catch(() => null)])
    : Promise.resolve([null, null]);
  capP.then(async ([s, d]) => {
    SAMPLE = s; DOWNLOADS = d;
    if (s){ try { SAMPLE_LIMITS = await s.limits(); } catch (e) { SAMPLE_LIMITS = null; } ZAI.prepare(); }
    setAIChip(); renderTutor(); renderNotes(); scheduleAuto();
  });
  if (window.ZS) await ZS.start("slides");
  await Store.init();
  if (Store.lib.hideExample && ui.fileId === EXAMPLE.topics[0].files[0].id){ ui.fileId = null; ui.doc = null; ui.docFor = null; renderViewerHead(); renderStage(); renderTutor(); renderNotes(); }
  renderLib();
  if (wantId){ await openFile(findFile(wantId) ? wantId : EXAMPLE.topics[0].files[0].id); if (want.get("page")) goPage(+want.get("page")); }
})();
})();
