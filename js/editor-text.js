/* editor-text.js – עיצוב של חלק מתוך תיבת טקסט: מה שמסומן, ורק הוא.
   מילים: גודל, פונט, ריווח אותיות, צל. פסקאות / שורות: ריווח שורות, רווח אחרי הפסקה, יישור.
   הערכים נשמרים כמשתני CSS על המילים (--w-…) או על הפסקאות (--b-…); הכללים שלהם ב-style.css. */

export const WORD = { s: "--w-s", font: "--w-f", ls: "--w-l", tsh: "--w-h" };
export const BLOCK = { lh: "--b-l", ps: "--b-s" };
const PARTS = "p, h2, h3, li";

const get = (el, prop) => el.style?.getPropertyValue(prop).trim() || "";
const isLine = n => n.nodeType === 1 && n.tagName === "SPAN" && n.style.display === "block";
const changed = el => el.dispatchEvent(new Event("input", { bubbles: true }));

// The marked part of a text, or null when nothing (or only spaces) is marked.
export function marked(el, range) {
  if (!range) { const s = getSelection(); range = s.rangeCount ? s.getRangeAt(0) : null; }
  return range && !range.collapsed && el.contains(range.startContainer) && el.contains(range.endContainer) && range.toString().trim() ? range : null;
}
export const isAll = (el, range) => range.toString().replace(/\s+/g, "") === el.textContent.replace(/\s+/g, "");

// Does the range really cover something of this node? (marking a whole paragraph also touches the start of the next)
function covers(range, node, spaces = false) {
  if (!range.intersectsNode(node)) return false;
  if (range.collapsed) return true;
  const r = document.createRange();
  r.selectNodeContents(node);
  if (range.compareBoundaryPoints(Range.START_TO_START, r) > 0) r.setStart(range.startContainer, range.startOffset);
  if (range.compareBoundaryPoints(Range.END_TO_END, r) < 0) r.setEnd(range.endContainer, range.endOffset);
  return !!(spaces ? r.toString() : r.toString().trim());
}
function select(first, last) {
  const r = document.createRange();
  r.setStart(first, 0);
  r.setEnd(last, last.length);
  const s = getSelection();
  s.removeAllRanges();
  s.addRange(r);
}
// run something that moves text around, and put the marking / cursor back where it was
function keepSelection(range, fn) {
  const { startContainer: a, startOffset: i, endContainer: b, endOffset: j } = range;
  const res = fn();
  try {
    const r = document.createRange();
    r.setStart(a, i);
    r.setEnd(b, j);
    const s = getSelection();
    s.removeAllRanges();
    s.addRange(r);
  } catch { /* the text changed meanwhile */ }
  return res;
}

/* ---------- words ---------- */

function textNodes(el, range) {
  const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), all = [];
  for (let n = w.nextNode(); n; n = w.nextNode()) {
    if (!covers(range, n, true) || n.parentElement.closest("a.button")) continue;
    if (!n.data.trim() && n.parentElement.querySelector(`:scope > :is(${PARTS}, ul, ol)`)) continue; // only the space between paragraphs
    all.push(n);
  }
  const { startContainer: a, startOffset: i, endContainer: b, endOffset: j } = range;
  return all.map(n => { // cut off what isn't marked at both ends
    if (n === b && j < n.length) n.splitText(j);
    return n === a && i > 0 ? n.splitText(i) : n;
  });
}
const holder = (el, n, prop) => { for (let p = n.parentElement; p && p !== el; p = p.parentElement) if (get(p, prop)) return p; return null; };
const unwrap = s => { if (s.tagName === "SPAN" && !s.getAttribute("style")?.trim()) s.replaceWith(...s.childNodes); };
// leave only this text inside a styled wrapper; the rest keeps the wrapper's look
function isolate(wrap, node) {
  const part = (from, to) => {
    const r = document.createRange();
    from(r); to(r);
    const f = r.extractContents();
    return f.textContent || f.querySelector("br") ? f : null;
  };
  const after = part(r => r.setStartAfter(node), r => r.setEndAfter(wrap));
  if (after) wrap.after(after);
  const before = part(r => r.setStartBefore(wrap), r => r.setEndBefore(node));
  if (before) wrap.before(before);
}
function tidy(el) { // no empty wrappers, and neighbours with the same look become one
  el.querySelectorAll("span").forEach(s => { if (!s.textContent && !s.querySelector("br")) s.remove(); else unwrap(s); });
  for (const s of [...el.querySelectorAll("span[style]")]) {
    if (!s.isConnected || isLine(s) || get(s, "--g1")) continue;
    for (let n = s.nextSibling; n?.nodeType === 1 && n.tagName === "SPAN" && n.getAttribute("style") === s.getAttribute("style"); n = s.nextSibling) { s.append(...n.childNodes); n.remove(); }
  }
}
// value: text, or a function of the present value; "" = like the rest of the text
export function setWords(el, range, prop, value) {
  const nodes = textNodes(el, range);
  if (!nodes.length) return;
  for (const n of nodes) {
    let w = holder(el, n, prop);
    const v = typeof value === "function" ? value(w ? get(w, prop) : "") : value;
    for (; w; w = holder(el, n, prop)) {
      if (w.textContent !== n.data) isolate(w, n);
      w.style.removeProperty(prop);
      unwrap(w);
    }
    if (v === "") continue;
    const p = n.parentElement;
    if (p !== el && p.tagName === "SPAN" && !isLine(p) && p.childNodes.length === 1) p.style.setProperty(prop, v);
    else { const s = document.createElement("span"); s.style.setProperty(prop, v); n.before(s); s.append(n); }
  }
  tidy(el);
  select(nodes[0], nodes[nodes.length - 1]);
  changed(el);
}
export const clearWords = (el, prop) => { el.querySelectorAll("[style]").forEach(x => { x.style.removeProperty(prop); unwrap(x); }); };

