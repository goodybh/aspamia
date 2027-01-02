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
const STYLE_OK = ["color", "background-color", "text-decoration", "text-decoration-line", "text-align", "display", "--g1", "--g2", "--g3", "--g4"];
// looks of a part of a text, chosen in the editor: --w-… on words (size, font, letters, shadow), --b-… on paragraphs (lines, gap after)
const TEXT_VARS = (A.TEXT_VARS = {
  "--w-s": /^[0-4](\.\d)?$/, "--w-f": /^"[^"<>;{}\\]{1,60}"$/, "--w-l": /^-?\d(\.\d{1,3})?$/, "--w-h": /^(none|soft|strong|glow|outline)$/,
  "--b-l": /^\d(\.\d{1,2})?$/, "--b-s": /^\d(\.\d{1,2})?$/,
});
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
          const keep = [...STYLE_OK, ...Object.keys(TEXT_VARS)].filter(k => { const v = c.style.getPropertyValue(k).trim(); return v && (k !== "display" || v === "block") && (!k.startsWith("--g") || /^(#[0-9a-f]{3,8}|rgba?\([\d\s.,%]+\))$/i.test(v)) && (!TEXT_VARS[k] || TEXT_VARS[k].test(v)); })
            .map(k => `${k}:${c.style.getPropertyValue(k).trim()}`).join(";");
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
  root.querySelectorAll('[style*="--w-f:"]').forEach(x => loadFont(x.style.getPropertyValue("--w-f").trim().replace(/^"|"$/g, ""))); // fonts of single words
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
    if (isColor(s.color)) out.push(`color:${s.color}`, "--tc:1");
    // a gradient over the whole text: --g1 … --g4
    if (Array.isArray(s.grad)) s.grad.filter(isColor).slice(0, 4).forEach((c, i) => out.push(`--g${i + 1}:${c}`));
    if (["right", "center", "left", "justify"].includes(s.align)) out.push(`text-align:${s.align}`);
  } else if (kind === "img") {
    if (+s.w) out.push(`width:${clamp(+s.w, 10, 100)}%`, "margin-inline:auto");
  } else if (kind === "imgs") {
    if (+s.h) out.push(`--img-h:${clamp(+s.h, 80, 900)}px`);
    if (+s.w) out.push(`--img-w:${clamp(+s.w, 20, 100)}%`);
    if (s.lay === "masonry") out.push("--masonry:1");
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
const PAGE_BG = { has: k => ["past_page", "page_home", "page_larp", "page_events"].includes(k) || /^page_p_/.test(k) };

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
      const auto = ["slow", "fast"].includes(x.auto) && imgs.length > 1;
      const one = (s, dup) => `<img src="${esc(asset(s))}" alt="" loading="lazy" draggable="false"${x.lb === false ? "" : ` data-lb="car:${id}"`}${dup ? ' aria-hidden="true" data-dup' : ""}>`;
      return `<div class="x-car"${auto ? ` data-auto="${x.auto}"` : ""}${A.edit ? ` data-f="layout" data-k="${k}" data-t="carousel"` : ""}${U(`x-${id}`)}>
        <div class="x-car-track">${imgs.map(s => one(s)).join("") + (auto ? imgs.map(s => one(s, true)).join("") : "")
          || (A.edit ? `<span class="x-car-empty">גלריה נגללת – הוסיפו תמונות</span>` : "")}</div>
        <button type="button" class="x-car-btn x-car-next" aria-label="הבא">‹</button><button type="button" class="x-car-btn x-car-prev" aria-label="הקודם">›</button></div>`;
    }
    const ed = t => (A.edit ? ` data-f="layout" data-k="${k}" data-t="${t}"` : "");
    if (x.type === "icon")
      return `<div class="x-icon"${ed("icon")}${U(`x-${id}`)}>${svgIcon(ICONS[x.icon] ? x.icon : "star").replace("<svg ", '<svg preserveAspectRatio="none" ')}</div>`;
    if (x.type === "social") {
      const nets = arr(x.nets).filter(n => SOCIAL[n?.n] && (n.url || A.edit));
      return `<div class="x-social"${x.mono ? ' data-mono' : ""}${ed("social")}${U(`x-${id}`)}>${nets.map(n => {
        const href = n.n === "mail" && n.url && !/^mailto:/.test(n.url) ? `mailto:${n.url}` : n.url;
        return `<a href="${esc(href || "#")}" style="--net:${SOCIAL[n.n][1]}" aria-label="${SOCIAL[n.n][0]}" title="${SOCIAL[n.n][0]}">${svgIcon(n.n)}</a>`;
      }).join("") || (A.edit ? `<span class="x-empty">רשתות חברתיות – הוסיפו קישורים</span>` : "")}</div>`;
    }
    if (x.type === "video") {
      const src = videoSrc(x.url);
      return `<div class="x-video"${ed("video")}${U(`x-${id}`)}>${src ? `<iframe src="${esc(src)}" title="${esc(x.title || "וידאו")}" loading="lazy" allow="accelerometer; encrypted-media; gyroscope; picture-in-picture; fullscreen" allowfullscreen></iframe>`
        : A.edit ? `<span class="x-empty">וידאו – הדביקו קישור מיוטיוב</span>` : ""}${A.edit ? '<i class="x-cover"></i>' : ""}</div>`;
    }
    if (x.type === "embed") {
      const src = embedSrc(x.url);
      const frame = src ? `<iframe src="${esc(src)}" title="${esc(x.title || "תוכן מוטמע")}" loading="lazy"></iframe>`
        : x.code ? `<iframe srcdoc="${esc(x.code)}" title="${esc(x.title || "תוכן מוטמע")}" sandbox="allow-scripts allow-forms allow-popups allow-popups-to-escape-sandbox" loading="lazy"></iframe>`
        : A.edit ? `<span class="x-empty">הטמעה – הדביקו קישור או קוד</span>` : "";
      return `<div class="x-embed"${ed("embed")}${U(`x-${id}`)}>${frame}${A.edit ? '<i class="x-cover"></i>' : ""}</div>`;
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
  "background-color", "border-radius", "border", "box-shadow", "opacity", "padding", "box-sizing", "--uo", "--ms", "rotate", "filter",
  "aspect-ratio", "height", "min-height", "max-height", "object-fit", "mask-image", "mask-size", "mask-position", "mask-repeat", "--ic", "-webkit-mask-image", "-webkit-mask-size", "-webkit-mask-position", "-webkit-mask-repeat"];
const SHADOWS = { 1: "0 4px 14px rgba(0,0,0,.28)", 2: "0 12px 34px rgba(0,0,0,.5)" };
const SHAPES = (A.SHAPES = ["rect", "circle", "triangle", "diamond", "star", "line"]);
// Picture masks: the picture is shown inside a shape.
const MASK_SVG = {
  circle: `<ellipse cx="50" cy="50" rx="50" ry="50"/>`,
  heart: `<path d="M50 92 C20 70 2 52 2 30 C2 14 14 3 28 3 C38 3 46 9 50 18 C54 9 62 3 72 3 C86 3 98 14 98 30 C98 52 80 70 50 92Z"/>`,
  star: `<polygon points="50,2 62,36 98,37 69,58 80,94 50,73 20,94 31,58 2,37 38,36"/>`,
  hexagon: `<polygon points="25,3 75,3 99,50 75,97 25,97 1,50"/>`,
  arch: `<path d="M0 100 V45 A50 45 0 0 1 100 45 V100 Z"/>`,
  blob: `<path d="M50 3 C72 3 96 16 97 42 C98 66 84 95 54 97 C26 99 4 82 3 56 C2 30 26 3 50 3Z"/>`,
  diamond: `<polygon points="50,0 100,50 50,100 0,50"/>`,
};
A.MASKS = Object.keys(MASK_SVG);
const maskUrl = m => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100" preserveAspectRatio="none">${MASK_SVG[m]}</svg>`)}")`;
const FILTERS = (A.FILTERS = { // presets: grayscale, sepia, brightness, contrast, saturation
  bw: { g: 1 }, sepia: { s: 0.85 }, warm: { s: 0.3, sat: 1.25 }, cool: { sat: 0.8, b: 1.05, hue: 15 }, faded: { c: 0.8, b: 1.1, sat: 0.7 }, vivid: { c: 1.15, sat: 1.45 },
});
function filterStr(f) {
  if (!f || typeof f !== "object") return "";
  const p = { ...(FILTERS[f.preset] || {}), ...f };
  const out = [];
  if (+p.g) out.push(`grayscale(${clamp(+p.g, 0, 1)})`);
  if (+p.s) out.push(`sepia(${clamp(+p.s, 0, 1)})`);
  if (p.b != null && +p.b !== 1) out.push(`brightness(${clamp(+p.b, 0.3, 2)})`);
  if (p.c != null && +p.c !== 1) out.push(`contrast(${clamp(+p.c, 0.3, 2)})`);
  if (p.sat != null && +p.sat !== 1) out.push(`saturate(${clamp(+p.sat, 0, 3)})`);
  if (+p.hue) out.push(`hue-rotate(${clamp(+p.hue, -180, 180)}deg)`);
  return out.join(" ");
}
const HOVERS = (A.HOVERS = ["zoom", "lift", "bright", "color", "shadow"]);

