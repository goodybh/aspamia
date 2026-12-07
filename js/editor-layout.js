/* editor-layout.js – עיצוב חופשי במצב העריכה:
   בחירת אלמנט, גרירה למקום חדש, שינוי גודל, שכבות (קדימה/אחורה), מחיקה/הסתרה,
   חיתוך תמונות (הזזה וזום), והוספת טקסט / תמונה / כפתור לכל אזור.
   הכול נשמר ב-content/layout.json (ראו הסבר ב-site.js). */

let C, A; // context from editor.js, window.ASPAMIA

const SNAP = 7; // px on screen
const U_LABEL = {
  logo: "הלוגו", quote: "הציטוט", source: "מקור הציטוט", tagline: "שורת המשנה", intro: "טקסט הפתיחה",
  title: "הכותרת", subtitle: "משפט התיאור", body: "התוכן", desc: "התיאור", lead: "התמונה",
};
const uLabel = l => U_LABEL[l] || (/^img(\d+)$/.test(l) ? `תמונה ${+l.slice(3) + 1}` : l.startsWith("x-") ? "אלמנט שהוספתם" : l);
const desk = () => innerWidth >= A.FREE_MIN;
const round = n => Math.round(n);

/* ---------- layout data ---------- */

const L = () => A.files.layout || (A.files.layout = {});
const fzOf = u => u?.closest(".fz");
const cidOf = u => fzOf(u)?.dataset.free;
const areaOf = cid => L()[cid] || (L()[cid] = {});
const peekItem = u => L()[cidOf(u)]?.items?.[u.dataset.u] || {};
function itemOf(u) {
  const a = areaOf(cidOf(u));
  a.items ||= {};
  return (a.items[u.dataset.u] ||= {});
}
const isFree = u => !!fzOf(u)?.classList.contains("on") && desk();
const scaleOf = fz => +fz.style.getPropertyValue("--fs") || 1;
const save = key => C.touch("layout", key);
const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

// Past events added outside the editor have no id yet; give one before saving a layout for them.
function stableCid(fz) {
  const cid = fz.dataset.free;
  const m = cid.match(/^past-i(\d+)$/);
  if (!m) return cid;
  const ev = A.files["past-events"]?.events?.[+m[1]];
  if (!ev) return cid;
  ev.id ||= newId();
  const nc = `past-${ev.id}`;
  if (L()[cid]) { L()[nc] = L()[cid]; delete L()[cid]; }
  fz.dataset.free = nc;
  C.touch("past-events");
  return nc;
}

// The element's own box (images zoomed with transform report a bigger box).
function unitRect(u) {
  const r = u.getBoundingClientRect();
  const it = peekItem(u), z = u.tagName === "IMG" ? Math.max(1, +it.zoom || 1) : 1;
  if (z === 1) return r;
  const fx = (it.fx ?? 50) / 100, fy = (it.fy ?? 50) / 100;
  const w = r.width / z, hgt = r.height / z;
  return { left: r.left - fx * w * (1 - z), top: r.top - fy * hgt * (1 - z), width: w, height: hgt,
    right: 0, bottom: 0 };
}

/* ---------- turning an area into a free canvas ---------- */

function makeFree(fz) {
  if (fz.classList.contains("on")) return true;
  if (!desk()) { C.toast("הזזה ושינוי גודל חופשיים עובדים במסך של מחשב. בטלפון האלמנטים מסודרים אחד מתחת לשני."); return false; }
  const cid = stableCid(fz);
  const host = fz.parentElement, cs = getComputedStyle(host);
  const pl = parseFloat(cs.paddingLeft), pr = parseFloat(cs.paddingRight), pt = parseFloat(cs.paddingTop);
  const hr = host.getBoundingClientRect();
  const contentW = host.clientWidth - pl - pr;
  const W = round(Math.min(contentW, 1200));
  const x0 = hr.left + host.clientLeft + pl + (contentW - W) / 2;
  const y0 = hr.top + host.clientTop + pt;
  const a = areaOf(cid);
  a.items ||= {};
  // the canvas takes the area's whole height, so nothing jumps when it switches to free positions
  let bottom = Math.max(40, host.clientHeight - pt - parseFloat(cs.paddingBottom));
  for (const u of fz.querySelectorAll("[data-u]")) {
    if (u.closest(".fz") !== fz || u.hidden) continue;
    const r = unitRect(u);
    const it = (a.items[u.dataset.u] ||= {});
    it.x = round(r.left - x0); it.y = round(r.top - y0); it.w = round(r.width);
    if (u.tagName === "IMG") it.h = round(r.height); else delete it.h;
    bottom = Math.max(bottom, it.y + r.height);
  }
  Object.assign(a, { free: true, W, H: round(bottom) });
  A.applyLayout(host);
  return true;
}

