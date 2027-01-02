/* editor.js – מצב עריכה ישירה באתר אספמיה.
   נטען רק אצל מי שנכנס לעריכה (‎?edit בכתובת, או מפתח עריכה ששמור בדפדפן).
   השינויים נשמרים בדפדפן עד ללחיצה על "פרסום", ואז נשלחים ל-GitHub ב-commit אחד. */

import * as LY from "./editor-layout.js";
import * as TX from "./editor-text.js";

let A; // window.ASPAMIA from site.js

const BRANCH = "main";
const IN_FRAME = window.self !== window.top; // the phone view opens the site inside a narrow frame
const LS = { token: "aspamia.gh", drafts: "aspamia.drafts", api: "aspamia.api", repo: "aspamia.repo" };
const API = localStorage.getItem(LS.api) || "https://api.github.com";
const REPO = detectRepo();
const BRAND = ["#8d0f5b", "#c41239"];
const LABEL = {
  home: "עמוד ראשי", events: "האירועים שלנו", "past-events": "אירועי עבר",
  "what-is-larp": "מה זה לארפ", site: "הגדרות כלליות", theme: "עיצוב", layout: "מיקום וגודל של אלמנטים", pages: "עמודים חדשים",
};
const BG_LABEL = {
  header: "רקע התפריט העליון", hero: "רקע אזור הלוגו", home_band: "רקע הפס עם הציטוט",
  larp_band: "רקע הכותרת", events_band: "רקע הכותרת", past_page: "רקע העמוד", footer: "רקע החלק התחתון",
  event: "רקע עמוד האירוע", page_home: "רקע העמוד", page_larp: "רקע העמוד", page_events: "רקע העמוד",
  home_intro: "רקע אזור הטקסט", home_gallery: "רקע אזור התמונות",
};
const PLAIN = (() => {
  const d = document.createElement("div");
  d.contentEditable = "plaintext-only";
  return d.contentEditable === "plaintext-only" ? "plaintext-only" : "true";
})();

function detectRepo() {
  const o = localStorage.getItem("aspamia.repo");
  if (o) return o;
  const m = location.hostname.match(/^([^.]+)\.github\.io$/i);
  if (m) {
    const seg = location.pathname.split("/").filter(Boolean)[0];
    return seg && !seg.includes(".") ? `${m[1]}/${seg}` : `${m[1]}/${m[1]}.github.io`;
  }
  return "goodybh/aspamia";
}

