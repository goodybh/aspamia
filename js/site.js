/* אספמיה – כל התוכן נטען מקובצי JSON בתיקייה content/ ומוצג כאן.
   כדי לשנות טקסטים, תמונות ועיצוב: מצב העריכה באתר (?edit), Pages CMS, או עריכת הקבצים ב-content/.
   מצב העריכה עצמו נמצא ב-js/editor.js ונטען רק אצל מי שנכנס לעריכה.

   עיצוב לכל אלמנט נשמר ליד הערך עצמו, במפתח עם הסיומת __style
   (למשל "quote__style": {"s": 1.2, "font": "Rubik", "color": "#ffffff", "align": "center"}).
   פונטים כלליים ורקעים של אזורים נשמרים ב-content/theme.json.
   מיקום חופשי של אלמנטים, הסתרה וחיתוך תמונות נשמרים ב-content/layout.json:
   כל "אזור" (data-free) הוא משטח עיצוב, וכל אלמנט בו (data-u) יכול לקבל מיקום וגודל משלו.
   במחשב האזור מוצג בדיוק כפי שעוצב (ומוקטן באופן יחסי במסכים צרים); בטלפון האלמנטים מסודרים אחד מתחת לשני. */

const PAGE = document.body.dataset.page;
const SCRIPT_URL = document.currentScript.src;

// Shared state. editor.js fills in fetchJSON / assetOverride / onRender and sets edit = true.
const A = (window.ASPAMIA = { page: PAGE, edit: false, files: {}, fetchJSON: null, assetOverride: null, onRender: null });