function resetArea(fz) {
  const a = L()[fz.dataset.free];
  if (!a) return;
  delete a.free; delete a.W; delete a.H;
  for (const it of Object.values(a.items || {})) { delete it.x; delete it.y; delete it.w; delete it.h; delete it.z; }
  save();
  C.rerender();
}

/* ---------- selection frame + its toolbar ---------- */

let box, sel = null, selKey = null, mode = null; // mode: "crop" | null

export function initLayout(ctx) {
  C = ctx; A = ctx.A;
  box = C.h(`<div id="ed-sel" hidden dir="rtl">
    <span class="ed-hd" data-hd="w"></span><span class="ed-hd" data-hd="e"></span>
    <span class="ed-hd ed-img-only" data-hd="s"></span><span class="ed-hd ed-img-only" data-hd="se"></span><span class="ed-hd ed-img-only" data-hd="sw"></span>
    <div class="ed-sel-bar" contenteditable="false"></div>
  </div>`);
  document.body.append(box);
  box.addEventListener("pointerdown", onBoxDown);
  box.addEventListener("click", onBarClick);
  box.addEventListener("input", onBarInput);
  box.addEventListener("wheel", onWheel, { passive: false });

  document.addEventListener("focusin", e => {
    if (box.contains(e.target)) return;
    const u = e.target.closest?.("[data-u]");
    if (u && u.closest(".fz")) select(u);
  });
  document.addEventListener("pointerdown", e => {
    const t = e.target;
    if (!sel || box.contains(t) || t.closest?.("[data-u], #ed-tb, #ed-bgpane, .ed-modal-back, #ed-bar, .ed-fz-bar, .ed-fz-h, .ed-toast")) return;
    deselect();
  }, true);
  document.addEventListener("pointerdown", onImgDown, true);
  document.addEventListener("click", onAreaBarClick);
  document.addEventListener("keydown", onKey);
  addEventListener("scroll", draw, { passive: true });
  addEventListener("resize", () => { A.fitFree(); draw(); });
  document.addEventListener("input", e => { if (e.target.closest?.(".fz.on")) { A.fitFree(); draw(); } });
}

export function select(u) {
  if (sel !== u) mode = null;
  sel = u;
  selKey = { cid: cidOf(u), label: u.dataset.u };
  draw();
}
export function deselect() {
  if (mode === "crop") endCrop();
  sel = null; selKey = null; mode = null;
  box.hidden = true;
}
export const selectImage = img => select(img);

// After a re-render the page has new elements: find the selected one again.
export function refresh() {
  decorateAreas();
  if (!selKey) return draw();
  const u = document.querySelector(`[data-free="${selKey.cid}"] [data-u="${selKey.label}"]`);
  if (u && !u.hidden) { sel = u; draw(); } else deselect();
}

function draw() {
  if (!sel || !sel.isConnected || sel.hidden) { box.hidden = true; return; }
  const r = unitRect(sel);
  const free = isFree(sel), img = sel.tagName === "IMG";
  box.hidden = false;
  Object.assign(box.style, { left: `${r.left + scrollX}px`, top: `${r.top + scrollY}px`, width: `${r.width}px`, height: `${r.height}px` });
  box.classList.toggle("img", img);
  box.classList.toggle("desk", desk());
  box.classList.toggle("crop", mode === "crop");
  const bar = box.querySelector(".ed-sel-bar");
  const key = [free, img, mode, desk(), sel.dataset.u].join("|");
  if (bar.dataset.key !== key) { bar.dataset.key = key; bar.innerHTML = barHTML(free, img); }
  // Keep this toolbar on screen and clear of the text toolbar (which sits above or below the element).
  bar.style.top = bar.style.bottom = "";
  const tb = document.getElementById("ed-tb");
  const tr = tb && !tb.hidden && sel.isContentEditable ? tb.getBoundingClientRect() : null;
  const tbBelow = tr && tr.top >= r.top + r.height - 4;
  const below = (tbBelow ? tr.bottom : r.top + r.height) + 52 < innerHeight;
  bar.classList.toggle("above", !below);
  if (below && tbBelow) bar.style.top = `${tr.bottom - r.top + 6}px`;
  if (!below && tr && !tbBelow) bar.style.bottom = `${r.top + r.height - tr.top + 6}px`;
}
export const redraw = () => sel && draw();