/* ---------- small helpers ---------- */

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const h = html => { const t = document.createElement("template"); t.innerHTML = html.trim(); return t.content.firstElementChild; };
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const arr = v => (Array.isArray(v) ? v : []);
const getPath = (o, k) => k.split(".").reduce((x, p) => (x == null ? x : x[p]), o);
function setPath(o, k, v) {
  const ps = k.split("."), last = ps.pop();
  const t = ps.reduce((x, p) => x[p], o);
  t[last] = v;
}
function deletePath(o, k) {
  const ps = k.split("."), last = ps.pop();
  const t = ps.reduce((x, p) => (x == null ? x : x[p]), o);
  if (t) delete t[last];
}
function ensureArr(o, k) {
  let v = getPath(o, k);
  if (!Array.isArray(v)) { v = v ? [v] : []; setPath(o, k, v); }
  return v;
}
const toHex = rgb => {
  const m = String(rgb).match(/\d+/g);
  return m && m.length >= 3 ? "#" + m.slice(0, 3).map(n => (+n).toString(16).padStart(2, "0")).join("") : "#000000";
};
const norm = t => { try { return JSON.stringify(JSON.parse(t)); } catch { return null; } };
function fixUrl(v) {
  v = (v || "").trim();
  if (!v) return "";
  if (/^[^\s@/]+@[^\s@/]+\.[^\s@/]+$/.test(v)) return "mailto:" + v;
  if (/^(https?:|mailto:|tel:|#|\/)/i.test(v) || /^[\w-]+\.html([?#].*)?$/i.test(v)) return v;
  return "https://" + v;
}

/* ---------- GitHub ---------- */

const token = () => localStorage.getItem(LS.token);
async function gh(path, opts = {}) {
  const headers = { Authorization: `Bearer ${token()}`, Accept: "application/vnd.github+json", ...(opts.headers || {}) };
  if (opts.body) headers["Content-Type"] = "application/json";
  let res;
  try {
    res = await fetch(`${API}/repos/${REPO}${path}`, { method: opts.method || "GET", body: opts.body, headers, cache: "no-store" });
  } catch (err) { const e = new Error("network"); e.status = 0; throw e; }
  if (!res.ok) {
    const e = new Error(`GitHub ${res.status}`);
    e.status = res.status;
    try { e.detail = (await res.json()).message; } catch {}
    throw e;
  }
  return res;
}
const ghJSON = async (p, o) => (await gh(p, o)).json();
const ghSend = (p, body, method = "POST") => ghJSON(p, { method, body: JSON.stringify(body) });
const rawFile = async path =>
  (await gh(`/contents/${path.split("/").map(encodeURIComponent).join("/")}?ref=${BRANCH}`,
    { headers: { Accept: "application/vnd.github.raw+json" } })).text();

function ghError(e) {
  if (e.status === 401) return "מפתח העריכה לא תקין או שפג תוקפו. צריך להתחבר מחדש עם מפתח חדש.";
  if (e.status === 403 || e.status === 404)
    return `למפתח אין הרשאה לערוך את האתר (${REPO}). ודאו שבמפתח נבחר ה-repository הזה ושההרשאה Contents מוגדרת ל-Read and write.`;
  if (e.status === 409 || e.status === 422) return "האתר עודכן ממקום אחר בדיוק באותו רגע. נסו לפרסם שוב.";
  if (!e.status) return "אין חיבור לאינטרנט או ש-GitHub לא זמין כרגע. השינויים שמורים בדפדפן – נסו שוב בעוד רגע.";
  return `שגיאה מ-GitHub (${e.status})${e.detail ? ": " + e.detail : ""}`;
}

/* ---------- drafts (unpublished changes, kept in this browser) ---------- */

let drafts = loadDrafts();
const raw = {}; // file text as last read from GitHub
let pubState = null; // {msg, kind} shown in the bar after publishing

function loadDrafts() {
  try {
    const d = JSON.parse(localStorage.getItem(LS.drafts));
    if (d && d.repo === REPO && d.files) return d;
  } catch {}
  return { repo: REPO, files: {} };
}
function saveDrafts() { localStorage.setItem(LS.drafts, JSON.stringify(drafts)); updateBar(); }
// key: changes with the same key in a row (typing, dragging a slider) become one undo step.
function touch(f, key) {
  const d = drafts.files[f] || (drafts.files[f] = { base: raw[f] ?? null });
  d.data = A.files[f];
  pubState = null;
  saveDrafts();
  record(key);
}

/* ---------- undo / redo ---------- */

const hist = { list: [], i: -1, key: null, at: 0, queued: false, pendingKey: undefined };
const snap = () => JSON.stringify(A.files);
function startHistory() {
  if (hist.list.length) return;
  hist.list = [snap()];
  hist.i = 0;
}
function record(key) {
  hist.pendingKey = hist.queued && hist.pendingKey !== key ? null : key;
  if (hist.queued) return;
  hist.queued = true;
  queueMicrotask(() => {
    hist.queued = false;
    if (!hist.list.length) return;
    const s = snap(), k = hist.pendingKey;
    if (s === hist.list[hist.i]) return;
    hist.list.length = hist.i + 1; // a new change drops the "redo" steps
    const merge = k && k === hist.key && Date.now() - hist.at < 1500 && hist.i > 0;
    if (merge) hist.list[hist.i] = s; else { hist.list.push(s); hist.i++; }
    if (hist.list.length > 80) { hist.list.shift(); hist.i--; }
    hist.key = k || null;
    hist.at = Date.now();
    updateUndo();
  });
}
async function undoRedo(d) {
  const j = hist.i + d;
  if (j < 0 || j >= hist.list.length) return toast(d < 0 ? "אין מה לבטל" : "אין מה להחזיר");
  document.activeElement?.blur?.();
  hist.i = j;
  hist.key = null;
  const data = JSON.parse(hist.list[j]);
  for (const f of Object.keys(data)) {
    if (JSON.stringify(A.files[f]) === JSON.stringify(data[f])) continue;
    A.files[f] = data[f];
    const dr = drafts.files[f] || (drafts.files[f] = { base: raw[f] ?? null });
    dr.data = data[f];
  }
  pubState = null;
  saveDrafts();
  document.getElementById("ed-bgpane")?.remove();
  updateUndo();
  await rerender();
}
function updateUndo() {
  const u = document.getElementById("ed-undo"), r = document.getElementById("ed-redo");
  if (u) u.disabled = hist.i <= 0;
  if (r) r.disabled = hist.i >= hist.list.length - 1;
}
const changedFiles = () =>
  Object.keys(drafts.files).filter(f => norm(drafts.files[f].base ?? "null") !== JSON.stringify(drafts.files[f].data));

const DEFAULTS = { theme: { font_heading: "Assistant", font_body: "Assistant", text_scale: 1, sections: {} }, layout: {}, pages: { pages: [] } };
async function fetchJSON(name) {
  let text = null;
  try { text = await rawFile(`content/${name}.json`); }
  catch (e) {
    if (e.status !== 404) {
      const r = await fetch(`content/${name}.json`, { cache: "no-cache" });
      text = r.ok ? await r.text() : null;
    }
  }
  raw[name] = text;
  if (drafts.files[name]) return drafts.files[name].data;
  return text ? JSON.parse(text) : structuredClone(DEFAULTS[name] || {});
}

/* ---------- images waiting to be published (IndexedDB) ---------- */

const pending = new Map(); // "/images/x.jpg" -> {path, blob, url, published, created}
let db = null;
const idbOpen = () => new Promise((res, rej) => {
  const r = indexedDB.open("aspamia-editor", 1);
  r.onupgradeneeded = () => r.result.createObjectStore("images", { keyPath: "path" });
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
const idb = (mode, fn) => new Promise((res, rej) => {
  if (!db) return res(null);
  const t = db.transaction("images", mode);
  const req = fn(t.objectStore("images"));
  t.oncomplete = () => res(req && req.result);
  t.onerror = () => rej(t.error);
});
async function loadPending() {
  try { db = await idbOpen(); } catch { return; }
  for (const im of (await idb("readonly", s => s.getAll())) || []) {
    if (im.published && Date.now() - im.created > 2 * 864e5) { await idb("readwrite", s => s.delete(im.path)); continue; }
    pending.set(im.path, { ...im, url: URL.createObjectURL(im.blob) });
  }
}
async function addPending(path, blob) {
  const im = { path, blob, created: Date.now(), published: false };
  pending.set(path, { ...im, url: URL.createObjectURL(blob) });
  try { await idb("readwrite", s => s.put(im)); } catch {}
}

function chooseFile(accept = "image/*") {
  return new Promise(res => {
    const i = document.createElement("input");
    i.type = "file";
    i.accept = accept;
    i.onchange = () => res(i.files[0] || null);
    i.addEventListener("cancel", () => res(null));
    i.click();
  });
}
let lastDims = { w: 1, h: 1 };
// Images are made smaller before upload so the site stays fast, but kept big enough to look sharp on large screens.
async function pickImage({ maxW = 2000, keepPng = false, quality = 0.88, bg = false, maxBytes } = {}) {
  const file = await chooseFile();
  if (!file) return null;
  try {
    const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
    if (bg && bmp.width < 1600 && !await confirmBox(
      `<b>התמונה קטנה מדי לרקע: ${bmp.width}×${bmp.height} פיקסלים.</b><br>
       ברקע של עמוד שלם היא תימתח לרוחב המסך (בדרך כלל 1920 פיקסלים ויותר) ולכן תיראות מטושטשת – בלי קשר לאתר.<br>
       <small>עדיף תמונה ברוחב 1920 פיקסלים ומעלה. ב-Canva: הורדה ← להגדיל את "גודל" ל-×2 או ×3, או לעצב מראש בגודל 1920×1080.</small>`,
      "להשתמש בכל זאת")) return null;
    const base = file.name.replace(/\.[^.]+$/, "").normalize("NFKD").replace(/[^\w-]+/g, "-")
      .replace(/^-+|-+$/g, "").toLowerCase().slice(0, 40) || "image";
    const stamp = Date.now().toString(36);
    // A photo that is already a reasonable size is kept exactly as it is: no second compression.
    const ext = { "image/jpeg": "jpg", "image/webp": "webp" }[file.type];
    if (ext && bmp.width <= maxW && file.size <= (maxBytes ?? (bg ? 4e6 : 1.5e6))) {
      lastDims = { w: bmp.width, h: bmp.height };
      const path = `/images/${base}-${stamp}.${ext}`;
      await addPending(path, file);
      return path;
    }
    const png = keepPng && file.type === "image/png";
    const c = shrink(bmp, Math.min(1, maxW / bmp.width), png);
    lastDims = { w: c.width, h: c.height };
    const blob = await new Promise(r => c.toBlob(r, png ? "image/png" : "image/jpeg", quality));
    const path = `/images/${base}-${stamp}.${png ? "png" : "jpg"}`;
    await addPending(path, blob);
    return path;
  } catch (err) {
    console.error(err);
    toast("לא הצלחנו לקרוא את הקובץ. נסו תמונה בפורמט JPG או PNG.", "error");
    return null;
  }
}
// Make an image smaller in steps of half, with the best smoothing: one big jump makes it blurry and jagged.
function shrink(src, scale, transparent) {
  let w = src.width, h = src.height, cur = src;
  const W = Math.round(w * scale), H = Math.round(h * scale);
  const draw = (img, nw, nh) => {
    const c = document.createElement("canvas");
    c.width = nw; c.height = nh;
    const ctx = c.getContext("2d");
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    if (!transparent) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, nw, nh); }
    ctx.drawImage(img, 0, 0, nw, nh);
    return c;
  };
  while (w / 2 >= W * 1.2) { w = Math.round(w / 2); h = Math.round(h / 2); cur = draw(cur, w, h); }
  return draw(cur, W, H);
}
const imgOpts = k => (k === "logo" ? { maxW: 1000, keepPng: true } : {});

/* ---------- start ---------- */

export async function start(a) {
  A = a;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = new URL("../css/editor.css", import.meta.url).href;
  document.head.append(link);

  const u = new URL(location.href);
  const asked = u.searchParams.has("edit") || u.hash === "#edit";
  if (asked) {
    u.searchParams.delete("edit");
    if (u.hash === "#edit") u.hash = "";
    history.replaceState(null, "", u);
    sessionStorage.removeItem("aspamia.mode");
  }
  if (!token()) { if (asked) setTimeout(() => showLogin(), 200); return; }
  if (sessionStorage.getItem("aspamia.mode") === "view") return addResumeButton();
  try { await gh(""); } catch (e) {
    if ([401, 403, 404].includes(e.status)) {
      localStorage.removeItem(LS.token);
      setTimeout(() => showLogin(ghError(e)), 200);
      return;
    }
    setTimeout(() => toast("אין חיבור ל-GitHub כרגע. אפשר לערוך, והפרסום יעבוד כשהחיבור יחזור.", "error"), 500);
  }

  A.edit = true;
  await loadPending();
  A.fetchJSON = fetchJSON;
  A.assetOverride = p => pending.get("/" + String(p).replace(/^\/+/, ""))?.url;
  A.onRender = decorate;
  document.execCommand("defaultParagraphSeparator", false, "p");
  document.body.classList.add("editing");
  for (const f of Object.keys(A.FONTS)) A.loadFont(f); // so font pickers show real previews
  buildBar();
  buildToolbar();
  bindEvents();
  A.fetchJSON("pages").then(d => { A.files.pages ||= d; }).catch(() => {});
  LY.initLayout({
    A, h, touch, getPath, setPath, rerender, toast, modal, confirmBox, pickImage, imgOpts, fixUrl, linkPicker, bindLinkPicker,
    lastPick: () => lastDims, editButton: a => openButtonForm(a),
  });
}

/* ---------- bar, toasts, dialogs ---------- */

function buildBar() {
  const bar = h(`<div id="ed-bar" dir="rtl">
    <strong class="ed-logo">✎ מצב עריכה</strong>
    <span class="ed-hint">לחצו על טקסט או תמונה כדי לשנות · גררו כדי להזיז · 🎨 לשינוי רקע</span>
    <span id="ed-status"></span>
    <span class="ed-spacer"></span>
    <button type="button" data-act="undo" id="ed-undo" title="ביטול הפעולה האחרונה (Ctrl+Z)" disabled>↶ בטל</button>
    <button type="button" data-act="redo" id="ed-redo" title="החזרת הפעולה (Ctrl+Y)" disabled>↷ חזור</button>
    <button type="button" data-act="add-menu" id="ed-add" title="הוספת טקסט, תמונה, כפתור, צורה או גלריה נגללת – לאזור שבאמצע המסך (או של האלמנט שנבחר)">＋ הוספה</button>
    <button type="button" data-act="phone" class="ed-phone-btn" title="איך האתר נראה בטלפון, וסידור מיוחד לטלפון">📱 תצוגת טלפון</button>
    <button type="button" data-act="bg" id="ed-pagebg" hidden title="תמונה או צבע לרקע של כל העמוד">🎨 רקע העמוד</button>
    <button type="button" data-act="layers" title="רשימת כל האלמנטים בעמוד: בחירה, הסתרה, נעילה וסדר שכבות">☰ שכבות</button>
    <button type="button" data-act="menu-pages" title="עריכת התפריט העליון והוספת עמודים">🧭 תפריט ועמודים</button>
    <span class="ed-more-wrap"><button type="button" data-act="more" id="ed-more" aria-expanded="false">⋯ עוד</button>
      <div class="ed-more" hidden>
        <button type="button" data-act="design">🅰 פונטים וצבעים</button>
        <button type="button" data-act="share">📤 תצוגה בשיתוף (וואטסאפ, פייסבוק)</button>
        <button type="button" data-act="grid" id="ed-grid-btn">▦ רשת להצמדה</button>
        <button type="button" data-act="history">🕘 גרסאות קודמות</button>
        <button type="button" data-act="settings">⚙ הגדרות כלליות ותחתית האתר</button>
        <button type="button" data-act="view">👁 תצוגה רגילה</button>
        <button type="button" data-act="discard" id="ed-discard">↺ ביטול השינויים שלא פורסמו</button>
        <button type="button" data-act="logout">יציאה ממצב עריכה</button>
      </div></span>
    <button type="button" data-act="publish" id="ed-publish" class="ed-primary">פרסום</button>
  </div>`);
  document.body.prepend(bar);
  if (IN_FRAME) {
    document.body.classList.add("ed-in-frame");
    bar.querySelector(".ed-logo").textContent = "📱 עריכה לטלפון";
  }
  const fit = () => document.documentElement.style.setProperty("--ed-bar-h", `${bar.offsetHeight}px`);
  new ResizeObserver(fit).observe(bar);
  fit();
  updateBar();
}
function updateBar() {
  const st = document.getElementById("ed-status");
  if (!st) return;
  const ch = changedFiles();
  document.getElementById("ed-publish").disabled = !ch.length;
  document.getElementById("ed-discard").hidden = !ch.length;
  if (pubState) { st.textContent = pubState.msg; st.className = pubState.kind || ""; return; }
  st.className = ch.length ? "dirty" : "";
  st.textContent = ch.length ? `שינויים שעוד לא פורסמו: ${ch.map(f => LABEL[f] || f).join(", ")}` : "אין שינויים שלא פורסמו";
  st.title = st.textContent;
}
const setStatus = (msg, kind = "") => { pubState = { msg, kind }; updateBar(); };

function toast(msg, kind = "") {
  const t = h(`<div class="ed-toast ${kind}" dir="rtl" role="status">${esc(msg)}</div>`);
  document.body.append(t);
  setTimeout(() => t.classList.add("out"), kind === "error" ? 6000 : 3000);
  setTimeout(() => t.remove(), kind === "error" ? 6600 : 3600);
}

// buttons: [{label, value, primary, danger}] – value may be a function(dialogEl) → value, or undefined to keep it open
function modal({ title, body = "", buttons = [{ label: "סגירה", value: null }], wide = false, onOpen }) {
  return new Promise(resolve => {
    const m = h(`<div class="ed-modal-back" dir="rtl"><div class="ed-modal${wide ? " wide" : ""}" role="dialog" aria-modal="true">
      <h2>${title}</h2><div class="ed-modal-body">${body}</div>
      <div class="ed-modal-btns">${buttons.map((b, i) =>
        `<button type="button" data-i="${i}" class="${b.primary ? "ed-primary" : ""}${b.danger ? " ed-danger" : ""}">${b.label}</button>`).join("")}</div>
    </div></div>`);
    const close = v => { m.remove(); document.removeEventListener("keydown", onKey, true); resolve(v); };
    const pick = def => {
      const v = typeof def.value === "function" ? def.value(m) : def.value;
      if (v !== undefined) close(v);
    };
    const onKey = e => {
      if (e.key === "Escape") { e.stopPropagation(); close(null); }
      if (e.key === "Enter" && e.target.matches("input:not([type=range])")) {
        const p = buttons.find(b => b.primary);
        if (p) { e.preventDefault(); pick(p); }
      }
    };
    m.addEventListener("click", e => {
      const b = e.target.closest(".ed-modal-btns button");
      if (b) pick(buttons[+b.dataset.i]);
      else if (e.target === m) close(null);
    });
    document.addEventListener("keydown", onKey, true);
    document.body.append(m);
    if (onOpen) onOpen(m);
    (m.querySelector("input,select") || m.querySelector(".ed-primary"))?.focus();
  });
}
const confirmBox = (text, yes = "אישור", danger = false) =>
  modal({ title: "רגע לפני", body: `<p>${text}</p>`,
    buttons: [{ label: "ביטול", value: false }, { label: yes, value: true, primary: !danger, danger }] });

async function showLogin(reason = "") {
  const repoName = REPO.split("/")[1];
  const t = await modal({
    title: "כניסה לעריכת האתר", wide: true,
    body: `${reason ? `<p class="ed-warn">${esc(reason)}</p>` : ""}
      <p>כדי לערוך את האתר צריך <b>מפתח עריכה</b> מ-GitHub. יוצרים אותו פעם אחת:</p>
      <ol>
        <li>פתחו את <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">דף יצירת מפתח ב-GitHub</a>.</li>
        <li><b>Token name</b>: עריכת האתר. <b>Expiration</b>: התקופה הארוכה ביותר שמוצעת.</li>
        <li><b>Repository access</b>: בחרו <b>Only select repositories</b> ואז את <b dir="ltr">${esc(repoName)}</b>.</li>
        <li><b>Permissions</b>: מצאו את <b>Contents</b> והגדירו <b>Read and write</b>.</li>
        <li>לחצו <b>Generate token</b>, העתיקו את המפתח (מתחיל ב-<span dir="ltr">github_pat_</span>) והדביקו כאן:</li>
      </ol>
      <input id="ed-token" type="password" dir="ltr" placeholder="github_pat_..." autocomplete="off" spellcheck="false">
      <p class="ed-small">המפתח נשמר רק בדפדפן הזה, ומאפשר לערוך רק את האתר. אפשר לבטל אותו בכל רגע ב-GitHub.</p>`,
    buttons: [{ label: "ביטול", value: null },
      { label: "כניסה", primary: true, value: m => m.querySelector("#ed-token").value.trim() || undefined }],
  });
  if (!t) return;
  localStorage.setItem(LS.token, t);
  try { await gh(""); }
  catch (e) {
    localStorage.removeItem(LS.token);
    return showLogin(e.status === 401 ? "המפתח לא התקבל. בדקו שהעתקתם את כולו." : ghError(e));
  }
  sessionStorage.removeItem("aspamia.mode");
  location.reload();
}

function addResumeButton() {
  const b = h(`<button type="button" id="ed-resume" dir="rtl">✎ חזרה לעריכה</button>`);
  b.addEventListener("click", () => { sessionStorage.removeItem("aspamia.mode"); location.reload(); });
  const add = () => document.body.append(b);
  document.body ? add() : addEventListener("DOMContentLoaded", add);
}

/* ---------- after every render: make things editable ---------- */

async function rerender() {
  const y = scrollY;
  await A.render();
  scrollTo(0, y);
}

function decorate() {
  const $$ = s => document.querySelectorAll(s);
  $$("[data-t=text]").forEach(el => { el.contentEditable = "true"; el.spellcheck = true; });
  $$("[data-t=html]").forEach(el => { el.contentEditable = "true"; });
  $$("img[data-t=img]").forEach(el => { el.classList.add("ed-img"); el.loading = "eager"; el.title = "לחצו כדי לשנות את התמונה"; });
  $$("[data-t=imgs]").forEach(el => {
    const n = arr(getPath(A.files[el.dataset.f], el.dataset.k)).length;
    if (n < +(el.dataset.max || 99))
      el.insertAdjacentHTML("beforeend", `<button type="button" class="ed-add-img" data-act="add-img" contenteditable="false">+ הוספת תמונה</button>`);
  });
  $$("[data-item]").forEach(el => el.insertAdjacentHTML("afterbegin", itemBar(el)));
  // The page background has its own button in the top bar, the same on every page.
  const pageBg = document.querySelector("main[data-bg]")?.dataset.bg || "";
  const pb = document.getElementById("ed-pagebg");
  pb.hidden = !pageBg;
  pb.dataset.key = pageBg;
  $$("[data-bg]").forEach(el => {
    if (el.tagName !== "MAIN" && !el.querySelector(":scope > .ed-bg-btn"))
      el.insertAdjacentHTML("afterbegin", `<button type="button" class="ed-bg-btn" data-act="bg" contenteditable="false">🎨 ${BG_LABEL[el.dataset.bg] || (/^pg_.*_band$/.test(el.dataset.bg) ? "רקע הכותרת" : "רקע האזור")}</button>`);
  });
  hideToolbar();
  renderPanel();
  updateBar();
  LY.refresh();
  startHistory();
  updateUndo();
}

function itemBar(el) {
  const obj = getPath(A.files[el.dataset.f], `${el.dataset.k}.${el.dataset.i}`) || {};
  const isEvent = el.dataset.kind === "event";
  return `<div class="ed-item-bar" contenteditable="false">
    <button type="button" data-act="item-up" title="להזיז למקום מוקדם יותר">${isEvent ? "→" : "↑"}</button>
    <button type="button" data-act="item-down" title="להזיז למקום מאוחר יותר">${isEvent ? "←" : "↓"}</button>
    ${isEvent ? `<button type="button" data-act="item-toggle">${obj.show === false ? "👁 להציג" : "להסתיר"}</button>` : ""}
    <button type="button" data-act="item-del" class="ed-danger">מחיקה</button>
    ${obj.show === false ? `<span class="ed-badge">מוסתר מהמבקרים</span>` : ""}
  </div>`;
}

/* ---------- events ---------- */

function bindEvents() {
  document.execCommand("defaultParagraphSeparator", false, "p"); // Enter in a long text makes a new paragraph
  document.addEventListener("input", e => {
    const el = e.target.closest?.("[data-t=text],[data-t=html]");
    if (el && el.isContentEditable) sync(el);
  });
  document.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.ctrlKey && !e.metaKey && e.target.closest?.("[data-t=text],[data-t=html]")) {
      // a plain text: Enter goes down a line. A long text: Enter starts a paragraph, Shift+Enter goes down a line with no gap.
      const el = e.target.closest("[data-t=text],[data-t=html]");
      if (el.dataset.t === "text" || e.shiftKey) { e.preventDefault(); newLine(el); }
    }
    if ((e.ctrlKey || e.metaKey) && (e.code === "KeyS" || e.key.toLowerCase() === "s")) { e.preventDefault(); publish(); }
    const k = { KeyZ: "z", KeyY: "y" }[e.code] || e.key.toLowerCase(); // also with a Hebrew keyboard
    if ((e.ctrlKey || e.metaKey) && (k === "z" || k === "y") && !e.target.closest?.("input,select,textarea,.ed-modal-back")) {
      e.preventDefault();
      undoRedo(k === "y" || e.shiftKey ? 1 : -1);
    }
  }, true);
  document.addEventListener("paste", e => {
    const el = e.target.closest?.("[data-t=text],[data-t=html]");
    if (!el) return;
    e.preventDefault(); // paste as plain text, so text copied from Word/Facebook doesn't bring its formatting
    const text = e.clipboardData.getData("text/plain");
    if (el.dataset.t === "html" && /\n/.test(text)) { // keep the paragraphs and lines of the pasted text
      const html = text.replace(/\r/g, "").split(/\n{2,}/).map(par => `<p>${esc(par).replace(/\n/g, "<br>")}</p>`).join("");
      document.execCommand("insertHTML", false, html);
    } else document.execCommand("insertText", false, text.replace(/\r/g, ""));
  }, true);
  document.addEventListener("click", onClick, true);
  document.addEventListener("focusin", e => {
    if (tb.contains(e.target)) return;
    const el = e.target.closest?.("[data-t=text],[data-t=html]");
    if (el) showToolbar(el); else hideToolbar();
  });
  document.addEventListener("focusout", () => setTimeout(() => {
    const ae = document.activeElement;
    if (tb.contains(ae) || ae?.closest?.("[data-t=text],[data-t=html]") || document.querySelector(".ed-modal-back")) return;
    hideToolbar();
  }, 0));
  addEventListener("scroll", () => placeToolbar(), { passive: true });
  addEventListener("resize", () => placeToolbar());
}