// Icons (24×24), used by icon elements, social links and buttons.
const ICONS = (A.ICONS = {
  heart: "M12 21s-7.5-4.6-9.6-9.2C.9 8.4 3 4.5 6.6 4.5c2.1 0 3.6 1.1 4.4 2.6.8-1.5 2.3-2.6 4.4-2.6 3.6 0 5.7 3.9 4.2 7.3C19.5 16.4 12 21 12 21z",
  star: "M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3 6.1 20.6l1.3-6.6L2.5 9.4l6.6-.8z",
  sparkle: "M12 2l2 6.5L20.5 10 14 12l-2 7-2-7-6.5-2L10 8.5z",
  moon: "M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5z",
  mask: "M2 7c3-1 6-1 10 1 4-2 7-2 10-1 0 6-3 10-6 10-2 0-3-2-4-2s-2 2-4 2c-3 0-6-4-6-10zm5 3.2c-1.3 0-2.2.6-2.6 1.4 1.1.6 2.6.6 3.8 0-.2-.8-.6-1.4-1.2-1.4zm10 0c-.6 0-1 .6-1.2 1.4 1.2.6 2.7.6 3.8 0-.4-.8-1.3-1.4-2.6-1.4z",
  calendar: "M7 2h2v2h6V2h2v2h3a1 1 0 0 1 1 1v15a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h3zM5 9v10h14V9zm2 2h3v3H7z",
  clock: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16zm-1 3v6l5 3 1-1.7-4-2.4V7z",
  location: "M12 2a7 7 0 0 0-7 7c0 5.2 7 13 7 13s7-7.8 7-13a7 7 0 0 0-7-7zm0 9.5A2.5 2.5 0 1 1 12 6.5a2.5 2.5 0 0 1 0 5z",
  ticket: "M3 6h18v4a2 2 0 0 0 0 4v4H3v-4a2 2 0 0 0 0-4zm11 2v2h2V8zm0 4v2h2v-2zm0 4v1h2v-1z",
  users: "M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zm8 0a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM1 20c0-3.9 3.6-6 8-6s8 2.1 8 6v1H1zm16.5-5.8c2.9.4 5.5 2 5.5 4.8V21h-4v-1c0-2.3-.6-4.2-1.5-5.8z",
  music: "M9 3l12-2v14.5a3.5 3.5 0 1 1-2-3.2V5.3l-8 1.4v10.8A3.5 3.5 0 1 1 9 14.3z",
  camera: "M9 3h6l1.5 2H20a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3.5zm3 5a4.5 4.5 0 1 0 0 9 4.5 4.5 0 0 0 0-9zm0 2a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z",
  check: "M9 16.2 4.8 12l-1.4 1.4L9 19 21 7l-1.4-1.4z",
  info: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm1 15h-2v-6h2zm0-8h-2V7h2z",
  arrow: "M20 11H7.8l5.6-5.6L12 4l-8 8 8 8 1.4-1.4L7.8 13H20z",
  link: "M10.6 13.4a1 1 0 0 0 1.4 0l4-4a3 3 0 0 0-4.2-4.2l-1.5 1.5 1.4 1.4 1.5-1.5a1 1 0 0 1 1.4 1.4l-4 4a1 1 0 0 0 0 1.4zm2.8-2.8a1 1 0 0 0-1.4 0l-4 4a3 3 0 0 0 4.2 4.2l1.5-1.5-1.4-1.4-1.5 1.5a1 1 0 0 1-1.4-1.4l4-4a1 1 0 0 0 0-1.4z",
  globe: "M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20zm6.9 9h-3a15 15 0 0 0-1.3-5.6A8 8 0 0 1 18.9 11zM12 4c.9 1.2 1.8 3.6 2 7h-4c.2-3.4 1.1-5.8 2-7zM4.1 13h3a15 15 0 0 0 1.3 5.6A8 8 0 0 1 4.1 13zm3-2h-3a8 8 0 0 1 4.3-5.6A15 15 0 0 0 7.1 11zM12 20c-.9-1.2-1.8-3.6-2-7h4c-.2 3.4-1.1 5.8-2 7zm3.6-1.4a15 15 0 0 0 1.3-5.6h3a8 8 0 0 1-4.3 5.6z",
  mail: "M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zm1 2.4V17h16V7.4l-8 5.3zM5.6 7 12 11.3 18.4 7z",
  phone: "M6.6 2.5l3 .5 1.4 4.2-2 1.6a12 12 0 0 0 6.2 6.2l1.6-2 4.2 1.4.5 3c.1.9-.6 1.6-1.5 1.6C10.6 19 5 13.4 5 4c0-.9.7-1.6 1.6-1.5z",
  facebook: "M14 8V6.2c0-.8.2-1.2 1.3-1.2H17V2h-2.6C11.5 2 10.5 3.6 10.5 6v2H8v3h2.5v11H14V11h2.7l.4-3z",
  instagram: "M7 2h10a5 5 0 0 1 5 5v10a5 5 0 0 1-5 5H7a5 5 0 0 1-5-5V7a5 5 0 0 1 5-5zm0 2a3 3 0 0 0-3 3v10a3 3 0 0 0 3 3h10a3 3 0 0 0 3-3V7a3 3 0 0 0-3-3zm5 3.5a4.5 4.5 0 1 1 0 9 4.5 4.5 0 0 1 0-9zm0 2a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM17.3 5.5a1.2 1.2 0 1 1 0 2.4 1.2 1.2 0 0 1 0-2.4z",
  whatsapp: "M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 2a8 8 0 1 1-4.1 14.9l-.3-.2-2.8.7.8-2.7-.2-.3A8 8 0 0 1 12 4zm-3.1 3.7c-.2 0-.6.1-.9.4-.3.3-1.1 1.1-1.1 2.7s1.2 3.1 1.3 3.3c.2.2 2.3 3.6 5.6 4.9 2.8 1.1 3.3.9 3.9.8.6-.1 1.9-.8 2.2-1.5.3-.8.3-1.4.2-1.5-.1-.1-.3-.2-.6-.4l-2-1c-.3-.1-.5-.1-.7.2l-.9 1.1c-.2.2-.3.2-.6.1-.3-.1-1.2-.5-2.3-1.4-.9-.8-1.4-1.7-1.6-2-.2-.3 0-.4.1-.6l.5-.5.3-.5c.1-.2 0-.4 0-.5l-.9-2.2c-.2-.6-.5-.5-.7-.5z",
  youtube: "M21.6 7.2a2.6 2.6 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.6 2.6 0 0 0 2.4 7.2C2 8.8 2 12 2 12s0 3.2.4 4.8a2.6 2.6 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.6 2.6 0 0 0 1.8-1.8c.4-1.6.4-4.8.4-4.8s0-3.2-.4-4.8zM10 15V9l5.2 3z",
  tiktok: "M16.5 2h-3.3v13.2a2.9 2.9 0 1 1-2.9-2.9c.3 0 .6 0 .9.1V9a6.3 6.3 0 1 0 5.3 6.2V8.6a7.7 7.7 0 0 0 4.5 1.4V6.7a4.5 4.5 0 0 1-4.5-4.7z",
  telegram: "M21.5 3.5 2.8 10.7c-1.3.5-1.3 1.2-.2 1.5l4.8 1.5 1.8 5.6c.2.6.1.9.8.9.5 0 .7-.2 1-.5l2.3-2.3 4.9 3.6c.9.5 1.5.2 1.8-.8l3.2-15.2c.3-1.3-.5-1.9-1.5-1.5zM9 13.5l9.2-5.8c.4-.3.8-.1.5.2l-7.9 7.1-.3 3.3z",
  x: "M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L2 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.5z",
});
const svgIcon = n => (ICONS[n] ? `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="${ICONS[n]}"/></svg>` : "");
const SOCIAL = (A.SOCIAL = { facebook: ["פייסבוק", "#1877f2"], instagram: ["אינסטגרם", "#d62976"], whatsapp: ["וואטסאפ", "#25d366"], youtube: ["יוטיוב", "#ff0000"],
  tiktok: ["טיקטוק", "#111111"], telegram: ["טלגרם", "#229ed9"], x: ["X", "#111111"], mail: ["מייל", "#8d0f5b"], globe: ["אתר", "#334155"] });