function listInfo(u) {
  const { f, k } = u.dataset;
  if (!f || !k) return null;
  const parts = k.split("."), last = parts.pop();
  const list = C.getPath(A.files[f], parts.join("."));
  return /^\d+$/.test(last) && Array.isArray(list) ? { f, listKey: parts.join("."), list, i: +last } : null;
}

function barHTML(free, img) {
  if (mode === "crop") {
    const it = peekItem(sel);
    return `<span class="ed-sel-hint">גררו את התמונה כדי לבחור מה יופיע</span>
      <label>זום <input type="range" data-crop="zoom" min="1" max="3" step="0.05" value="${it.zoom || 1}"></label>
      <button type="button" data-b="crop-reset">איפוס</button>
      <button type="button" data-b="crop-done" class="ed-primary">סיום</button>`;
  }
  const li = img ? listInfo(sel) : null;
  const extra = sel.dataset.u.startsWith("x-");
  let size = "";
  if (img && !free) { // the simple size slider, while the area still has its regular layout
    const box2 = li ? sel.closest("[data-t=imgs]") : null;
    const st = (li ? C.getPath(A.files[li.f], `${li.listKey}__style`) : C.getPath(A.files[sel.dataset.f], `${sel.dataset.k}__style`)) || {};
    if (li && box2) size = `<label>גובה <input type="range" data-size="h" min="120" max="700" step="10" value="${st.h || (box2.classList.contains("gallery") ? 400 : 340)}"></label>`;
    else if (!extra) size = `<label>רוחב <input type="range" data-size="w" min="10" max="100" step="5" value="${st.w || 100}"></label>`;
  }
  return `${desk() ? `<button type="button" data-b="move" class="ed-move" title="גררו כדי להזיז">✥ הזזה</button>` : ""}
    ${img ? `<button type="button" data-b="replace">🖼 החלפה</button><button type="button" data-b="crop">✂ חיתוך</button>` : ""}
    ${li && !free ? `<button type="button" data-b="prev" title="להזיז ימינה">→</button><button type="button" data-b="next" title="להזיז שמאלה">←</button>` : ""}
    ${free ? `<button type="button" data-b="front" title="להביא קדימה">⬆ קדימה</button><button type="button" data-b="back" title="לשלוח אחורה">⬇ אחורה</button>` : ""}
    ${size}
    <button type="button" data-b="delete" class="ed-danger">🗑 מחיקה</button>`;
}

/* ---------- toolbar actions ---------- */

async function onBarClick(e) {
  const b = e.target.closest("[data-b]");
  if (!b || !sel) return;
  e.preventDefault();
  const u = sel, a = b.dataset.b;
  if (a === "replace") return replaceImage(u);
  if (a === "crop") { mode = "crop"; draw(); return; }
  if (a === "crop-done") { endCrop(); draw(); return; }
  if (a === "crop-reset") { const it = itemOf(u); delete it.fx; delete it.fy; delete it.zoom; A.applyUnit(u, it, isFree(u)); save(); draw(); return; }
  if (a === "front" || a === "back") return restack(u, a === "front");
  if (a === "prev" || a === "next") return moveInList(u, a === "prev" ? -1 : 1);
  if (a === "delete") return remove(u);
}