// Hebrew-capable Google Fonts offered in the editor, with the weights each one actually has.
const FONTS = (A.FONTS = {
  "Assistant": "wght@300;400;600;700", "Heebo": "wght@300;400;600;700", "Rubik": "wght@300;400;600;700",
  "IBM Plex Sans Hebrew": "wght@300;400;600;700", "Varela Round": "", "Alef": "wght@400;700",
  "Secular One": "", "Suez One": "", "Frank Ruhl Libre": "wght@300;400;700", "David Libre": "wght@400;700",
  "Noto Serif Hebrew": "wght@400;700", "Bellefair": "", "Miriam Libre": "wght@400;700",
  "Amatic SC": "wght@400;700", "Karantina": "wght@300;400;700",
});
// Fonts uploaded in the editor: theme.json → fonts: [{name, src}]
const customFont = name => (Array.isArray(A.files.theme?.fonts) ? A.files.theme.fonts : []).find(f => f && f.name === name && f.src);
const isFont = (A.isFont = name => name in FONTS || !!customFont(name));
A.fontNames = () => [...Object.keys(FONTS), ...(A.files.theme?.fonts || []).filter(f => f?.name && f.src).map(f => f.name)];
const loadedFonts = new Set(["Assistant"]);
const loadFont = (A.loadFont = name => {
  const cf = customFont(name);
  if (cf) {
    const key = `${name}|${cf.src}`;
    if (loadedFonts.has(key)) return;
    loadedFonts.add(key);
    const ff = new FontFace(name, `url("${absUrl(cf.src)}")`, { display: "swap" });
    ff.load().then(f => document.fonts.add(f)).catch(e => console.warn("font", name, e));
    return;
  }
  if (!(name in FONTS) || loadedFonts.has(name)) return;
  loadedFonts.add(name);
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, "+")}${FONTS[name] ? ":" + FONTS[name] : ""}&display=swap`;
  document.head.append(l);
});

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
// A short text (title, tagline…): plain text with line breaks, or – once styled in the editor – a little HTML.
const RICH_OK = new Set(["STRONG", "EM", "B", "I", "U", "S", "SPAN", "BR", "A", "P", "UL", "OL", "LI"]);
const STYLE_OK = ["color", "background-color", "text-decoration", "text-decoration-line"];
const isRich = s => /<\/?[a-z][^>]*>/i.test(String(s ?? ""));
function richText(s) {
  const tpl = document.createElement("template");
  tpl.innerHTML = String(s);
  const walk = node => {
    for (const c of [...node.childNodes]) {
      if (c.nodeType === 3) continue;
      if (c.nodeType !== 1 || /^(SCRIPT|STYLE|TEMPLATE|IFRAME|OBJECT)$/.test(c.tagName)) { c.remove(); continue; }
      walk(c);
      if (!RICH_OK.has(c.tagName)) { c.replaceWith(...c.childNodes); continue; }
      for (const at of [...c.attributes]) {
        if (at.name === "style") {
          const keep = STYLE_OK.filter(k => c.style.getPropertyValue(k)).map(k => `${k}:${c.style.getPropertyValue(k)}`).join(";");
          if (keep) c.setAttribute("style", keep); else c.removeAttribute("style");
        } else if (!(at.name === "href" && c.tagName === "A" && /^(https?:|mailto:|tel:|#|[\w-]+\.html)/i.test(at.value))) c.removeAttribute(at.name);
      }
    }
  };
  walk(tpl.content);
  return tpl.innerHTML;
}
const txt = s => (isRich(s) ? richText(s) : esc(s).replace(/\r?\n/g, "<br>"));
// the same text without any styling (menu, cards, tab title, image descriptions)
const plain = (A.plain = s => {
  if (!isRich(s)) return String(s ?? "");
  const tpl = document.createElement("template");
  tpl.innerHTML = String(s).replace(/<br\s*\/?>/gi, " ").replace(/<\/(p|li)>/gi, " ");
  return tpl.content.textContent.replace(/\s+/g, " ").trim();
});
const getPath = (A.getPath = (o, k) => k.split(".").reduce((x, p) => (x == null ? x : x[p]), o));
// Paths saved by the editors start with "/" (e.g. /images/x.jpg). Make them relative so the
// site also works at an address like username.github.io/repo-name/.
const asset = (A.asset = p => {
  if (!p) return "";
  return (A.assetOverride && A.assetOverride(p)) || p.replace(/^\/+/, "");
});
const absUrl = p => new URL(asset(p), location.href).href;
const fixPaths = root => {
  root.querySelectorAll("img[src^='/']").forEach(i => i.setAttribute("src", asset(i.getAttribute("src"))));
  root.querySelectorAll("a[href^='/']:not([href^='//'])").forEach(a => a.setAttribute("href", asset(a.getAttribute("href"))));
  root.querySelectorAll("a[href^='http']").forEach(a => { a.target = "_blank"; a.rel = "noopener"; });
};
const arr = v => (Array.isArray(v) ? v : v ? [v] : []);
const has = v => v !== undefined && v !== null && v !== "";
const isColor = c => /^#[0-9a-f]{3,8}$/i.test(c || "");

/* ---------- styles ---------- */

// kind: "text" (size/font/color/align), "img" (width %), "imgs" (image height / width in a list)
const TEXT_SHADOWS = (A.TEXT_SHADOWS = {
  soft: "0 2px 6px rgba(0,0,0,.45)", strong: "0 3px 12px rgba(0,0,0,.85)",
  glow: "0 0 12px rgba(255,255,255,.9)", outline: "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000",
});
const styleStr = (A.styleStr = (s, kind) => {
  if (!s || typeof s !== "object") return "";
  const out = [];
  if (kind === "text") {
    if (+s.s && +s.s !== 1) out.push(`--s:${clamp(+s.s, 0.5, 4)}`);
    if (isFont(s.font)) { loadFont(s.font); out.push(`font-family:"${s.font}",var(--font-body)`); }
    if (+s.lh) out.push(`line-height:${clamp(+s.lh, 0.8, 3)}`);
    if (s.ps != null && s.ps !== "" && !isNaN(+s.ps)) out.push(`--ps:${clamp(+s.ps, 0, 4)}em`);
    if (+s.ls) out.push(`letter-spacing:${clamp(+s.ls, -0.1, 0.5)}em`);
    if (TEXT_SHADOWS[s.tsh]) out.push(`text-shadow:${TEXT_SHADOWS[s.tsh]}`);
    if (isColor(s.color)) out.push(`color:${s.color}`);
    if (["right", "center", "left", "justify"].includes(s.align)) out.push(`text-align:${s.align}`);
  } else if (kind === "img") {
    if (+s.w) out.push(`width:${clamp(+s.w, 10, 100)}%`, "margin-inline:auto");
  } else if (kind === "imgs") {
    if (+s.h) out.push(`--img-h:${clamp(+s.h, 80, 900)}px`);
    if (+s.w) out.push(`--img-w:${clamp(+s.w, 20, 100)}%`);
  }
  return out.join(";");
});

// Background of a section: {type: color|gradient|image, c1, c2, image, dim: 0-0.9, text: light|dark}
// fixed: for tall areas (a whole page) – the image is drawn at screen size instead of being blown up to the page height.
const bgStr = (A.bgStr = (b, image, fixed = false) => {
  if (!b || typeof b !== "object") return "";
  const out = [];
  const dim = clamp(+b.dim || 0, 0, 0.9);
  const ov = dim ? `linear-gradient(rgba(0,0,0,${dim}),rgba(0,0,0,${dim})),` : "";
  const img = b.image || image;
  if (b.type === "image" && img) out.push(`${fixed ? "--bgfix:" : "background:"}${ov}url("${absUrl(img)}") center/cover no-repeat`);
  else if (b.type === "gradient" && isColor(b.c1) && isColor(b.c2)) out.push(`background:${ov}linear-gradient(100deg,${b.c1},${b.c2})`);
  else if (b.type === "color" && isColor(b.c1)) out.push(`background:${b.c1}`);
  if (b.text === "light") out.push("color:#fff");
  if (b.text === "dark") out.push("color:#1f1f1f");
  return out.join(";");
});

const styleAttr = s => (s ? ` style="${esc(s)}"` : "");
const KIND = { text: "text", html: "text", img: "img", imgs: "imgs" };
// Binding: edit attributes (edit mode only) + the element's saved style (always).
const B = (f, k, t, ph = "") =>
  (A.edit ? ` data-f="${f}" data-k="${k}" data-t="${t}"${ph ? ` data-ph="${esc(ph)}"` : ""}` : "") +
  styleAttr(styleStr(getPath(A.files[f], `${k}__style`), KIND[t]));
const item = (f, k, i, kind = "") =>
  A.edit ? ` data-item data-f="${f}" data-k="${k}" data-i="${i}"${kind ? ` data-kind="${kind}"` : ""}` : "";
const maxAttr = n => (A.edit ? ` data-max="${n}"` : "");
// A section with an editable background stored in theme.json → sections[key].
const section = key =>
  (A.edit ? ` data-bg="${key}"` : "") + styleAttr(bgStr(getPath(A.files.theme, `sections.${key}`)));
// Page-level areas get the sharp, screen-sized background.
const PAGE_BG = new Set(["past_page", "page_home", "page_larp", "page_events"]);

function applyTheme(t = {}) {
  const r = document.documentElement.style;
  const fam = n => (isFont(n) ? `"${n}", "Assistant", sans-serif` : null);
  for (const [v, n] of [["--font-heading", t.font_heading], ["--font-body", t.font_body]]) {
    if (fam(n)) { loadFont(n); r.setProperty(v, fam(n)); } else r.removeProperty(v);
  }
  if (+t.text_scale && +t.text_scale !== 1) r.setProperty("--scale", clamp(+t.text_scale, 0.7, 1.5));
  else r.removeProperty("--scale");
}
function applySectionBg(el, key) {
  const s = bgStr(getPath(A.files.theme, `sections.${key}`), "", PAGE_BG.has(key));
  if (s) el.setAttribute("style", s); else el.removeAttribute("style");
  if (A.edit) el.dataset.bg = key; else delete el.dataset.bg;
}

/* ---------- free layout (content/layout.json) ---------- */

const lay = () => A.files.layout || {};
const FREE_MIN = (A.FREE_MIN = 821); // free positions are used from this screen width up
// An area that can be designed freely. cid = its key in layout.json.
const FZ = cid => (cid ? `<div class="fz" data-free="${cid}"><div class="fz-in">` : "");
const FZE = cid => (cid ? `${extras(cid)}</div></div>` : "");
const U = label => ` data-u="${label}"`;
// Elements added in the editor (text boxes, images, buttons) live in layout.json too.
function extras(cid) {
  const ex = lay()[cid]?.extra || {};
  return Object.entries(ex).map(([id, x]) => {
    const k = `${cid}.extra.${id}`;
    if (x.type === "img")
      return x.src ? imgTag(x.src, x.alt || "", "x-img", B("layout", `${k}.src`, "img") + U(`x-${id}`)) : "";
    if (x.type === "carousel") {
      const imgs = arr(x.images).filter(Boolean);
      return `<div class="x-car"${A.edit ? ` data-f="layout" data-k="${k}" data-t="carousel"` : ""}${U(`x-${id}`)}>
        <div class="x-car-track">${imgs.map(s => `<img src="${esc(asset(s))}" alt="" loading="lazy" draggable="false">`).join("")
          || (A.edit ? `<span class="x-car-empty">גלריה נגללת – הוסיפו תמונות</span>` : "")}</div>
        <button type="button" class="x-car-btn x-car-next" aria-label="הבא">‹</button><button type="button" class="x-car-btn x-car-prev" aria-label="הקודם">›</button></div>`;
    }
    if (x.type === "shape")
      return `<div class="x-shape" data-shape="${SHAPES.includes(x.shape) ? x.shape : "rect"}"${A.edit ? ` data-f="layout" data-k="${k}" data-t="shape"` : ""}${U(`x-${id}`)}><i></i></div>`;
    // a copy of a heading keeps its tag and look; a text box is a small article
    const tag = ["h1", "h2", "h3", "p"].includes(x.tag) ? x.tag : "div";
    const cls = String(x.cls ?? "prose").replace(/[^\w -]/g, "");
    const plain = x.kind === "text";
    return `<${tag} class="${cls} x-text"${B("layout", `${k}.html`, plain ? "text" : "html")}${U(`x-${id}`)}>${plain ? txt(x.html) : x.html || ""}</${tag}>`;
  }).join("");
}

const UNIT_PROPS = ["--ux", "--uy", "--uw", "--uh", "--uz", "--fx", "--fy", "transform", "transform-origin", "clip-path",
  "background-color", "border-radius", "border", "box-shadow", "opacity", "padding", "box-sizing", "--uo", "--ms", "rotate", "filter"];
const SHADOWS = { 1: "0 4px 14px rgba(0,0,0,.28)", 2: "0 12px 34px rgba(0,0,0,.5)" };
const SHAPES = (A.SHAPES = ["rect", "circle", "triangle", "diamond", "star", "line"]);
const isPhone = (A.isPhone = () => innerWidth < FREE_MIN);
const rgba = (hex, a) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${clamp(+a, 0, 1)})`;
};
// Apply positions, hiding and image crops from layout.json to the rendered page.
A.applyLayout = function applyLayout(root = document) {
  const L = lay();
  root.querySelectorAll(".fz").forEach(fz => {
    const c = L[fz.dataset.free] || {};
    const on = !!(c.free && +c.W);
    fz.classList.toggle("on", on);
    if (on) { fz.style.setProperty("--W", +c.W); fz.style.setProperty("--H", +c.H || 300); }
    else fz.removeAttribute("style");
    // an order chosen for phones: the area's elements become one column in that order
    fz.classList.toggle("mflat", Object.values(c.items || {}).some(it => it.m?.o != null));
    fz.querySelectorAll("[data-u]").forEach(u => {
      if (u.closest(".fz") !== fz) return;
      A.applyUnit(u, c.items?.[u.dataset.u] || {}, on);
    });
  });
  A.fitFree(root);
};
const goodLink = h => typeof h === "string" && /^(https?:|mailto:|tel:|#|[\w-]+\.html([?#].*)?$)/i.test(h.trim());
A.applyUnit = function applyUnit(u, it, on) {
  for (const p of UNIT_PROPS) u.style.removeProperty(p);
  // a link on the whole element (a poster that leads to the sign-up page)
  if (goodLink(it.href)) {
    u.dataset.href = it.href.trim();
    if (!A.edit) { u.setAttribute("role", "link"); u.tabIndex = 0; }
  } else if (u.dataset.href) { delete u.dataset.href; u.removeAttribute("role"); u.removeAttribute("tabindex"); }
  if (on && it.w != null) {
    u.style.setProperty("--ux", Math.round(+it.x || 0));
    u.style.setProperty("--uy", Math.round(+it.y || 0));
    u.style.setProperty("--uw", Math.round(+it.w));
    if (it.h != null) u.style.setProperty("--uh", Math.round(+it.h));
  }
  if (on && it.z != null && it.z !== "" && !isNaN(+it.z)) u.style.setProperty("--uz", +it.z);
  if (u.tagName === "IMG") {
    const fx = clamp(it.fx ?? 50, 0, 100), fy = clamp(it.fy ?? 50, 0, 100), z = clamp(+it.zoom || 1, 1, 4);
    if (it.fx != null || it.fy != null) { u.style.setProperty("--fx", `${fx}%`); u.style.setProperty("--fy", `${fy}%`); }
    if (z > 1.001) { // zoom in around the focal point, clipped back to the frame
      const k = 1 - 1 / z, r = n => Math.round(n * 100) / 100;
      u.style.transform = `scale(${z})`;
      u.style.transformOrigin = `${fx}% ${fy}%`;
      u.style.clipPath = `inset(${r(fy * k)}% ${r((100 - fx) * k)}% ${r((100 - fy) * k)}% ${r(fx * k)}%${+it.box?.r ? ` round ${r(+it.box.r / z)}px` : ""})`;
    }
  }
  // turned (free layout on a computer only)
  if (on && +it.rot && !isPhone()) u.style.rotate = `${clamp(+it.rot, -360, 360)}deg`;
  const b = it.box || {};
  if (u.classList.contains("x-shape")) return applyShape(u, it, b);
  // box look: background, rounded corners, frame, shadow, transparency
  if (isColor(b.bg)) u.style.backgroundColor = /^#[0-9a-f]{6}$/i.test(b.bg) ? rgba(b.bg, b.bga ?? 1) : b.bg;
  if (+b.r) u.style.borderRadius = `${clamp(+b.r, 0, 999)}px`;
  if (+b.bw) u.style.border = `${clamp(+b.bw, 0, 20)}px solid ${isColor(b.bc) ? b.bc : "#000"}`;
  if (SHADOWS[b.sh]) u.style.boxShadow = SHADOWS[b.sh];
  if (b.op != null && +b.op < 1) u.style.opacity = clamp(+b.op, 0.05, 1);
  if (u.tagName !== "IMG" && (isColor(b.bg) || +b.bw)) { u.style.padding = `${clamp(+(b.pad ?? 16), 0, 80)}px`; u.style.boxSizing = "border-box"; }
  // phones: own order, own text size, hide only there
  const m = it.m || {};
  if (m.o != null) u.style.setProperty("--uo", +m.o);
  if (+m.s) u.style.setProperty("--ms", clamp(+m.s, 0.5, 4));
  u.hidden = !!it.hide || (isPhone() && !!m.hide);
};
// A shape: color (optionally fading out), soft edges, frame, shadow, transparency.
function applyShape(u, it, b) {
  const i = u.firstElementChild;
  if (!i) return;
  i.removeAttribute("style");
  const c = isColor(b.fill) ? b.fill : "#8d0f5b";
  const f = clamp(+(b.fs ?? 60), 0, 100), solid = 100 - f;
  const fades = {
    radial: `radial-gradient(closest-side, ${c} ${solid}%, transparent)`,
    down: `linear-gradient(to bottom, ${c} ${solid}%, transparent)`,
    up: `linear-gradient(to top, ${c} ${solid}%, transparent)`,
    side: `linear-gradient(to left, transparent, ${c} ${f / 2}%, ${c} ${100 - f / 2}%, transparent)`,
  };
  i.style.background = fades[b.fade] || c;
  const plain = ["rect", "circle", "line"].includes(u.dataset.shape);
  if (+b.r && u.dataset.shape !== "circle" && plain) i.style.borderRadius = `${clamp(+b.r, 0, 999)}px`;
  if (+b.bw && plain) i.style.border = `${clamp(+b.bw, 0, 20)}px solid ${isColor(b.bc) ? b.bc : "#000"}`;
  const fl = [];
  if (+b.blur) fl.push(`blur(${clamp(+b.blur, 0, 200)}px)`);
  if (SHADOWS[b.sh]) fl.push(`drop-shadow(${SHADOWS[b.sh]})`);
  if (fl.length) u.style.filter = fl.join(" ");
  if (b.op != null && +b.op < 1) u.style.opacity = clamp(+b.op, 0.02, 1);
  u.hidden = !!it.hide;
}

// Grow an area if its content got taller, and scale it down on screens narrower than it was designed for.
A.fitFree = function fitFree(root = document) {
  if (innerWidth < FREE_MIN) return;
  root.querySelectorAll(".fz.on").forEach(fz => {
    const W = +fz.style.getPropertyValue("--W"), H = +fz.style.getPropertyValue("--H");
    let bottom = 0;
    fz.firstElementChild.querySelectorAll("[data-u]").forEach(u => {
      if (!u.hidden && u.closest(".fz") === fz) bottom = Math.max(bottom, u.offsetTop + u.offsetHeight);
    });
    fz.style.setProperty("--Hc", Math.max(H, Math.ceil(bottom)));
    fz.style.setProperty("--fs", Math.min(1, fz.clientWidth / W) || 1);
  });
};
let fitTimer = 0;
let wasPhone = isPhone();
addEventListener("resize", () => {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(() => {
    if (isPhone() !== wasPhone) { wasPhone = isPhone(); A.applyLayout(); } else A.fitFree();
  }, 80);
});
document.addEventListener("load", e => { if (e.target.tagName === "IMG") A.fitFree(); }, true);
// Scrolling picture strips: the arrows, and the mouse near an edge moves the strip.
document.addEventListener("click", e => {
  const b = e.target.closest(".x-car-btn");
  if (!b) return;
  e.preventDefault(); e.stopPropagation();
  const tr = b.parentElement.querySelector(".x-car-track");
  tr.scrollBy({ left: (b.classList.contains("x-car-next") ? -1 : 1) * tr.clientWidth * 0.8, behavior: "smooth" });
}, true);
let carHover = null;
document.addEventListener("pointermove", e => {
  const car = e.pointerType === "mouse" && !document.body.classList.contains("ed-dragging") ? e.target.closest?.(".x-car") : null;
  if (!car) { carHover = null; return; }
  const r = car.getBoundingClientRect(), p = (e.clientX - r.left) / r.width;
  const v = p < 0.3 ? -(0.3 - p) / 0.3 : p > 0.7 ? (p - 0.7) / 0.3 : 0; // -1 … 1
  const run = !carHover;
  carHover = { tr: car.querySelector(".x-car-track"), v };
  if (run) (function step() {
    if (!carHover) return;
    if (carHover.v) carHover.tr.scrollLeft += carHover.v * 9;
    requestAnimationFrame(step);
  })();
}, { passive: true });
document.addEventListener("pointerleave", () => { carHover = null; });

// elements with a link: click (or Enter) opens it
const followLink = (e, u) => {
  const h = u.dataset.href;
  if (/^https?:/i.test(h)) window.open(h, "_blank", "noopener");
  else if (h.startsWith("#")) document.querySelector(h)?.scrollIntoView({ behavior: "smooth" });
  else location.href = h;
};
document.addEventListener("click", e => {
  if (A.edit || e.target.closest("a, button")) return;
  const u = e.target.closest("[data-href]");
  if (u) followLink(e, u);
});
document.addEventListener("keydown", e => {
  if (A.edit || e.key !== "Enter" || !e.target.matches?.("[data-href]")) return;
  followLink(e, e.target);
});

/* ---------- data ---------- */

async function load(name) {
  if (!A.files[name]) {
    if (A.fetchJSON) A.files[name] = await A.fetchJSON(name);
    else {
      const res = await fetch(`content/${name}.json`, { cache: "no-cache" });
      if (!res.ok) throw new Error(`content/${name}.json: ${res.status}`);
      A.files[name] = await res.json();
    }
  }
  return A.files[name];
}

const FB_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>`;

function renderHeader(site, events) {
  const shown = events.events.filter(e => e.show !== false);
  const sub = shown.map(e =>
    `<li><a href="event.html?e=${encodeURIComponent(e.slug)}">${esc(plain(e.title))}</a></li>`).join("");
  const current = new URLSearchParams(location.search).get("e");
  const items = [
    { page: "home", href: "index.html", label: "עמוד ראשי" },
    { page: "past", href: "past-events.html", label: "אירועי עבר" },
    { page: "events", href: "events.html", label: "האירועים שלנו", sub },
    { page: "larp", href: "what-is-larp.html", label: "מה זה משחק תפקידים חי" },
  ];
  const isActive = it => it.page === PAGE || (it.page === "events" && PAGE === "event");
  const header = document.getElementById("site-header");
  applySectionBg(header, "header");
  header.innerHTML = `
    <a class="brand" href="index.html"><img src="${esc(asset(site.logo))}" alt="${esc(site.name)}"></a>
    <button class="menu-toggle" aria-expanded="false" aria-controls="nav" aria-label="תפריט">
      <span></span><span></span><span></span>
    </button>
    <nav id="nav"><ul>
      ${items.map(it => `
        <li class="${it.sub ? "has-sub" : ""}">
          <a href="${it.href}"${isActive(it) ? ' aria-current="page"' : ""}>${it.label}</a>
          ${it.sub ? `<ul class="sub">${it.sub}</ul>` : ""}
        </li>`).join("")}
    </ul></nav>`;
  if (current) {
    const a = document.querySelector(`.sub a[href="event.html?e=${CSS.escape(encodeURIComponent(current))}"]`);
    if (a) a.setAttribute("aria-current", "page");
  }
  const btn = header.querySelector(".menu-toggle");
  btn.addEventListener("click", () => {
    const open = document.body.classList.toggle("nav-open");
    btn.setAttribute("aria-expanded", open);
  });
}

function renderFooter(site, { kofi = false } = {}) {
  const footer = document.getElementById("site-footer");
  applySectionBg(footer, "footer");
  footer.innerHTML = `
    ${kofi && site.kofi_url ? `<p class="kofi"><a href="${esc(site.kofi_url)}">${esc(site.kofi_text || "Ko-fi")}</a></p>` : ""}
    <a class="fb" href="${esc(site.facebook_url)}" aria-label="פייסבוק">${FB_ICON}</a>
    <a class="mail" href="mailto:${esc(site.email)}">${esc(site.email)}</a>
    ${site.newsletter_url ? `<a class="btn" href="${esc(site.newsletter_url)}">${esc(site.newsletter_text || "הרשמה לרשימת התפוצה")}</a>` : ""}
    <p class="copy">© ${new Date().getFullYear()} ${esc(site.name)}${A.edit ? "" : ` · <a class="edit-link" href="${esc(location.search ? location.search + "&edit" : "?edit")}">עריכה</a>`}</p>`;
  fixPaths(footer);
}

const setTitle = (site, title) => { title = plain(title); document.title = title ? `${title} | ${site.short_name || site.name}` : site.name; };
const imgTag = (src, alt = "", cls = "", bind = "") =>
  `<img src="${esc(asset(src))}" alt="${esc(plain(alt))}" loading="lazy"${cls ? ` class="${cls}"` : ""}${bind}>`;
// A list of images; keeps each image's index so the editor can address it.
const imgList = (f, k, srcs, alt = "") =>
  arr(srcs).map((s, i) => (s ? imgTag(s, alt, "", (A.edit ? ` data-f="${f}" data-k="${k}.${i}" data-t="img"` : "") + U(`img${i}`)) : "")).join("");
const addImgBtn = (f, k, label) =>
  `<button type="button" class="ed-add-single" data-act="add-single" data-f="${f}" data-k="${k}">${label}</button>`;

/* ---------- pages ---------- */

const pages = {
  async home(main, site) {
    const h = await load("home");
    setTitle(site, "");
    applySectionBg(main, "page_home");
    main.innerHTML = `
      <section class="hero"${section("hero")}>${FZ("home-hero")}
        ${imgTag(site.logo, site.name, "", B("site", "logo", "img") + U("logo"))}${FZE("home-hero")}</section>
      <section class="band"${section("home_band")}>${FZ("home-band")}
        <p class="quote"${B("home", "quote", "text", "ציטוט")}${U("quote")}>${txt(h.quote)}</p>
        <p class="source"${B("home", "quote_source", "text", "מקור הציטוט")}${U("source")}>${txt(h.quote_source)}</p>
        <p class="tagline"${B("home", "tagline", "text", "שורת משנה")}${U("tagline")}>${txt(h.tagline)}</p>${FZE("home-band")}
      </section>
      <section class="intro-sec"${section("home_intro")}>${FZ("home-intro")}
        <div class="prose narrow center"${B("home", "intro", "html")}${U("intro")}>${h.intro || ""}</div>${FZE("home-intro")}</section>
      <section class="gallery-sec"${section("home_gallery")}>${FZ("home-gallery")}
        <div class="gallery" data-wrap${B("home", "gallery", "imgs")}${maxAttr(6)}>${imgList("home", "gallery", h.gallery)}</div>${FZE("home-gallery")}</section>`;
  },

  async larp(main, site) {
    const p = await load("what-is-larp");
    setTitle(site, "מה זה משחק תפקידים חי");
    applySectionBg(main, "page_larp");
    main.innerHTML = `
      <header class="page-band"${section("larp_band")}>${FZ("larp-head")}
        <h1${B("what-is-larp", "title", "text", "כותרת")}${U("title")}>${txt(p.title)}</h1>${FZE("larp-head")}</header>
      <article class="prose narrow larp-body">${FZ("larp-body")}
        ${p.image ? imgTag(p.image, p.title, "lead", B("what-is-larp", "image", "img") + U("lead") + (A.edit ? " data-optional" : ""))
          : A.edit ? addImgBtn("what-is-larp", "image", "+ הוספת תמונה בראש העמוד") : ""}
        <div${B("what-is-larp", "body", "html")}${U("body")}>${p.body || ""}</div>${FZE("larp-body")}
      </article>`;
    return { kofi: p.show_kofi !== false };
  },

  async events(main, site, events) {
    setTitle(site, events.title);
    applySectionBg(main, "page_events");
    const shown = events.events.map((e, i) => ({ e, i })).filter(({ e }) => A.edit || e.show !== false);
    const card = ({ e, i }) => {
      const pic = e.background || arr(e.images).find(Boolean);
      const href = `event.html?e=${encodeURIComponent(e.slug)}`;
      const inner = `
        <div class="card-img">${pic ? imgTag(pic, e.title) : ""}</div>
        <div class="card-body"><h2>${txt(e.title)}</h2>${e.subtitle ? `<p>${txt(e.subtitle)}</p>` : ""}</div>`;
      return A.edit
        ? `<div class="card${e.show === false ? " is-hidden" : ""}"${item("events", "events", i, "event")}>${inner}
             <a class="card-open" href="${href}">פתיחה ועריכה ←</a></div>`
        : `<a class="card" href="${href}">${inner}</a>`;
    };
    main.innerHTML = `
      <header class="page-band"${section("events_band")}>${FZ("events-head")}
        <h1${B("events", "title", "text", "כותרת")}${U("title")}>${txt(events.title)}</h1>
        ${has(events.intro) || A.edit ? `<p${B("events", "intro", "text", "טקסט מתחת לכותרת")}${U("intro")}>${txt(events.intro)}</p>` : ""}${FZE("events-head")}</header>
      <section class="cards">
        ${shown.map(card).join("") || (A.edit ? "" : `<p class="empty">אין כרגע אירועים פתוחים – עקבו אחרינו בפייסבוק.</p>`)}
        ${A.edit ? `<button type="button" class="ed-add-card" data-act="add-event">+ אירוע חדש</button>` : ""}
      </section>`;
  },

  async event(main, site, events) {
    const slug = new URLSearchParams(location.search).get("e");
    const idx = events.events.findIndex(x => x.slug === slug);
    const e = events.events[idx];
    A.eventIndex = idx;
    if (!e) {
      setTitle(site, "האירוע לא נמצא");
      main.innerHTML = `<header class="page-band"><h1>האירוע לא נמצא</h1>
        <p><a href="events.html">לכל האירועים שלנו</a></p></header>`;
      return;
    }
    const K = `events.${idx}`, cid = `ev-${e.slug}`;
    setTitle(site, e.title);
    document.body.classList.add("dark");
    // The background is drawn at screen size (sharp), not stretched over the whole page height.
    const own = e.background__style?.type ? bgStr(e.background__style, e.background, true)
      : e.background ? `--bgfix:linear-gradient(rgba(10,4,12,.5),rgba(10,4,12,.72)),url("${absUrl(e.background)}") center/cover no-repeat` : "";
    if (own) main.setAttribute("style", own);
    else document.body.classList.add("no-bg");
    if (A.edit) main.dataset.bg = "event";
    const hasImgs = arr(e.images).some(Boolean) || A.edit;
    main.innerHTML = `
      <article class="event">${FZ(cid)}
        <h1 class="glow"${B("events", `${K}.title`, "text", "שם האירוע")}${U("title")}>${txt(e.title)}</h1>
        ${has(e.subtitle) || A.edit ? `<p class="subtitle"${B("events", `${K}.subtitle`, "text", "משפט תיאור קצר")}${U("subtitle")}>${txt(e.subtitle)}</p>` : ""}
        <div class="event-layout${hasImgs ? "" : " no-images"}" data-wrap>
          <div class="prose"${B("events", `${K}.body`, "html")}${U("body")}>${e.body || ""}</div>
          ${hasImgs ? `<div class="event-images" data-wrap${B("events", `${K}.images`, "imgs")}${maxAttr(6)}>${imgList("events", `${K}.images`, e.images, e.title)}</div>` : ""}
        </div>${FZE(cid)}
      </article>`;
  },

  async past(main, site) {
    const p = await load("past-events");
    setTitle(site, p.title);
    document.body.classList.add("dark", "stars");
    applySectionBg(main, "past_page");
    main.innerHTML = `
      <header class="past-head">${FZ("past-head")}<h1${B("past-events", "title", "text", "כותרת")}${U("title")}>${txt(p.title)}</h1>
        ${has(p.intro) || A.edit ? `<p${B("past-events", "intro", "text", "טקסט מתחת לכותרת")}${U("intro")}>${txt(p.intro)}</p>` : ""}${FZE("past-head")}</header>
      ${arr(p.events).map((ev, i) => {
        const n = arr(ev.images).filter(Boolean).length;
        const K = `events.${i}`, cid = `past-${ev.id || `i${i}`}`;
        return `<section class="past-item${n || A.edit ? "" : " no-images"}"${item("past-events", "events", i)}>${FZ(cid)}
          <div class="past-text" data-wrap><h2${B("past-events", `${K}.title`, "text", "שם")}${U("title")}>${txt(ev.title)}</h2>
            <div class="prose"${B("past-events", `${K}.description`, "html")}${U("desc")}>${ev.description || ""}</div></div>
          ${n || A.edit ? `<div class="past-images n${Math.min(Math.max(n, 1), 2)}" data-wrap${B("past-events", `${K}.images`, "imgs")}${maxAttr(2)}>${imgList("past-events", `${K}.images`, ev.images, ev.title)}</div>` : ""}${FZE(cid)}
        </section>`;
      }).join("")}
      ${A.edit ? `<div class="ed-add-row"><button type="button" class="ed-add-card" data-act="add-past">+ הוספת אירוע עבר</button></div>` : ""}`;
  },
};

// Each top part of a page ("area": the logo, the red band, the gallery…) can be moved up/down, hidden,
// and put in front of / behind its neighbours. Saved in layout.json under "page:<page>".
const pageKey = (A.pageKey = () => (PAGE === "event" ? `page:ev-${new URLSearchParams(location.search).get("e") || ""}` : `page:${PAGE}`));
function secIdOf(el) {
  const fzs = el.querySelectorAll(".fz");
  if (fzs.length === 1) return fzs[0].dataset.free;
  return `${el.tagName.toLowerCase()}.${el.classList[0] || "part"}`;
}
A.applySections = function applySections(main) {
  const P = lay()[pageKey()] || {};
  const kids = [...main.children].filter(k => !k.matches(".ed-sec-hidden"));
  const seen = {};
  for (const k of kids) { let id = secIdOf(k); if (seen[id]) id += `-${++seen[id]}`; else seen[id] = 1; k.dataset.sec = id; }
  // order
  const order = Array.isArray(P.order) ? P.order : [];
  if (order.length) {
    const orig = kids.map(k => k.dataset.sec);
    const known = order.filter(id => orig.includes(id));
    const result = [...known];
    orig.forEach((id, i) => { // a part that is new since the order was saved stays after the part it followed
      if (result.includes(id)) return;
      const prev = orig.slice(0, i).reverse().find(x => result.includes(x));
      result.splice(prev ? result.indexOf(prev) + 1 : 0, 0, id);
    });
    const byId = Object.fromEntries(kids.map(k => [k.dataset.sec, k]));
    const tail = [...main.children].filter(k => !kids.includes(k));
    main.append(...result.map(id => byId[id]), ...tail);
  }
  const hidden = Array.isArray(P.hide) ? P.hide : [];
  const layers = P.layers || {};
  for (const k of kids) {
    k.hidden = hidden.includes(k.dataset.sec);
    const z = layers[k.dataset.sec];
    if (z != null && !isNaN(+z)) { k.style.position = "relative"; k.style.zIndex = +z; k.dataset.layer = z; }
    else if (k.dataset.layer != null) { k.style.removeProperty("position"); k.style.removeProperty("z-index"); delete k.dataset.layer; }
  }
};

A.render = async function render() {
  const main = document.getElementById("main");
  const [site, events, theme, layout] = await Promise.all([
    load("site"), load("events"), load("theme").catch(() => ({})), load("layout").catch(() => ({})),
  ]);
  A.files.theme = theme;
  A.files.layout = layout;
  applyTheme(theme);
  document.body.classList.remove("dark", "stars", "no-bg");
  document.body.style.removeProperty("--event-bg");
  main.removeAttribute("style");
  delete main.dataset.bg;
  renderHeader(site, events);
  const opts = (await pages[PAGE](main, site, events)) || {};
  fixPaths(main);
  renderFooter(site, opts);
  A.applySections(main);
  A.applyLayout(main);
  if (A.onRender) A.onRender();
  document.fonts?.ready.then(() => A.fitFree());
};

(async function init() {
  const main = document.getElementById("main");
  const wantsEditor = /[?&#]edit\b/.test(location.search + location.hash) || localStorage.getItem("aspamia.gh");
  if (wantsEditor) {
    try {
      const editor = await import(new URL("editor.js", SCRIPT_URL).href);
      await editor.start(A);
    } catch (err) {
      console.error("editor failed to start", err);
    }
  }
  try {
    await A.render();
  } catch (err) {
    console.error(err);
    main.innerHTML = `<p class="load-error">לא הצלחנו לטעון את התוכן של האתר.<br>
      <small>${location.protocol === "file:" ? "יש לפתוח את האתר דרך שרת (למשל GitHub Pages) ולא בלחיצה כפולה על הקובץ." : esc(err.message)}</small></p>`;
  }
})();