// buttons with an icon: one CSS rule per icon
(function iconCss() {
  const st = document.createElement("style");
  st.textContent = Object.keys(ICONS).map(n => `.button.ic-${n}::before{content:"";display:inline-block;width:1.05em;height:1.05em;margin-inline-end:.45em;vertical-align:-.15em;background:currentColor;`
    + `-webkit-mask:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='${ICONS[n]}'/></svg>`)}") center/contain no-repeat;`
    + `mask:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24'><path d='${ICONS[n]}'/></svg>`)}") center/contain no-repeat}`).join("\n");
  document.head.append(st);
})();
// a YouTube / Vimeo address → the address of its player
function videoSrc(u) {
  u = String(u || "").trim();
  let m = u.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/))([\w-]{6,})/);
  if (m) return `https://www.youtube-nocookie.com/embed/${m[1]}?rel=0`;
  m = u.match(/vimeo\.com\/(?:video\/)?(\d+)/);
  if (m) return `https://player.vimeo.com/video/${m[1]}`;
  return "";
}
A.videoSrc = videoSrc;
// an outside page shown in the site (Google Forms / Maps / Calendar…)
function embedSrc(u) {
  u = String(u || "").trim();
  if (!/^https:\/\//i.test(u)) return "";
  if (/docs\.google\.com\/forms\//.test(u) && !/embedded=true/.test(u)) u = u.replace(/\/(viewform|edit)(\?|$).*/, "/viewform?embedded=true");
  return u;
}
A.embedSrc = embedSrc;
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
    const card = cardOf(fz);
    if (card) { if (on && +c.cw) card.style.setProperty("--cw", `${Math.round(+c.cw)}px`); else card.style.removeProperty("--cw"); }
    // an order chosen for phones: the area's elements become one column in that order
    fz.classList.toggle("mflat", Object.values(c.items || {}).some(it => it.m?.o != null));
    fz.querySelectorAll("[data-u]").forEach(u => {
      if (u.closest(".fz") !== fz) return;
      A.applyUnit(u, c.items?.[u.dataset.u] || {}, on);
    });
  });
  A.fitFree(root);
};
// Areas that are a card (the grey boxes of past events): what is inside stays inside.
const cardOf = (A.cardOf = fz => (fz?.parentElement?.classList.contains("past-item") ? fz.parentElement : null));
// x, y, w, h of an element, kept inside its card
const fitInCard = (A.fitInCard = (fz, it, sized) => {
  const c = lay()[fz.dataset.free] || {}, W = +c.W, H = Math.max(+c.H || 300, +fz.style.getPropertyValue("--Ht") || 0);
  let x = +it.x || 0, y = +it.y || 0, w = +it.w, h = it.h != null ? +it.h : null;
  w = Math.min(w, W);
  x = clamp(x, 0, Math.max(0, W - w));
  if (sized && h != null) { h = Math.min(h, H); y = clamp(y, 0, Math.max(0, H - h)); } else y = Math.max(0, y);
  return { x, y, w, h };
});
// position and size of an element in a designed area
function placeUnit(u, it) {
  const fz = u.closest(".fz");
  const g = cardOf(fz) ? fitInCard(fz, it, it.h != null && !/^(H\d|P)$/.test(u.tagName) && !u.matches(".prose, .x-text")) : { x: +it.x || 0, y: +it.y || 0, w: +it.w, h: it.h };
  u.style.setProperty("--ux", Math.round(g.x));
  u.style.setProperty("--uy", Math.round(g.y));
  u.style.setProperty("--uw", Math.round(g.w));
  if (g.h != null) u.style.setProperty("--uh", Math.round(+g.h));
}
const goodLink = h => typeof h === "string" && /^(https?:|mailto:|tel:|#|[\w-]+\.html([?#].*)?$)/i.test(h.trim());
A.applyUnit = function applyUnit(u, it, on) {
  for (const p of UNIT_PROPS) u.style.removeProperty(p);
  // a link on the whole element (a poster that leads to the sign-up page)
  if (goodLink(it.href) && !A.edit && /^(H\d|P)$/.test(u.tagName) && !u.querySelector("a:not(.u-link)")) {
    if (!u.querySelector(".u-link")) {
      const a = document.createElement("a");
      a.className = "u-link";
      a.href = it.href.trim();
      if (/^https?:/i.test(a.getAttribute("href"))) { a.target = "_blank"; a.rel = "noopener"; }
      a.append(...u.childNodes);
      u.append(a);
    }
  } else if (goodLink(it.href)) {
    u.dataset.href = it.href.trim();
    if (!A.edit) { u.setAttribute("role", "link"); u.tabIndex = 0; }
  } else if (u.dataset.href) { delete u.dataset.href; u.removeAttribute("role"); u.removeAttribute("tabindex"); }
  if (on && it.w != null) placeUnit(u, it);
  if (on && it.z != null && it.z !== "" && !isNaN(+it.z)) u.style.setProperty("--uz", +it.z);
  if (u.tagName === "IMG") {
    const fx = clamp(it.fx ?? 50, 0, 100), fy = clamp(it.fy ?? 50, 0, 100), z = clamp(+it.zoom || 1, 1, 12);
    if (it.fx != null || it.fy != null) { u.style.setProperty("--fx", `${fx}%`); u.style.setProperty("--fy", `${fy}%`); }
    if (it.crop && isPhone() && +it.w && +it.h) {
      for (const [k, v] of [["aspect-ratio", `${+it.w} / ${+it.h}`], ["height", "auto"], ["min-height", "0"], ["max-height", "none"], ["object-fit", "cover"]]) u.style.setProperty(k, v);
    }
    if (z > 1.001) { // zoom in around the focal point, clipped back to the frame
      const k = 1 - 1 / z, r = n => Math.round(n * 100) / 100;
      u.style.transform = `scale(${z})`;
      u.style.transformOrigin = `${fx}% ${fy}%`;
      u.style.clipPath = `inset(${r(fy * k)}% ${r((100 - fx) * k)}% ${r((100 - fy) * k)}% ${r(fx * k)}%${+it.box?.r ? ` round ${r(+it.box.r / z)}px` : ""})`;
    }
  }
  // hover effect (visitors), enlarge on click, description for screen readers
  if (HOVERS.includes(it.hov)) u.dataset.hov = it.hov; else delete u.dataset.hov;
  if (u.tagName === "IMG") {
    if (u.dataset.alt0 == null) u.dataset.alt0 = u.getAttribute("alt") || "";
    u.alt = it.alt != null && it.alt !== "" ? it.alt : u.dataset.alt0;
    if (it.lb === true) u.dataset.lb ||= "1";
    else if (it.lb === false) delete u.dataset.lb;
    const fs = filterStr(it.flt);
    if (fs) u.style.filter = fs;
    if (MASK_SVG[it.mask]) { // a picture inside a shape (follows the crop)
      const z = clamp(+it.zoom || 1, 1, 12), fx = clamp(it.fx ?? 50, 0, 100), fy = clamp(it.fy ?? 50, 0, 100);
      for (const pre of ["", "-webkit-"]) {
        u.style.setProperty(`${pre}mask-image`, maskUrl(it.mask));
        u.style.setProperty(`${pre}mask-size`, `${100 / z}% ${100 / z}%`);
        u.style.setProperty(`${pre}mask-position`, `${fx}% ${fy}%`);
        u.style.setProperty(`${pre}mask-repeat`, "no-repeat");
      }
    }
  }
  // turned (free layout on a computer only)
  if (on && +it.rot && !isPhone()) u.style.rotate = `${clamp(+it.rot, -360, 360)}deg`;
  const b = it.box || {};
  if (u.classList.contains("x-shape")) return applyShape(u, it, b);
  if (u.matches(".x-icon, .x-social")) { // colour of an icon (social icons: one colour instead of each network's)
    if (isColor(b.fill)) u.style.setProperty("--ic", b.fill); else u.style.removeProperty("--ic");
    u.toggleAttribute("data-mono", isColor(b.fill));
  }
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
  if (u.dataset.shape === "line" && ["dash", "dot"].includes(b.dash)) {
    const hgt = Math.max(2, u.offsetHeight || +it.h || 4), on = b.dash === "dot" ? hgt : hgt * 4, gap = b.dash === "dot" ? hgt * 1.4 : hgt * 2.5;
    i.style.background = `repeating-linear-gradient(to left, ${c} 0 ${on}px, transparent ${on}px ${on + gap}px)`;
    if (b.dash === "dot") { i.style.webkitMask = i.style.mask = ""; i.style.borderRadius = "0"; }
  }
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
    const units = [...fz.firstElementChild.querySelectorAll("[data-u]")].filter(u => !u.hidden && u.closest(".fz") === fz);
    const bottomOf = list => list.reduce((m, u) => Math.max(m, u.offsetTop + u.offsetHeight), 0);
    if (cardOf(fz)) { // the text decides how tall a card gets; pictures may then use all of that height
      const texts = units.filter(u => /^(H\d|P)$/.test(u.tagName) || u.matches(".prose, .x-text"));
      fz.style.setProperty("--Ht", Math.ceil(bottomOf(texts)));
      const items = lay()[fz.dataset.free]?.items || {};
      for (const u of units) if (!texts.includes(u) && items[u.dataset.u]?.w != null) placeUnit(u, items[u.dataset.u]);
    }
    bottom = bottomOf(units);
    fz.style.setProperty("--Hc", Math.max(H, Math.ceil(bottom)));
    fz.style.setProperty("--fs", Math.min(1, fz.clientWidth / W) || 1);
  });
  fitStrips(root);
};
// A picture strip wider than the page: it scrolls inside the part that can be seen,
// so the pictures past the edge of the page can be reached.
function fitStrips(root = document) {
  const main = document.getElementById("main");
  if (!main) return;
  const m = main.getBoundingClientRect(), vw = document.documentElement.clientWidth;
  const lo = Math.max(m.left, 0), hi = Math.min(m.right, vw);
  root.querySelectorAll(".x-car").forEach(car => {
    car.style.removeProperty("--cl"); car.style.removeProperty("--cr");
    const r = car.getBoundingClientRect(), s = r.width / (car.offsetWidth || 1) || 1;
    const cl = Math.max(0, (lo - r.left) / s), cr = Math.max(0, (r.right - hi) / s);
    if (cl > 1) car.style.setProperty("--cl", `${Math.round(cl)}px`);
    if (cr > 1) car.style.setProperty("--cr", `${Math.round(cr)}px`);
  });
}
A.fitStrips = fitStrips;
let fitTimer = 0;
let wasPhone = isPhone();
addEventListener("resize", () => {
  clearTimeout(fitTimer);
  fitTimer = setTimeout(() => {
    if (isPhone() !== wasPhone) { wasPhone = isPhone(); A.applyLayout(); } else A.fitFree();
  }, 80);
});
document.addEventListener("load", e => { if (e.target.tagName === "IMG") A.fitFree(); }, true);
if (innerWidth < FREE_MIN) addEventListener("load", () => fitStrips());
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
  // only the visible part counts (a strip can be wider than the page)
  const r = car.getBoundingClientRect(), m = document.getElementById("main")?.getBoundingClientRect() || { left: 0, right: innerWidth };
  const left = Math.max(r.left, m.left, 0), right = Math.min(r.right, m.right, document.documentElement.clientWidth);
  const p = right > left ? (e.clientX - left) / (right - left) : 0.5;
  const v = p < 0.3 ? -(0.3 - p) / 0.3 : p > 0.7 ? (p - 0.7) / 0.3 : 0; // -1 … 1
  const run = !carHover;
  carHover = { tr: car.querySelector(".x-car-track"), v };
  if (run) (function step() {
    if (!carHover) return;
    if (carHover.v) { carHover.tr.scrollLeft += carHover.v * 9; wrapStrip(carHover.tr); }
    requestAnimationFrame(step);
  })();
}, { passive: true });
document.addEventListener("pointerleave", () => { carHover = null; });
// A running strip has its pictures twice: past the first set it jumps back, so it never ends.
function wrapStrip(tr) {
  if (!tr.parentElement.dataset.auto) return;
  const half = tr.scrollWidth / 2, sl = tr.scrollLeft;
  if (Math.abs(sl) >= half) tr.scrollLeft = sl + (sl < 0 ? half : -half);
}
(function runStrips() {
  if (!A.edit) for (const car of document.querySelectorAll(".x-car[data-auto]")) {
    const tr = car.querySelector(".x-car-track");
    if (carHover?.tr === tr || car.matches(":hover")) continue;
    tr.scrollLeft -= car.dataset.auto === "fast" ? 1.6 : 0.6; // towards the start of a Hebrew line's end
    wrapStrip(tr);
  }
  requestAnimationFrame(runStrips);
})();