function onBarInput(e) {
  const u = sel;
  if (!u) return;
  if (e.target.dataset.crop === "zoom") {
    const it = itemOf(u);
    it.zoom = +e.target.value;
    A.applyUnit(u, it, isFree(u));
    save(`crop:${selKey.cid}:${u.dataset.u}`);
    return draw();
  }
  const s = e.target.dataset.size;
  if (!s) return;
  const li = listInfo(u);
  const f = li ? li.f : u.dataset.f;
  const key = li ? `${li.listKey}__style` : `${u.dataset.k}__style`;
  const next = { ...(C.getPath(A.files[f], key) || {}), [s]: +e.target.value };
  C.setPath(A.files[f], key, next);
  C.touch(f, `size:${f}:${key}`);
  const target = li ? u.closest("[data-t=imgs]") : u;
  const str = A.styleStr(next, li ? "imgs" : "img");
  if (str) target.setAttribute("style", str); else target.removeAttribute("style");
  A.applyLayout(fzOf(u)?.parentElement || document);
  draw();
}

async function replaceImage(u) {
  const p = await C.pickImage(C.imgOpts(u.dataset.k));
  if (!p) return;
  C.setPath(A.files[u.dataset.f], u.dataset.k, p);
  C.touch(u.dataset.f);
  C.rerender();
}

function restack(u, front) {
  const fz = fzOf(u), a = areaOf(stableCid(fz));
  const zs = Object.values(a.items || {}).map(it => +it.z || 1);
  itemOf(u).z = front ? Math.max(...zs, 1) + 1 : Math.max(Math.min(...zs, 1) - 1, 0);
  A.applyLayout(fz.parentElement);
  save();
}

// Moving / removing an image inside a list also moves the layout that belongs to it.
function shiftImgItems(cid, from, to) {
  const items = L()[cid]?.items;
  if (!items) return;
  const tmp = items[`img${from}`];
  if (to == null) { // removed: everything after it moves one place back
    const n = Object.keys(items).filter(k => /^img\d+$/.test(k)).map(k => +k.slice(3));
    const max = Math.max(from, ...n);
    for (let j = from; j < max; j++) { if (items[`img${j + 1}`]) items[`img${j}`] = items[`img${j + 1}`]; else delete items[`img${j}`]; }
    delete items[`img${max}`];
    return;
  }
  if (items[`img${to}`]) items[`img${from}`] = items[`img${to}`]; else delete items[`img${from}`];
  if (tmp) items[`img${to}`] = tmp; else delete items[`img${to}`];
}

function moveInList(u, d) {
  const li = listInfo(u);
  if (!li) return;
  const j = li.i + d;
  if (j < 0 || j >= li.list.length) return;
  [li.list[li.i], li.list[j]] = [li.list[j], li.list[li.i]];
  shiftImgItems(cidOf(u), li.i, j);
  selKey = { cid: cidOf(u), label: `img${j}` };
  C.touch(li.f);
  C.touch("layout");
  C.rerender();
}

async function remove(u) {
  const label = u.dataset.u, cid = cidOf(u);
  if (label.startsWith("x-")) { // an element added in the editor: really delete it
    const a = L()[cid];
    delete a.extra?.[label.slice(2)];
    delete a.items?.[label];
    deselect();
    save();
    return C.rerender();
  }
  const li = u.tagName === "IMG" ? listInfo(u) : null;
  if (li) { // an image in a list (gallery, event images…): remove it from the list
    li.list.splice(li.i, 1);
    shiftImgItems(cid, li.i, null);
    deselect();
    C.touch(li.f);
    C.touch("layout");
    return C.rerender();
  }
  if (u.hasAttribute("data-optional")) {
    C.setPath(A.files[u.dataset.f], u.dataset.k, "");
    deselect();
    C.touch(u.dataset.f);
    return C.rerender();
  }
  // texts, the logo…: hide (the content stays, it can be brought back)
  stableCid(fzOf(u));
  itemOf(u).hide = true;
  deselect();
  save();
  A.applyLayout(fzOf(u).parentElement);
  decorateAreas();
  C.toast(`${uLabel(label)} הוסתר/ה. אפשר להחזיר מהכפתור "מוסתרים" של האזור.`);
}

/* ---------- dragging: move, resize, area height, crop ---------- */