function sync(el) {
  const { f, k, t } = el.dataset;
  setPath(A.files[f], k, t === "text" ? shortText(el) : cleanHTML(el.innerHTML));
  touch(f, `text:${f}:${k}`);
  placeToolbar();
}

// A plain text keeps its line breaks.
function plainText(el) {
  return el.innerText.replace(/\r/g, "").replace(/[ \t]*\n[ \t]*/g, "\n").replace(/\n{3,}/g, "\n\n").replace(/^\s+|\s+$/g, "");
}
// A short text (title, tagline): plain text, unless it has styling (bold, colour, list…) – then a little HTML.
function shortText(el) {
  // a title can't hold paragraphs: every line becomes either plain text with <br>, or (aligned) a block line
  const tpl = document.createElement("template");
  tpl.innerHTML = el.innerHTML;
  const kids = [...tpl.content.childNodes];
  for (const k of kids) {
    if (k.nodeType !== 1 || !/^(DIV|P|H\d)$/.test(k.tagName)) continue;
    const look = partStyle(k).join(";");
    if (look) {
      const sp = document.createElement("span");
      sp.setAttribute("style", `display:block;${look}`);
      sp.append(...k.childNodes);
      k.replaceWith(sp);
    } else {
      const br = document.createElement("br");
      k.replaceWith(...k.childNodes, ...(k.nextSibling ? [br] : []));
    }
  }
  // a line that is its own block needs no <br> around it
  for (const k of [...tpl.content.children]) {
    if (k.tagName !== "SPAN" || k.style.display !== "block") continue;
    for (const n of [k.previousSibling, k.nextSibling]) if (n?.nodeName === "BR") n.remove();
  }
  const html = cleanHTML(tpl.innerHTML);
  if (!/<(?!br\s*\/?>)[a-z]/i.test(html)) return plainText(el);
  return html.replace(/^(<br>)+|(<br>)+$/g, "");
}
// Down one line, with no empty line in between.
function newLine(el) {
  if (!document.execCommand("insertLineBreak")) document.execCommand("insertHTML", false, "<br>");
}

function onClick(e) {
  const t = e.target;
  if (!t.closest?.("[data-act=more]")) { const mm = document.querySelector(".ed-more"); if (mm && !mm.hidden) mm.hidden = true; }
  const a = t.closest?.("a");
  if (a && a.closest(".x-social, #site-footer") && !a.closest("[data-t=html],[data-t=text]") && !a.matches("[data-t]")) { e.preventDefault(); return; }
  if (a && a.closest("[data-t=html],[data-t=text]")) { // links inside text being edited don't navigate
    e.preventDefault();
    if (a.classList.contains("button")) openButtonForm(a);
    return;
  }
  const img = t.closest?.("img.ed-img");
  if (img) { e.preventDefault(); e.stopPropagation(); LY.select(img); return; }
  const btn = t.closest?.("[data-act]");
  if (!btn || btn.closest("#ed-tb")) return;
  e.preventDefault();
  e.stopPropagation();
  const fn = ACTIONS[btn.dataset.act];
  if (fn) Promise.resolve(fn(btn)).catch(err => { console.error(err); toast("משהו השתבש. נסו שוב.", "error"); });
}

const itemCtx = el => {
  const it = el.closest("[data-item]");
  return { f: it.dataset.f, list: getPath(A.files[it.dataset.f], it.dataset.k), i: +it.dataset.i };
};

const ACTIONS = {
  publish: () => publish(),
  discard: () => discard(),
  view: () => { sessionStorage.setItem("aspamia.mode", "view"); location.reload(); },
  logout: () => logout(),
  undo: () => undoRedo(-1),
  phone: () => openPhone(),
  "phone-done": () => (IN_FRAME ? parent.postMessage({ aspamia: "phone-done" }, location.origin) : closePhone()),
  redo: () => undoRedo(1),
  design: () => openDesign(),
  share: () => openShare(),
  more: el => {
    const m = el.parentElement.querySelector(".ed-more");
    m.hidden = !m.hidden;
    el.setAttribute("aria-expanded", String(!m.hidden));
    document.getElementById("ed-grid-btn").classList.toggle("on", localStorage.getItem("aspamia.grid") === "1");
  },
  layers: () => LY.toggleLayers(),
  grid: () => LY.toggleGrid(),
  history: () => openHistory(),
  "menu-pages": () => openMenu(),
  "page-del": () => deletePage(),
  "add-menu": async () => {
    const type = await LY.chooseKind();
    if (type) LY.addToPage(type);
  },
  settings: () => openSettings(),
  bg: el => openBg(el.dataset.key || el.closest("[data-bg]").dataset.bg),
  "panel-toggle": el => el.closest("#ed-panel").classList.toggle("collapsed"),
  "add-img": async el => {
    const box = el.closest("[data-t=imgs]");
    const p = await pickImage();
    if (!p) return;
    ensureArr(A.files[box.dataset.f], box.dataset.k).push(p);
    touch(box.dataset.f);
    rerender();
  },
  "add-single": async el => {
    const p = await pickImage(imgOpts(el.dataset.k));
    if (!p) return;
    setPath(A.files[el.dataset.f], el.dataset.k, p);
    touch(el.dataset.f);
    rerender();
  },
  "item-up": el => moveItem(el, -1),
  "item-down": el => moveItem(el, 1),
  "item-toggle": el => {
    const { f, list, i } = itemCtx(el);
    list[i].show = list[i].show === false;
    touch(f);
    rerender();
  },
  "item-del": async el => {
    const { f, list, i } = itemCtx(el);
    if (!await confirmBox(`למחוק את "${esc(list[i].title || "הפריט")}"?<br><small>אפשר להתחרט עם ↶ בטל, או עד הפרסום בעזרת "ביטול השינויים".</small>`, "מחיקה", true)) return;
    if (f === "past-events") { pastIds(); LY.dropArea(`past-${list[i].id}`); }
    list.splice(i, 1);
    touch(f);
    rerender();
  },
  "add-event": () => {
    const evs = A.files.events.events;
    let n = 1;
    while (evs.some(e => e.slug === `new-event-${n}`)) n++;
    const slug = `new-event-${n}`;
    evs.push({ slug, title: "אירוע חדש", subtitle: "", show: true, background: "", images: [], body: "<p>כתבו כאן את תיאור האירוע.</p>" });
    touch("events");
    location.href = `event.html?e=${slug}`;
  },
  "add-past": async () => {
    const p = A.files["past-events"];
    ensureArr(p, "events").push({ id: LY.newId(), title: "אירוע חדש", images: [], description: "<p>כתבו כאן תיאור קצר.</p>" });
    touch("past-events");
    await rerender();
    [...document.querySelectorAll("[data-item]")].pop()?.scrollIntoView({ block: "center", behavior: "smooth" });
  },
  "ev-move-up": () => moveEvent(-1),
  "ev-move-down": () => moveEvent(1),
  "ev-del": async () => {
    const evs = A.files.events.events;
    const e = evs[A.eventIndex];
    if (!await confirmBox(`למחוק את האירוע "${esc(e.title)}"?<br><small>אפשר להתחרט עד הפרסום בעזרת "ביטול השינויים".</small>`, "מחיקה", true)) return;
    LY.dropArea(`ev-${e.slug}`);
    evs.splice(A.eventIndex, 1);
    touch("events");
    location.href = "events.html";
  },
};

// Past events are linked to their layout by id; items added in Pages CMS get one here.
function pastIds() {
  const list = arr(A.files["past-events"]?.events), L = A.files.layout || (A.files.layout = {});
  let changed = false;
  list.forEach((ev, i) => {
    if (ev.id) return;
    ev.id = LY.newId();
    changed = true;
    if (L[`past-i${i}`]) { L[`past-${ev.id}`] = L[`past-i${i}`]; delete L[`past-i${i}`]; touch("layout"); }
  });
  if (changed) touch("past-events");
}

function moveItem(el, d) {
  const { f, list, i } = itemCtx(el);
  const j = i + d;
  if (j < 0 || j >= list.length) return;
  if (f === "past-events") pastIds();
  [list[i], list[j]] = [list[j], list[i]];
  touch(f);
  rerender();
}
function moveEvent(d) {
  const evs = A.files.events.events, i = A.eventIndex, j = i + d;
  if (j < 0 || j >= evs.length) return toast(d < 0 ? "האירוע כבר ראשון" : "האירוע כבר אחרון");
  [evs[i], evs[j]] = [evs[j], evs[i]];
  touch("events");
  rerender();
  toast(`האירוע עכשיו במקום ${j + 1} מתוך ${evs.length}`);
}

/* ---------- phone view: the same page in a phone-sized frame ---------- */

function openPhone() {
  document.activeElement?.blur?.();
  LY.deselect();
  const url = new URL(location.href);
  url.searchParams.delete("edit");
  const ov = h(`<div id="ed-phone" dir="rtl">
    <div class="ed-phone-top"><b>📱 תצוגת טלפון</b>
      <span>כאן קובעים סדר, הסתרה וגודל טקסט <b>רק לטלפונים</b> (בחירת אלמנט ← ▲ ▼ / 🙈). שינוי של טקסט או תמונה חל על כל המסכים.</span>
      <button type="button" data-act="phone-done" class="ed-primary">✓ חזרה לתצוגת מחשב</button></div>
    <iframe src="${esc(url.href)}" title="תצוגת טלפון"></iframe>
  </div>`);
  document.body.append(ov);
  document.body.classList.add("ed-phone-open");
}
// The frame saved its changes in this browser: load them here too.
async function closePhone() {
  document.getElementById("ed-phone")?.remove();
  document.body.classList.remove("ed-phone-open");
  drafts = loadDrafts();
  for (const [f, d] of Object.entries(drafts.files)) A.files[f] = d.data;
  await loadPending();
  hist.list = [];
  hist.i = -1;
  await rerender();
}
addEventListener("message", e => {
  if (e.origin === location.origin && e.data?.aspamia === "phone-done" && !IN_FRAME) closePhone();
});

/* ---------- side panel with page settings ---------- */

function renderPanel() {
  document.getElementById("ed-panel")?.remove();
  let body = "";
  if (A.page === "event" && A.eventIndex >= 0) {
    const e = A.files.events.events[A.eventIndex];
    body = `<h3>הגדרות האירוע</h3>
      <label class="ed-check"><input type="checkbox" data-pf="show" ${e.show !== false ? "checked" : ""}> להציג באתר ובתפריט</label>
      <label>כתובת העמוד (באנגלית)<input data-pf="slug" dir="ltr" value="${esc(e.slug)}" spellcheck="false"></label>
      <small class="ed-small" id="ed-slug-msg">אותיות אנגליות קטנות, ספרות ומקפים</small>
      <div class="ed-row"><button type="button" data-act="ev-move-up">↑ מוקדם יותר</button><button type="button" data-act="ev-move-down">↓ מאוחר יותר</button></div>
      <div class="ed-row"><button type="button" data-act="add-event">+ אירוע חדש</button><button type="button" data-act="ev-del" class="ed-danger">🗑 מחיקה</button></div>`;
  } else if (A.page === "page" && A.pageIndex >= 0) {
    body = `<h3>הגדרות העמוד</h3>
      <p class="ed-small">כתובת העמוד: <span dir="ltr">page.html?p=${esc(A.files.pages.pages[A.pageIndex].id)}</span></p>
      <div class="ed-row"><button type="button" data-act="menu-pages">🧭 בתפריט</button><button type="button" data-act="page-del" class="ed-danger">🗑 מחיקת העמוד</button></div>`;
  } else if (A.page === "larp") {
    const p = A.files["what-is-larp"];
    body = `<h3>הגדרות העמוד</h3>
      <label class="ed-check"><input type="checkbox" data-pf="show_kofi" ${p.show_kofi !== false ? "checked" : ""}> להציג קישור Ko-fi בתחתית</label>`;
  } else return;
  const panel = h(`<aside id="ed-panel" dir="rtl"><button type="button" class="ed-panel-toggle" data-act="panel-toggle" title="הקטנה / הגדלה">–</button>${body}</aside>`);
  document.body.append(panel);
  panel.addEventListener("change", e => {
    const pf = e.target.dataset.pf;
    if (pf === "show") { A.files.events.events[A.eventIndex].show = e.target.checked; touch("events"); rerender(); }
    if (pf === "show_kofi") { A.files["what-is-larp"].show_kofi = e.target.checked; touch("what-is-larp"); rerender(); }
    if (pf === "slug") {
      const v = e.target.value.trim().toLowerCase();
      const evs = A.files.events.events;
      const msg = panel.querySelector("#ed-slug-msg");
      if (!/^[a-z0-9-]+$/.test(v)) { msg.textContent = "רק אותיות אנגליות קטנות, ספרות ומקפים"; msg.className = "ed-small ed-err"; return; }
      if (evs.some((x, i) => x.slug === v && i !== A.eventIndex)) { msg.textContent = "כבר יש אירוע עם הכתובת הזאת"; msg.className = "ed-small ed-err"; return; }
      LY.renameArea(`ev-${evs[A.eventIndex].slug}`, `ev-${v}`);
      renameLinks(A.eventHref(evs[A.eventIndex]), A.eventHref({ slug: v }));
      evs[A.eventIndex].slug = v;
      touch("events");
      history.replaceState(null, "", `event.html?e=${encodeURIComponent(v)}`);
      rerender();
    }
  });
}

/* ---------- text toolbar: size, font, color, alignment, formatting, links, buttons ---------- */

let tb, cur = null, savedRange = null, wordColour = false;