// Pictures that open full screen (galleries, strips, pictures marked so in the editor)
function openLightbox(img) {
  const group = img.dataset.lb === "1" ? [img]
    : [...document.querySelectorAll(`img[data-lb="${CSS.escape(img.dataset.lb)}"]:not([data-dup])`)].filter(i => !i.hidden && !i.closest("[hidden]"));
  let i = Math.max(0, group.indexOf(img.dataset.dup != null ? group.find(g => g.src === img.src) : img));
  const box = document.createElement("div");
  box.className = "lightbox";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.innerHTML = `<img alt=""><button type="button" class="lb-x" aria-label="סגירה">✕</button>
    ${group.length > 1 ? `<button type="button" class="lb-prev" aria-label="הקודמת">›</button><button type="button" class="lb-next" aria-label="הבאה">‹</button><span class="lb-n"></span>` : ""}`;
  const show = () => {
    const g = group[i], im = box.querySelector("img");
    im.src = g.currentSrc || g.src;
    im.alt = g.alt || "";
    const n = box.querySelector(".lb-n");
    if (n) n.textContent = `${i + 1} / ${group.length}`;
  };
  const go = d => { i = (i + d + group.length) % group.length; show(); };
  const close = () => { box.remove(); removeEventListener("keydown", key, true); last?.focus?.(); };
  const key = e => {
    if (e.key === "Escape") close();
    if (e.key === "ArrowLeft") go(1);
    if (e.key === "ArrowRight") go(-1);
  };
  const last = document.activeElement;
  box.addEventListener("click", e => {
    if (e.target.closest(".lb-next")) go(1);
    else if (e.target.closest(".lb-prev")) go(-1);
    else if (e.target.closest(".lb-x") || e.target === box) close();
  });
  let sx = null;
  box.addEventListener("pointerdown", e => { sx = e.clientX; });
  box.addEventListener("pointerup", e => { if (sx != null && Math.abs(e.clientX - sx) > 50 && group.length > 1) go(e.clientX < sx ? 1 : -1); sx = null; });
  addEventListener("keydown", key, true);
  document.body.append(box);
  show();
  box.querySelector(".lb-x").focus();
}
document.addEventListener("click", e => {
  if (A.edit) return;
  const img = e.target.closest("img[data-lb]");
  if (!img || img.closest("[data-href], a")) return;
  e.preventDefault();
  openLightbox(img);
});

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

