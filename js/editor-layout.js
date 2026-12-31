/* editor-layout.js – עיצוב חופשי במצב העריכה:
   בחירת אלמנט, גרירה למקום חדש, שינוי גודל, שכבות (קדימה/אחורה), מחיקה/הסתרה,
   חיתוך תמונות (הזזה וזום), והוספת טקסט / תמונה / כפתור לכל אזור.
   הכול נשמר ב-content/layout.json (ראו הסבר ב-site.js). */

let C, A; // context from editor.js, window.ASPAMIA

const SNAP = 7; // px on screen
const U_LABEL = {
  logo: "הלוגו", quote: "הציטוט", source: "מקור הציטוט", tagline: "שורת המשנה", intro: "טקסט הפתיחה",
  title: "הכותרת", subtitle: "משפט התיאור", body: "התוכן", desc: "התיאור", lead: "התמונה",
  kofi: "קישור Ko-fi", fb: "סמל פייסבוק", mail: "המייל", news: "כפתור רשימת התפוצה", note: "השורה הנוספת", copy: "שורת הזכויות",
};
const uLabel = l => U_LABEL[l] || (/^img(\d+)$/.test(l) ? `תמונה ${+l.slice(3) + 1}` : l.startsWith("x-") ? "האלמנט" : l);
const desk = () => innerWidth >= A.FREE_MIN;
const isShape = u => !!u?.classList?.contains("x-shape");
const isCar = u => !!u?.classList?.contains("x-car");
const isIconish = u => !!u?.matches?.(".x-icon, .x-social");
const isFrame = u => !!u?.matches?.(".x-video, .x-embed");
const isText = u => !!u?.matches?.("[data-t=text],[data-t=html]");
const sized = u => u?.tagName === "IMG" || isShape(u) || isCar(u) || isIconish(u) || isFrame(u); // has its own height
const SHAPE_LABEL = { rect: "מרובע", circle: "עיגול", triangle: "משולש", diamond: "מעוין", star: "כוכב", line: "קו" };
const SHAPE_ICON = { rect: "■", circle: "●", triangle: "▲", diamond: "◆", star: "★", line: "━" };
const round = n => Math.round(n);
const escH = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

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

function freeRect(u) {
  const fz = fzOf(u), s = scaleOf(fz), ir = fz.firstElementChild.getBoundingClientRect();
  return { left: ir.left + u.offsetLeft * s, top: ir.top + u.offsetTop * s, width: u.offsetWidth * s, height: u.offsetHeight * s };
}
// the screen box around a turned rectangle
function turnedBox(r, deg) {
  const a = deg * Math.PI / 180, c = Math.abs(Math.cos(a)), s = Math.abs(Math.sin(a));
  const w = r.width * c + r.height * s, h = r.width * s + r.height * c;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  return { left: cx - w / 2, top: cy - h / 2, width: w, height: h };
}

/* ---------- turning an area into a free canvas ---------- */

function fillMissing(fz) {
  const a = areaOf(fz.dataset.free);
  a.items ||= {};
  for (const u of fz.querySelectorAll("[data-u]")) {
    if (u.closest(".fz") !== fz || u.hidden) continue;
    const it = (a.items[u.dataset.u] ||= {});
    if (it.w != null) continue;
    it.x = round(u.offsetLeft); it.y = round(u.offsetTop); it.w = round(Math.min(u.offsetWidth, +a.W || u.offsetWidth));
    if (sized(u)) it.h = round(u.offsetHeight);
    keepInCard(fz, u, it);
  }
}
function makeFree(fz) {
  if (fz.classList.contains("on")) { fillMissing(fz); return true; }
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
    if (sized(u)) it.h = round(r.height); else delete it.h;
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

let box, bar, sel = null, selKey = null, mode = null; // mode: "crop" | null
// After moving an element its toolbar stays out of the way; a click on the element brings it back.
let quiet = false;
const inSel = t => box.contains(t) || bar.contains(t);
let group = new Set(); // more elements picked with Shift+click (same area), moved/aligned together
let alignOpen = false;
const members = () => [sel, ...group].filter(u => u && u.isConnected && !u.hidden);
function markGroup() {
  document.querySelectorAll(".ed-multi").forEach(u => u.classList.remove("ed-multi"));
  group.forEach(u => u.classList.add("ed-multi"));
}

export function initLayout(ctx) {
  C = ctx; A = ctx.A;
  box = C.h(`<div id="ed-sel" hidden dir="rtl">
    <span class="ed-hd" data-hd="w"></span><span class="ed-hd" data-hd="e"></span>
    <span class="ed-hd ed-img-only" data-hd="n"></span><span class="ed-hd ed-img-only" data-hd="ne"></span><span class="ed-hd ed-img-only" data-hd="nw"></span>
    <span class="ed-hd ed-img-only" data-hd="s"></span><span class="ed-hd ed-img-only" data-hd="se"></span><span class="ed-hd ed-img-only" data-hd="sw"></span>
    <span class="ed-hd ed-rot" data-hd="rot" title="גררו כדי לסובב (Shift: בקפיצות של 15°)">⟳</span>
  </div>`);
  bar = C.h(`<div class="ed-sel-bar" contenteditable="false" dir="rtl" hidden></div>`);
  document.body.append(box, bar);
  for (const el of [box, bar]) {
    el.addEventListener("pointerdown", onBoxDown);
    el.addEventListener("click", onBarClick);
    el.addEventListener("input", onBarInput);
    el.addEventListener("change", onBarChange);
  }
  box.addEventListener("wheel", onWheel, { passive: false });

  document.addEventListener("focusin", e => {
    if (inSel(e.target)) return;
    const u = e.target.closest?.("[data-u]");
    if (u && u.closest(".fz")) select(u);
  });
  document.addEventListener("pointerdown", e => {
    const t = e.target;
    if (!sel || inSel(t) || t.closest?.("[data-u], #ed-tb, #ed-bgpane, .ed-modal-back, #ed-bar, .ed-fz-bar, .ed-fz-h, .ed-toast")) return;
    deselect();
  }, true);
  document.addEventListener("pointerdown", onShiftPick, true);
  document.addEventListener("pointerdown", e => {
    if (e.button !== 0 || !desk() || inSel(e.target) || !e.target.closest?.(".fz [data-u]") || document.activeElement === e.target.closest("[data-u]")) return;
    document.body.classList.add("ed-pressing");
    addEventListener("pointerup", () => document.body.classList.remove("ed-pressing"), { once: true, capture: true });
  }, true);
  document.addEventListener("mousedown", onTextDown, true);
  document.addEventListener("dblclick", e => {
    const u = e.target.closest?.("[data-u]");
    if (u && isText(u) && document.activeElement !== u) editAt(u, e.clientX, e.clientY);
  }, true);
  document.addEventListener("pointerdown", onImgDown, true);
  document.addEventListener("click", onAreaBarClick);
  document.addEventListener("click", onSectionClick, true);
  document.addEventListener("keydown", onKey);
  addEventListener("scroll", draw, { passive: true });
  addEventListener("resize", () => { A.fitFree(); draw(); });
  document.addEventListener("input", e => { if (e.target.closest?.(".fz.on")) { A.fitFree(); draw(); } });
}

export function select(u) {
  if (sel !== u) { mode = null; quiet = false; if (!group.has(u)) { group.clear(); markGroup(); } }
  if (group.has(u) && sel) { group.delete(u); group.add(sel); markGroup(); }
  sel = u;
  selKey = { cid: cidOf(u), label: u.dataset.u };
  const mates = groupOf(u);
  if (mates.length && !mates.every(m => group.has(m))) { group.clear(); mates.forEach(m => group.add(m)); markGroup(); }
  draw();
  refreshLayers();
}
export function deselect() {
  quiet = false;
  if (mode === "crop") endCrop();
  sel = null; selKey = null; mode = null; alignOpen = false;
  group.clear();
  markGroup();
  box.hidden = true;
  bar.hidden = true;
}
export const selectImage = img => select(img);

// After a re-render the page has new elements: find the selected one again.
export function refresh() {
  decorateAreas();
  document.body.classList.toggle("ed-grid", gridOn());
  setTimeout(refreshLayers, 0);
  if (!selKey) return draw();
  const u = document.querySelector(`[data-free="${selKey.cid}"] [data-u="${selKey.label}"]`);
  if (u && !u.hidden) { sel = u; group.clear(); markGroup(); draw(); } else deselect();
}

function draw() {
  if (!sel || !sel.isConnected || sel.hidden) { box.hidden = true; bar.hidden = true; return; }
  const free = isFree(sel), img = sel.tagName === "IMG";
  const rot = free ? +peekItem(sel).rot || 0 : 0;
  const r = free ? freeRect(sel) : unitRect(sel);
  box.hidden = false;
  bar.hidden = quiet && mode !== "crop" && !group.size;
  Object.assign(box.style, { left: `${r.left + scrollX}px`, top: `${r.top + scrollY}px`, width: `${r.width}px`, height: `${r.height}px`, rotate: rot ? `${rot}deg` : "" });
  box.classList.toggle("img", sized(sel));
  box.classList.toggle("free", free);
  box.classList.toggle("desk", desk());
  box.classList.toggle("crop", mode === "crop");
  box.classList.toggle("locked", locked(sel));
  drawGhost(r);
  const key = [free, img, isShape(sel), mode, desk(), sel.dataset.u, group.size, alignOpen, !!peekItem(sel).href, clipKind(), document.activeElement === sel, locked(sel), peekItem(sel).g].join("|");
  if (bar.dataset.key !== key) { bar.dataset.key = key; bar.innerHTML = barHTML(free, img); }
  if (!desk()) { bar.style.left = bar.style.top = ""; return; } // phones: the toolbar sits at the bottom of the screen
  // Below the element (or above it near the bottom of the window), clear of the text toolbar, inside the window.
  const bb = rot ? turnedBox(r, rot) : r;
  const bw = bar.offsetWidth, bh = bar.offsetHeight;
  // below the element, else above it – never under the text toolbar
  const tb = document.getElementById("ed-tb");
  const tr = tb && !tb.hidden ? tb.getBoundingClientRect() : null;
  const hits = y => tr && y < tr.bottom + 4 && y + bh > tr.top - 4;
  let top = bb.top + bb.height + 9;
  if (top + bh > innerHeight - 6 || hits(top)) top = bb.top - bh - 9;
  if (top < 4 || hits(top)) top = tr && tr.top > innerHeight / 2 ? Math.max(4, tr.top - bh - 8) : Math.min(innerHeight - bh - 6, Math.max(tr ? tr.bottom + 8 : 4, bb.top + 9));
  const left = Math.min(Math.max(8, bb.left + bb.width - bw), innerWidth - bw - 8);
  bar.style.left = `${left + scrollX}px`;
  bar.style.top = `${Math.max(top, 4) + scrollY}px`;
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
    return `<span class="ed-sel-hint">${desk() ? "גררו צד או פינה כדי לחתוך, או את התמונה כדי לבחור מה יופיע" : "גררו את התמונה כדי לבחור מה יופיע"}</span>
      ${desk() ? `<label>צורה <select data-crop="ratio"><option value="">חופשי</option><option value="full">כל התמונה</option><option value="1.7778">לרוחב 16:9</option><option value="1.3333">לרוחב 4:3</option><option value="1">ריבוע</option><option value="0.75">לאורך 3:4</option><option value="0.5625">לאורך 9:16</option></select></label>` : ""}
      <label>זום <input type="range" data-crop="zoom" min="1" max="${Math.max(3, Math.ceil(+it.zoom || 1))}" step="0.05" value="${it.zoom || 1}"></label>
      <button type="button" data-b="crop-reset">איפוס</button>
      <button type="button" data-b="crop-done" class="ed-primary">סיום</button>`;
  }
  const li = img ? listInfo(sel) : null;
  const extra = sel.dataset.u.startsWith("x-");
  let size = "";
  if (img && !free) { // the simple size slider, while the area still has its regular layout
    const box2 = li ? sel.closest("[data-t=imgs]") : null;
    const st = (li ? C.getPath(A.files[li.f], `${li.listKey}__style`) : C.getPath(A.files[sel.dataset.f], `${sel.dataset.k}__style`)) || {};
    if (li && box2) size = `<label>סידור <select data-size="lay"><option value="">רשת</option><option value="masonry"${st.lay === "masonry" ? " selected" : ""}>מסונרי (גבהים שונים)</option></select></label>`
      + (st.lay === "masonry" ? "" : `<label>גובה <input type="range" data-size="h" min="120" max="700" step="10" value="${st.h || (box2.classList.contains("gallery") ? 400 : 340)}"></label>`);
    else if (!extra) size = `<label>רוחב <input type="range" data-size="w" min="10" max="100" step="5" value="${st.w || 100}"></label>`;
  }
  if (group.size) { // several elements picked
    const g0 = peekItem(sel).g, grouped = g0 && [...group].every(m => peekItem(m).g === g0);
    return `<span class="ed-sel-hint">${grouped ? "קבוצה של" : "נבחרו"} ${group.size + 1} אלמנטים</span>
      <button type="button" data-b="move" class="ed-move" title="גררו כדי להזיז את כולם">✥ הזזה</button>
      ${grouped ? `<button type="button" data-b="ungroup-g" title="כל אלמנט יעמוד בפני עצמו">✂ פירוק הקבוצה</button>`
        : `<button type="button" data-b="group" title="לחיצה על אחד מהם תבחר את כולם">🔗 קיבוץ</button>`}
      <button type="button" data-b="copy-el" title="העתקה של כולם (Ctrl+C)">📄 העתקה</button>
      <button type="button" data-b="del-all" class="ed-danger" title="מחיקה של כולם">🗑</button>
      <button type="button" data-b="align" class="${alignOpen ? "on" : ""}">⫼ יישור</button>
      <button type="button" data-b="ungroup">ביטול הבחירה</button>${alignOpen ? alignRow() : ""}`;
  }
  const phone = !desk();
  return `${desk() ? `<button type="button" data-b="move" class="ed-move" title="גררו כדי להזיז. Shift+לחיצה על אלמנט נוסף בוחרת כמה יחד">✥ הזזה</button>` : ""}
    ${isText(sel) && document.activeElement !== sel ? `<button type="button" data-b="write" title="כתיבה בטקסט (או לחיצה נוספת / לחיצה כפולה עליו)">✎ עריכת טקסט</button>` : ""}
    ${img ? `<button type="button" data-b="replace">🖼 החלפה</button><button type="button" data-b="crop">✂ חיתוך</button>` : ""}
    ${isCar(sel) ? `<button type="button" data-b="car">🖼 תמונות</button>` : ""}
    ${sel.matches(".x-icon") ? `<button type="button" data-b="icon">★ החלפת סמל</button>` : ""}
    ${sel.matches(".x-social") ? `<button type="button" data-b="social">✎ קישורים</button>` : ""}
    ${isFrame(sel) ? `<button type="button" data-b="frame">✎ ${sel.matches(".x-video") ? "קישור לסרטון" : "מה מוצג"}</button>` : ""}
    <button type="button" data-b="style" title="${isShape(sel) ? "צבע, דהייה, שוליים מטושטשים, שקיפות וסיבוב" : "רקע, פינות מעוגלות, מסגרת, צל, שקיפות וסיבוב"}">🎨 עיצוב</button>
    <button type="button" data-b="dup" title="שכפול (Ctrl+D)">⧉ שכפול</button>
    <button type="button" data-b="copy-el" title="העתקה, כדי להדביק בעמוד אחר או באזור אחר (Ctrl+C, ואז Ctrl+V)">📄 העתקה</button>
    <button type="button" data-b="lock" class="${locked(sel) ? "on" : ""}" title="${locked(sel) ? "האלמנט נעול – לחיצה משחררת" : "נעילה – כדי שלא יזוז בטעות"}">${locked(sel) ? "🔒" : "🔓"}</button>
    ${sel.dataset.sitelink ? `<button type="button" data-b="sitelink" title="לאן הקישור מוביל">🔗 לאן מוביל</button>` : ""}
    <button type="button" data-b="link" ${sel.dataset.sitelink || sel.tagName === "A" ? "hidden" : ""} class="${peekItem(sel).href ? "on" : ""}" title="${peekItem(sel).href ? `קישור: ${escH(peekItem(sel).href)}` : "לחיצה על האלמנט תוביל לעמוד או לאתר"}">🔗${phone ? "" : " קישור"}</button>
    <button type="button" data-b="copy-style" title="העתקת העיצוב (Ctrl+Alt+C)">🖌</button>
    ${clipKind() ? `<button type="button" data-b="paste-style" title="הדבקת העיצוב שהועתק (Ctrl+Alt+V)">📋 הדבקת עיצוב</button>` : ""}
    ${li && !free ? `<button type="button" data-b="prev" title="להזיז ימינה">→</button><button type="button" data-b="next" title="להזיז שמאלה">←</button>` : ""}
    ${desk() ? `<button type="button" data-b="align" class="${alignOpen ? "on" : ""}" title="יישור בתוך האזור">⫼ יישור</button>` : ""}
    ${desk() ? `<button type="button" data-b="front" title="קדימה – מעל האלמנט שחופף לו (גם מעל אזור שכן)">⬆ קדימה</button><button type="button" data-b="back" title="אחורה – מאחורי האלמנט שחופף לו (גם מאחורי אזור שכן)">⬇ אחורה</button>` : ""}
    ${phone ? `<button type="button" data-b="mup" title="להזיז למעלה בטלפון">▲ למעלה</button><button type="button" data-b="mdown" title="להזיז למטה בטלפון">▼ למטה</button>
      <button type="button" data-b="mhide" title="להסתיר רק בטלפונים">🙈 הסתרה בטלפון</button>` : ""}
    ${size}
    <button type="button" data-b="delete" class="ed-danger" title="מחיקה (Delete)">🗑${phone ? "" : " מחיקה"}</button>${alignOpen && desk() ? alignRow() : ""}`;
}