// The site's colours: theme.json → palette. Offered in every colour picker and as swatches in the text toolbar.
const palette = () => (Array.isArray(A.files.theme?.palette) ? A.files.theme.palette : [...BRAND, "#ffffff", "#000000"])
  .filter(c => /^#[0-9a-f]{6}$/i.test(c));
function refreshPalette() {
  let dl = document.getElementById("ed-palette");
  if (!dl) { dl = document.createElement("datalist"); dl.id = "ed-palette"; document.body.append(dl); }
  dl.innerHTML = palette().map(c => `<option value="${c}"></option>`).join("");
  const sw = tb?.querySelector(".ed-swatches");
  if (sw) sw.innerHTML = palette().map(c => `<button type="button" class="ed-sw" data-sw="${c}" style="background:${c}" title="${c}"></button>`).join("")
    + `<button type="button" class="ed-sw-add" data-c="pal-add" title="הוספת הצבע שנבחר לצבעי האתר">＋</button>`;
}
function addToPalette(c) {
  if (!/^#[0-9a-f]{6}$/i.test(c)) return;
  const t = A.files.theme;
  const list = palette();
  if (list.some(x => x.toLowerCase() === c.toLowerCase())) return toast("הצבע כבר בצבעי האתר");
  t.palette = [...list, c.toLowerCase()].slice(-16);
  touch("theme");
  refreshPalette();
  toast("הצבע נוסף לצבעי האתר");
}
// every colour picker gets the site's colours as suggestions
document.addEventListener("pointerdown", e => {
  if (e.target.matches?.("input[type=color]") && !e.target.hasAttribute("list")) e.target.setAttribute("list", "ed-palette");
}, true);

// The colours offered for text (one click), besides "another colour…"
const TEXT_COLOURS = ["#000000", "#434343", "#777777", "#b7b7b7", "#e5e5e5", "#ffffff", "#8d0f5b", "#c41239",
  "#e60000", "#ff8a00", "#ffd400", "#16a34a", "#00b8d9", "#2563eb", "#7c3aed", "#e0249a",
  "#ff8f8f", "#ffc285", "#fff17a", "#8ee6a0", "#8ae8ff", "#9bb8ff", "#c9adff", "#ffa3dc",
  "#8b0000", "#a34a00", "#8a6d00", "#14532d", "#0e5f73", "#1e3a8a", "#4c1d95", "#8a1450"];
const vivid = hex => { const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(hex || ""); if (!m) return false; const v = m.slice(1).map(x => parseInt(x, 16)); return Math.max(...v) - Math.min(...v) > 60; };
const GRADIENTS = [["#ff7a8a", "#c86bff", "#6f8bff"], ["#8d0f5b", "#c41239"], ["#c41239", "#ff8a00"], ["#f12711", "#f5af19"],
  ["#7f00ff", "#e100ff"], ["#2193b0", "#6dd5ed"], ["#00b09b", "#96c93d"], ["#b8860b", "#ffe082", "#b8860b"],
  ["#e60000", "#ffd400", "#16a34a", "#2563eb"], ["#ffffff", "#c9adff"], ["#232526", "#7a7a7a"], ["#ff9a9e", "#fecfef"]];
// marked words (or, nothing marked, the whole text) get a gradient
function applyGradient(stops) {
  if (!cur) return;
  const s = getSelection();
  if (!(s.rangeCount && cur.contains(s.anchorNode) && !s.isCollapsed) && savedRange && !savedRange.collapsed) restoreRange();
  if (!s.isCollapsed && cur.contains(s.anchorNode) && s.toString().trim()) {
    // the browser marks the words with a temporary colour; those elements get the gradient instead
    document.execCommand("styleWithCSS", false, true);
    document.execCommand("foreColor", false, "#010203");
    document.execCommand("styleWithCSS", false, false);
    const done = [];
    for (const el of cur.querySelectorAll("[style]")) {
      if (el.style.color !== "rgb(1, 2, 3)") continue;
      el.style.removeProperty("color");
      for (let i = 1; i <= 4; i++) { if (stops && stops[i - 1]) el.style.setProperty(`--g${i}`, stops[i - 1]); else el.style.removeProperty(`--g${i}`); }
      done.push(el);
    }
    // one smooth gradient: the marked parts inside it don't get their own; old gradients inside are dropped too
    for (const el of done) {
      el.querySelectorAll("[style]").forEach(d => { for (let i = 1; i <= 4; i++) d.style.removeProperty(`--g${i}`); d.style.removeProperty("color"); });
    }
    for (const el of cur.querySelectorAll("[style]")) if (!el.getAttribute("style").trim()) el.removeAttribute("style");
    cur.dispatchEvent(new Event("input", { bubbles: true }));
  } else setStyle(cur, { grad: stops || "", color: "" });
}
// colour the marked words, or (nothing marked) the whole text
function applyColour(c) {
  const s = getSelection();
  if (cur && !s.isCollapsed && cur.contains(s.anchorNode) && s.toString().trim()) {
    document.execCommand("styleWithCSS", false, true);
    document.execCommand("foreColor", false, c);
    document.execCommand("styleWithCSS", false, false);
  } else if (cur) setStyle(cur, { color: c, grad: "" });
}

const fontOptions = () => A.fontNames().map(f => `<option value="${esc(f)}" style="font-family:'${esc(f)}'">${esc(f)}</option>`).join("")
  + `<option value="__upload">⬆ העלאת פונט משלכם…</option>`;
function buildToolbar() {
  const fonts = fontOptions();
  tb = h(`<div id="ed-tb" dir="rtl" hidden>
    <div class="ed-tb-row">
      <span class="ed-scope" title="על מה האפשרויות משפיעות: סמנו חלק מהטקסט כדי לשנות רק אותו">כל הטקסט</span>
      <span class="ed-grp"><button type="button" data-c="smaller" title="הקטנת הטקסט">A−</button><span class="ed-size">100%</span><button type="button" data-c="bigger" title="הגדלת הטקסט">A+</button></span>
      <select data-c="font" title="פונט"><option value="">פונט רגיל</option>${fonts}</select>
      <span class="ed-grp ed-cwrap"><button type="button" data-c="colorpop" class="ed-cbtn" title="צבע: מילים מסומנות – רק הן. בלי סימון – כל הטקסט"><i class="ed-cdot"></i>▾</button><button type="button" data-c="color-reset" title="צבע רגיל לכל הטקסט">↺</button>
        <div class="ed-cpop" hidden>
          <small>מילים מסומנות – רק הן נצבעות. בלי סימון – כל הטקסט.</small>
          <div class="ed-cgrid">${TEXT_COLOURS.map(c => `<button type="button" data-cset="${c}" style="background:${c}" title="${c}"></button>`).join("")}</div>
          <div class="ed-cpal"></div>
          <label class="ed-cmore">🎨 צבע אחר… <input type="color" data-c="color"></label>
          <small>מעבר צבעים (גרדיאנט)</small>
          <div class="ed-ggrid">${GRADIENTS.map(g => `<button type="button" data-gset="${g.join(",")}" style="background:linear-gradient(to left, ${g.join(",")})" title="מעבר צבעים"></button>`).join("")}
            <button type="button" data-c="gnone" class="ed-gnone" title="בלי מעבר צבעים">✕</button></div>
          <div class="ed-gmine">משלי: <input type="color" data-g="1" value="#ff7a8a"> ← <input type="color" data-g="2" value="#c86bff"> ← <input type="color" data-g="3" value="#6f8bff">
            <button type="button" data-c="gapply">החלה</button></div>
        </div></span>
      <span class="ed-grp"><button type="button" data-c="align-right" title="יישור לימין">ימין</button><button type="button" data-c="align-center" title="מרכוז">מרכז</button><button type="button" data-c="align-left" title="יישור לשמאל">שמאל</button><button type="button" data-c="align-justify" title="יישור לשני הצדדים: כל השורות באותו אורך, חוץ מהשורה האחרונה של כל פסקה">שני הצדדים</button></span>
      <button type="button" data-c="br" title="ירידת שורה בלי רווח (גם Shift+Enter)">↵ שורה</button>
      <button type="button" data-c="close" class="ed-tb-x" title="סיום העריכה (Esc)">✕</button>
    </div>
    <div class="ed-tb-row"><span class="ed-tb-l">צבעי האתר:</span><span class="ed-swatches" title="לחיצה צובעת את הטקסט (או רק את המילים המסומנות)"></span></div>
    <div class="ed-tb-row">
      <label class="ed-tb-l" title="המרחק בין השורות">↕ שורות <select data-c="lh"><option value="">רגיל</option><option value="1">צפוף מאוד</option><option value="1.2">צפוף</option><option value="1.45">קצת צפוף</option><option value="1.9">מרווח</option><option value="2.3">מרווח מאוד</option></select></label>
      <label class="ed-tb-l ed-rich" title="הרווח בין פסקאות (Enter)">¶ פסקאות <select data-c="ps"><option value="">רגיל</option><option value="0">בלי רווח</option><option value="0.4">קטן</option><option value="1.6">גדול</option><option value="2.4">גדול מאוד</option></select></label>
      <label class="ed-tb-l" title="צל לטקסט – עוזר לקרוא טקסט על תמונה">צל <select data-c="tsh"><option value="">בלי</option><option value="soft">עדין</option><option value="strong">חזק</option><option value="glow">זוהר בהיר</option><option value="outline">קו מתאר</option></select></label>
      <label class="ed-tb-l" title="המרחק בין האותיות">↔ אותיות <select data-c="ls"><option value="">רגיל</option><option value="-0.03">צפוף</option><option value="0.05">קצת מרווח</option><option value="0.12">מרווח</option><option value="0.25">מרווח מאוד</option></select></label>
      <span class="ed-grp ed-rich">
        <button type="button" data-c="bold" title="מודגש (Ctrl+B)"><b>B</b></button><button type="button" data-c="italic" title="נטוי (Ctrl+I)"><i>I</i></button>
        <button type="button" data-c="underline" title="קו תחתון (Ctrl+U)"><u>U</u></button><button type="button" data-c="strikeThrough" title="קו חוצה"><s>S</s></button>
        <button type="button" data-c="mark" title="הדגשה בצבע רקע למילים המסומנות">🖍</button>
        <button type="button" data-c="clear" title="ניקוי העיצוב מהמילים המסומנות">✕ עיצוב</button>
      </span>
    </div>
    <div class="ed-tb-row ed-rich">
      <span class="ed-grp">
        <span class="ed-long"><button type="button" data-c="h2" title="כותרת גדולה">כותרת</button><button type="button" data-c="h3" title="כותרת ביניים">כותרת קטנה</button><button type="button" data-c="p" title="טקסט רגיל">טקסט</button></span>
        <button type="button" data-c="ul" title="רשימה עם נקודות">• רשימה</button><button type="button" data-c="ol" title="רשימה ממוספרת">1. רשימה</button>
      </span>
      <button type="button" data-c="link">🔗 קישור</button>
      <button type="button" data-c="button" class="ed-accent ed-long">＋ כפתור</button>
    </div>
    <div class="ed-tb-form" hidden></div>
  </div>`);
  document.body.append(tb);
  refreshPalette();
  tb.addEventListener("mousedown", e => { if (!e.target.closest("select,input,textarea")) e.preventDefault(); });
  // choosing a colour opens a picker and loses the marked words: remember them and mark them again
  tb.addEventListener("pointerdown", e => {
    if (e.target.dataset.c !== "color") return;
    saveRange();
    wordColour = !!savedRange && !savedRange.collapsed && savedRange.toString().trim() !== "";
  });
  tb.addEventListener("change", e => {
    if (e.target.dataset.c !== "color" || !wordColour || !savedRange) return;
    setTimeout(() => { wordColour = false; }, 0); // the other "change" handler must still see it
    restoreRange();
    document.execCommand("styleWithCSS", false, true);
    document.execCommand("foreColor", false, e.target.value);
    document.execCommand("styleWithCSS", false, false);
  });
  // opening a list takes the focus from the text: remember what was marked
  for (const ev of ["pointerdown", "focusin"]) tb.addEventListener(ev, e => { if (e.target.matches("select[data-c]")) saveRange(); });
  tb.addEventListener("click", onTbClick);
  const onIn = e => {
    if (!cur) return;
    const c = e.target.dataset.c;
    if (c === "font" && e.target.value === "__upload") {
      updateTbState();
      if (e.type === "change") { const el = cur; uploadFont().then(n => { if (n && el.isConnected) { cur = el; textOption("font", n); } }); }
      return;
    }
    if (["lh", "ps", "ls", "tsh", "font"].includes(c) && e.type === "change") textOption(c, e.target.value);
    if (e.target.dataset.c === "color" && !wordColour) setStyle(cur, { color: e.target.value });
  };
  tb.addEventListener("input", onIn);
  tb.addEventListener("change", onIn);
}

// A text option: only for what is marked; with nothing marked, for the whole text.
function textOption(key, value) {
  const range = TX.marked(cur) || (document.activeElement !== cur && savedRange ? TX.marked(cur, savedRange) : null), box = curStyle(cur);
  if (!range) return setStyle(cur, { [key]: value });
  const list = document.activeElement?.closest?.("#ed-tb select");
  if (key in TX.BLOCK) {
    // "regular" inside a box that has its own setting has to be said out loud
    TX.setParts(cur, range, TX.BLOCK[key], value === "" && has(box[key]) ? { lh: "1.7", ps: "1" }[key] : value);
  } else if (TX.isAll(cur, range)) {
    TX.clearWords(cur, TX.WORD[key]);
    cur.dispatchEvent(new Event("input", { bubbles: true }));
    setStyle(cur, { [key]: value });
  } else {
    if (key === "font" && value) A.loadFont(value);
    TX.setWords(cur, range, TX.WORD[key], value === "" ? (has(box[key]) ? { ls: "0", tsh: "none" }[key] || "" : "") : key === "font" ? `"${value}"` : value);
  }
  // stay in the list: a key pressed now (Enter, arrows) must not land on the marked text and replace it
  saveRange();
  list?.focus({ preventScroll: true });
  updateTbState();
  placeToolbar();
}
function textSize(d) {
  const range = TX.marked(cur), step = v => Math.round(clamp((+v || 1) + d, 0.5, 4) * 10) / 10;
  if (!range || TX.isAll(cur, range)) return setStyle(cur, { s: step(curStyle(cur).s) });
  TX.setWords(cur, range, TX.WORD.s, v => { const n = step(v); return n === 1 ? "" : String(n); });
  updateTbState();
  placeToolbar();
}
const has = v => v != null && v !== "";

const styleKey = el => `${el.dataset.k}__style`;
const curStyle = el => getPath(A.files[el.dataset.f], styleKey(el)) || {};
const KIND = { text: "text", html: "text", img: "img", imgs: "imgs" };

function setStyle(el, patch) {
  const f = el.dataset.f;
  const s = { ...curStyle(el), ...patch };
  for (const k of Object.keys(s)) if (s[k] === "" || s[k] == null || (k === "s" && +s[k] === 1)) delete s[k];
  if (Object.keys(s).length) setPath(A.files[f], styleKey(el), s); else deletePath(A.files[f], styleKey(el));
  const str = A.styleStr(s, KIND[el.dataset.t]);
  if (str) el.setAttribute("style", str); else el.removeAttribute("style");
  const fz = el.closest(".fz");
  if (fz) A.applyLayout(fz.parentElement); // the style attribute also holds the element's position
  touch(f, `style:${f}:${el.dataset.k}`);
  updateTbState();
  placeToolbar();
}

function showToolbar(el) {
  cur = el;
  tb.hidden = false;
  tb.querySelectorAll(".ed-long").forEach(x => (x.hidden = el.dataset.t !== "html")); // headings and buttons: long texts only
  const fs = tb.querySelector("[data-c=font]");
  if (fs.options.length !== A.fontNames().length + 2) fs.innerHTML = `<option value="">פונט רגיל</option>${fontOptions()}`;
  const form = tb.querySelector(".ed-tb-form");
  form.hidden = true;
  form.innerHTML = "";
  updateTbState();
  placeToolbar();
}
// On a phone-sized screen the size buttons set the size for phones only.
const phoneText = () => cur && innerWidth < A.FREE_MIN && cur.closest(".fz") && cur.dataset.u;
function hideToolbar() { if (tb) { tb.hidden = true; tb.querySelector(".ed-cpop").hidden = true; } cur = null; }
function updateTbState() {
  if (!cur) return;
  const s = curStyle(cur);
  const range = TX.marked(cur) || (tb.contains(document.activeElement) && savedRange ? TX.marked(cur, savedRange) : null);
  const scope = tb.querySelector(".ed-scope");
  scope.textContent = range ? "רק המסומן" : "כל הטקסט";
  scope.classList.toggle("on", !!range);
  const ws = range ? TX.valueOf(cur, range, TX.WORD.s) : "";
  tb.querySelector(".ed-size").textContent = phoneText() ? `📱 ${Math.round(LY.phoneSize(cur) * 100)}%` : ws === null ? "שונה" : `${Math.round((+s.s || 1) * (+ws || 1) * 100)}%`;
  tb.querySelector(".ed-size").title = phoneText() ? "גודל הטקסט בטלפונים בלבד" : "";
  const cc = getComputedStyle(cur).color, transparent = /rgba\(.*,\s*0\)$/.test(cc);
  const now = /^#[0-9a-f]{6}$/i.test(s.color || "") ? s.color : transparent ? "" : toHex(cc);
  tb.querySelector(".ed-cdot").style.background = Array.isArray(s.grad) ? `linear-gradient(to left, ${s.grad.join(",")})` : now || "linear-gradient(90deg,#ff7a8a,#c86bff,#6f8bff)";
  tb.querySelector("[data-c=color]").value = vivid(now) ? now : "#2563eb";
  const al = caretAlign() || s.align;
  for (const a of ["right", "center", "left", "justify"]) tb.querySelector(`[data-c=align-${a}]`).classList.toggle("on", al === a);
  for (const k of ["font", "lh", "ps", "ls", "tsh"]) {
    const part = range ? TX.valueOf(cur, range, TX.WORD[k] || TX.BLOCK[k]) : "", sel = tb.querySelector(`[data-c=${k}]`);
    const v = part === null ? null : part !== "" ? part.replace(/^"|"$/g, "") : s[k] == null ? "" : String(s[k]);
    const regular = part && { lh: "1.7", ps: "1", ls: "0", tsh: "none" }[k] === v;
    if (v === null) sel.selectedIndex = -1; // different values in what is marked
    else sel.value = regular ? "" : v;
  }
}
// alignment of the paragraph the cursor is in
function caretAlign() {
  const sl = getSelection();
  if (!cur || !sl.rangeCount || !cur.contains(sl.anchorNode)) return "";
  let n = sl.anchorNode.nodeType === 3 ? sl.anchorNode.parentElement : sl.anchorNode;
  while (n && n !== cur && getComputedStyle(n).display === "inline") n = n.parentElement;
  const ta = getComputedStyle(n || cur).textAlign;
  return { start: "right", end: "left", "-webkit-right": "right", "-webkit-center": "center", "-webkit-left": "left" }[ta] || ta;
}
document.addEventListener("selectionchange", () => { if (cur && tb && !tb.hidden && document.activeElement === cur) updateTbState(); });

function placeToolbar() {
  if (!cur || !tb || tb.hidden) return;
  const r = cur.getBoundingClientRect();
  const top0 = (document.getElementById("ed-bar")?.offsetHeight || 0) + 4;
  const hh = tb.offsetHeight;
  // over the text? then at the bottom of the screen
  const atBottom = r.top < top0 + hh + 8 && r.bottom > top0;
  tb.classList.toggle("bottom", atBottom);
  tb.style.top = atBottom ? "" : `${top0}px`;
  LY.redraw();
}

function onTbClick(e) {
  const cs = e.target.closest("[data-cset]");
  if (cs && cur) { applyColour(cs.dataset.cset); tb.querySelector(".ed-cpop").hidden = true; updateTbState(); return; }
  const gs = e.target.closest("[data-gset]");
  if (gs && cur) { applyGradient(gs.dataset.gset.split(",")); tb.querySelector(".ed-cpop").hidden = true; updateTbState(); return; }
  if (e.target.closest("[data-c=gapply]") && cur) {
    applyGradient([...tb.querySelectorAll("[data-g]")].map(i => i.value));
    tb.querySelector(".ed-cpop").hidden = true; updateTbState(); return;
  }
  if (e.target.closest("[data-c=gnone]") && cur) { applyGradient(null); tb.querySelector(".ed-cpop").hidden = true; updateTbState(); return; }
  const sw = e.target.closest("[data-sw]");
  if (sw && cur) { applyColour(sw.dataset.sw); updateTbState(); return; }
  const b = e.target.closest("[data-c]");
  if (!b || !cur || b.matches("select,input")) return;
  const c = b.dataset.c;
  const s = curStyle(cur);
  if ((c === "bigger" || c === "smaller") && phoneText()) { LY.setPhoneSize(cur, c === "bigger" ? 0.1 : -0.1); updateTbState(); placeToolbar(); }
  else if (c === "bigger" || c === "smaller")
    textSize(c === "bigger" ? 0.1 : -0.1);
  else if (c === "color-reset") setStyle(cur, { color: "" });
  else if (c.startsWith("align-")) {
    const v = c.slice(6), sl = getSelection();
    if ((document.activeElement === cur || TX.marked(cur)) && sl.rangeCount && cur.contains(sl.anchorNode)) {
      // only the paragraph(s) / line(s) of the cursor; for all of the text: Ctrl+A first
      TX.alignParts(cur, sl.getRangeAt(0), v);
      updateTbState();
    } else setStyle(cur, { align: s.align === v ? "" : v });
  }
  else if (["bold", "italic", "underline", "strikeThrough"].includes(c)) document.execCommand(c);
  else if (c === "h2" || c === "h3" || c === "p") document.execCommand("formatBlock", false, c);
  else if (c === "ul") document.execCommand("insertUnorderedList");
  else if (c === "ol") document.execCommand("insertOrderedList");
  else if (c === "br") newLine(cur);
  else if (c === "close") { cur.blur(); hideToolbar(); LY.redraw(); }
  else if (c === "pal-add") addToPalette(tb.querySelector("[data-c=color]").value);
  else if (c === "colorpop") {
    const pop = tb.querySelector(".ed-cpop");
    pop.hidden = !pop.hidden;
    if (!pop.hidden) saveRange();
    if (!pop.hidden) pop.querySelector(".ed-cpal").innerHTML = palette().map(x => `<button type="button" data-cset="${x}" style="background:${x}" title="צבע של האתר"></button>`).join("");
  }
  else if (c === "mark") {
    if (getSelection().isCollapsed) return toast("קודם סמנו את המילים");
    document.execCommand("styleWithCSS", false, true);
    document.execCommand("hiliteColor", false, "#fff3a3");
    document.execCommand("styleWithCSS", false, false);
  } else if (c === "clear") {
    if (getSelection().isCollapsed) return toast("קודם סמנו את המילים");
    document.execCommand("removeFormat");
    for (const prop of Object.values(TX.WORD)) { const r = TX.marked(cur); if (r) TX.setWords(cur, r, prop, ""); }
    if (cur.querySelector('[style*="--g1"]') && TX.marked(cur)) applyGradient(null);
    updateTbState();
  }
  else if (c === "link") openLinkForm();
  else if (c === "button") openButtonForm();
}

function saveRange() {
  const s = getSelection();
  savedRange = s.rangeCount && cur && cur.contains(s.anchorNode) ? s.getRangeAt(0).cloneRange() : null;
}
function restoreRange() {
  cur.focus();
  const s = getSelection();
  s.removeAllRanges();
  if (savedRange) s.addRange(savedRange);
  else { const r = document.createRange(); r.selectNodeContents(cur); r.collapse(false); s.addRange(r); }
}

function showForm(html, handlers) {
  const form = tb.querySelector(".ed-tb-form");
  form.innerHTML = html;
  form.hidden = false;
  form.querySelectorAll(".ed-seg").forEach(seg => seg.addEventListener("click", e => {
    const b = e.target.closest("[data-v]");
    if (b) seg.querySelectorAll("[data-v]").forEach(x => x.classList.toggle("on", x === b));
  }));
  const values = () => {
    const v = {};
    form.querySelectorAll("input[data-n], select[data-n]").forEach(i => (v[i.dataset.n] = i.type === "checkbox" ? i.checked : i.value));
    form.querySelectorAll(".ed-seg[data-n]").forEach(s => (v[s.dataset.n] = s.querySelector(".on")?.dataset.v ?? ""));
    return v;
  };
  const closeForm = () => { form.hidden = true; form.innerHTML = ""; placeToolbar(); };
  form.onclick = e => {
    const b = e.target.closest("[data-fa]");
    if (!b) return;
    if (b.dataset.fa !== "cancel" && handlers[b.dataset.fa]?.(values()) === false) return;
    closeForm();
    if (b.dataset.fa === "cancel") restoreRange();
  };
  form.onkeydown = e => {
    if (e.key === "Enter") { e.preventDefault(); form.querySelector("[data-fa=ok]").click(); }
    if (e.key === "Escape") { e.preventDefault(); closeForm(); restoreRange(); }
  };
  // a page chosen for a new button also gives it its text
  bindLinkPicker(form, name => { const x = form.querySelector("[data-n=text]"); if (x && (!x.value.trim() || x.value === "כפתור חדש")) x.value = name; });
  placeToolbar();
  form.querySelector("input:not([hidden])")?.focus();
}

const pageGroups = () => [
  ["עמודים באתר", [["index.html", "עמוד ראשי"], ["events.html", "האירועים שלנו"], ["past-events.html", "אירועי עבר"], ["what-is-larp.html", "מה זה משחק תפקידים חי"],
    ...arr(A.files.pages?.pages).map(pg => [`page.html?p=${pg.id}`, A.plain(pg.title)])]],
  ["עמודים של אירועים", arr(A.files.events?.events).map(ev => [A.eventHref(ev), A.plain(ev.title)])]];
const pageName = href => pageGroups().flatMap(g => g[1]).find(([h]) => h === href)?.[1] || "";
const pageOptions = value => pageGroups().filter(g => g[1].length).map(([name, list]) => `<optgroup label="${name}">${list.map(([h, l]) =>
  `<option value="${esc(h)}"${h === value ? " selected" : ""}>${esc(l)}</option>`).join("")}</optgroup>`).join("");
function linkPicker(value, label) {
  const v = /^https?:\/\/$/.test(value || "") ? "" : value || "", ours = !!pageName(v);
  return `<label class="ed-lp">${label}
    <select data-lp><option value=""${v ? "" : " selected"}>בחירת עמוד באתר…</option>${pageOptions(v)}<option value="__url"${v && !ours ? " selected" : ""}>כתובת אחרת (אתר אחר, מייל)…</option></select>
    <input data-n="url" dir="ltr" value="${esc(v)}" placeholder="https://…  או כתובת מייל"${v && !ours ? "" : " hidden"}></label>`;
}
// onPick(name): a page was chosen
function bindLinkPicker(root, onPick) {
  const s = root.querySelector("[data-lp]"), i = root.querySelector("[data-n=url]");
  if (!s) return;
  s.addEventListener("change", () => {
    const other = s.value === "__url";
    i.hidden = !other;
    i.value = other ? "" : s.value;
    if (other) i.focus();
    else if (s.value) onPick?.(pageName(s.value));
  });
}

function openLinkForm() {
  saveRange();
  const node = savedRange?.startContainer;
  const a = (node?.nodeType === 3 ? node.parentElement : node)?.closest?.("a:not(.button)");
  showForm(`${linkPicker(a ? a.getAttribute("href") : "", "לאן הקישור מוביל")}
    <button type="button" data-fa="ok" class="ed-primary">${a ? "עדכון" : "הוספת קישור"}</button>
    ${a ? `<button type="button" data-fa="unlink">הסרת הקישור</button>` : ""}
    <button type="button" data-fa="cancel">ביטול</button>`, {
    ok: v => {
      const url = fixUrl(v.url);
      if (!url) { toast("בחרו עמוד או כתבו כתובת", "error"); return false; }
      if (a) { a.setAttribute("href", url); sync(cur); return; }
      restoreRange();
      if (getSelection().isCollapsed) document.execCommand("insertHTML", false, `<a href="${esc(url)}">${esc(pageName(url) || v.url.trim())}</a>&nbsp;`);
      else document.execCommand("createLink", false, url);
    },
    unlink: () => { a.replaceWith(...a.childNodes); sync(cur); },
  });
}

function openButtonForm(existing) {
  if (existing) { const host = existing.closest("[data-t=html]"); if (host !== cur) showToolbar(host); }
  else saveRange();
  const a = existing;
  const cls = a ? a.className : "";
  const color = /\bdark\b/.test(cls) ? "dark" : /\blight\b/.test(cls) ? "light" : "";
  const size = /\bsmall\b/.test(cls) ? "small" : /\blarge\b/.test(cls) ? "large" : "";
  const shape = /\bsq\b/.test(cls) ? "sq" : /\bpill\b/.test(cls) ? "pill" : "";
  const hov = (cls.match(/\bhv-(\w+)/) || [])[1] || "";
  const icon = (cls.match(/\bic-(\w+)/) || [])[1] || "";
  const bc = a?.style.getPropertyValue("--bc").trim() || "", bt = a?.style.getPropertyValue("--bt").trim() || "";
  const seg = (name, opts, val) => `<span class="ed-seg" data-n="${name}">${opts.map(([v, l]) =>
    `<button type="button" data-v="${v}" class="${val === v ? "on" : ""}">${l}</button>`).join("")}</span>`;
  showForm(`<label>מה כתוב על הכפתור <input data-n="text" value="${esc(a ? a.textContent : "")}" placeholder="למשל: להרשמה"></label>
    ${linkPicker(a ? a.getAttribute("href") : "", "לאן הוא מוביל")}
    ${seg("color", [["", "צבעוני"], ["dark", "כהה"], ["light", "בהיר"]], color)}
    ${seg("size", [["small", "קטן"], ["", "רגיל"], ["large", "גדול"]], size)}
    ${seg("shape", [["sq", "פינות חדות"], ["", "מעוגל"], ["pill", "עגול"]], shape)}
    <label>צבע משלו <span class="ed-row-in"><input type="checkbox" data-n="own" ${bc ? "checked" : ""}> רקע <input type="color" data-n="bc" value="${/^#[0-9a-f]{6}$/i.test(bc) ? bc : "#8d0f5b"}"> טקסט <input type="color" data-n="bt" value="${/^#[0-9a-f]{6}$/i.test(bt) ? bt : "#ffffff"}"></span></label>
    <label>במעבר עכבר <select data-n="hov"><option value="">רגיל</option>${[["lift", "הרמה"], ["glow", "זוהר"], ["grow", "הגדלה"], ["dark", "הכהיה"]].map(([v, l]) => `<option value="${v}"${hov === v ? " selected" : ""}>${l}</option>`).join("")}</select></label>
    <label>סמל בכפתור <select data-n="icon"><option value="">בלי</option>${Object.keys(A.ICONS).map(n => `<option value="${n}"${icon === n ? " selected" : ""}>${n}</option>`).join("")}</select></label>
    <button type="button" data-fa="ok" class="ed-primary">${a ? "עדכון" : "הוספת הכפתור"}</button>
    ${a ? `<button type="button" data-fa="remove" class="ed-danger">מחיקת הכפתור</button>` : ""}
    <button type="button" data-fa="cancel">ביטול</button>`, {
    ok: v => {
      const url = fixUrl(v.url), text = v.text.trim();
      if (!text || !url || /^https?:\/\/$/.test(url)) { toast("צריך טקסט לכפתור, ולבחור לאן הוא מוביל", "error"); return false; }
      const c = ["button", v.color, v.size, v.shape, v.hov && `hv-${v.hov}`, v.icon && `ic-${v.icon}`].filter(Boolean).join(" ");
      const st = v.own ? `--bc:${v.bc};--bt:${v.bt}` : "";
      if (a) { a.textContent = text; a.setAttribute("href", url); a.className = c; if (st) a.setAttribute("style", st); else a.removeAttribute("style"); sync(cur); return; }
      // A new button goes in its own line, after the paragraph the cursor was in.
      const p = document.createElement("p");
      p.innerHTML = `<a class="${c}" href="${esc(url)}"${st ? ` style="${st}"` : ""}>${esc(text)}</a>`;
      let block = savedRange?.startContainer;
      if (block?.nodeType === 3) block = block.parentElement;
      while (block && block !== cur && block.parentElement !== cur) block = block.parentElement;
      if (block && block !== cur) block.after(p); else cur.append(p);
      sync(cur);
      cur.focus();
    },
    remove: () => { a.remove(); sync(cur); },
  });
}

// Keep only simple, safe formatting from the editable text.
const KEEP = new Set(["P", "BR", "STRONG", "EM", "U", "S", "SPAN", "H2", "H3", "A", "UL", "OL", "LI"]);
const RENAME = { B: "STRONG", I: "EM", DIV: "P", H1: "H2", H4: "H3", H5: "H3", H6: "H3", STRIKE: "S", DEL: "S", INS: "U", FONT: "SPAN" };
// the only looks kept inside a long text (besides tags): colour and highlight of some words
const textVars = (el, kind) => Object.entries(A.TEXT_VARS).filter(([k]) => k.startsWith(kind)).map(([k, ok]) => [k, el.style?.getPropertyValue(k).trim()])
  .filter(([k, v]) => v && A.TEXT_VARS[k].test(v)).map(([k, v]) => `${k}:${v}`);
const ALIGN = /^(right|center|left|justify)$/;
// looks of a paragraph, or of a line in a short text
const partStyle = el => {
  const ta = el.style?.textAlign || el.getAttribute?.("align") || "";
  return [...(ALIGN.test(ta) ? [`text-align:${ta}`] : []), ...textVars(el, "--b-")];
};
const spanStyle = el => {
  const out = [];
  const c = el.style?.color || (el.tagName === "FONT" ? el.getAttribute("color") : "");
  const bg = el.style?.backgroundColor;
  if (c) out.push(`color:${c}`);
  if (bg && !/transparent|rgba\(0, 0, 0, 0\)/.test(bg)) out.push(`background-color:${bg}`);
  if (/underline/.test(el.style?.textDecoration || el.style?.textDecorationLine || "")) out.push("text-decoration:underline");
  // words with a gradient
  for (let i = 1; i <= 4; i++) { const g = el.style?.getPropertyValue(`--g${i}`).trim(); if (g && /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(g)) out.push(`--g${i}:${g}`); }
  out.push(...textVars(el, "--w-"));
  // a line of a short text with its own alignment or spacing
  const line = el.style?.display === "block" ? partStyle(el) : [];
  if (line.length) out.push("display:block", ...line);
  return out.join(";");
};
const BTN_CLASSES = new Set(["button", "dark", "light", "small", "large", "sq", "pill", "hv-lift", "hv-glow", "hv-grow", "hv-dark"]);
const btnClass = c => BTN_CLASSES.has(c) || (/^ic-(\w+)$/.test(c) && A.ICONS[c.slice(3)]);
function cleanHTML(html) {
  const t = document.createElement("template");
  t.innerHTML = html;
  const walk = node => {
    for (const ch of [...node.childNodes]) {
      if (ch.nodeType === 3) continue;
      if (ch.nodeType !== 1) { ch.remove(); continue; }
      walk(ch);
      const tag = RENAME[ch.tagName] || ch.tagName;
      const st = ["SPAN", "U", "S", "STRONG", "EM"].includes(tag) ? spanStyle(ch)
        : ["P", "H2", "H3", "LI"].includes(tag) ? partStyle(ch).join(";") : "";
      if (!KEEP.has(tag) || (tag === "SPAN" && !st)) { ch.replaceWith(...ch.childNodes); continue; }
      let el = ch;
      if (tag !== ch.tagName) { el = document.createElement(tag); el.append(...ch.childNodes); ch.replaceWith(el); }
      const href = el.tagName === "A" ? el.getAttribute("href") : null;
      const cls = el.tagName === "A" ? (el.getAttribute("class") || "").split(/\s+/).filter(btnClass) : [];
      const bst = el.tagName === "A" ? ["--bc", "--bt"].map(k => [k, el.style.getPropertyValue(k).trim()]).filter(([, v]) => /^#[0-9a-f]{6}$/i.test(v)).map(([k, v]) => `${k}:${v}`).join(";") : "";
      for (const at of [...el.attributes]) el.removeAttribute(at.name);
      if (el.tagName === "A") {
        if (href && /^(https?:|mailto:|tel:|#|\/|[\w-]+\.html)/i.test(href)) el.setAttribute("href", href);
        else { el.replaceWith(...el.childNodes); continue; }
        if (cls.includes("button")) { el.setAttribute("class", cls.join(" ")); if (bst) el.setAttribute("style", bst); }
      }
      if (st) el.setAttribute("style", st);
    }
  };
  walk(t.content);
  return t.innerHTML.replace(/<p>(\s|&nbsp;|<br>)*<\/p>/g, "").trim();
}

/* ---------- backgrounds ---------- */

function bgTarget(key) {
  if (key === "event") {
    const ev = A.files.events.events[A.eventIndex];
    return {
      f: "events",
      get: () => {
        const b = { ...(ev.background__style || {}) };
        if (ev.background) { b.image = ev.background; b.type ||= "image"; }
        return b;
      },
      set: b => {
        if (!b) { delete ev.background__style; ev.background = ""; return; }
        const { image, ...rest } = b;
        ev.background = image || "";
        ev.background__style = rest;
      },
    };
  }
  const th = A.files.theme;
  th.sections ||= {};
  return {
    f: "theme",
    get: () => ({ ...(th.sections[key] || {}) }),
    set: b => { if (b) th.sections[key] = b; else delete th.sections[key]; },
  };
}

function openBg(key) {
  document.getElementById("ed-bgpane")?.remove();
  const T = bgTarget(key);
  const b = T.get();
  const pane = h(`<aside id="ed-bgpane" dir="rtl">
    <button type="button" class="ed-x" data-b="close" title="סגירה">✕</button>
    <h3>${key === "event" || key.startsWith("page_") || key === "past_page" ? "רקע העמוד" : BG_LABEL[key] || "רקע"}</h3>
    <div class="ed-seg">${[["", "מקורי"], ["color", "צבע"], ["gradient", "מעבר צבעים"], ["image", "תמונה"]]
      .map(([v, l]) => `<button type="button" data-type="${v}">${l}</button>`).join("")}</div>
    <div class="ed-bg-fields"></div>
    <button type="button" class="ed-primary ed-done" data-b="close">סיום</button>
  </aside>`);
  document.body.append(pane);
  const fields = pane.querySelector(".ed-bg-fields");
  const draw = () => {
    const t = b.type || "";
    pane.querySelectorAll("[data-type]").forEach(x => x.classList.toggle("on", x.dataset.type === t));
    fields.innerHTML = !t ? `<p class="ed-small">העיצוב המקורי של האתר.</p>` : `
      ${t !== "image" ? `<label>${t === "gradient" ? "צבע ראשון" : "צבע"} <input type="color" data-k="c1" value="${b.c1 || BRAND[0]}"></label>` : ""}
      ${t === "gradient" ? `<label>צבע שני <input type="color" data-k="c2" value="${b.c2 || BRAND[1]}"></label>` : ""}
      ${t === "image" ? `<div class="ed-bg-img">${b.image ? `<img src="${esc(A.asset(b.image))}" alt="">` : `<span class="ed-small">עוד לא נבחרה תמונה</span>`}
        <button type="button" data-b="upload">🖼 ${b.image ? "החלפת התמונה" : "בחירת תמונה"}</button></div>` : ""}
      ${t !== "color" ? `<label>הכהיה <input type="range" min="0" max="0.85" step="0.05" data-k="dim" value="${b.dim ?? 0}"></label>` : ""}
      <label>צבע הטקסט <select data-k="text">
        <option value="">כמו שהוא</option><option value="light"${b.text === "light" ? " selected" : ""}>בהיר</option>
        <option value="dark"${b.text === "dark" ? " selected" : ""}>כהה</option></select></label>`;
  };
  let timer = 0;
  const apply = () => {
    clearTimeout(timer);
    timer = setTimeout(() => { T.set(b.type ? { ...b } : null); touch(T.f, `bg:${key}`); rerender(); }, 40);
  };
  pane.addEventListener("click", async e => {
    const tbtn = e.target.closest("[data-type]");
    if (tbtn) {
      b.type = tbtn.dataset.type;
      if (b.type === "color" || b.type === "gradient") { b.c1 ||= BRAND[0]; b.c2 ||= BRAND[1]; }
      if (b.type === "image") b.dim ??= 0.45;
      draw();
      if (b.type === "image" && !b.image) return;
      apply();
      return;
    }
    const act = e.target.closest("[data-b]")?.dataset.b;
    if (act === "close") pane.remove();
    if (act === "upload") {
      const p = await pickImage({ maxW: 3840, quality: 0.92, bg: true });
      if (!p) return;
      b.image = p;
      draw();
      apply();
    }
  });
  pane.addEventListener("input", e => {
    const k = e.target.dataset.k;
    if (!k) return;
    b[k] = e.target.type === "range" ? +e.target.value : e.target.value;
    apply();
  });
  pane.addEventListener("change", e => { if (e.target.tagName === "SELECT") { b[e.target.dataset.k] = e.target.value; apply(); } });
  draw();
}

/* ---------- dialogs: fonts & size, site settings ---------- */

async function openDesign() {
  const t = A.files.theme;
  const before = JSON.stringify(t);
  const opts = sel => A.fontNames().map(f =>
    `<option value="${esc(f)}"${f === (sel || "Assistant") ? " selected" : ""} style="font-family:'${esc(f)}'">${esc(f)}${f === "Assistant" ? " (המקורי)" : ""}</option>`).join("");
  const mine = () => (t.fonts || []).map((f, i) => `<li><span style="font-family:'${esc(f.name)}'">${esc(f.name)} – אבגדה abc</span>
    <button type="button" class="ed-danger" data-del-font="${i}" title="הסרת הפונט">🗑</button></li>`).join("") || `<li class="ed-small">עדיין לא הועלו פונטים</li>`;
  const ok = await modal({
    title: "פונטים, צבעים וגודל טקסט", wide: true,
    body: `<div class="ed-form">
      <label>פונט לכותרות <select data-n="font_heading">${opts(t.font_heading)}</select></label>
      <label>פונט לטקסט <select data-n="font_body">${opts(t.font_body)}</select></label>
      <label>גודל הטקסט בכל האתר <span class="ed-range"><input type="range" data-n="text_scale" min="0.85" max="1.3" step="0.05" value="${t.text_scale || 1}"><b class="ed-scale-val"></b></span></label>
      <div class="ed-myfonts"><b>צבעי האתר</b>
        <div class="ed-palette-edit"></div>
        <small class="ed-small">מופיעים בסרגל הטקסט ובכל בחירת צבע. לחיצה על צבע מוחקת אותו.</small></div>
      <div class="ed-myfonts"><b>הפונטים שלכם</b><ul>${mine()}</ul>
        <button type="button" data-up-font>⬆ העלאת פונט (TTF, OTF, WOFF, WOFF2)</button>
        <small class="ed-small">אחרי ההעלאה הפונט מופיע בכל רשימות הפונטים. ודאו שמותר לכם להשתמש בו באתר.</small></div>
    </div>
    <p class="ed-small">השינויים מוצגים מאחורי החלון בזמן אמת.<br>
      לטקסט מסוים (גודל, צבע, פונט): לחצו עליו בעמוד. לרקע של אזור: הכפתור 🎨 רקע בפינה שלו.</p>`,
    buttons: [{ label: "ביטול", value: false }, { label: "שמירה", value: true, primary: true }],
    onOpen: m => {
      const show = () => (m.querySelector(".ed-scale-val").textContent = `${Math.round((+t.text_scale || 1) * 100)}%`);
      show();
      const pal = () => {
        m.querySelector(".ed-palette-edit").innerHTML = palette().map((c, i) =>
          `<button type="button" class="ed-sw" data-del-col="${i}" style="background:${c}" title="מחיקת ${c}"></button>`).join("")
          + `<input type="color" data-new-col value="#8d0f5b" list="ed-palette"><button type="button" data-add-col>＋ הוספה</button>`;
      };
      pal();
      m.addEventListener("click", e => {
        const d = e.target.closest("[data-del-col]");
        if (d) { const l = palette(); l.splice(+d.dataset.delCol, 1); t.palette = l; pal(); refreshPalette(); }
        if (e.target.closest("[data-add-col]")) { const v = m.querySelector("[data-new-col]").value; if (!palette().includes(v)) t.palette = [...palette(), v]; pal(); refreshPalette(); }
      });
      const refill = () => {
        m.querySelector(".ed-myfonts ul").innerHTML = mine();
        for (const n of ["font_heading", "font_body"]) m.querySelector(`[data-n=${n}]`).innerHTML = opts(t[n]);
      };
      m.addEventListener("click", async e => {
        if (e.target.closest("[data-up-font]")) { if (await uploadFont()) refill(); }
        const d = e.target.closest("[data-del-font]");
        if (d) {
          const [f] = t.fonts.splice(+d.dataset.delFont, 1);
          if (!t.fonts.length) delete t.fonts;
          for (const n of ["font_heading", "font_body"]) if (t[n] === f.name) delete t[n];
          refill();
          rerender();
        }
      });
      m.addEventListener("input", e => {
        const n = e.target.dataset.n;
        if (!n) return;
        t[n] = n === "text_scale" ? +e.target.value : e.target.value;
        show();
        rerender();
      });
    },
  });
  if (ok) touch("theme");
  else { Object.keys(t).forEach(k => delete t[k]); Object.assign(t, JSON.parse(before)); rerender(); }
  refreshPalette();
}

/* ---------- share preview (WhatsApp, Facebook) ---------- */

const SHARE_PAGES = ["index", "events", "past-events", "what-is-larp", "event", "page"];
const SHARE_LABEL = { page: "עמוד חדש (משותף לכל העמודים החדשים)", index: "העמוד הראשי", events: "האירועים שלנו", "past-events": "אירועי עבר", "what-is-larp": "מה זה משחק תפקידים חי", event: "עמוד של אירוע (משותף לכל האירועים)" };
const pageFile = () => (location.pathname.split("/").pop() || "index.html").replace(/\.html$/, "") || "index";
const siteBase = () => new URL(".", location.href).href;
const absShare = p => new URL(String(p).replace(/^\/+/, ""), siteBase()).href;
// What a page's share preview shows: its own choice, else the page's regular title and description,
// and for the picture: the page's, else the home page's, else the logo.
function shareFor(pg, html) {
  const s = A.files.site?.share || {}, own = s[pg] || {};
  const pick = re => (html.match(re)?.[1] || "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  return {
    title: own.title || pick(/<title>([^<]*)<\/title>/),
    description: own.description || defaultDesc(html, pick),
    seo: own.seo || own.description || defaultDesc(html, pick),
    image: own.image || s.index?.image || "/images/logo.png",
  };
}
function defaultDesc(html, pick) {
  return pick(/<meta name="description" content="[^"]*" data-default="([^"]*)"/) || pick(/<meta name="description" content="([^"]*)"/);
}
function shareHead(html, pg) {
  const v = shareFor(pg, html);
  const a = s => esc(s).replace(/&#39;/g, "'");
  const pick = re => (html.match(re)?.[1] || "").replace(/&#(\d+);/g, (_, n) => String.fromCharCode(n)).replace(/&quot;/g, '"').replace(/&amp;/g, "&");
  // what Google shows under the page's name
  html = html.replace(/<meta name="description"[^>]*>/, `<meta name="description" content="${a(v.seo)}" data-default="${a(defaultDesc(html, pick))}">`);
  const block = [
    `<meta property="og:type" content="website">`,
    `<meta property="og:site_name" content="${a(A.files.site?.name || "")}">`,
    `<meta property="og:title" content="${a(v.title)}">`,
    `<meta property="og:description" content="${a(v.description)}">`,
    `<meta property="og:image" content="${a(absShare(v.image))}">`,
    `<meta property="og:url" content="${a(absShare(pg === "index" ? "" : `${pg}.html`))}">`,
    `<meta name="twitter:card" content="summary_large_image">`,
  ].join("\n");
  const clean = html.replace(/^<meta (property="og:|name="twitter:)[^>]*>\r?\n/gm, "");
  return clean.replace(/(<meta name="description"[^>]*>\r?\n)/, `$1${block}\n`);
}

// every page of the site, for search engines (sitemap.xml)
function sitemap() {
  const urls = ["", "events.html", "past-events.html", "what-is-larp.html",
    ...arr(A.files.events?.events).filter(e => e.show !== false).map(e => `event.html?e=${encodeURIComponent(e.slug)}`),
    ...arr(A.files.pages?.pages).map(pg => `page.html?p=${encodeURIComponent(pg.id)}`)];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(u =>
    `  <url><loc>${esc(absShare(u)).replace(/&#38;/g, "&amp;")}</loc></url>`).join("\n")}\n</urlset>\n`;
}

async function openShare() {
  const pg = pageFile();
  const s = A.files.site;
  const before = JSON.stringify(s.share || null);
  s.share ||= {};
  const own = s.share[pg] ||= {};
  const defTitle = document.querySelector('meta[property="og:title"]')?.content || document.title;
  const md = document.querySelector('meta[name="description"]');
  const defDesc = md?.dataset.default || md?.content || "";
  const card = () => {
    const img = own.image || s.share.index?.image || "/images/logo.png";
    return `<div class="ed-share-card"><img src="${esc(A.asset(img))}" alt="">
      <div><b>${esc(own.title || defTitle)}</b><span>${esc(own.description || defDesc)}</span><small>${esc(new URL(siteBase()).host)}</small></div></div>`;
  };
  const ok = await modal({
    title: `📤 שיתוף וגוגל: ${SHARE_LABEL[pg] || pg}`, wide: true,
    body: `<p class="ed-small">כך ייראה קישור לעמוד הזה כששולחים אותו בוואטסאפ, בפייסבוק ובאינסטגרם (ולמטה – מה שגוגל מציג):</p>
      <div class="ed-share-prev">${card()}</div>
      <div class="ed-form">
        <label>כותרת <input data-n="title" maxlength="90" placeholder="${esc(defTitle)}" value="${esc(own.title || "")}"></label>
        <label>תיאור קצר <textarea data-n="description" rows="2" maxlength="200" placeholder="${esc(defDesc)}">${esc(own.description || "")}</textarea></label>
        <label>🔍 תיאור לגוגל <small>(מה שמופיע מתחת לשם העמוד בתוצאות החיפוש, עד 160 תווים)</small>
          <textarea data-n="seo" rows="2" maxlength="160" placeholder="${esc(own.description || defDesc)}">${esc(own.seo || "")}</textarea></label>
        <div class="ed-row"><button type="button" data-sh="img">🖼 בחירת תמונה</button>${own.image ? `<button type="button" data-sh="noimg">הסרת התמונה</button>` : ""}</div>
      </div>
      <p class="ed-small">שדה ריק = הטקסט הרגיל של העמוד. בלי תמונה לעמוד מוצגת התמונה של העמוד הראשי (ואם אין – הלוגו).
        תמונה מומלצת: לרוחב, בערך 1200×630. ${pg === "event" ? "<br><b>עמודי האירועים חולקים תצוגה אחת.</b>" : ""}<br>
        אחרי הפרסום וואטסאפ ופייסבוק עשויים להציג את התצוגה הישנה עוד זמן מה, כי הם שומרים אותה אצלם.</p>`,
    buttons: [{ label: "ביטול", value: false }, { label: "שמירה", value: true, primary: true }],
    onOpen: m => {
      const redraw = () => { m.querySelector(".ed-share-prev").innerHTML = card(); };
      m.addEventListener("input", e => { const n = e.target.dataset.n; if (n) { own[n] = e.target.value.trim(); redraw(); } });
      m.addEventListener("click", async e => {
        const b = e.target.closest("[data-sh]");
        if (!b) return;
        if (b.dataset.sh === "noimg") { delete own.image; b.remove(); redraw(); return; }
        const path = await pickImage({ maxW: 1200, quality: 0.82, maxBytes: 3e5 });
        if (!path) return;
        if (lastDims.w < 600) toast("התמונה קטנה – בשיתוף היא עלולה להופיע קטנה או מטושטשת. עדיף לפחות 1200 פיקסלים ברוחב.", "error");
        own.image = path;
        if (!m.querySelector("[data-sh=noimg]")) b.insertAdjacentHTML("afterend", `<button type="button" data-sh="noimg">הסרת התמונה</button>`);
        redraw();
      });
    },
  });
  for (const k of Object.keys(own)) if (!own[k]) delete own[k];
  if (!Object.keys(own).length) delete s.share[pg];
  if (!Object.keys(s.share).length) delete s.share;
  if (!ok) { if (before === "null") delete s.share; else s.share = JSON.parse(before); return; }
  if (JSON.stringify(s.share || null) !== before) { touch("site"); toast("נשמר. התצוגה בשיתוף תתעדכן אחרי הפרסום."); }
}

// Upload a font file. It is kept with the site (fonts/) and listed in theme.json.
async function uploadFont() {
  const file = await chooseFile(".ttf,.otf,.woff,.woff2,font/*");
  if (!file) return null;
  const ext = (file.name.match(/\.(ttf|otf|woff2?)$/i)?.[1] || "").toLowerCase();
  if (!ext) { toast("זה לא קובץ פונט. צריך קובץ TTF, OTF, WOFF או WOFF2.", "error"); return null; }
  if (file.size > 3e6) { toast("קובץ הפונט גדול מדי (יותר מ-3MB). נסו גרסת WOFF2 שלו.", "error"); return null; }
  try { // check that the browser can read it
    const ff = new FontFace("__check", await file.arrayBuffer());
    await ff.load();
  } catch { toast("לא הצלחנו לקרוא את קובץ הפונט.", "error"); return null; }
  const def = file.name.replace(/\.[^.]+$/, "").replace(/[-_]+/g, " ").trim();
  const name = await modal({
    title: "שם לפונט",
    body: `<div class="ed-form"><label>השם שיופיע ברשימת הפונטים<input data-n="name" value="${esc(def)}"></label></div>`,
    buttons: [{ label: "ביטול", value: null }, { label: "הוספה", primary: true, value: m => m.querySelector("[data-n=name]").value.trim() }],
  });
  if (!name) return null;
  const t = A.files.theme;
  if (A.FONTS[name] || (t.fonts || []).some(f => f.name === name)) { toast("כבר יש פונט בשם הזה. בחרו שם אחר.", "error"); return null; }
  const base = name.normalize("NFKD").replace(/[^\w-]+/g, "-").replace(/^-+|-+$/g, "").toLowerCase().slice(0, 30) || "font";
  const path = `/fonts/${base}-${Date.now().toString(36)}.${ext}`;
  await addPending(path, file);
  (t.fonts ||= []).push({ name, src: path });
  touch("theme");
  A.loadFont(name);
  toast(`הפונט "${name}" נוסף. הוא יעלה לאתר יחד עם הפרסום הבא.`);
  return name;
}

/* ---------- menu and pages ---------- */

function renameLinks(from, to) {
  let menu = false, lay = false;
  for (const m of arr(A.files.site.menu)) for (const x of [m, ...arr(m.sub)]) if (x.href === from) { x.href = to; menu = true; }
  for (const area of Object.values(A.files.layout || {})) for (const it of Object.values(area?.items || {})) if (it.href === from) { it.href = to; lay = true; }
  if (menu) touch("site");
  if (lay) touch("layout");
}
async function openMenu() {
  A.files.pages ||= await A.fetchJSON("pages");
  const site = A.files.site, evTitle = href => { const ev = arr(A.files.events?.events).find(e => A.eventHref(e) === href); return ev ? A.plain(ev.title) : ""; };
  // a tree: the entries of the menu, each with its sub-pages
  const tree = structuredClone(A.menuItems(site, A.files.events, true));
  const clean = () => tree.map(m => {
    const one = x => {
      const label = (x.label || "").trim();
      return { ...(x.event && (!label || label === evTitle(x.href)) ? {} : { label: label || pageName(x.href) || "ללא שם" }), href: x.href || "#", ...(x.hide ? { hide: true } : {}), ...(x.kind ? { kind: x.kind } : {}) };
    };
    const sub = m.sub.filter(x => x.label?.trim() || x.href !== "#").map(one);
    return { ...one(m), ...(sub.length ? { sub } : {}) };
  }).filter(m => m.label || m.href !== "#");
  const before = JSON.stringify(clean());
  const at = path => { const [i, j] = path.split(".").map(Number); return j == null || Number.isNaN(j) ? { list: tree, i, r: tree[i], top: true, p: i } : { list: tree[i].sub, i: j, r: tree[i].sub[j], top: false, p: i }; };
  const rowHTML = (r, path, top) => {
    const p = +path.split(".")[0], ext = r.ext || (r.href && r.href !== "#" && !pageName(r.href));
    return `<div class="ed-menu-row${top ? "" : " ed-sub"}${r.hide || r.off ? " off" : ""}" data-path="${path}">
      <input data-m="label" value="${esc(r.label || "")}" placeholder="שם בתפריט" aria-label="שם בתפריט">
      ${r.event ? "" : `<select data-m="href" aria-label="לאן מוביל"><option value="">— לאן? —</option>${pageOptions(r.href)}<option value="__url"${ext ? " selected" : ""}>כתובת אחרת…</option></select>`}
      <select data-m="under" class="ed-under" aria-label="מקום בתפריט" title="עמוד עצמאי בתפריט, או תת-עמוד של עמוד אחר"${r.kind === "events" ? " disabled" : ""}>
        <option value="">עמוד עצמאי</option>${tree.map((m, i) => (m === r ? "" : `<option value="${i}"${!top && i === p ? " selected" : ""}>תת-עמוד של ${esc(m.label || "ללא שם")}</option>`)).join("")}</select>
      <button type="button" data-mb="up" title="למעלה">▲</button><button type="button" data-mb="down" title="למטה">▼</button>
      <button type="button" data-mb="hide" title="${r.hide ? "להציג בתפריט" : "להסתיר מהתפריט"}">${r.hide ? "🙈" : "👁"}</button>
      ${r.event || r.kind === "events" ? "" : `<button type="button" data-mb="del" class="ed-danger" title="הסרה מהתפריט">🗑</button>`}
      ${ext ? `<input data-m="url" dir="ltr" value="${esc(r.href === "#" ? "" : r.href)}" placeholder="https://…" aria-label="כתובת">` : ""}
      ${r.off ? `<small class="ed-small">האירוע מוסתר, ולכן לא מופיע בתפריט</small>` : ""}
      ${r.kind === "events" ? `<small class="ed-small">אירוע חדש נכנס לכאן לבד</small>` : ""}</div>`;
  };
  const ok = await modal({
    title: "🧭 תפריט ועמודים", wide: true,
    body: `<p class="ed-small">▲ ▼ משנים את הסדר. ברשימה "עמוד עצמאי / תת-עמוד של…" בוחרים איפה העמוד יושב: אפשר להוציא תת-עמוד להיות עצמאי, או להעביר אותו מתחת לעמוד אחר.</p>
      <div class="ed-menu-list"></div>
      <div class="ed-row"><button type="button" data-mb="add">＋ פריט בתפריט</button><button type="button" data-mb="newpage" class="ed-primary">＋ עמוד חדש</button></div>`,
    buttons: [{ label: "ביטול", value: false }, { label: "שמירה", value: true, primary: true }],
    onOpen: m => {
      const list = m.querySelector(".ed-menu-list");
      const draw = mark => {
        const y = list.scrollTop;
        list.innerHTML = tree.map((r, i) => rowHTML(r, String(i), true) + r.sub.map((x, j) => rowHTML(x, `${i}.${j}`, false)).join("")).join("");
        list.scrollTop = y;
        if (mark) { // show where the entry went
          const i = tree.indexOf(mark), k = i >= 0 ? String(i) : tree.map((r, n) => (r.sub.includes(mark) ? `${n}.${r.sub.indexOf(mark)}` : "")).find(Boolean);
          const el = list.querySelector(`[data-path="${k}"]`);
          el?.classList.add("moved");
          el?.scrollIntoView({ block: "nearest" });
        }
      };
      draw();
      m.addEventListener("input", e => {
        const row = e.target.closest("[data-path]");
        if (!row) return;
        const { r } = at(row.dataset.path);
        if (e.target.dataset.m === "label") r.label = e.target.value;
        if (e.target.dataset.m === "url") r.href = fixUrl(e.target.value) || "#";
      });
      m.addEventListener("change", e => {
        const row = e.target.closest("[data-path]"), what = e.target.dataset.m;
        if (!row || !["href", "under"].includes(what)) return;
        const { list: from, i, r, top, p } = at(row.dataset.path);
        if (what === "href") {
          r.ext = e.target.value === "__url";
          r.href = r.ext ? "#" : e.target.value || "#";
          if (!r.label && r.href !== "#") r.label = pageName(r.href);
          return draw(r);
        }
        const target = e.target.value === "" ? null : tree[+e.target.value], parent = tree[p];
        if (!target && top) return;
        from.splice(i, 1);
        if (target) { target.sub.push(r, ...(r.sub || [])); r.sub = []; } // its own sub-pages come along
        else { r.sub = []; tree.splice(tree.indexOf(parent) + 1, 0, r); }
        draw(r);
      });
      m.addEventListener("click", async e => {
        const b = e.target.closest("[data-mb]");
        if (!b) return;
        const act = b.dataset.mb;
        if (act === "add") { const r = { label: "", href: "#", sub: [] }; tree.push(r); return draw(r); }
        if (act === "newpage") {
          const pg = await newPage();
          if (pg) { const r = { label: A.plain(pg.title), href: `page.html?p=${pg.id}`, sub: [] }; tree.push(r); draw(r); }
          return;
        }
        const { list: l, i, r, top, p } = at(b.closest("[data-path]").dataset.path);
        if (act === "hide") r.hide = !r.hide;
        if (act === "del") { l.splice(i, 1); if (top) tree.splice(i, 0, ...r.sub.map(x => ({ ...x, sub: [] }))); } // its sub-pages stay in the menu
        if (act === "up" || act === "down") {
          const j = i + (act === "up" ? -1 : 1);
          if (l[j]) [l[i], l[j]] = [l[j], l[i]];
          else if (!top && tree[p + (act === "up" ? -1 : 1)]) { // past the edge: on to the neighbouring entry
            l.splice(i, 1);
            if (act === "up") tree[p - 1].sub.push(r); else tree[p + 1].sub.unshift(r);
          }
        }
        draw(act === "del" ? null : r);
      });
    },
  });
  if (!ok) return;
  const menu = clean();
  if (JSON.stringify(menu) === before) return;
  site.menu = menu;
  touch("site");
  rerender();
  toast("התפריט עודכן");
}
async function newPage() {
  const title = await modal({
    title: "＋ עמוד חדש",
    body: `<div class="ed-form"><label>שם העמוד <input data-n="t" placeholder="למשל: סדנאות"></label></div>
      <p class="ed-small">העמוד נוצר עם כותרת ואזור ריק, ונוסף לתפריט. אחרי השמירה עוברים אליו ומעצבים אותו כמו כל עמוד.</p>`,
    buttons: [{ label: "ביטול", value: null }, { label: "יצירה", primary: true, value: m => m.querySelector("[data-n=t]").value.trim() || null }],
  });
  if (!title) return null;
  A.files.pages ||= await A.fetchJSON("pages");
  const pg = { id: LY.newId().slice(0, 8), title };
  (A.files.pages.pages ||= []).push(pg);
  // a first area with a short text, so the page isn't empty
  const L = A.files.layout ||= {};
  L[`pg-${pg.id}`] = { free: true, W: 1100, H: 260, items: { "x-t1": { x: 150, y: 20, w: 800 } }, extra: { t1: { type: "html", html: "<p>כתבו כאן את תוכן העמוד. ＋ הוספה מוסיף תמונות, כפתורים, וידאו ועוד.</p>" } } };
  touch("pages");
  touch("layout");
  toast(`העמוד "${title}" נוצר. אחרי השמירה של התפריט: ${location.pathname.endsWith("page.html") ? "" : "עוברים אליו מהתפריט."}`);
  return pg;
}
async function deletePage() {
  const list = A.files.pages.pages, pg = list[A.pageIndex];
  if (!await confirmBox(`למחוק את העמוד "${esc(A.plain(pg.title))}"?<br><small>הוא יוסר גם מהתפריט. אפשר להתחרט עד הפרסום בעזרת "ביטול השינויים".</small>`, "מחיקה", true)) return;
  list.splice(A.pageIndex, 1);
  const href = `page.html?p=${pg.id}`;
  const site = A.files.site;
  if (Array.isArray(site.menu)) {
    site.menu = site.menu.filter(m => m.href !== href).map(m => (m.sub ? { ...m, sub: m.sub.filter(s => s.href !== href) } : m));
    touch("site");
  }
  LY.dropArea(`pg-${pg.id}`);
  LY.dropArea(`pg-${pg.id}-head`);
  touch("pages");
  location.href = "index.html";
}

/* ---------- earlier versions (from GitHub's history) ---------- */

async function openHistory() {
  let commits;
  try { commits = await ghJSON(`/commits?sha=${BRANCH}&per_page=40`); }
  catch (e) { return toast(ghError(e), "error"); }
  const when = s => new Date(s).toLocaleString("he-IL", { dateStyle: "short", timeStyle: "short" });
  const sha = await modal({
    title: "🕘 גרסאות קודמות", wide: true,
    body: `<p class="ed-small">כל פרסום נשמר. בוחרים גרסה ← התוכן שלה נטען לעריכה (בלי לפרסם). אם זה נראה טוב – לוחצים פרסום, וזו תהיה הגרסה באתר. התמונות הישנות נשארות באתר, אז הן חוזרות גם.</p>
      <div class="ed-hist">${commits.map((c, i) => `<div class="ed-hist-row"><span><b>${esc(when(c.commit?.author?.date || c.commit?.committer?.date))}</b> · ${esc((c.commit?.message || "").split("\n")[0])}</span>
        <button type="button" data-sha="${esc(c.sha)}">${i === 0 ? "הגרסה הנוכחית" : "↺ לטעון"}</button></div>`).join("")}</div>`,
    buttons: [{ label: "סגירה", value: null }],
    onOpen: m => m.addEventListener("click", e => {
      const b = e.target.closest("[data-sha]");
      if (b) { m._sha = b.dataset.sha; histPick = b.dataset.sha; m.querySelector(".ed-modal-btns button").click(); }
    }),
  }).then(() => { const s = histPick; histPick = null; return s; });
  if (!sha) return;
  setStatus("טוען את הגרסה…");
  let n = 0;
  for (const f of Object.keys(LABEL)) {
    let text;
    try { text = await (await gh(`/contents/content/${f}.json?ref=${sha}`, { headers: { Accept: "application/vnd.github.raw+json" } })).text(); }
    catch (e) { if (e.status === 404) continue; setStatus(""); return toast(ghError(e), "error"); }
    if (norm(text) === norm(JSON.stringify(A.files[f] ?? null))) continue;
    if (!A.files[f] && !raw[f]) await A.fetchJSON(f);
    A.files[f] = JSON.parse(text);
    touch(f);
    n++;
  }
  await rerender();
  toast(n ? `נטענה הגרסה (${n} קבצים השתנו). בדקו, ואם זה טוב – פרסום. אחרת: ↶ בטל או "ביטול השינויים".` : "הגרסה הזאת זהה למה שיש עכשיו");
}
let histPick = null;

async function openSettings() {
  const s = A.files.site;
  const F = [["name", "שם האתר"], ["short_name", "שם קצר (בלשונית הדפדפן)"], ["email", "כתובת מייל"],
    ["facebook_url", "קישור לעמוד הפייסבוק"], ["kofi_url", "קישור Ko-fi"], ["kofi_text", "טקסט הקישור ל-Ko-fi"],
    ["newsletter_text", "טקסט כפתור רשימת התפוצה"], ["newsletter_url", "קישור לטופס רשימת התפוצה (ריק = בלי כפתור)"]];
  const v = await modal({
    title: "הגדרות כלליות", wide: true,
    body: `<div class="ed-form">${F.map(([k, l]) =>
      `<label>${l}<input data-n="${k}" value="${esc(s[k] || "")}"${/url|email/.test(k) ? ' dir="ltr"' : ""}></label>`).join("")}</div>
      <p class="ed-small">את הלוגו מחליפים בלחיצה עליו בעמוד הראשי.</p>`,
    buttons: [{ label: "ביטול", value: null }, { label: "שמירה", primary: true,
      value: m => Object.fromEntries([...m.querySelectorAll("[data-n]")].map(i => [i.dataset.n, i.value.trim()])) }],
  });
  if (!v) return;
  for (const k of ["facebook_url", "kofi_url", "newsletter_url"]) v[k] = fixUrl(v[k]);
  Object.assign(s, v);
  touch("site");
  rerender();
}

/* ---------- publish / discard / logout ---------- */

let publishing = false;
async function publish() {
  if (publishing) return;
  document.activeElement?.blur?.();
  const files = changedFiles();
  if (!files.length) return toast("אין שינויים לפרסם");
  publishing = true;
  document.getElementById("ed-publish").disabled = true;
  try {
    setStatus("בודק…");
    const conflicts = [];
    for (const f of files) {
      let fresh = null;
      try { fresh = await rawFile(`content/${f}.json`); } catch (e) { if (e.status !== 404) throw e; }
      if (norm(fresh ?? "null") !== norm(drafts.files[f].base ?? "null")) conflicts.push(f);
    }
    if (conflicts.length && !await confirmBox(
      `מאז שהתחלתם לערוך, מישהו שינה את: <b>${conflicts.map(f => LABEL[f] || f).join(", ")}</b> (אולי דרך Pages CMS).<br>
       אם תפרסמו עכשיו, הגרסה שלכם תחליף את השינוי ההוא בעמודים האלה.`, "לפרסם בכל זאת")) { setStatus("הפרסום בוטל"); return; }

    const texts = Object.fromEntries(files.map(f => [f, JSON.stringify(drafts.files[f].data, null, 2) + "\n"]));
    const all = Object.values(texts).join("\n");
    const imgs = [...pending.values()].filter(p => !p.published && all.includes(p.path));
    const ref = await ghJSON(`/git/ref/heads/${BRANCH}`);
    const head = ref.object.sha;
    const commit = await ghJSON(`/git/commits/${head}`);
    const tree = [];
    for (const [n, im] of imgs.entries()) {
      setStatus(`מעלה תמונות (${n + 1}/${imgs.length})…`);
      const b64 = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(String(fr.result).split(",")[1]); fr.readAsDataURL(im.blob); });
      const blob = await ghSend("/git/blobs", { content: b64, encoding: "base64" });
      tree.push({ path: im.path.replace(/^\//, ""), mode: "100644", type: "blob", sha: blob.sha });
    }
    setStatus("מפרסם…");
    for (const f of files) tree.push({ path: `content/${f}.json`, mode: "100644", type: "blob", content: texts[f] });
    // WhatsApp and Facebook read the preview from the page files themselves (they don't run the site's code)
    if (files.includes("site")) for (const pg of SHARE_PAGES) {
      let html;
      try { html = await rawFile(`${pg}.html`); } catch { continue; }
      const nh = shareHead(html, pg);
      if (nh !== html) tree.push({ path: `${pg}.html`, mode: "100644", type: "blob", content: nh });
    }
    if (files.some(f => ["events", "pages", "site"].includes(f))) {
      let old = null;
      try { old = await rawFile("sitemap.xml"); } catch {}
      const sm = sitemap();
      if (sm !== old) tree.push({ path: "sitemap.xml", mode: "100644", type: "blob", content: sm });
    }
    const newTree = await ghSend("/git/trees", { base_tree: commit.tree.sha, tree });
    const newCommit = await ghSend("/git/commits", {
      message: `עדכון מהאתר: ${files.map(f => LABEL[f] || f).join(", ")}`, tree: newTree.sha, parents: [head],
    });
    await ghSend(`/git/refs/heads/${BRANCH}`, { sha: newCommit.sha }, "PATCH");

    for (const f of files) raw[f] = texts[f];
    drafts = { repo: REPO, files: {} };
    saveDrafts();
    for (const im of imgs) {
      im.published = true;
      im.created = Date.now();
      try { await idb("readwrite", s => s.put({ path: im.path, blob: im.blob, created: im.created, published: true })); } catch {}
    }
    setStatus("✓ פורסם! האתר מתעדכן – זה לוקח דקה-שתיים", "ok");
    toast("פורסם בהצלחה 🎉");
    watchLive(files[0], texts[files[0]]);
  } catch (e) {
    console.error(e);
    setStatus("הפרסום לא הצליח", "error");
    if (e.status === 401) { localStorage.removeItem(LS.token); showLogin(ghError(e)); }
    else modal({ title: "הפרסום לא הצליח", body: `<p>${esc(ghError(e))}</p><p class="ed-small">השינויים שלכם שמורים בדפדפן ולא נמחקו.</p>` });
  } finally {
    publishing = false;
    updateBar();
  }
}

async function watchLive(f, text) {
  const want = norm(text);
  for (let i = 0; i < 24; i++) {
    await sleep(10000);
    if (pubState?.kind !== "ok") return; // user started editing again
    try {
      const r = await fetch(`content/${f}.json?v=${Date.now()}`, { cache: "no-store" });
      if (r.ok && norm(await r.text()) === want) { setStatus("✓ האתר עודכן – כל המבקרים רואים את השינויים", "ok"); return; }
    } catch {}
  }
  if (pubState?.kind === "ok") setStatus("✓ פורסם. לפעמים לוקח עוד כמה דקות עד שכולם רואים את השינוי", "ok");
}

async function discard() {
  if (!await confirmBox("לבטל את כל השינויים שעוד לא פורסמו ולחזור לגרסה שבאתר?", "ביטול השינויים", true)) return;
  drafts = { repo: REPO, files: {} };
  saveDrafts();
  for (const im of pending.values()) if (!im.published) { try { await idb("readwrite", s => s.delete(im.path)); } catch {} }
  location.reload();
}

async function logout() {
  const ch = changedFiles();
  const msg = ch.length
    ? "יש שינויים שעוד לא פורסמו. הם יישארו שמורים בדפדפן הזה ויחכו לכניסה הבאה.<br>לצאת ממצב עריכה?"
    : "לצאת ממצב עריכה? בפעם הבאה תצטרכו להדביק שוב את מפתח העריכה.";
  if (!await confirmBox(msg, "יציאה")) return;
  localStorage.removeItem(LS.token);
  sessionStorage.removeItem("aspamia.mode");
  location.reload();
}