// The original menu (used until the menu is edited in the editor)
const DEFAULT_MENU = (A.DEFAULT_MENU = [
  { label: "עמוד ראשי", href: "index.html" },
  { label: "אירועי עבר", href: "past-events.html" },
  { label: "האירועים שלנו", href: "events.html", kind: "events" },
  { label: "מה זה משחק תפקידים חי", href: "what-is-larp.html" },
]);

const FB_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M24 12a12 12 0 1 0-13.9 11.9v-8.4H7.1V12h3V9.4c0-3 1.8-4.7 4.5-4.7 1.3 0 2.7.2 2.7.2v3h-1.5c-1.5 0-2 .9-2 1.9V12h3.4l-.5 3.5h-2.9v8.4A12 12 0 0 0 24 12z"/></svg>`;

// The menu as it is shown. Events are listed one by one, so each can be placed anywhere in the menu;
// an event that has no place yet goes under the "events" entry by itself. all: also what visitors don't see (for the editor).
const eventHref = (A.eventHref = e => `event.html?e=${encodeURIComponent(e.slug)}`);
A.menuItems = function menuItems(site, events, all = false) {
  const evs = arr(events?.events), byHref = new Map(evs.map(e => [eventHref(e), e]));
  const src = (Array.isArray(site.menu) && site.menu.length ? site.menu : DEFAULT_MENU).filter(Boolean);
  const used = new Set(src.flatMap(m => [m.href, ...arr(m.sub).map(x => x?.href)]));
  const one = m => {
    const ev = byHref.get(m?.href), isEvent = /^event\.html\?e=/.test(m?.href || "");
    if (!m || (isEvent && !ev) || (ev && ev.show === false && !all)) return null; // a deleted or hidden event
    return { label: m.label || (ev ? plain(ev.title) : ""), href: m.href || "#", hide: !!m.hide, kind: m.kind, event: !!ev, off: ev?.show === false };
  };
  const items = src.map(m => { const it = one(m); return it && { ...it, sub: arr(m.sub).map(one).filter(Boolean) }; }).filter(Boolean);
  const home = items.find(m => m.kind === "events");
  if (home) for (const ev of evs) {
    if (!used.has(eventHref(ev)) && (all || ev.show !== false)) home.sub.push({ label: plain(ev.title), href: eventHref(ev), hide: false, event: true, off: ev.show === false });
  }
  return items;
};