function onImgDown(e) {
  const img = e.target.closest?.("img[data-u].ed-img");
  if (!img || e.button !== 0) return;
  if (mode === "crop" && sel === img) return; // handled by the frame
  if (!desk()) return;
  e.preventDefault(); // no native image drag
  if (sel !== img) select(img);
  drag(e, img, "move");
}

function onBoxDown(e) {
  if (e.button !== 0) return;
  const hd = e.target.closest("[data-hd]");
  if (hd) { e.preventDefault(); return drag(e, sel, hd.dataset.hd); }
  if (e.target.closest("[data-b=move]")) { e.preventDefault(); return drag(e, sel, "move"); }
  if (mode === "crop" && !e.target.closest(".ed-sel-bar")) { e.preventDefault(); return cropDrag(e, sel); }
}

function drag(e, u, kind) {
  const fz = fzOf(u);
  if (!fz) return;
  const sx = e.clientX, sy = e.clientY;
  let started = false, base = null, s = 1, guides = [];
  const move = ev => {
    const dx = ev.clientX - sx, dy = ev.clientY - sy;
    if (!started) {
      if (Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!makeFree(fz)) return finish();
      started = true;
      s = scaleOf(fz);
      base = { ...itemOf(u) };
      if (base.h == null && u.tagName === "IMG") base.h = u.offsetHeight;
      document.body.classList.add("ed-dragging");
    }
    const it = itemOf(u), mx = dx / s, my = dy / s;
    if (kind === "move") {
      let nx = base.x + mx, ny = base.y + my;
      [nx, ny, guides] = snap(fz, u, nx, ny, base.w, u.offsetHeight, s);
      it.x = round(nx); it.y = round(ny);
    } else {
      if (kind.includes("e")) it.w = round(Math.max(40, base.w + mx));
      if (kind.includes("w")) { const w = Math.max(40, base.w - mx); it.x = round(base.x + base.w - w); it.w = round(w); }
      if (kind.includes("s") && u.tagName === "IMG") it.h = round(Math.max(30, base.h + my));
    }
    A.applyUnit(u, it, true);
    showGuides(fz, guides);
    A.fitFree(fz.parentElement);
    draw();
  };
  const finish = () => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", finish);
    removeEventListener("pointercancel", finish);
    document.body.classList.remove("ed-dragging");
    showGuides(fz, []);
    if (started) { save(); A.fitFree(); draw(); }
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", finish);
  addEventListener("pointercancel", finish);
}

// Snap the moving element to the area's edges/center and to the other elements' edges/centers.
function snap(fz, u, x, y, w, hgt, s) {
  const W = +fz.style.getPropertyValue("--W");
  const xs = [0, W / 2, W], ys = [0];
  for (const o of fz.querySelectorAll("[data-u]")) {
    if (o === u || o.hidden || o.closest(".fz") !== fz) continue;
    const ox = o.offsetLeft, oy = o.offsetTop, ow = o.offsetWidth, oh = o.offsetHeight;
    xs.push(ox, ox + ow / 2, ox + ow);
    ys.push(oy, oy + oh / 2, oy + oh);
  }
  const t = SNAP / s, found = [];
  const best = (cands, edges) => {
    let b = null;
    for (const c of cands) for (const [off, e] of edges) {
      const d = c - e;
      if (Math.abs(d) <= t && (!b || Math.abs(d) < Math.abs(b.d))) b = { d, line: c };
    }
    return b;
  };
  const bx = best(xs, [[0, x], [w / 2, x + w / 2], [w, x + w]]);
  if (bx) { x += bx.d; found.push({ v: true, at: bx.line }); }
  const by = best(ys, [[0, y], [hgt / 2, y + hgt / 2], [hgt, y + hgt]]);
  if (by) { y += by.d; found.push({ v: false, at: by.line }); }
  return [x, y, found];
}
function showGuides(fz, list) {
  const inner = fz.firstElementChild;
  inner.querySelectorAll(".ed-guide").forEach(g => g.remove());
  for (const g of list)
    inner.insertAdjacentHTML("beforeend", `<div class="ed-guide ${g.v ? "v" : "h"}" style="${g.v ? "left" : "top"}:${g.at}px"></div>`);
}