function alignRow() {
  const many = group.size >= 2;
  return `<div class="ed-sel-sub"><span class="ed-sel-hint">${group.size ? "יישור זה לזה:" : "יישור באזור:"}</span>
    <button type="button" data-al="right" title="לימין">⇥ ימין</button><button type="button" data-al="hcenter" title="למרכז לרוחב">↔ מרכז</button><button type="button" data-al="left" title="לשמאל">⇤ שמאל</button>
    <button type="button" data-al="top" title="למעלה">⤒ למעלה</button><button type="button" data-al="vcenter" title="למרכז לגובה">↕ אמצע</button><button type="button" data-al="bottom" title="למטה">⤓ למטה</button>
    ${many ? `<button type="button" data-al="dh" title="רווחים שווים לרוחב">פיזור ↔</button><button type="button" data-al="dv" title="רווחים שווים לגובה">פיזור ↕</button>` : ""}
  </div>`;
}

/* ---------- toolbar actions ---------- */

async function onBarClick(e) {
  const b = e.target.closest("[data-b]");
  const al = e.target.closest("[data-al]");
  if (al && sel) { e.preventDefault(); return align(al.dataset.al); }
  if (!b || !sel) return;
  e.preventDefault();
  const u = sel, a = b.dataset.b;
  if (a === "style") return openBox();
  if (a === "dup") return duplicate(u);
  if (a === "lock") return toggleLock(u);
  if (a === "copy-el") return copyElement(u);
  if (a === "group") return makeGroup();
  if (a === "ungroup-g") return ungroup();
  if (a === "del-all") return removeAll();
  if (a === "link") return editLink(u);
  if (a === "sitelink") {
    const f = u.dataset.sitelink, site = A.files.site;
    const names = { facebook_url: "עמוד הפייסבוק", newsletter_url: "טופס ההרשמה לרשימת התפוצה", kofi_url: "Ko-fi" };
    const v = await C.modal({
      title: `🔗 קישור ל${names[f] || ""}`,
      body: `<div class="ed-form"><label>הכתובת <input data-n="u" dir="ltr" value="${escH(site[f] || "")}" placeholder="https://…"></label></div>
        <p class="ed-small">${f === "newsletter_url" ? "ריק = הכפתור לא מוצג למבקרים." : "ריק = לא מוצג למבקרים."}</p>`,
      buttons: [{ label: "ביטול", value: null }, { label: "שמירה", primary: true, value: m => m.querySelector("[data-n=u]").value.trim() }],
    });
    if (v == null) return;
    site[f] = v ? C.fixUrl(v) : "";
    C.touch("site");
    await C.rerender();
    return;
  }
  if (a === "write") return editAt(u);
  if (a === "car") return editCarousel(u);
  if (["icon", "social", "frame"].includes(a)) {
    const key = { ...selKey }, ex = L()[key.cid]?.extra?.[key.label.slice(2)];
    if (!ex) return;
    let ok = false;
    if (a === "icon") { const ic = await chooseIcon(ex.icon); if (ic) { ex.icon = ic; ok = true; } }
    if (a === "social") ok = await editSocial(ex);
    if (a === "frame") ok = await editFrame(ex, u.matches(".x-video") ? "video" : /docs\.google\.com\/forms/.test(ex.url || "") ? "form" : "embed");
    if (!ok) return;
    save();
    await C.rerender();
    const n = document.querySelector(`[data-free="${key.cid}"] [data-u="${key.label}"]`);
    if (n) select(n);
    return;
  }
  if (a === "copy-style") return copyStyle(u);
  if (a === "paste-style") return pasteStyle(u);
  if (a === "align") { alignOpen = !alignOpen; draw(); return; }
  if (a === "ungroup") { group.clear(); markGroup(); draw(); return; }
  if (a === "mup" || a === "mdown") return phoneMove(u, a === "mup" ? -1 : 1);
  if (a === "mhide") return phoneHide(u);
  if (a === "replace") return replaceImage(u);
  if (a === "crop") { mode = "crop"; draw(); return; }
  if (a === "crop-done") { endCrop(); draw(); return; }
  if (a === "crop-reset") {
    if (peekItem(u).crop && isFree(u)) return cropRatio(u, "full");
    const it = itemOf(u); delete it.fx; delete it.fy; delete it.zoom; delete it.crop; A.applyUnit(u, it, isFree(u)); save(); draw(); return;
  }
  if (a === "front" || a === "back") return restack(u, a === "front");
  if (a === "prev" || a === "next") return moveInList(u, a === "prev" ? -1 : 1);
  if (a === "delete") return remove(u);
}