function renderHeader(site, events) {
  const q = new URLSearchParams(location.search);
  const here = PAGE === "event" ? `event.html?e=${encodeURIComponent(q.get("e") || "")}`
    : PAGE === "page" ? `page.html?p=${q.get("p") || ""}` : location.pathname.split("/").pop() || "index.html";
  const items = A.menuItems(site, events).filter(m => !m.hide).map(m => {
    const sub = m.sub.filter(x => !x.hide);
    return { href: esc(m.href), label: esc(plain(m.label)), active: m.href === here || sub.some(x => x.href === here),
      sub: sub.map(x => `<li><a href="${esc(x.href)}"${x.href === here ? ' aria-current="page"' : ""}>${esc(plain(x.label))}</a></li>`).join("") };
  });
  const isActive = it => it.active;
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
  const btn = header.querySelector(".menu-toggle");
  btn.addEventListener("click", () => {
    const open = document.body.classList.toggle("nav-open");
    btn.setAttribute("aria-expanded", open);
  });
}

function renderFooter(site, { kofi = false } = {}) {
  const footer = document.getElementById("site-footer");
  applySectionBg(footer, "footer");
  const link = f => (A.edit ? ` data-sitelink="${f}"` : "");
  footer.innerHTML = `${FZ("site-footer")}
    ${kofi && site.kofi_url ? `<a class="kofi" href="${esc(site.kofi_url)}"${B("site", "kofi_text", "text", "טקסט הקישור")}${link("kofi_url")}${U("kofi")}>${txt(site.kofi_text || "Ko-fi")}</a>` : ""}
    ${site.facebook_url || A.edit ? `<a class="fb${site.facebook_url ? "" : " ed-off"}" href="${esc(site.facebook_url || "#")}" aria-label="פייסבוק"${link("facebook_url")}${U("fb")}>${FB_ICON}</a>` : ""}
    <a class="mail" href="mailto:${esc(plain(site.email))}"${B("site", "email", "text", "כתובת מייל")}${U("mail")}>${txt(site.email)}</a>
    ${site.newsletter_url || A.edit ? `<a class="btn${site.newsletter_url ? "" : " ed-off"}" href="${esc(site.newsletter_url || "#")}"${B("site", "newsletter_text", "text", "טקסט הכפתור")}${link("newsletter_url")}${U("news")}>${txt(site.newsletter_text || "הרשמה לרשימת התפוצה")}</a>` : ""}
    ${has(site.footer_note) || A.edit ? `<p class="note"${B("site", "footer_note", "text", "שורה נוספת (למשל כתובת או טלפון)")}${U("note")}>${txt(site.footer_note)}</p>` : ""}
    <p class="copy"${U("copy")}>© ${new Date().getFullYear()} ${esc(plain(site.name))}${A.edit ? "" : ` · <a class="edit-link" href="${esc(location.search ? location.search + "&edit" : "?edit")}">עריכה</a>`}</p>${FZE("site-footer")}`;
  fixPaths(footer);
}

const setTitle = (site, title) => { title = plain(title); document.title = title ? `${title} | ${site.short_name || site.name}` : site.name; };
const imgTag = (src, alt = "", cls = "", bind = "") =>
  `<img src="${esc(asset(src))}" alt="${esc(plain(alt))}" loading="lazy"${cls ? ` class="${cls}"` : ""}${bind}>`;
// A list of images; keeps each image's index so the editor can address it.
const imgList = (f, k, srcs, alt = "") =>
  arr(srcs).map((s, i) => (s ? imgTag(s, alt, "", (A.edit ? ` data-f="${f}" data-k="${k}.${i}" data-t="img"` : "") + ` data-lb="${f}:${k}"` + U(`img${i}`)) : "")).join("");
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

  async page(main, site) {
    const all = await load("pages");
    const id = new URLSearchParams(location.search).get("p");
    const i = arr(all.pages).findIndex(x => x.id === id);
    const pg = all.pages?.[i];
    A.pageIndex = i;
    if (!pg) {
      setTitle(site, "העמוד לא נמצא");
      main.innerHTML = `<header class="page-band"><h1>העמוד לא נמצא</h1><p><a href="index.html">לעמוד הראשי</a></p></header>`;
      return;
    }
    setTitle(site, pg.title);
    applySectionBg(main, `page_p_${pg.id}`);
    main.innerHTML = `
      <header class="page-band"${section(`pg_${pg.id}_band`)}>${FZ(`pg-${pg.id}-head`)}
        <h1${B("pages", `pages.${i}.title`, "text", "כותרת")}${U("title")}>${txt(pg.title)}</h1>${FZE(`pg-${pg.id}-head`)}</header>
      <section class="x-sec"${section(`pg_${pg.id}_body`)}>${FZ(`pg-${pg.id}`)}${FZE(`pg-${pg.id}`)}</section>`;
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
const pageKey = (A.pageKey = () => (PAGE === "event" ? `page:ev-${new URLSearchParams(location.search).get("e") || ""}`
  : PAGE === "page" ? `page:pg-${new URLSearchParams(location.search).get("p") || ""}` : `page:${PAGE}`));
function secIdOf(el) {
  const fzs = el.querySelectorAll(".fz");
  if (fzs.length === 1) return fzs[0].dataset.free;
  return `${el.tagName.toLowerCase()}.${el.classList[0] || "part"}`;
}
A.applySections = function applySections(main) {
  const P = lay()[pageKey()] || {};
  // areas added in the editor
  for (const ad of arr(P.added)) {
    if (!ad?.id || main.querySelector(`:scope > [data-added="${CSS.escape(ad.id)}"]`)) continue;
    const tpl = document.createElement("template");
    tpl.innerHTML = `<section class="x-sec" data-added="${esc(ad.id)}"${section(`sec_${ad.id}`)}>${FZ(`sec-${ad.id}`)}${FZE(`sec-${ad.id}`)}</section>`;
    const el = tpl.content.firstElementChild;
    const after = ad.after && [...main.children].find(k => secIdOf(k) === ad.after);
    if (after) after.after(el); else main.append(el);
    fixPaths(el);
  }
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
  A.applyLayout(document.getElementById("site-footer"));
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