function endCrop() { mode = null; }
function cropDrag(e, u) {
  const it = itemOf(u);
  stableCid(fzOf(u));
  const sx = e.clientX, sy = e.clientY, fx0 = it.fx ?? 50, fy0 = it.fy ?? 50;
  const r = unitRect(u), z = +it.zoom || 1;
  const nw = u.naturalWidth || r.width, nh = u.naturalHeight || r.height;
  const cover = Math.max(r.width / nw, r.height / nh);
  // how far the picture can travel inside the frame, in screen pixels
  const spanX = Math.max(nw * cover * z - r.width, r.width * 0.25), spanY = Math.max(nh * cover * z - r.height, r.height * 0.25);
  const move = ev => {
    it.fx = Math.round(Math.min(100, Math.max(0, fx0 - (ev.clientX - sx) / spanX * 100)));
    it.fy = Math.round(Math.min(100, Math.max(0, fy0 - (ev.clientY - sy) / spanY * 100)));
    A.applyUnit(u, it, isFree(u));
    draw();
  };
  const up = () => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    save(`crop:${selKey?.cid}:${u.dataset.u}`);
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
}
function onWheel(e) {
  if (mode !== "crop" || !sel) return;
  e.preventDefault();
  const it = itemOf(sel);
  it.zoom = Math.round(Math.min(3, Math.max(1, (+it.zoom || 1) - Math.sign(e.deltaY) * 0.1)) * 100) / 100;
  A.applyUnit(sel, it, isFree(sel));
  const r = box.querySelector("[data-crop=zoom]");
  if (r) r.value = it.zoom;
  save(`crop:${selKey.cid}:${sel.dataset.u}`);
  draw();
}

function onKey(e) {
  if (!sel) return;
  const ae = document.activeElement;
  const typing = ae && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
  if (e.key === "Escape") { if (mode === "crop") { endCrop(); draw(); } else if (!typing) deselect(); return; }
  if (typing) return;
  if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); return remove(sel); }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if (arrows[e.key] && isFree(sel)) {
    e.preventDefault();
    const [dx, dy] = arrows[e.key], step = e.shiftKey ? 10 : 1, it = itemOf(sel);
    it.x = (it.x || 0) + dx * step; it.y = (it.y || 0) + dy * step;
    A.applyUnit(sel, it, true);
    save(`nudge:${selKey.cid}:${sel.dataset.u}`);
    A.fitFree();
    draw();
  }
}

/* ---------- area tools: add text / image / button, original layout, hidden elements, height ---------- */

function decorateAreas() {
  document.querySelectorAll(".fz").forEach(fz => {
    const host = fz.parentElement;
    if (!host) return;
    host.classList.add("ed-fz-host");
    host.querySelector(":scope > .ed-fz-bar")?.remove();
    fz.querySelector(":scope > .ed-fz-h")?.remove();
    const a = L()[fz.dataset.free] || {};
    const hidden = Object.entries(a.items || {}).filter(([, it]) => it.hide).length;
    const on = fz.classList.contains("on");
    host.insertAdjacentHTML("beforeend", `<div class="ed-fz-bar" contenteditable="false" dir="rtl">
      <button type="button" data-fz="text" title="הוספת תיבת טקסט לאזור">＋ טקסט</button>
      <button type="button" data-fz="img" title="הוספת תמונה לאזור">＋ תמונה</button>
      <button type="button" data-fz="button" title="הוספת כפתור עם קישור">＋ כפתור</button>
      ${on ? `<button type="button" data-fz="reset" title="חזרה לסידור הרגיל של האזור">↺ סידור מקורי</button>` : ""}
      ${hidden ? `<button type="button" data-fz="hidden">👁 מוסתרים (${hidden})</button>` : ""}
    </div>`);
    if (on) fz.insertAdjacentHTML("beforeend", `<div class="ed-fz-h" contenteditable="false" title="גררו כדי לשנות את גובה האזור">⇕ גובה האזור</div>`);
  });
}

async function onAreaBarClick(e) {
  const b = e.target.closest(".ed-fz-bar [data-fz]");
  if (!b) return;
  e.preventDefault();
  const host = b.closest(".ed-fz-host");
  const fz = host.querySelector(".fz");
  const act = b.dataset.fz;
  if (act === "reset") {
    if (await C.confirmBox("להחזיר את האזור לסידור הרגיל? המיקומים והגדלים שקבעתם באזור הזה יימחקו.", "סידור מקורי")) resetArea(fz);
    return;
  }
  if (act === "hidden") return showHidden(fz);
  return addElement(fz, act);
}

