/* אספמיה – כל התוכן נטען מקובצי JSON בתיקייה content/ ומוצג כאן.
   כדי לשנות טקסטים, תמונות ועיצוב: מצב העריכה באתר (?edit), Pages CMS, או עריכת הקבצים ב-content/.
   מצב העריכה עצמו נמצא ב-js/editor.js ונטען רק אצל מי שנכנס לעריכה.

   עיצוב לכל אלמנט נשמר ליד הערך עצמו, במפתח עם הסיומת __style
   (למשל "quote__style": {"s": 1.2, "font": "Rubik", "color": "#ffffff", "align": "center"}).
   פונטים כלליים ורקעים של אזורים נשמרים ב-content/theme.json. */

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
const loadedFonts = new Set(["Assistant"]);
const loadFont = (A.loadFont = name => {
  if (!(name in FONTS) || loadedFonts.has(name)) return;
  loadedFonts.add(name);
  const l = document.createElement("link");
  l.rel = "stylesheet";
  l.href = `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, "+")}${FONTS[name] ? ":" + FONTS[name] : ""}&display=swap`;
  document.head.append(l);
});

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const clamp = (n, lo, hi) => Math.min(Math.max(n, lo), hi);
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
const styleStr = (A.styleStr = (s, kind) => {
  if (!s || typeof s !== "object") return "";
  const out = [];
  if (kind === "text") {
    if (+s.s && +s.s !== 1) out.push(`--s:${clamp(+s.s, 0.5, 4)}`);
    if (s.font in FONTS) { loadFont(s.font); out.push(`font-family:"${s.font}",var(--font-body)`); }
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
const bgStr = (A.bgStr = (b, image) => {
  if (!b || typeof b !== "object") return "";
  const out = [];
  const dim = clamp(+b.dim || 0, 0, 0.9);
  const ov = dim ? `linear-gradient(rgba(0,0,0,${dim}),rgba(0,0,0,${dim})),` : "";
  const img = b.image || image;
  if (b.type === "image" && img) out.push(`background:${ov}url("${absUrl(img)}") center/cover`);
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

function applyTheme(t = {}) {
  const r = document.documentElement.style;
  const fam = n => (n in FONTS ? `"${n}", "Assistant", sans-serif` : null);
  for (const [v, n] of [["--font-heading", t.font_heading], ["--font-body", t.font_body]]) {
    if (fam(n)) { loadFont(n); r.setProperty(v, fam(n)); } else r.removeProperty(v);
  }
  if (+t.text_scale && +t.text_scale !== 1) r.setProperty("--scale", clamp(+t.text_scale, 0.7, 1.5));
  else r.removeProperty("--scale");
}
function applySectionBg(el, key) {
  const s = bgStr(getPath(A.files.theme, `sections.${key}`));
  if (s) el.setAttribute("style", s); else el.removeAttribute("style");
  if (A.edit) el.dataset.bg = key; else delete el.dataset.bg;
}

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
    `<li><a href="event.html?e=${encodeURIComponent(e.slug)}">${esc(e.title)}</a></li>`).join("");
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

const setTitle = (site, title) => { document.title = title ? `${title} | ${site.short_name || site.name}` : site.name; };
const imgTag = (src, alt = "", cls = "", bind = "") =>
  `<img src="${esc(asset(src))}" alt="${esc(alt)}" loading="lazy"${cls ? ` class="${cls}"` : ""}${bind}>`;
// A list of images; keeps each image's index so the editor can address it.
const imgList = (f, k, srcs, alt = "") =>
  arr(srcs).map((s, i) => (s ? imgTag(s, alt, "", A.edit ? ` data-f="${f}" data-k="${k}.${i}" data-t="img"` : "") : "")).join("");
const addImgBtn = (f, k, label) =>
  `<button type="button" class="ed-add-single" data-act="add-single" data-f="${f}" data-k="${k}">${label}</button>`;

/* ---------- pages ---------- */

const pages = {
  async home(main, site) {
    const h = await load("home");
    setTitle(site, "");
    main.innerHTML = `
      <section class="hero"${section("hero")}>${imgTag(site.logo, site.name, "", B("site", "logo", "img"))}</section>
      <section class="band"${section("home_band")}>
        <p class="quote"${B("home", "quote", "text", "ציטוט")}>${esc(h.quote)}</p>
        <p class="source"${B("home", "quote_source", "text", "מקור הציטוט")}>${esc(h.quote_source)}</p>
        <p class="tagline"${B("home", "tagline", "text", "שורת משנה")}>${esc(h.tagline)}</p>
      </section>
      <section class="prose narrow center"${B("home", "intro", "html")}>${h.intro || ""}</section>
      <section class="gallery"${B("home", "gallery", "imgs")}${maxAttr(6)}>${imgList("home", "gallery", h.gallery)}</section>`;
  },

  async larp(main, site) {
    const p = await load("what-is-larp");
    setTitle(site, "מה זה משחק תפקידים חי");
    main.innerHTML = `
      <header class="page-band"${section("larp_band")}><h1${B("what-is-larp", "title", "text", "כותרת")}>${esc(p.title)}</h1></header>
      <article class="prose narrow">
        ${p.image ? imgTag(p.image, p.title, "lead", B("what-is-larp", "image", "img") + (A.edit ? " data-optional" : ""))
          : A.edit ? addImgBtn("what-is-larp", "image", "+ הוספת תמונה בראש העמוד") : ""}
        <div${B("what-is-larp", "body", "html")}>${p.body || ""}</div>
      </article>`;
    return { kofi: p.show_kofi !== false };
  },

  async events(main, site, events) {
    setTitle(site, events.title);
    const shown = events.events.map((e, i) => ({ e, i })).filter(({ e }) => A.edit || e.show !== false);
    const card = ({ e, i }) => {
      const pic = e.background || arr(e.images).find(Boolean);
      const href = `event.html?e=${encodeURIComponent(e.slug)}`;
      const inner = `
        <div class="card-img">${pic ? imgTag(pic, e.title) : ""}</div>
        <div class="card-body"><h2>${esc(e.title)}</h2>${e.subtitle ? `<p>${esc(e.subtitle)}</p>` : ""}</div>`;
      return A.edit
        ? `<div class="card${e.show === false ? " is-hidden" : ""}"${item("events", "events", i, "event")}>${inner}
             <a class="card-open" href="${href}">פתיחה ועריכה ←</a></div>`
        : `<a class="card" href="${href}">${inner}</a>`;
    };
    main.innerHTML = `
      <header class="page-band"${section("events_band")}><h1${B("events", "title", "text", "כותרת")}>${esc(events.title)}</h1>
        ${has(events.intro) || A.edit ? `<p${B("events", "intro", "text", "טקסט מתחת לכותרת")}>${esc(events.intro)}</p>` : ""}</header>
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
    const K = `events.${idx}`;
    setTitle(site, e.title);
    document.body.classList.add("dark");
    const own = bgStr(e.background__style, e.background);
    if (own) main.setAttribute("style", own);
    // Absolute URL: a relative url() inside a CSS variable would resolve against css/, not the page.
    else if (e.background) document.body.style.setProperty("--event-bg", `url("${absUrl(e.background)}")`);
    else document.body.classList.add("no-bg");
    if (A.edit) main.dataset.bg = "event";
    const hasImgs = arr(e.images).some(Boolean) || A.edit;
    main.innerHTML = `
      <article class="event">
        <h1 class="glow"${B("events", `${K}.title`, "text", "שם האירוע")}>${esc(e.title)}</h1>
        ${has(e.subtitle) || A.edit ? `<p class="subtitle"${B("events", `${K}.subtitle`, "text", "משפט תיאור קצר")}>${esc(e.subtitle)}</p>` : ""}
        <div class="event-layout${hasImgs ? "" : " no-images"}">
          <div class="prose"${B("events", `${K}.body`, "html")}>${e.body || ""}</div>
          ${hasImgs ? `<div class="event-images"${B("events", `${K}.images`, "imgs")}${maxAttr(6)}>${imgList("events", `${K}.images`, e.images, e.title)}</div>` : ""}
        </div>
      </article>`;
  },

  async past(main, site) {
    const p = await load("past-events");
    setTitle(site, p.title);
    document.body.classList.add("dark", "stars");
    applySectionBg(main, "past_page");
    main.innerHTML = `
      <header class="past-head"><h1${B("past-events", "title", "text", "כותרת")}>${esc(p.title)}</h1>
        ${has(p.intro) || A.edit ? `<p${B("past-events", "intro", "text", "טקסט מתחת לכותרת")}>${esc(p.intro)}</p>` : ""}</header>
      ${arr(p.events).map((ev, i) => {
        const n = arr(ev.images).filter(Boolean).length;
        const K = `events.${i}`;
        return `<section class="past-item${n || A.edit ? "" : " no-images"}"${item("past-events", "events", i)}>
          <div class="past-text"><h2${B("past-events", `${K}.title`, "text", "שם")}>${esc(ev.title)}</h2>
            <div class="prose"${B("past-events", `${K}.description`, "html")}>${ev.description || ""}</div></div>
          ${n || A.edit ? `<div class="past-images n${Math.min(Math.max(n, 1), 2)}"${B("past-events", `${K}.images`, "imgs")}${maxAttr(2)}>${imgList("past-events", `${K}.images`, ev.images, ev.title)}</div>` : ""}
        </section>`;
      }).join("")}
      ${A.edit ? `<div class="ed-add-row"><button type="button" class="ed-add-card" data-act="add-past">+ הוספת אירוע עבר</button></div>` : ""}`;
  },
};

A.render = async function render() {
  const main = document.getElementById("main");
  const [site, events, theme] = await Promise.all([load("site"), load("events"), load("theme").catch(() => ({}))]);
  A.files.theme = theme;
  applyTheme(theme);
  document.body.classList.remove("dark", "stars", "no-bg");
  document.body.style.removeProperty("--event-bg");
  main.removeAttribute("style");
  delete main.dataset.bg;
  renderHeader(site, events);
  const opts = (await pages[PAGE](main, site, events)) || {};
  fixPaths(main);
  renderFooter(site, opts);
  if (A.onRender) A.onRender();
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