/* ---------- paragraphs and lines ---------- */

// The paragraphs (long text) or lines (title, short text) a range touches. Loose lines become elements of their own.
function partsIn(el, range) {
  const long = el.dataset.t === "html";
  // a line that was broken in two with Enter: two lines
  for (const s of [...el.children]) {
    if (!isLine(s) || ![...s.childNodes].some(n => n.nodeName === "BR")) continue;
    let line = s.cloneNode(false);
    const lines = [line];
    for (const n of [...s.childNodes]) { if (n.nodeName === "BR") { line = s.cloneNode(false); lines.push(line); } else line.append(n); }
    s.replaceWith(...lines.filter(x => x.childNodes.length));
  }
  const out = long ? [...el.querySelectorAll(PARTS)].filter(b => !b.querySelector(PARTS) && covers(range, b)) : [];
  let group = [];
  const flush = br => {
    const g = group;
    group = [];
    if (!g.some(n => n.textContent.trim()) || !g.some(n => covers(range, n))) return;
    const w = document.createElement(long ? "p" : "span");
    if (!long) w.style.display = "block";
    g[0].before(w);
    w.append(...g);
    br?.remove();
    out.push(w);
  };
  for (const n of [...el.childNodes]) {
    if (n.nodeName === "BR") flush(n);
    else if (isLine(n)) { flush(); if (covers(range, n)) out.push(n); }
    else if (n.nodeType === 1 && /^(P|DIV|H\d|UL|OL)$/.test(n.tagName)) flush();
    else group.push(n);
  }
  flush();
  return out.sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}
const allParts = el => (el.dataset.t === "html" ? [...el.querySelectorAll(PARTS)].filter(b => !b.querySelector(PARTS)) : [...el.children].filter(isLine));
// Which gaps a marking means: between the marked paragraphs; with one marked – the gap after it (the last one: before it).
function gapOwners(el, parts) {
  if (parts.length > 1) return parts.slice(0, -1);
  const all = allParts(el), i = all.indexOf(parts[0]);
  return i > 0 && i === all.length - 1 ? [all[i - 1]] : parts;
}
export function setParts(el, range, prop, value) {
  keepSelection(range, () => {
    const parts = partsIn(el, range);
    for (const p of prop === BLOCK.ps ? gapOwners(el, parts) : parts) { if (value === "") p.style.removeProperty(prop); else p.style.setProperty(prop, value); }
  });
  changed(el);
}
export function alignParts(el, range, v) {
  keepSelection(range, () => partsIn(el, range).forEach(p => { p.style.textAlign = v; }));
  changed(el);
}

/* ---------- what the marked part has now ---------- */

// → a value, "" (like the rest), or null when the marked parts differ
export function valueOf(el, range, prop) {
  let vals;
  if (Object.values(BLOCK).includes(prop)) {
    const parts = allParts(el).filter(p => covers(range, p));
    vals = (prop === BLOCK.ps && parts.length ? gapOwners(el, parts) : parts).map(p => get(p, prop));
  } else {
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    vals = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) if (n.data.trim() && covers(range, n)) { const h = holder(el, n, prop); vals.push(h ? get(h, prop) : ""); }
  }
  const set = new Set(vals);
  return set.size > 1 ? null : vals[0] ?? "";
}