function onBarChange(e) {
  if (e.target.dataset.crop === "ratio" && sel && e.target.value) return cropRatio(sel, e.target.value);
  if (e.target.dataset.size === "lay") { onBarInput(e); bar.dataset.key = ""; draw(); }
}
function onBarInput(e) {
  if (e.type === "input" && e.target.tagName === "SELECT") return;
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
  const next = { ...(C.getPath(A.files[f], key) || {}), [s]: s === "lay" ? e.target.value : +e.target.value };
  if (next.lay === "") delete next.lay;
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

const meets = (a, b) => a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
// One step in front of / behind the element it overlaps. With nothing to pass in its own area,
// the whole area goes in front of / behind the neighbouring area it overlaps.
function restack(u, front) {
  const fz = fzOf(u);
  if (!makeFree(fz)) return;
  const cid = stableCid(fz);
  const units = [...fz.querySelectorAll("[data-u]")].filter(o => o.closest(".fz") === fz && !o.hidden);
  const zOf = o => { const z = peekItem(o).z; return z == null || z === "" || isNaN(+z) ? 1 : +z; };
  const order = units.map((o, i) => ({ o, z: zOf(o), i })).sort((a, b) => a.z - b.z || a.i - b.i).map(x => x.o);
  const ur = u.getBoundingClientRect();
  const at = order.indexOf(u);
  const pass = front ? order.slice(at + 1).find(o => meets(ur, o.getBoundingClientRect()))
    : order.slice(0, at).reverse().find(o => meets(ur, o.getBoundingClientRect()));
  if (pass) {
    order.splice(at, 1);
    order.splice(order.indexOf(pass) + (front ? 1 : 0), 0, u);
    order.forEach((o, i) => { const it = L()[cid].items[o.dataset.u] ||= {}; it.z = i + 1; });
    A.applyLayout(fz.parentElement);
    save();
    draw();
    return C.toast(front ? "הובא קדימה" : "נשלח אחורה");
  }
  // the neighbouring areas it overlaps
  const main = document.getElementById("main");
  const mine = fz.closest("#main > *");
  const others = [...main.children].filter(s => s !== mine && !s.hidden && s.dataset.sec && meets(ur, s.getBoundingClientRect()));
  if (!others.length || !mine?.dataset.sec) {
    return C.toast(front ? "הוא כבר הכי קדמי. כדי להסתיר משהו מאחוריו, גררו אותו מעל האלמנט." : "הוא כבר הכי אחורי. כדי שיסתתר, גררו אותו מתחת לאלמנט אחר.");
  }
  const P = L()[A.pageKey()] ||= {};
  const ly = P.layers ||= {};
  const lv = id => +(ly[id] ?? 0);
  if (front) ly[mine.dataset.sec] = Math.max(...others.map(s => lv(s.dataset.sec)), 0) + 1;
  else { ly[mine.dataset.sec] ??= 1; for (const s of others) ly[s.dataset.sec] = Math.max(lv(s.dataset.sec), lv(mine.dataset.sec) + 1); }
  A.applySections(main);
  save();
  draw();
  C.toast(front ? "כל האזור הובא קדימה – מעל האזור השכן" : "כל האזור נשלח אחורה – מאחורי האזור השכן");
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

// After an element goes away in a designed area, the elements below it move up and the area gets shorter.
function closeGap(u) {
  if (!isFree(u)) return;
  const fz = fzOf(u), a = L()[stableCid(fz)];
  if (!a) return;
  const y = u.offsetTop, b = y + u.offsetHeight;
  const others = [...fz.querySelectorAll("[data-u]")].filter(o => o !== u && !o.hidden && o.closest(".fz") === fz);
  if (others.some(o => o.offsetTop < b - 1 && o.offsetTop + o.offsetHeight > y + 1)) return; // something beside it
  const below = others.filter(o => o.offsetTop >= b - 1);
  const H = +a.H || b;
  if (below.length) {
    const d = Math.min(...below.map(o => o.offsetTop)) - y;
    for (const o of below) { const it = a.items[o.dataset.u] ||= {}; it.y = Math.round(o.offsetTop - d); }
    a.H = Math.max(40, Math.round(H - d));
  } else {
    const top = Math.max(0, ...others.map(o => o.offsetTop + o.offsetHeight));
    a.H = Math.max(40, Math.round(top + Math.max(0, H - b)));
  }
}

async function remove(u) {
  if (locked(u)) return C.toast("🔒 האלמנט נעול. כדי למחוק, קודם משחררים אותו ב-🔓");
  const label = u.dataset.u, cid = cidOf(u);
  closeGap(u);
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

async function removeAll() {
  const list = members();
  if (list.some(locked)) return C.toast("🔒 יש ביניהם אלמנט נעול");
  if (!await C.confirmBox(`למחוק ${list.length} אלמנטים?<br><small>אפשר להחזיר עם ↶ בטל.</small>`, "מחיקה", true)) return;
  for (const u of list) {
    const cid = cidOf(u), a = L()[stableCid(fzOf(u))] ||= {};
    if (u.dataset.u.startsWith("x-")) { delete a.extra?.[u.dataset.u.slice(2)]; delete a.items?.[u.dataset.u]; }
    else (a.items ||= {})[u.dataset.u] = { ...(a.items[u.dataset.u] || {}), hide: true };
  }
  deselect();
  save();
  await C.rerender();
}

// inside a card (past events) an element can't go past the edges
function keepInCard(fz, u, it) {
  if (!A.cardOf(fz) || it.w == null) return;
  const g = A.fitInCard(fz, it, sized(u));
  it.x = round(g.x); it.y = round(g.y); it.w = round(g.w);
  if (g.h != null && sized(u)) it.h = round(g.h);
}

/* ---------- the size of a card (the grey boxes of past events) ---------- */

document.addEventListener("pointerdown", e => {
  const hd = e.target.closest?.(".ed-card-hd");
  if (!hd || !A || e.button !== 0) return;
  e.preventDefault();
  e.stopPropagation();
  const card = hd.parentElement, fz = card.querySelector(".fz");
  if (!makeFree(fz)) return;
  const a = areaOf(stableCid(fz));
  const sx = e.clientX, sy = e.clientY, w0 = card.offsetWidth, h0 = +fz.style.getPropertyValue("--Hc") || +a.H || fz.offsetHeight, s = scaleOf(fz);
  const side = hd.dataset.cd;
  // when the width changes, the elements inside keep their places relative to the card
  const W0 = +a.W || w0;
  const units = [...fz.querySelectorAll("[data-u]")].filter(u => u.closest(".fz") === fz && !u.hidden);
  const base = units.map(u => ({ u, it: { ...itemOf(u) } }));
  document.body.classList.add("ed-dragging");
  const move = ev => {
    if (side === "s") a.H = round(Math.max(120, h0 + (ev.clientY - sy) / s));
    else { // the card stays centred: the edge follows the mouse, the other edge moves the same
      const d = (ev.clientX - sx) * (side === "e" ? 1 : -1) * 2;
      const W = round(Math.min(Math.max(320, w0 + d), 1400));
      a.cw = W;
      a.W = W;
      const k = W / W0;
      for (const { u, it } of base) {
        const cur = itemOf(u);
        if (it.w == null) continue;
        cur.x = round((+it.x || 0) * k);
        cur.w = round(+it.w * k);
        if (sized(u) && it.h != null) cur.h = round(+it.h * k);
      }
    }
    for (const u of fz.querySelectorAll("[data-u]")) if (u.closest(".fz") === fz && !u.hidden) keepInCard(fz, u, itemOf(u));
    A.applyLayout(card);
    draw();
  };
  const up = () => {
    removeEventListener("pointermove", move);
    removeEventListener("pointerup", up);
    document.body.classList.remove("ed-dragging");
    save();
    A.fitFree();
    draw();
  };
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
}, true);

/* ---------- dragging: move, resize, area height, crop ---------- */

function onImgDown(e) {
  if (e.target.closest?.(".x-car-btn")) return;
  const img = e.target.closest?.("img[data-u].ed-img, .x-shape[data-u], .x-car[data-u], .x-icon[data-u], .x-social[data-u], .x-video[data-u], .x-embed[data-u], #site-footer .fb[data-u], #site-footer .copy[data-u]");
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
  if (hd?.dataset.hd === "rot") { e.preventDefault(); return turn(e, sel); }
  if (hd && mode === "crop") { e.preventDefault(); e.stopPropagation(); return cropEdge(e, sel, hd.dataset.hd); }
  if (hd) { e.preventDefault(); return drag(e, sel, hd.dataset.hd); }
  if (e.target.closest("[data-b=move]")) { e.preventDefault(); return drag(e, sel, "move"); }
  if (mode === "crop" && !e.target.closest(".ed-sel-bar")) { e.preventDefault(); return cropDrag(e, sel); }
}

function drag(e, u, kind, onTap) {
  const fz = fzOf(u);
  if (!fz) return;
  if (locked(u) || members().some(locked) && u === sel && kind === "move") {
    const x0 = e.clientX, y0 = e.clientY;
    const mv = ev => { if (Math.abs(ev.clientX - x0) + Math.abs(ev.clientY - y0) > 6) { removeEventListener("pointermove", mv); C.toast("🔒 האלמנט נעול. לשחרור: 🔓 בסרגל שלו"); } };
    addEventListener("pointermove", mv);
    addEventListener("pointerup", () => { removeEventListener("pointermove", mv); onTap?.(); }, { once: true });
    return;
  }
  const sx = e.clientX, sy = e.clientY;
  let started = false, base = null, s = 1, guides = [], others = [];
  const move = ev => {
    const dx = ev.clientX - sx, dy = ev.clientY - sy;
    if (!started) {
      if (Math.abs(dx) + Math.abs(dy) < 4) return;
      if (!makeFree(fz)) return finish();
      started = true;
      s = scaleOf(fz);
      base = { ...itemOf(u) };
      if (base.h == null) base.h = u.offsetHeight;
      others = kind === "move" && u === sel ? [...group].filter(o => fzOf(o) === fz).map(o => ({ o, x: itemOf(o).x, y: itemOf(o).y })) : [];
      document.body.classList.add("ed-dragging");
    }
    const it = itemOf(u), mx = dx / s, my = dy / s;
    if (kind === "move") {
      let nx = base.x + mx, ny = base.y + my;
      [nx, ny, guides] = snap(fz, u, nx, ny, base.w, u.offsetHeight, s);
      if (gridOn()) { // the grid: whole steps, unless already lined up with something
        if (!guides.some(g => g.v)) nx = Math.round(nx / GRID) * GRID;
        if (!guides.some(g => !g.v)) ny = Math.round(ny / GRID) * GRID;
      }
      it.x = round(nx); it.y = round(ny);
      for (const g of others) { // the other picked elements move by the same amount
        const gi = itemOf(g.o);
        gi.x = round(g.x + it.x - base.x); gi.y = round(g.y + it.y - base.y);
        A.applyUnit(g.o, gi, true);
      }
    } else {
      // the mouse movement along the element's own (maybe turned) sides
      const a = (+base.rot || 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
      const lx = mx * cos + my * sin, ly = -mx * sin + my * cos;
      let w = base.w, hh = base.h, cx = 0, cy = 0; // cx/cy: how far the center moves, along the sides
      const minS = isShape(u) ? 4 : 30;
      if (kind.includes("e")) { w = Math.max(minS, base.w + lx); cx = (w - base.w) / 2; }
      if (kind.includes("w")) { w = Math.max(minS, base.w - lx); cx = -(w - base.w) / 2; }
      if (kind.includes("s") && sized(u)) { hh = Math.max(minS, base.h + ly); cy = (hh - base.h) / 2; }
      if (kind.includes("n") && sized(u)) { hh = Math.max(minS, base.h - ly); cy = -(hh - base.h) / 2; }
      if (kind.length === 2 && ev.shiftKey && sized(u)) { // a corner with Shift: keep the proportions
        hh = Math.max(minS, w * base.h / base.w);
        cy = (kind.includes("n") ? -1 : 1) * (hh - base.h) / 2;
      }
      const ccx = base.x + base.w / 2 + cx * cos - cy * sin, ccy = base.y + base.h / 2 + cx * sin + cy * cos;
      if (gridOn()) { w = Math.round(w / GRID) * GRID || GRID; hh = Math.round(hh / GRID) * GRID || GRID; }
      it.w = round(w);
      if (sized(u)) it.h = round(hh);
      it.x = round(ccx - w / 2);
      it.y = round(ccy - (sized(u) ? hh : base.h) / 2);
    }
    keepInCard(fz, u, it);
    for (const g of others) keepInCard(fz, g.o, itemOf(g.o));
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
    if (started) { if (kind === "move") quiet = true; save(); A.fitFree(); draw(); }
    else { quiet = false; draw(); if (onTap) onTap(); }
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
    if (o === u || o.hidden || o.closest(".fz") !== fz || group.has(o)) continue;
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

function endCrop() { mode = null; box.querySelector(".ed-ghost")?.remove(); }

// Where the whole picture lies, seen from its frame (w × h): offset and size, in the frame's units.
function pictureIn(u, it, w, h) {
  const nw = u.naturalWidth || w, nh = u.naturalHeight || h, z = Math.max(1, +it.zoom || 1);
  const c = Math.max(w / nw, h / nh) * z, W = nw * c, H = nh * c;
  return { x: (it.fx ?? 50) / 100 * (w - W), y: (it.fy ?? 50) / 100 * (h - H), w: W, h: H, nw, nh };
}
// While cropping, the parts that are cut off show faintly around the frame.
function drawGhost(r) {
  let g = box.querySelector(".ed-ghost");
  if (mode !== "crop" || sel.tagName !== "IMG") { g?.remove(); return; }
  if (!g) { g = document.createElement("img"); g.className = "ed-ghost"; g.alt = ""; g.draggable = false; box.prepend(g); }
  if (g.src !== sel.src) g.src = sel.src;
  const p = pictureIn(sel, peekItem(sel), r.width, r.height);
  Object.assign(g.style, { left: `${p.x}px`, top: `${p.y}px`, width: `${p.w}px`, height: `${p.h}px` });
}
// A new frame over the same picture: the picture itself doesn't move or change size.
// pic: the whole picture, f: the frame – both in the canvas' units.
function setFrame(it, pic, f) {
  const c = Math.max(f.w / pic.nw, f.h / pic.nh), z = Math.max(1, pic.w / (pic.nw * c));
  const pct = (off, room) => (Math.abs(room) < 0.5 ? 50 : Math.min(100, Math.max(0, Math.round(off / room * 1000) / 10)));
  it.fx = pct(pic.x - f.x, f.w - pic.w);
  it.fy = pct(pic.y - f.y, f.h - pic.h);
  if (z > 1.002) it.zoom = Math.round(z * 1000) / 1000; else delete it.zoom;
  it.x = round(f.x); it.y = round(f.y); it.w = round(f.w); it.h = round(f.h);
  it.crop = 1;
}
// how far a frame may reach: the picture, and the card it is in
function frameLimits(fz, it, pic) {
  const l = { x0: pic.x, y0: pic.y, x1: pic.x + pic.w, y1: pic.y + pic.h };
  if (A.cardOf(fz) && !+it.rot) {
    const Hc = +fz.style.getPropertyValue("--Hc") || areaOf(fz.dataset.free).H;
    l.x0 = Math.max(l.x0, 0); l.y0 = Math.max(l.y0, 0);
    l.x1 = Math.min(l.x1, +areaOf(fz.dataset.free).W); l.y1 = Math.min(l.y1, Hc);
  }
  return l;
}
// crop by a side or a corner of the frame
function cropEdge(e, u, kind) {
  if (locked(u)) return C.toast("🔒 האלמנט נעול");
  const fz = fzOf(u);
  if (!makeFree(fz)) return;
  const it = itemOf(u), s = scaleOf(fz), sx = e.clientX, sy = e.clientY;
  const b = { x: u.offsetLeft, y: u.offsetTop, w: u.offsetWidth, h: u.offsetHeight };
  const q = pictureIn(u, it, b.w, b.h), pic = { ...q, x: b.x + q.x, y: b.y + q.y };
  const l = frameLimits(fz, it, pic), min = 24;
  const a = (+it.rot || 0) * Math.PI / 180, cos = Math.cos(a), sin = Math.sin(a);
  const move = ev => {
    const mx = (ev.clientX - sx) / s, my = (ev.clientY - sy) / s;
    const dx = mx * cos + my * sin, dy = -mx * sin + my * cos; // along the (maybe turned) sides
    let x0 = b.x, y0 = b.y, x1 = b.x + b.w, y1 = b.y + b.h;
    if (kind.includes("w")) x0 = Math.min(x1 - min, Math.max(l.x0, x0 + dx));
    if (kind.includes("e")) x1 = Math.max(x0 + min, Math.min(l.x1, x1 + dx));
    if (kind.includes("n")) y0 = Math.min(y1 - min, Math.max(l.y0, y0 + dy));
    if (kind.includes("s")) y1 = Math.max(y0 + min, Math.min(l.y1, y1 + dy));
    const f = { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
    setFrame(it, pic, f);
    if (a) { // turned: the frame turns around its own middle, so move the middle to where it is seen
      const ox = f.x + f.w / 2 - (b.x + b.w / 2), oy = f.y + f.h / 2 - (b.y + b.h / 2);
      it.x = round(b.x + b.w / 2 + ox * cos - oy * sin - f.w / 2);
      it.y = round(b.y + b.h / 2 + ox * sin + oy * cos - f.h / 2);
    }
    A.applyUnit(u, it, true);
    A.fitFree(fz.parentElement);
    draw();
  };
  const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); save(); bar.dataset.key = ""; draw(); };
  addEventListener("pointermove", move);
  addEventListener("pointerup", up);
}
// crop to a shape: "full" (all of the picture) or width / height
function cropRatio(u, v) {
  if (locked(u)) return C.toast("🔒 האלמנט נעול");
  const fz = fzOf(u);
  if (!makeFree(fz)) return;
  const it = itemOf(u), b = { x: u.offsetLeft, y: u.offsetTop, w: u.offsetWidth, h: u.offsetHeight };
  const q = pictureIn(u, it, b.w, b.h);
  let pic = { ...q, x: b.x + q.x, y: b.y + q.y };
  const card = A.cardOf(fz), W = +areaOf(fz.dataset.free).W, Hc = +fz.style.getPropertyValue("--Hc") || areaOf(fz.dataset.free).H;
  if (v === "full") {
    const k = card ? Math.min(1, W / pic.w, Hc / pic.h) : 1; // all of it has to fit in its card
    const w = pic.w * k, h = pic.h * k;
    let x = b.x + b.w / 2 - w / 2, y = b.y;
    if (card) { x = Math.min(Math.max(0, x), W - w); y = Math.min(Math.max(0, y), Hc - h); }
    Object.assign(it, { x: round(x), y: round(y), w: round(w), h: round(h) });
    delete it.fx; delete it.fy; delete it.zoom; delete it.crop;
  } else {
    const l = frameLimits(fz, it, pic), R = +v, mw = l.x1 - l.x0, mh = l.y1 - l.y0;
    const w = Math.min(mw, mh * R), h = w / R; // the largest cut of this shape, around the middle of the present one
    const x = Math.min(Math.max(l.x0, b.x + b.w / 2 - w / 2), l.x1 - w), y = Math.min(Math.max(l.y0, b.y + b.h / 2 - h / 2), l.y1 - h);
    setFrame(it, pic, { x, y, w, h });
  }
  A.applyUnit(u, it, true);
  A.fitFree(fz.parentElement);
  save();
  bar.dataset.key = "";
  draw();
}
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
    it.fx = Math.round(Math.min(100, Math.max(0, fx0 - (ev.clientX - sx) / spanX * 100)) * 10) / 10;
    it.fy = Math.round(Math.min(100, Math.max(0, fy0 - (ev.clientY - sy) / spanY * 100)) * 10) / 10;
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
  it.zoom = Math.round(Math.min(Math.max(3, +it.zoom || 1), Math.max(1, (+it.zoom || 1) - Math.sign(e.deltaY) * 0.1)) * 100) / 100;
  A.applyUnit(sel, it, isFree(sel));
  const r = box.querySelector("[data-crop=zoom]");
  if (r) r.value = it.zoom;
  save(`crop:${selKey.cid}:${sel.dataset.u}`);
  draw();
}

function onKey(e) {
  const ae0 = document.activeElement;
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyV" && elClip()?.length
    && !(ae0 && (ae0.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae0.tagName)))) { e.preventDefault(); return pasteElement(); }
  if (!sel) return;
  const ae = document.activeElement;
  const typing = ae && (ae.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
  if (e.key === "Escape") {
    if (mode === "crop") { endCrop(); draw(); }
    else if (typing && ae === sel) { ae.blur(); draw(); } // stop writing, keep it picked
    else if (!typing) deselect();
    return;
  }
  if (e.key === "Enter" && !typing && isText(sel)) { e.preventDefault(); return editAt(sel); }
  const field = /^(INPUT|TEXTAREA|SELECT)$/.test(ae?.tagName);
  if ((e.ctrlKey || e.metaKey) && !e.altKey && e.code === "KeyD" && !field) { // e.code: works with a Hebrew keyboard too
    e.preventDefault();
    return duplicate(sel);
  }
  if ((e.ctrlKey || e.metaKey) && e.altKey && (e.code === "KeyC" || e.code === "KeyV") && !field) {
    e.preventDefault();
    return e.code === "KeyC" ? copyStyle(sel) : pasteStyle(sel);
  }
  if (typing) return;
  if (e.key === "Delete" || e.key === "Backspace") { e.preventDefault(); return group.size ? removeAll() : remove(sel); }
  const arrows = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !field && e.code === "KeyC" && !getSelection().toString()) { e.preventDefault(); return copyElement(sel); }
  if (arrows[e.key] && isFree(sel) && !members().some(locked)) {
    e.preventDefault();
    const [dx, dy] = arrows[e.key], step = e.shiftKey ? 10 : 1;
    for (const u of members()) {
      const it = itemOf(u);
      it.x = (it.x || 0) + dx * step; it.y = (it.y || 0) + dy * step;
      A.applyUnit(u, it, true);
    }
    save(`nudge:${selKey.cid}:${sel.dataset.u}`);
    A.fitFree();
    draw();
  }
}

/* ---------- area tools: add text / image / button, original layout, hidden elements, height ---------- */

// Every top part of the page: ▲ ▼ move it, 🗑 hide it (the parts below move up). Hidden parts are listed at the end.
const PAGE_PART = { "home-hero": "אזור הלוגו", "home-band": "הפס האדום (הציטוט)", "home-intro": "אזור הטקסט", "home-gallery": "אזור התמונות",
  "larp-head": "הכותרת", "larp-body": "הטקסט", "events-head": "הכותרת", "section.cards": "כרטיסי האירועים", "past-head": "הכותרת" };
function partName(el) {
  const id = el.dataset.sec || "";
  if (PAGE_PART[id]) return PAGE_PART[id];
  if (el.dataset.added) { const t0 = el.querySelector("h1,h2,h3,p")?.textContent.trim(); return t0 ? `אזור: "${t0.slice(0, 20)}"` : "אזור חדש"; }
  const t = el.querySelector("h1,h2,.quote,p")?.textContent.trim();
  return t ? `"${t.slice(0, 28)}${t.length > 28 ? "…" : ""}"` : "אזור";
}
function decorateSections() {
  const main = document.getElementById("main");
  if (!main) return;
  main.querySelectorAll(":scope > .ed-sec-hidden").forEach(x => x.remove());
  const parts = [...main.children].filter(k => k.dataset.sec);
  for (const k of parts) {
    k.querySelector(":scope > .ed-sec-bar")?.remove();
    if (k.hidden) continue;
    k.classList.add("ed-sec-host");
    k.insertAdjacentHTML("beforeend", `<div class="ed-sec-bar" contenteditable="false" dir="rtl" data-sec-of="${escH(k.dataset.sec)}">
      <span>${escH(partName(k))}</span>
      <button type="button" data-sec="up" title="להזיז את כל האזור למעלה">▲</button><button type="button" data-sec="down" title="להזיז את כל האזור למטה">▼</button>
      <button type="button" data-sec="add" title="אזור חדש מתחת לזה: ריק, בטורים, או תמונה ליד טקסט">＋ אזור</button>
      ${k.dataset.added ? `<button type="button" data-sec="del" title="מחיקת האזור שהוספתם">🗑 מחיקת האזור</button>`
        : `<button type="button" data-sec="hide" title="להסתיר את כל האזור (אפשר להחזיר)">🗑 הסתרת האזור</button>`}</div>`);
  }
  const hidden = parts.filter(k => k.hidden);
  if (hidden.length) main.insertAdjacentHTML("beforeend", `<div class="ed-sec-hidden" contenteditable="false" dir="rtl"><b>אזורים מוסתרים בעמוד:</b>
    ${hidden.map(k => `<button type="button" data-sec-show="${escH(k.dataset.sec)}">👁 להחזיר את ${escH(partName(k))}</button>`).join("")}</div>`);
}
async function onSectionClick(e) {
  const show = e.target.closest?.("[data-sec-show]");
  const b = e.target.closest?.(".ed-sec-bar [data-sec]");
  if (!show && !b) return;
  e.preventDefault();
  e.stopPropagation();
  const main = document.getElementById("main");
  const P = L()[A.pageKey()] ||= {};
  if (show) {
    P.hide = (P.hide || []).filter(x => x !== show.dataset.secShow);
    if (!P.hide.length) delete P.hide;
    save();
    return C.rerender();
  }
  const id = b.closest(".ed-sec-bar").dataset.secOf;
  const ids = [...main.children].filter(k => k.dataset.sec).map(k => k.dataset.sec);
  if (b.dataset.sec === "add") return addSection(id);
  if (b.dataset.sec === "del") {
    if (!await C.confirmBox("למחוק את האזור הזה וכל מה שבתוכו?<br><small>אפשר להחזיר עם ↶ בטל.</small>", "מחיקה", true)) return;
    const ad = (P.added || []).find(x => `sec-${x.id}` === id);
    P.added = (P.added || []).filter(x => x !== ad);
    if (!P.added.length) delete P.added;
    if (P.order) P.order = P.order.filter(x => x !== id);
    delete L()[id];
    if (ad && A.files.theme?.sections?.[`sec_${ad.id}`]) { delete A.files.theme.sections[`sec_${ad.id}`]; C.touch("theme"); }
    deselect();
    save();
    return C.rerender();
  }
  if (b.dataset.sec === "hide") {
    (P.hide ||= []).push(id);
    deselect();
    save();
    await C.rerender();
    return C.toast("האזור הוסתר. אפשר להחזיר אותו מהרשימה בתחתית העמוד (או ↶ בטל).");
  }
  const i = ids.indexOf(id), j = i + (b.dataset.sec === "up" ? -1 : 1);
  // skip over hidden parts
  let k = j;
  const isHidden = x => (P.hide || []).includes(ids[x]);
  while (k >= 0 && k < ids.length && isHidden(k)) k += b.dataset.sec === "up" ? -1 : 1;
  if (k < 0 || k >= ids.length) return C.toast(b.dataset.sec === "up" ? "האזור כבר ראשון" : "האזור כבר אחרון");
  [ids[i], ids[k]] = [ids[k], ids[i]];
  P.order = ids;
  save();
  await C.rerender();
  document.querySelector(`#main > [data-sec="${CSS.escape(id)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
}

// A new area below another one, with a ready layout to start from.
const SEC_LAYOUTS = [["empty", "ריק"], ["title", "כותרת וטקסט"], ["cols2", "2 טורים"], ["cols3", "3 טורים"], ["imgText", "תמונה ליד טקסט"]];
async function addSection(afterId) {
  let lay = null;
  await C.modal({
    title: "＋ אזור חדש",
    body: `<p class="ed-small">האזור נוסף מתחת לאזור הזה, עם רקע משלו (🎨 בפינה שלו). אחר כך מוסיפים לו הכל עם ＋ הוספה.</p>
      <div class="ed-kinds">${SEC_LAYOUTS.map(([k, l]) => `<button type="button" data-lay="${k}">${l}</button>`).join("")}</div>`,
    buttons: [{ label: "ביטול", value: null }],
    onOpen: m => m.addEventListener("click", e => { const b = e.target.closest("[data-lay]"); if (b) { lay = b.dataset.lay; m.querySelector(".ed-modal-btns button").click(); } }),
  });
  if (!lay) return;
  const sid = newId().slice(0, 8), cid = `sec-${sid}`;
  const P = L()[A.pageKey()] ||= {};
  (P.added ||= []).push({ id: sid, after: afterId });
  if (P.order) { const i = P.order.indexOf(afterId); P.order.splice(i < 0 ? P.order.length : i + 1, 0, cid); }
  const W = 1100, txt = (h, extra = {}) => ({ type: "html", html: h, ...extra });
  const a = L()[cid] = { free: true, W, H: 220, items: {}, extra: {} };
  const put = (k, ex, it) => { a.extra[k] = ex; a.items[`x-${k}`] = it; };
  const para = "<p>כתבו כאן טקסט.</p>";
  if (lay === "title" || lay === "cols2" || lay === "cols3") put("h", txt("כותרת", { kind: "text", tag: "h2", cls: "" }), { x: 0, y: 0, w: W });
  const top = lay === "empty" || lay === "imgText" ? 0 : 70;
  if (lay === "title") put("p", txt(para), { x: 150, y: top, w: 800 });
  if (lay === "cols2") [0, 1].forEach(i => put(`c${i}`, txt(para), { x: i ? 590 : 0, y: top, w: 510 }));
  if (lay === "cols3") [0, 1, 2].forEach(i => put(`c${i}`, txt(para), { x: i * 380, y: top, w: 340 }));
  if (lay === "imgText") {
    const pth = await C.pickImage({ maxW: 2000 });
    if (pth) { const { w: iw, h: ih } = C.lastPick(); put("i", { type: "img", src: pth }, { x: 560, y: 0, w: 540, h: Math.round(540 * ih / iw) }); a.H = Math.max(220, Math.round(540 * ih / iw)); }
    put("p", txt("<h3>כותרת</h3>" + para), { x: 0, y: 20, w: 500 });
  }
  if (lay !== "imgText") a.H = lay === "empty" ? 200 : 240;
  if (!desk()) delete a.free;
  save();
  await C.rerender();
  document.querySelector(`#main > [data-sec="${CSS.escape(cid)}"]`)?.scrollIntoView({ block: "center", behavior: "smooth" });
  C.toast("נוסף אזור חדש");
}

function decorateAreas() {
  decorateSections();
  document.querySelectorAll(".fz").forEach(fz => {
    const host = fz.parentElement;
    if (!host) return;
    host.classList.add("ed-fz-host");
    host.querySelector(":scope > .ed-fz-bar")?.remove();
    fz.querySelector(":scope > .ed-fz-h")?.remove();
    const a = L()[fz.dataset.free] || {};
    const hidden = Object.values(a.items || {}).filter(it => it.hide || it.m?.hide).length;
    const on = fz.classList.contains("on");
    host.insertAdjacentHTML("beforeend", `<div class="ed-fz-bar" contenteditable="false" dir="rtl">
      <button type="button" data-fz="text" title="הוספת תיבת טקסט לאזור">＋ טקסט</button>
      <button type="button" data-fz="img" title="הוספת תמונה לאזור">＋ תמונה</button>
      <button type="button" data-fz="button" title="הוספת כפתור עם קישור">＋ כפתור</button>
      <button type="button" data-fz="more" title="צורה, גלריה נגללת, קו מפריד, סמל, רשתות חברתיות, וידאו, טופס, הטמעה">＋ עוד…</button>
      ${on ? `<button type="button" data-fz="reset" title="חזרה לסידור הרגיל של האזור">↺ סידור מקורי</button>` : ""}
      ${hidden ? `<button type="button" data-fz="hidden">👁 מוסתרים (${hidden})</button>` : ""}
    </div>`);
    if (on && !A.cardOf(fz)) fz.insertAdjacentHTML("beforeend", `<div class="ed-fz-h" contenteditable="false" title="גררו כדי לשנות את גובה האזור">⇕ גובה האזור</div>`);
    // a card: handles on its sides (width) and bottom (height)
    const card = A.cardOf(fz);
    if (card) {
      card.querySelectorAll(":scope > .ed-card-hd").forEach(x => x.remove());
      card.insertAdjacentHTML("beforeend", ["e", "w", "s"].map(d =>
        `<div class="ed-card-hd" data-cd="${d}" contenteditable="false" title="${d === "s" ? "גררו כדי לשנות את גובה המשטח" : "גררו כדי לשנות את רוחב המשטח"}"></div>`).join(""));
    }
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
  if (act === "more") { const ty = await chooseKind(); return ty && addElement(fz, ty); }
  return addElement(fz, act);
}

async function showHidden(fz) {
  const cid = fz.dataset.free, a = L()[cid] || {};
  const list = [];
  for (const [k, it] of Object.entries(a.items || {})) {
    if (it.hide) list.push({ k, label: `החזרת ${uLabel(k)}`, ph: false });
    if (it.m?.hide) list.push({ k, label: `החזרת ${uLabel(k)} (בטלפון)`, ph: true });
  }
  if (!list.length) return;
  const pick = await C.modal({
    title: "אלמנטים מוסתרים באזור",
    body: `<p class="ed-small">לחצו על אלמנט כדי להחזיר אותו לאתר.</p>`,
    buttons: [{ label: "סגירה", value: null }, ...list.map(x => ({ label: x.label, value: x, primary: true }))],
  });
  if (!pick) return;
  if (pick.ph) delete a.items[pick.k].m.hide; else delete a.items[pick.k].hide;
  save();
  A.applyLayout(fz.parentElement);
  decorateAreas();
}

// What can be added
const KINDS = [["text", "✎ טקסט"], ["img", "🖼 תמונה"], ["button", "🔘 כפתור"], ["shape", "● צורה"], ["carousel", "🎞 גלריה נגללת"],
  ["divider", "━ קו מפריד"], ["icon", "★ סמל"], ["social", "📱 רשתות חברתיות"], ["video", "▶ וידאו מיוטיוב"], ["form", "📝 טופס"], ["embed", "⧉ הטמעה (אתר / קוד)"]];
export async function chooseKind() {
  return C.modal({
    title: "＋ הוספה",
    body: `<p class="ed-small">האלמנט החדש נכנס לאזור של האלמנט שבחרתם – ואם לא בחרתם, לאזור שבאמצע המסך. אחר כך גוררים אותו לאן שרוצים.</p>
      <div class="ed-kinds">${elClip()?.length ? `<button type="button" data-kind="paste" class="ed-paste">📥 הדבקת מה שהועתק</button>` : ""}${KINDS.map(([k, l]) => `<button type="button" data-kind="${k}">${l}</button>`).join("")}</div>`,
    buttons: [{ label: "ביטול", value: null }],
    onOpen: m => m.addEventListener("click", e => {
      const b = e.target.closest("[data-kind]");
      if (b) { m.querySelector(".ed-modal-btns button").dispatchEvent(new Event("pick")); m._pick = b.dataset.kind; m.querySelector(".ed-modal-btns button").click(); }
    }),
  }).then(v => v ?? lastKind());
}
let kindPicked = null;
const lastKind = () => { const k = kindPicked; kindPicked = null; return k; };
document.addEventListener("click", e => { const b = e.target.closest?.(".ed-kinds [data-kind]"); if (b) kindPicked = b.dataset.kind; }, true);

// picking an icon
async function chooseIcon(current) {
  const names = Object.keys(A.ICONS).filter(n => !["facebook", "instagram", "whatsapp", "youtube", "tiktok", "telegram", "x"].includes(n));
  let picked = null;
  await C.modal({
    title: "★ בחירת סמל",
    body: `<div class="ed-icons">${[...names, "facebook", "instagram", "whatsapp", "youtube", "tiktok", "telegram", "x"].map(n =>
      `<button type="button" data-icon="${n}" class="${n === current ? "on" : ""}" title="${n}"><svg viewBox="0 0 24 24"><path d="${A.ICONS[n]}"/></svg></button>`).join("")}</div>`,
    buttons: [{ label: "ביטול", value: null }],
    onOpen: m => m.addEventListener("click", e => {
      const b = e.target.closest("[data-icon]");
      if (b) { picked = b.dataset.icon; m.querySelector(".ed-modal-btns button").click(); }
    }),
  });
  return picked;
}
// links of the social icons
async function editSocial(ex) {
  const nets = Object.keys(A.SOCIAL);
  const cur = Object.fromEntries((ex.nets || []).map(n => [n.n, n.url]));
  const v = await C.modal({
    title: "📱 רשתות חברתיות", wide: true,
    body: `<div class="ed-form">${nets.map(n => `<label>${A.SOCIAL[n][0]} <input data-net="${n}" dir="ltr" value="${escH(cur[n] || "")}" placeholder="${n === "mail" ? "כתובת מייל" : n === "whatsapp" ? "https://wa.me/972…" : "https://…"}"></label>`).join("")}</div>
      <p class="ed-small">רק רשתות עם קישור מוצגות. הסדר כאן הוא הסדר באתר.</p>`,
    buttons: [{ label: "ביטול", value: null }, { label: "שמירה", primary: true,
      value: m => [...m.querySelectorAll("[data-net]")].map(i => ({ n: i.dataset.net, url: i.value.trim() })).filter(x => x.url) }],
  });
  if (!v) return false;
  ex.nets = v.map(x => ({ n: x.n, url: x.n === "mail" ? x.url : C.fixUrl(x.url) }));
  return true;
}
// address of a video / an outside page
async function editFrame(ex, kind) {
  const video = kind === "video", form = kind === "form";
  const v = await C.modal({
    title: video ? "▶ וידאו" : form ? "📝 טופס" : "⧉ הטמעה", wide: true,
    body: video ? `<div class="ed-form"><label>קישור לסרטון ביוטיוב (או Vimeo) <input data-n="url" dir="ltr" value="${escH(ex.url || "")}" placeholder="https://www.youtube.com/watch?v=…"></label></div>
        <p class="ed-small">מעתיקים את הכתובת מהדפדפן או מכפתור "שיתוף" ביוטיוב.</p>`
      : form ? `<div class="ed-form"><label>קישור לטופס Google <input data-n="url" dir="ltr" value="${escH(ex.url || "")}" placeholder="https://docs.google.com/forms/…"></label></div>
        <p class="ed-small">טופס יצירת קשר או הרשמה: יוצרים טופס ב-<b>Google Forms</b> (forms.new), לוחצים "שליחה" ← 🔗 ומעתיקים את הקישור לכאן. התשובות נשמרות אצלכן ב-Google Forms, ואפשר לקבל עליהן מייל.</p>`
      : `<div class="ed-form"><label>קישור לדף שיוצג באתר (מפה, יומן, טופס…) <input data-n="url" dir="ltr" value="${escH(ex.url || "")}" placeholder="https://…"></label>
        <label>או קוד הטמעה (HTML) <textarea data-n="code" dir="ltr" rows="5" placeholder="<iframe …></iframe>">${escH(ex.code || "")}</textarea></label></div>
        <p class="ed-small">קוד מוצג בתוך מסגרת נפרדת, כך שהוא לא יכול לשבש את שאר האתר. כתובת צריכה להתחיל ב-https.</p>`,
    buttons: [{ label: "ביטול", value: null }, { label: "שמירה", primary: true,
      value: m => ({ url: m.querySelector("[data-n=url]").value.trim(), code: m.querySelector("[data-n=code]")?.value.trim() || "" }) }],
  });
  if (!v) return false;
  if (video && v.url && !A.videoSrc(v.url)) { C.toast("זה לא נראה כמו קישור לסרטון ביוטיוב או Vimeo", "error"); return false; }
  if (!video && v.url && !A.embedSrc(v.url)) { C.toast("הכתובת צריכה להתחיל ב-https://", "error"); return false; }
  // a pasted <iframe src="…"> becomes just its address
  const m = v.code.match(/^<iframe[^>]*\ssrc="(https:[^"]+)"[^>]*>\s*<\/iframe>$/i);
  ex.url = v.url || (m ? m[1].replace(/&amp;/g, "&") : "");
  if (ex.url || !v.code || m) delete ex.code; else ex.code = v.code;
  return true;
}

async function addElement(fz, type) {
  if (!desk()) return C.toast("הוספת אלמנטים חופשיים עובדת במסך של מחשב.");
  if (type === "paste") return pasteElement(fz);
  let shape = null;
  if (type === "shape") {
    shape = await C.modal({
      title: "איזו צורה?",
      body: `<p class="ed-small">אחרי ההוספה אפשר למתוח, לסובב, ולשנות צבע, שקיפות ושוליים מטושטשים ב-🎨 עיצוב.</p>`,
      buttons: [{ label: "ביטול", value: null }, ...A.SHAPES.map(s => ({ label: `${SHAPE_ICON[s]} ${SHAPE_LABEL[s]}`, value: s }))],
    });
    if (!shape) return;
  }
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
  if (["icon", "social", "video", "form", "embed", "divider"].includes(type)) {
    const ex = { type: { form: "embed", divider: "shape" }[type] || type };
    if (type === "icon") { const ic = await chooseIcon(); if (!ic) return; ex.icon = ic; }
    if (type === "social") ex.nets = A.files.site?.facebook_url ? [{ n: "facebook", url: A.files.site.facebook_url }] : [];
    if (type === "social" && !await editSocial(ex)) return;
    if (["video", "form", "embed"].includes(type) && !await editFrame(ex, type)) return;
    if (type === "divider") ex.shape = "line";
    const size = { icon: [80, 80], social: [300, 44], video: [640, 360], form: [640, 760], embed: [640, 450], divider: [Math.min(a.W, 900), 3] }[type];
    a.extra[id] = ex;
    a.items[`x-${id}`] = { x: round((a.W - size[0]) / 2), y, w: size[0], h: size[1], ...(type === "divider" ? { box: { fill: "#8d0f5b" } } : {}) };
  } else if (type === "carousel") {
    const p = await C.pickImage({ maxW: 1600 });
    if (!p) return;
    const w = round(Math.min(a.W, 1000));
    a.extra[id] = { type: "carousel", images: [p] };
    a.items[`x-${id}`] = { x: round((a.W - w) / 2), y, w, h: 260 };
  } else if (type === "shape") {
    const line = shape === "line";
    const w = line ? 320 : 200, hh = line ? 6 : 200;
    a.extra[id] = { type: "shape", shape };
    a.items[`x-${id}`] = { x: round((a.W - w) / 2), y, w, h: hh, box: { fill: "#8d0f5b" } };
  } else if (type === "img") {
    const p = await C.pickImage({ maxW: 2000 });
    if (!p) return;
    const { w: iw, h: ih } = C.lastPick();
    const w = round(Math.min(380, a.W * 0.6));
    a.extra[id] = { type: "img", src: p };
    a.items[`x-${id}`] = { x: round((a.W - w) / 2), y, w, h: round(w * ih / iw) };
    if (A.cardOf(fz)) {
      const Hc = +fz.style.getPropertyValue("--Hc") || a.H, us = [...fz.querySelectorAll("[data-u]")].filter(o => o.closest(".fz") === fz && !o.hidden);
      const end = Math.max(0, ...us.map(o => o.offsetLeft + o.offsetWidth)), start = us.length ? Math.min(...us.map(o => o.offsetLeft)) : 0;
      if (a.W - end > 200) a.items[`x-${id}`] = { x: round(end + 20), y: 0, w: round(a.W - end - 20), h: round(Hc) };
      else if (start > 200) a.items[`x-${id}`] = { x: 0, y: 0, w: round(start - 20), h: round(Hc) };
    }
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
  if (type === "shape") C.toast("גררו כדי להזיז, הריבועים בצדדים מותחים, ⟳ מסובב. ⬇ שולח אותה אל מאחורי טקסט.");
  if (type === "carousel") editCarousel(u);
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
  if (from === to) return;
  for (const [a, b] of [[from, to], [`page:${from}`, `page:${to}`]]) if (l[a]) { l[b] = l[a]; delete l[a]; }
  save();
}
export function dropArea(cid) {
  if (L()[cid] || L()[`page:${cid}`]) { delete L()[cid]; delete L()[`page:${cid}`]; save(); }
}
// "＋ הוספה" in the top bar: into the area of the picked element, or the area in the middle of the screen
export function addToPage(type) {
  let fz = sel && fzOf(sel);
  if (!fz) {
    const mid = innerHeight / 2;
    const all = [...document.querySelectorAll("#main .fz")].filter(f => !f.closest("[hidden]"));
    fz = all.find(f => { const r = f.parentElement.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; })
      || all.sort((x, y) => Math.abs(x.parentElement.getBoundingClientRect().top - mid) - Math.abs(y.parentElement.getBoundingClientRect().top - mid))[0];
  }
  if (!fz) return C.toast("אין בעמוד הזה אזור שאפשר להוסיף אליו");
  return addElement(fz, type);
}
export { newId };

/* ---------- the pictures of a scrolling strip ---------- */

async function editCarousel(u) {
  const key = { ...selKey };
  const ex = L()[key.cid]?.extra?.[key.label.slice(2)];
  if (!ex) return;
  ex.images = (ex.images || []).filter(Boolean);
  const list = () => ex.images.map((s, i) => `<div class="ed-car-it"><img src="${escH(A.asset(s))}" alt="">
      <div><button type="button" data-ci="prev" data-i="${i}" title="מוקדם יותר">→</button><button type="button" data-ci="next" data-i="${i}" title="מאוחר יותר">←</button>
      <button type="button" data-ci="del" data-i="${i}" class="ed-danger" title="הסרה">🗑</button></div></div>`).join("")
    || `<p class="ed-small">עדיין אין תמונות</p>`;
  await C.modal({
    title: "🖼 תמונות הגלריה הנגללת", wide: true,
    body: `<div class="ed-car-list">${list()}</div>
      <button type="button" data-ci="add" class="ed-primary">＋ הוספת תמונה</button>
      <div class="ed-car-opts">
        <label>תנועה לבד <select data-co="auto"><option value="">בלי – רק בעכבר ובחצים</option><option value="slow"${ex.auto === "slow" ? " selected" : ""}>פס רץ איטי</option><option value="fast"${ex.auto === "fast" ? " selected" : ""}>פס רץ מהיר</option></select></label>
        <label class="ed-check"><input type="checkbox" data-co="lb" ${ex.lb === false ? "" : "checked"}> תמונה נפתחת על כל המסך בלחיצה</label>
      </div>
      <p class="ed-small">מבקרים מזיזים את הפס כשהעכבר קרוב לקצה שלו, בחצים, או בהחלקה באצבע בטלפון. את הגובה והרוחב משנים בריבועים שבצדדים.</p>`,
    buttons: [{ label: "סיום", value: true, primary: true }],
    onOpen: m => m.addEventListener("change", e => {
      const o = e.target.dataset.co;
      if (o === "auto") { if (e.target.value) ex.auto = e.target.value; else delete ex.auto; save(); }
      if (o === "lb") { if (e.target.checked) delete ex.lb; else ex.lb = false; save(); }
    }) || m.addEventListener("click", async e => {
      const b = e.target.closest("[data-ci]");
      if (!b) return;
      const i = +b.dataset.i, imgs = ex.images;
      if (b.dataset.ci === "add") { const p = await C.pickImage({ maxW: 1600 }); if (!p) return; imgs.push(p); }
      if (b.dataset.ci === "del") imgs.splice(i, 1);
      if (b.dataset.ci === "prev" && i > 0) [imgs[i - 1], imgs[i]] = [imgs[i], imgs[i - 1]];
      if (b.dataset.ci === "next" && i < imgs.length - 1) [imgs[i + 1], imgs[i]] = [imgs[i], imgs[i + 1]];
      m.querySelector(".ed-car-list").innerHTML = list();
      save();
    }),
  });
  await C.rerender();
  const n = document.querySelector(`[data-free="${key.cid}"] [data-u="${key.label}"]`);
  if (n) select(n);
}

/* ---------- a link on a whole element ---------- */

async function editLink(u) {
  const key = { ...selKey };
  const it0 = peekItem(u);
  const v = await C.modal({
    title: "🔗 קישור על האלמנט",
    body: `<div class="ed-form">
      ${C.linkPicker(it0.href || "", "לאן לוחצים מגיעים")}
    </div>
    <p class="ed-small">קישור לאתר אחר נפתח בלשונית חדשה. במצב עריכה הלחיצה לא מובילה לשום מקום, כדי שאפשר יהיה לערוך.</p>`,
    buttons: [{ label: "ביטול", value: null }, ...(it0.href ? [{ label: "הסרת הקישור", value: { remove: true }, danger: true }] : []),
      { label: "שמירה", primary: true, value: m => ({ url: m.querySelector("[data-n=url]").value.trim() }) }],
    onOpen: m => C.bindLinkPicker(m),
  });
  if (!v) return;
  const n = document.querySelector(`[data-free="${key.cid}"] [data-u="${key.label}"]`);
  if (!n) return;
  stableCid(fzOf(n));
  const it = itemOf(n);
  if (v.remove || !v.url) delete it.href;
  else it.href = C.fixUrl(v.url);
  A.applyUnit(n, it, isFree(n));
  save();
  draw();
  C.toast(it.href ? "הקישור נשמר. מבקרים שילחצו על האלמנט יגיעו אליו." : "הקישור הוסר");
}

/* ---------- copy the look of one element to another ---------- */

const CLIP = "aspamia.styleclip";
const kindOf = u => (isShape(u) ? "shape" : u.tagName === "IMG" || isCar(u) ? "img" : "text");
function clipKind() { try { return JSON.parse(localStorage.getItem(CLIP))?.kind || ""; } catch { return ""; } }
function copyStyle(u) {
  const it = peekItem(u), kind = kindOf(u);
  const clip = { kind, box: it.box ? JSON.parse(JSON.stringify(it.box)) : null };
  if (kind === "text" && u.dataset.f && u.dataset.k) clip.text = C.getPath(A.files[u.dataset.f], `${u.dataset.k}__style`) || null;
  localStorage.setItem(CLIP, JSON.stringify(clip));
  draw();
  C.toast("העיצוב הועתק. בחרו אלמנט אחר ← 📋 הדבקת עיצוב");
}
async function pasteStyle(u) {
  let clip;
  try { clip = JSON.parse(localStorage.getItem(CLIP)); } catch {}
  if (!clip) return;
  const kind = kindOf(u), key = { ...selKey };
  stableCid(fzOf(u));
  const it = itemOf(u);
  // shapes and other elements have different looks: only what fits is taken
  if ((clip.kind === "shape") === (kind === "shape")) { if (clip.box) it.box = JSON.parse(JSON.stringify(clip.box)); else delete it.box; }
  else if (clip.box?.op != null) (it.box ||= {}).op = clip.box.op;
  if (kind === "text" && clip.kind === "text" && u.dataset.f && u.dataset.k) {
    const f = u.dataset.f, k = `${u.dataset.k}__style`;
    const keep = C.getPath(A.files[f], k) || {};
    const s = { ...(clip.text || {}) };
    if (keep.w) s.w = keep.w;
    if (Object.keys(s).length) C.setPath(A.files[f], k, s);
    else if (C.getPath(A.files[f], k)) C.setPath(A.files[f], k, undefined);
    C.touch(f);
  }
  save();
  await C.rerender();
  const n = document.querySelector(`[data-free="${key.cid}"] [data-u="${key.label}"]`);
  if (n) select(n);
  C.toast("העיצוב הודבק");
}

/* ---------- turning (rotation) ---------- */

function turn(e, u) {
  if (locked(u)) return C.toast("🔒 האלמנט נעול");
  const fz = fzOf(u);
  if (!makeFree(fz)) return;
  const r = freeRect(u), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const it = itemOf(u), r0 = +it.rot || 0;
  const a0 = Math.atan2(e.clientY - cy, e.clientX - cx);
  const move = ev => {
    let d = r0 + (Math.atan2(ev.clientY - cy, ev.clientX - cx) - a0) * 180 / Math.PI;
    d = ((d + 540) % 360) - 180;
    if (ev.shiftKey) d = Math.round(d / 15) * 15;
    else { const n = Math.round(d / 45) * 45; if (Math.abs(n - d) < 4) d = n; } // easy to get straight / 45°
    it.rot = Math.round(d) || 0;
    if (!it.rot) delete it.rot;
    A.applyUnit(u, it, true);
    draw();
  };
  const up = () => { removeEventListener("pointermove", move); removeEventListener("pointerup", up); save(); };
  document.body.classList.add("ed-dragging");
  addEventListener("pointermove", move);
  addEventListener("pointerup", () => document.body.classList.remove("ed-dragging"), { once: true });
  addEventListener("pointerup", up);
}

/* ---------- texts: click = pick (and drag), click again or double-click = write ---------- */

function onTextDown(e) {
  if (e.button !== 0 || e.shiftKey || e.defaultPrevented) return;
  const u = e.target.closest?.("[data-u]");
  if (!u || !isText(u) || !u.closest(".fz")) return;
  if (document.activeElement === u) return; // already writing in it: normal text selection
  if (e.target.closest("a.button")) return; // a button inside a text opens its own form
  e.preventDefault(); // no cursor yet
  document.activeElement?.blur?.();
  const again = sel === u && !group.size;
  if (!again) select(u);
  const tap = () => { if (again) editAt(u, e.clientX, e.clientY); };
  if (desk()) drag(e, u, "move", tap);
  else { quiet = false; draw(); tap(); } // phones: the mouse events of a tap come after the finger is lifted

}
// start writing in a text, with the cursor where it was clicked (or at the end)
export function editAt(u, x, y) {
  if (!u?.isContentEditable) return;
  u.focus({ preventScroll: true });
  const s = getSelection();
  let r = x != null && document.caretRangeFromPoint ? document.caretRangeFromPoint(x, y) : null;
  if (!r || !u.contains(r.startContainer)) { r = document.createRange(); r.selectNodeContents(u); r.collapse(false); }
  s.removeAllRanges();
  s.addRange(r);
  u.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
}

/* ---------- Shift+click: pick several elements ---------- */

function onShiftPick(e) {
  if (!e.shiftKey || e.button !== 0 || !sel || !desk() || inSel(e.target)) return;
  const u = e.target.closest?.("[data-u]");
  if (!u || u === sel || fzOf(u) !== fzOf(sel)) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  // the mousedown/click that follow would focus or select the element: swallow them
  const stop = ev => { ev.preventDefault(); ev.stopImmediatePropagation(); };
  addEventListener("mousedown", stop, { capture: true, once: true });
  addEventListener("click", stop, { capture: true, once: true });
  setTimeout(() => { removeEventListener("mousedown", stop, { capture: true }); removeEventListener("click", stop, { capture: true }); }, 500);
  if (group.has(u)) group.delete(u); else group.add(u);
  document.activeElement?.blur?.();
  markGroup();
  draw();
}

/* ---------- alignment ---------- */

function align(kind) {
  const fz = fzOf(sel);
  if (!makeFree(fz)) return;
  const a = areaOf(fz.dataset.free);
  const rs = members().filter(u => fzOf(u) === fz).map(u => {
    const it = itemOf(u);
    return { u, it, x: +it.x || 0, y: +it.y || 0, w: u.offsetWidth, h: u.offsetHeight };
  });
  const one = rs.length === 1;
  const H = +fz.style.getPropertyValue("--Hc") || a.H;
  const L0 = one ? 0 : Math.min(...rs.map(r => r.x)), R0 = one ? a.W : Math.max(...rs.map(r => r.x + r.w));
  const T0 = one ? 0 : Math.min(...rs.map(r => r.y)), B0 = one ? H : Math.max(...rs.map(r => r.y + r.h));
  const set = {
    right: r => (r.x = R0 - r.w), left: r => (r.x = L0), hcenter: r => (r.x = (L0 + R0 - r.w) / 2),
    top: r => (r.y = T0), bottom: r => (r.y = B0 - r.h), vcenter: r => (r.y = (T0 + B0 - r.h) / 2),
  };
  if (set[kind]) rs.forEach(set[kind]);
  if (kind === "dh" || kind === "dv") { // equal gaps between the elements
    const [p, s] = kind === "dh" ? ["x", "w"] : ["y", "h"];
    rs.sort((m, n) => m[p] - n[p]);
    const gap = ((kind === "dh" ? R0 - L0 : B0 - T0) - rs.reduce((n, r) => n + r[s], 0)) / (rs.length - 1);
    let at = kind === "dh" ? L0 : T0;
    for (const r of rs) { r[p] = at; at += r[s] + gap; }
  }
  for (const r of rs) { r.it.x = round(r.x); r.it.y = round(r.y); A.applyUnit(r.u, r.it, true); }
  save();
  A.fitFree(fz.parentElement);
  draw();
}

/* ---------- duplicate ---------- */

// Any element as an "added element" definition (to copy it, or to paste it elsewhere).
function extraOf(u) {
  const a = L()[cidOf(u)] || {};
  const src = A.files[u.dataset.f], k = u.dataset.k;
  const own = u.dataset.u.startsWith("x-") ? a.extra?.[u.dataset.u.slice(2)] : null;
  if (own) return JSON.parse(JSON.stringify(own));
  if (u.tagName === "IMG") return { type: "img", src: C.getPath(src, k) };
  const plain = u.dataset.t === "text";
  const x = { type: "html", html: C.getPath(src, k) ?? (plain ? u.innerText.trim() : u.innerHTML) };
  if (plain) { x.kind = "text"; x.tag = u.tagName.toLowerCase(); }
  x.cls = [...u.classList].filter(c => !c.startsWith("ed-") && c !== "x-text").join(" ");
  const st = C.getPath(src, `${k}__style`);
  if (st) x.html__style = JSON.parse(JSON.stringify(st));
  return x;
}

/* ---------- copy an element, paste it in any area of any page ---------- */

const ELCLIP = "aspamia.elclip";
const elClip = () => { try { return JSON.parse(localStorage.getItem(ELCLIP)); } catch { return null; } };
function copyElement(u) {
  const its = members().map(m => {
    const it = JSON.parse(JSON.stringify(peekItem(m)));
    delete it.hide; delete it.m; delete it.g; delete it.lock;
    if (it.w == null) it.w = Math.round(m.offsetWidth / scaleOf(fzOf(m)));
    if (sized(m) && it.h == null) it.h = Math.round(m.offsetHeight / scaleOf(fzOf(m)));
    return { ex: extraOf(m), it };
  });
  localStorage.setItem(ELCLIP, JSON.stringify(its));
  draw();
  C.toast(`${its.length > 1 ? `${its.length} אלמנטים הועתקו` : "האלמנט הועתק"}. אפשר להדביק בכל עמוד: Ctrl+V, או ＋ הוספה ← 📥 הדבקה.`);
}
export async function pasteElement(fz) {
  const clip = elClip();
  if (!clip?.length) return C.toast("עוד לא הועתק אלמנט");
  fz ||= sel ? fzOf(sel) : pickArea();
  if (!fz) return C.toast("אין בעמוד הזה אזור שאפשר להדביק אליו");
  const cid = stableCid(fz);
  if (!makeFree(fz)) return;
  const a = areaOf(cid);
  a.extra ||= {};
  a.items ||= {};
  const s = scaleOf(fz), r = fz.getBoundingClientRect();
  const y0 = Math.max(0, Math.min((innerHeight / 2 - r.top) / s - 40, (a.H || 200) - 40));
  const top = Math.min(...clip.map(c => +c.it.y || 0)), left = Math.min(...clip.map(c => +c.it.x || 0));
  const right = Math.max(...clip.map(c => (+c.it.x || 0) + (+c.it.w || 0)));
  const dx = (a.W - (right - left)) / 2 - left;
  let z = Math.max(...Object.values(a.items).map(o => +o.z || 1), 1);
  const g = clip.length > 1 ? newId() : null, labels = [];
  for (const c of clip) {
    const id = newId();
    a.extra[id] = c.ex;
    a.items[`x-${id}`] = { ...c.it, x: round((+c.it.x || 0) + dx), y: round(y0 + (+c.it.y || 0) - top), z: ++z, ...(g ? { g } : {}) };
    labels.push(`x-${id}`);
  }
  save();
  selKey = { cid, label: labels[0] };
  await C.rerender();
  const n = document.querySelector(`[data-free="${cid}"] [data-u="${labels[0]}"]`);
  if (n) select(n);
  C.toast("הודבק – גררו למקום");
}
function pickArea() {
  const mid = innerHeight / 2;
  const all = [...document.querySelectorAll("#main .fz")].filter(f => !f.closest("[hidden]"));
  return all.find(f => { const r = f.parentElement.getBoundingClientRect(); return r.top <= mid && r.bottom >= mid; })
    || all.sort((x, y) => Math.abs(x.parentElement.getBoundingClientRect().top - mid) - Math.abs(y.parentElement.getBoundingClientRect().top - mid))[0];
}

const GRID = 10;
const gridOn = () => localStorage.getItem("aspamia.grid") === "1";
export function toggleGrid() {
  localStorage.setItem("aspamia.grid", gridOn() ? "0" : "1");
  document.body.classList.toggle("ed-grid", gridOn());
  C.toast(gridOn() ? "▦ רשת מופעלת: הזזה ושינוי גודל בקפיצות של 10" : "הרשת כבויה");
  return gridOn();
}

/* ---------- list of everything on the page (layers) ---------- */

let layersOpen = false;
export function toggleLayers() { layersOpen = !layersOpen; refreshLayers(); }
function unitName(u) {
  if (isShape(u)) return `${SHAPE_ICON[u.dataset.shape] || "●"} צורה`;
  if (isCar(u)) return "🎞 גלריה נגללת";
  if (u.matches(".x-icon")) return "★ סמל";
  if (u.matches(".x-social")) return "📱 רשתות חברתיות";
  if (u.matches(".x-video")) return "▶ וידאו";
  if (u.matches(".x-embed")) return "⧉ הטמעה";
  if (u.tagName === "IMG") return `🖼 ${uLabel(u.dataset.u).startsWith("תמונה") ? uLabel(u.dataset.u) : "תמונה"}`;
  const txt = u.textContent.trim().replace(/\s+/g, " ");
  return `✎ ${txt ? `"${txt.slice(0, 26)}${txt.length > 26 ? "…" : ""}"` : uLabel(u.dataset.u)}`;
}
function refreshLayers() {
  let pane = document.getElementById("ed-layers");
  if (!layersOpen) { pane?.remove(); return; }
  if (!pane) {
    pane = C.h(`<aside id="ed-layers" dir="rtl"></aside>`);
    document.body.append(pane);
    pane.addEventListener("click", onLayersClick);
  }
  const main = document.getElementById("main");
  const parts = [...main.children].filter(k => k.dataset.sec);
  const zOf = o => { const z = peekItem(o).z; return z == null || z === "" ? 1 : +z; };
  pane.innerHTML = `<div class="ed-ly-head"><b>☰ שכבות בעמוד</b><button type="button" data-ly="close" title="סגירה">✕</button></div>
    <p class="ed-small">למעלה ברשימה = מעל. לחיצה בוחרת.</p>` + parts.map(k => {
    const units = [...k.querySelectorAll("[data-u]")].filter(u => u.closest(".fz"));
    const sorted = units.map((u, i) => ({ u, i })).sort((a, b) => zOf(b.u) - zOf(a.u) || b.i - a.i).map(x => x.u);
    return `<div class="ed-ly-sec${k.hidden ? " off" : ""}"><div class="ed-ly-sec-h">${escH(partName(k))}${k.hidden ? " (מוסתר)" : ""}</div>${sorted.map(u => {
      const it = peekItem(u), id = `${cidOf(u)}|${u.dataset.u}`;
      return `<div class="ed-ly-row${u === sel || group.has(u) ? " on" : ""}${it.hide ? " off" : ""}" data-ly-id="${escH(id)}">
        <span data-ly="pick">${escH(unitName(u))}</span>
        <button type="button" data-ly="up" title="שכבה מעל">▲</button><button type="button" data-ly="down" title="שכבה מתחת">▼</button>
        <button type="button" data-ly="hide" title="${it.hide ? "להציג" : "להסתיר"}">${it.hide ? "🙈" : "👁"}</button>
        <button type="button" data-ly="lock" title="${it.lock ? "לשחרר" : "לנעול"}">${it.lock ? "🔒" : "🔓"}</button></div>`;
    }).join("")}</div>`;
  }).join("");
}
async function onLayersClick(e) {
  const b = e.target.closest("[data-ly]");
  if (!b) return;
  if (b.dataset.ly === "close") { layersOpen = false; return refreshLayers(); }
  const [cid, label] = b.closest("[data-ly-id]").dataset.lyId.split("|");
  const u = document.querySelector(`[data-free="${CSS.escape(cid)}"] [data-u="${CSS.escape(label)}"]`);
  if (!u) return;
  const act = b.dataset.ly;
  if (act === "pick") { if (!u.hidden) { u.scrollIntoView({ block: "center", behavior: "smooth" }); select(u); } return; }
  if (act === "lock") { const it = itemOf(u); if (it.lock) delete it.lock; else it.lock = true; save(); draw(); return refreshLayers(); }
  if (act === "hide") {
    const it = itemOf(u);
    if (it.hide) delete it.hide; else { it.hide = true; if (sel === u) deselect(); }
    save();
    A.applyLayout(fzOf(u).parentElement);
    decorateAreas();
    return refreshLayers();
  }
  // one layer up / down inside its area
  const fz = fzOf(u);
  if (!makeFree(fz)) return;
  const units = [...fz.querySelectorAll("[data-u]")].filter(o => o.closest(".fz") === fz);
  const zOf = o => { const z = peekItem(o).z; return z == null || z === "" ? 1 : +z; };
  const order = units.map((o, i) => ({ o, i })).sort((a, b) => zOf(a.o) - zOf(b.o) || a.i - b.i).map(x => x.o);
  const i = order.indexOf(u), j = i + (act === "up" ? 1 : -1);
  if (j < 0 || j >= order.length) return;
  [order[i], order[j]] = [order[j], order[i]];
  order.forEach((o, n) => { itemOf(o).z = n + 1; });
  A.applyLayout(fz.parentElement);
  save();
  refreshLayers();
}

/* ---------- lock, group ---------- */

const locked = u => !!peekItem(u).lock;
function toggleLock(u) {
  const it = itemOf(stableCid(fzOf(u)) && u);
  if (it.lock) delete it.lock; else it.lock = true;
  save();
  draw();
  refreshLayers();
  C.toast(it.lock ? "🔒 האלמנט נעול: אי אפשר להזיז, לשנות גודל או למחוק אותו בטעות" : "🔓 האלמנט שוחרר");
}
function groupOf(u) {
  const g = peekItem(u).g;
  if (!g) return [];
  const fz = fzOf(u);
  return [...fz.querySelectorAll("[data-u]")].filter(o => o !== u && o.closest(".fz") === fz && !o.hidden && peekItem(o).g === g);
}
function makeGroup() {
  const g = newId();
  for (const m of members()) itemOf(m).g = g;
  save();
  draw();
  C.toast("🔗 קובצו לקבוצה: לחיצה על אחד בוחרת את כולם, וגוררים אותם יחד");
}
function ungroup() {
  for (const m of members()) delete itemOf(m).g;
  group.clear();
  markGroup();
  save();
  draw();
  C.toast("הקבוצה פורקה");
}

async function duplicate(u) {
  if (!u) return;
  const fz = fzOf(u), cid = stableCid(fz);
  const free = desk() && makeFree(fz);
  const a = areaOf(cid);
  a.extra ||= {};
  a.items ||= {};
  const id = newId(), it = JSON.parse(JSON.stringify(peekItem(u)));
  delete it.hide; delete it.m;
  a.extra[id] = extraOf(u);
  if (free) {
    const zs = Object.values(a.items).map(o => +o.z || 1);
    Object.assign(it, { x: (+it.x || 0) + 24, y: (+it.y || 0) + 24, z: Math.max(...zs, 1) + 1 });
    if (sized(u) && it.h == null) it.h = u.offsetHeight;
  }
  a.items[`x-${id}`] = it;
  save();
  selKey = { cid, label: `x-${id}` };
  await C.rerender();
  const n = document.querySelector(`[data-free="${cid}"] [data-u="x-${id}"]`);
  if (n) select(n);
  C.toast(free ? "נוצר עותק – גררו אותו למקום" : "נוצר עותק בסוף האזור");
}

/* ---------- phones: order, hide only there (text size is in the text toolbar) ---------- */

function phoneUnits(fz) {
  const us = [...fz.querySelectorAll("[data-u]")].filter(x => x.closest(".fz") === fz && !x.hidden);
  const r = new Map(us.map(x => [x, x.getBoundingClientRect()]));
  return us.sort((p, q) => r.get(p).top - r.get(q).top || r.get(q).right - r.get(p).right);
}
function phoneMove(u, d) {
  const fz = fzOf(u), cid = stableCid(fz), a = areaOf(cid);
  a.items ||= {};
  const us = phoneUnits(fz), i = us.indexOf(u), j = i + d;
  if (j < 0 || j >= us.length) return C.toast(d < 0 ? "זה כבר הראשון באזור" : "זה כבר האחרון באזור");
  [us[i], us[j]] = [us[j], us[i]];
  us.forEach((x, n) => { const it = itemOf(x); (it.m ||= {}).o = n; });
  save();
  A.applyLayout(fz.parentElement);
  draw();
  sel.scrollIntoView({ block: "nearest", behavior: "smooth" });
}
function phoneHide(u) {
  const fz = fzOf(u);
  stableCid(fz);
  (itemOf(u).m ||= {}).hide = true;
  deselect();
  save();
  A.applyLayout(fz.parentElement);
  decorateAreas();
  C.toast(`${uLabel(u.dataset.u)} הוסתר/ה בטלפונים בלבד. אפשר להחזיר מהכפתור "מוסתרים".`);
}
// Text size on phones (the A−/A+ buttons of the text toolbar, while in phone view)
export function phoneSize(el) {
  const it = peekItem(el);
  return +it.m?.s || +C.getPath(A.files[el.dataset.f], `${el.dataset.k}__style`)?.s || 1;
}
export function setPhoneSize(el, d) {
  const fz = fzOf(el);
  if (!fz) return;
  stableCid(fz);
  const it = itemOf(el), m = (it.m ||= {});
  m.s = Math.round(Math.min(4, Math.max(0.5, phoneSize(el) + d)) * 10) / 10;
  A.applyUnit(el, it, isFree(el));
  save(`msize:${cidOf(el)}:${el.dataset.u}`);
  return m.s;
}

/* ---------- box look: background, corners, frame, shadow, transparency ---------- */

function openBox() {
  document.getElementById("ed-bgpane")?.remove();
  const key = { ...selKey };
  const cur = () => document.querySelector(`[data-free="${key.cid}"] [data-u="${key.label}"]`);
  const u0 = cur();
  if (!u0) return;
  stableCid(fzOf(u0));
  const img = u0.tagName === "IMG", shape = isShape(u0);
  const it0 = peekItem(u0), b0 = it0.box || {};
  const hex = (v, d) => (/^#[0-9a-f]{6}$/i.test(v || "") ? v : d);
  const range = (k, label, min, max, step, val) =>
    `<label>${label} <span class="ed-range"><input type="range" min="${min}" max="${max}" step="${step}" data-k="${k}" value="${val}"><b data-v="${k}"></b></span></label>`;
  const seg = (k, opts, val) => `<span class="ed-seg" data-seg="${k}">${opts.map(([v, l]) =>
    `<button type="button" data-sv="${v}" class="${String(val) === String(v) ? "on" : ""}">${l}</button>`).join("")}</span>`;
  const sh = u0.dataset.shape;
  const plainShape = ["rect", "circle", "line"].includes(sh);
  const pane = C.h(`<aside id="ed-bgpane" class="ed-boxpane" dir="rtl">
    <button type="button" class="ed-x" data-x="close" title="סגירה">✕</button>
    <h3>${shape ? `עיצוב ה${SHAPE_LABEL[sh] || "צורה"}` : `עיצוב ${escH(uLabel(key.label))}`}</h3>
    ${shape ? `<label>צורה ${seg("shape", A.SHAPES.map(s => [s, SHAPE_ICON[s]]), sh)}</label>
      <label>צבע <input type="color" data-k="fill" value="${hex(b0.fill, "#8d0f5b")}"></label>
      <label>דהייה אל הרקע ${seg("fade", [["", "בלי"], ["radial", "מהמרכז"], ["down", "למטה"], ["up", "למעלה"], ["side", "לצדדים"]], b0.fade || "")}</label>
      ${range("fs", "כמה דהייה", 5, 100, 5, b0.fs ?? 60)}
      ${range("blur", "שוליים מטושטשים", 0, 120, 1, b0.blur || 0)}` : ""}
    ${isIconish(u0) ? `<label class="ed-check"><input type="checkbox" data-k="hasfill" ${b0.fill ? "checked" : ""}> ${u0.matches(".x-social") ? "צבע אחד לכל הסמלים (במקום צבעי הרשתות)" : "צבע משלו"}</label>
      <label>צבע <input type="color" data-k="fill" value="${hex(b0.fill, "#8d0f5b")}"></label>` : ""}
    ${shape && sh === "line" ? `<label>סגנון קו ${seg("dash", [["", "רציף"], ["dash", "מקווקו"], ["dot", "נקודות"]], b0.dash || "")}</label>` : ""}
    ${!img && !shape && !isIconish(u0) ? `<label class="ed-check"><input type="checkbox" data-k="hasbg" ${b0.bg ? "checked" : ""}> רקע מאחורי הטקסט</label>
    <div class="ed-bg-only"><label>צבע הרקע <input type="color" data-k="bg" value="${hex(b0.bg, "#ffffff")}"></label>
    ${range("bga", "אטימות הרקע", 0.1, 1, 0.05, b0.bga ?? 0.85)}</div>
    ${range("pad", "מרווח פנימי", 0, 60, 2, b0.pad ?? 16)}` : ""}
    ${!shape || (plainShape && sh !== "circle") ? range("r", "פינות מעוגלות", 0, img || shape ? 300 : 60, 1, b0.r || 0) : ""}
    ${!shape || plainShape ? `${range("bw", "עובי מסגרת", 0, 12, 1, b0.bw || 0)}
    <label>צבע המסגרת <input type="color" data-k="bc" value="${hex(b0.bc, "#000000")}"></label>` : ""}
    <label>צל ${seg("sh", [[0, "בלי"], [1, "עדין"], [2, "חזק"]], +b0.sh || 0)}</label>
    ${range("op", "שקיפות", 0.05, 1, 0.05, b0.op ?? 1)}
    ${desk() ? range("rot", "סיבוב (מעלות)", -180, 180, 1, +it0.rot || 0) : ""}
    ${img && it0.zoom > 1 ? `<p class="ed-small">בתמונה עם זום הצל לא מוצג.</p>` : ""}
    ${img ? `<h4>תמונה</h4>
      <label>צורת התמונה ${seg("mask", [["", "רגיל"], ["circle", "●"], ["heart", "♥"], ["star", "★"], ["hexagon", "⬢"], ["arch", "⌒"], ["blob", "☁"], ["diamond", "◆"]], it0.mask || "")}</label>
      <label>פילטר ${seg("preset", [["", "בלי"], ["bw", "שחור-לבן"], ["sepia", "ספיה"], ["warm", "חם"], ["cool", "קר"], ["faded", "דהוי"], ["vivid", "חי"]], it0.flt?.preset || "")}</label>
      ${range("fb", "בהירות", 0.5, 1.6, 0.05, it0.flt?.b ?? 1)}
      ${range("fc", "ניגודיות", 0.5, 1.6, 0.05, it0.flt?.c ?? 1)}
      ${range("fsat", "רוויה", 0, 2, 0.05, it0.flt?.sat ?? 1)}
      ${listInfo(u0) || isCar(u0) ? "" : `<label class="ed-check"><input type="checkbox" data-k="lb" ${it0.lb ? "checked" : ""}> הגדלה למסך מלא בלחיצה</label>`}
      ${listInfo(u0) ? `<label class="ed-check"><input type="checkbox" data-k="lb" ${it0.lb === false ? "" : "checked"}> נפתחת על כל המסך בלחיצה (עם חצים לשאר הגלריה)</label>` : ""}
      <label>תיאור התמונה (לנגישות ולגוגל) <input data-k="alt" value="${escH(it0.alt ?? u0.dataset.alt0 ?? u0.alt ?? "")}" placeholder="למשל: שחקניות בתחפושות סביב שולחן"></label>` : ""}
    ${!shape ? `<label>במעבר עכבר ${seg("hov", [["", "בלי"], ["zoom", "הגדלה"], ["lift", "הרמה"], ["bright", "הבהרה"], ["color", "צבע מאפור"], ["shadow", "מסגרת"]], it0.hov || "")}</label>` : ""}
    <div class="ed-row"><button type="button" data-x="reset">איפוס</button><button type="button" class="ed-primary" data-x="close">סיום</button></div>
  </aside>`);
  document.body.append(pane);
  const v = n => pane.querySelector(`[data-k=${n}]`);
  const segVal = n => pane.querySelector(`[data-seg=${n}] .on`)?.dataset.sv;
  const showVals = () => {
    pane.querySelector(".ed-bg-only")?.toggleAttribute("hidden", !v("hasbg")?.checked);
    pane.querySelectorAll("[data-v]").forEach(o => {
      const n = o.dataset.v, x = +v(n).value;
      o.textContent = ["op", "bga", "fb", "fc", "fsat"].includes(n) ? `${Math.round(x * 100)}%` : n === "fs" ? `${x}%` : n === "rot" ? `${x}°` : `${x}`;
    });
  };
  showVals();
  const apply = () => {
    const u = cur();
    if (!u) return;
    const it = itemOf(u), b = {};
    if (isIconish(u) && v("hasfill").checked) b.fill = v("fill").value;
    if (shape && segVal("dash")) b.dash = segVal("dash");
    if (shape) {
      b.fill = v("fill").value;
      const fade = segVal("fade");
      if (fade) { b.fade = fade; b.fs = +v("fs").value; }
      if (+v("blur").value) b.blur = +v("blur").value;
    }
    if (v("hasbg")?.checked) { b.bg = v("bg").value; b.bga = +v("bga").value; }
    if (v("pad") && +v("pad").value !== 16) b.pad = +v("pad").value;
    if (v("r") && +v("r").value) b.r = +v("r").value;
    if (v("bw") && +v("bw").value) { b.bw = +v("bw").value; b.bc = v("bc").value; }
    if (+segVal("sh")) b.sh = +segVal("sh");
    if (+v("op").value < 1) b.op = +v("op").value;
    if (Object.keys(b).length) it.box = b; else delete it.box;
    if (img) {
      const mask = segVal("mask"), preset = segVal("preset");
      if (mask) it.mask = mask; else delete it.mask;
      const flt = {};
      if (preset) flt.preset = preset;
      if (+v("fb").value !== 1) flt.b = +v("fb").value;
      if (+v("fc").value !== 1) flt.c = +v("fc").value;
      if (+v("fsat").value !== 1) flt.sat = +v("fsat").value;
      if (Object.keys(flt).length) it.flt = flt; else delete it.flt;
      const lb = v("lb");
      if (lb) { if (listInfo(u)) { if (lb.checked) delete it.lb; else it.lb = false; } else if (lb.checked) it.lb = true; else delete it.lb; }
      const alt = v("alt").value.trim();
      if (alt && alt !== (u.dataset.alt0 || "")) it.alt = alt; else delete it.alt;
    }
    if (!shape) { const hv = segVal("hov"); if (hv) it.hov = hv; else delete it.hov; }
    if (v("rot")) {
      const r = +v("rot").value;
      if (r && !isFree(u)) makeFree(fzOf(u));
      if (r) it.rot = r; else delete it.rot;
    }
    A.applyUnit(u, it, isFree(u));
    save(`box:${key.cid}:${key.label}`);
    A.fitFree();
    draw();
  };
  pane.addEventListener("input", e => { if (e.target.dataset.k) { showVals(); apply(); } });
  pane.addEventListener("change", e => { if (e.target.dataset.k) { showVals(); apply(); } });
  pane.addEventListener("click", async e => {
    const sb = e.target.closest("[data-sv]");
    if (sb) {
      const segEl = sb.closest("[data-seg]");
      segEl.querySelectorAll("[data-sv]").forEach(x => x.classList.toggle("on", x === sb));
      if (segEl.dataset.seg === "shape") { // another shape: the element is drawn again
        const ex = L()[key.cid]?.extra?.[key.label.slice(2)];
        if (ex) { ex.shape = sb.dataset.sv; save(); await C.rerender(); pane.remove(); openBox(); }
        return;
      }
      return apply();
    }
    const x = e.target.closest("[data-x]")?.dataset.x;
    if (x === "close") pane.remove();
    if (x === "reset") {
      const u = cur();
      if (u) { const it = itemOf(u); for (const k of ["box", "rot", "mask", "flt", "hov"]) delete it[k]; if (shape) it.box = { fill: "#8d0f5b" }; A.applyUnit(u, it, isFree(u)); save(); draw(); }
      pane.remove();
    }
  });
}