async function showHidden(fz) {
  const cid = fz.dataset.free, a = L()[cid] || {};
  const list = Object.entries(a.items || {}).filter(([, it]) => it.hide).map(([k]) => k);
  if (!list.length) return;
  const pick = await C.modal({
    title: "אלמנטים מוסתרים באזור",
    body: `<p class="ed-small">לחצו על אלמנט כדי להחזיר אותו לאתר.</p>`,
    buttons: [{ label: "סגירה", value: null }, ...list.map(k => ({ label: `החזרת ${uLabel(k)}`, value: k, primary: true }))],
  });
  if (!pick) return;
  delete a.items[pick].hide;
  save();
  A.applyLayout(fz.parentElement);
  decorateAreas();
}

async function addElement(fz, type) {
  if (!desk()) return C.toast("הוספת אלמנטים חופשיים עובדת במסך של מחשב.");
  const cid = stableCid(fz);
  if (!makeFree(fz)) return;
  const a = areaOf(cid);
  a.extra ||= {};
  a.items ||= {};
  const id = newId(), s = scaleOf(fz);
  const r = fz.getBoundingClientRect();
  let y = round(Math.max(0, Math.min((innerHeight / 2 - r.top) / s - 40, (a.H || 200) - 40)));
  // don't drop it right on top of an element added a moment ago
  const taken = Object.entries(a.items).filter(([k, it]) => k.startsWith("x-") && it.y != null).map(([, it]) => it.y);
  while (taken.some(v => Math.abs(v - y) < 30)) y += 60;
  if (type === "img") {
    const p = await C.pickImage({ maxW: 2000 });
    if (!p) return;
    const { w: iw, h: ih } = C.lastPick();
    const w = round(Math.min(380, a.W * 0.6));
    a.extra[id] = { type: "img", src: p };
    a.items[`x-${id}`] = { x: round((a.W - w) / 2), y, w, h: round(w * ih / iw) };
  } else {
    const w = type === "button" ? 280 : round(Math.min(440, a.W * 0.7));
    a.extra[id] = { type: "html", html: type === "button" ? `<p><a class="button" href="https://">כפתור חדש</a></p>` : "<p>טקסט חדש – לחצו כדי לכתוב</p>" };
    a.items[`x-${id}`] = { x: round((a.W - w) / 2), y, w };
  }
  const zs = Object.values(a.items).map(it => +it.z || 1);
  a.items[`x-${id}`].z = Math.max(...zs, 1) + 1;
  save();
  selKey = { cid, label: `x-${id}` };
  await C.rerender();
  const u = document.querySelector(`[data-free="${cid}"] [data-u="x-${id}"]`);
  if (!u) return;
  select(u);
  if (type === "button") C.editButton(u.querySelector("a.button"));
  else if (type === "text") {
    u.focus();
    const rg = document.createRange();
    rg.selectNodeContents(u);
    getSelection().removeAllRanges();
    getSelection().addRange(rg);
  }
}

// Area height handle
document.addEventListener("pointerdown", e => {
  const hd = e.target.closest?.(".ed-fz-h");
  if (!hd || !A) return;
  e.preventDefault();
  const fz = hd.closest(".fz"), a = areaOf(stableCid(fz)), s = scaleOf(fz);
  const sy = e.clientY, h0 = +fz.style.getPropertyValue("--Hc") || a.H;
  const move = ev => {
    a.H = round(Math.max(40, h0 + (ev.clientY - sy) / s));
    fz.style.setProperty("--H", a.H);
    A.fitFree(fz.parentElement);
    draw();
  };
  const up = () => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    save();
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
});

/* ---------- keeping layout.json in step with the content ---------- */

export function renameArea(from, to) {
  const l = L();
  if (!l[from] || from === to) return;
  l[to] = l[from];
  delete l[from];
  save();
}
export function dropArea(cid) {
  if (L()[cid]) { delete L()[cid]; save(); }
}
export { newId };
