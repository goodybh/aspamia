/* אספמיה – כל התוכן נטען מקובצי JSON בתיקייה content/ ומוצג כאן.
   כדי לשנות טקסטים ותמונות ערכו את הקבצים ב-content/ (או דרך Pages CMS), לא את הקובץ הזה. */

const PAGE = document.body.dataset.page;

const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
// Paths saved by the editor start with "/" (e.g. /images/x.jpg). Make them relative so the
// site also works at an address like username.github.io/repo-name/.
const asset = p => (p || "").replace(/^\/+/, "");
const fixPaths = root => {
  root.querySelectorAll("img[src^='/']").forEach(i => i.setAttribute("src", asset(i.getAttribute("src"))));
  root.querySelectorAll("a[href^='/']:not([href^='//'])").forEach(a => a.setAttribute("href", asset(a.getAttribute("href"))));
  root.querySelectorAll("a[href^='http']").forEach(a => { a.target = "_blank"; a.rel = "noopener"; });
};
const list = v => (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean);

async function load(name) {
  const res = await fetch(`content/${name}.json`, { cache: "no-cache" });
  if (!res.ok) throw new Error(`content/${name}.json: ${res.status}`);
  return res.json();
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
  document.getElementById("site-header").innerHTML = `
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
  const btn = document.querySelector(".menu-toggle");
  btn.addEventListener("click", () => {
    const open = document.body.classList.toggle("nav-open");
    btn.setAttribute("aria-expanded", open);
  });
}

function renderFooter(site, { kofi = false } = {}) {
  document.getElementById("site-footer").innerHTML = `
    ${kofi && site.kofi_url ? `<p class="kofi"><a href="${esc(site.kofi_url)}">${esc(site.kofi_text || "Ko-fi")}</a></p>` : ""}
    <a class="fb" href="${esc(site.facebook_url)}" aria-label="פייסבוק">${FB_ICON}</a>
    <a class="mail" href="mailto:${esc(site.email)}">${esc(site.email)}</a>
    ${site.newsletter_url ? `<a class="btn" href="${esc(site.newsletter_url)}">${esc(site.newsletter_text || "הרשמה לרשימת התפוצה")}</a>` : ""}
    <p class="copy">© ${new Date().getFullYear()} ${esc(site.name)}</p>`;
  fixPaths(document.getElementById("site-footer"));
}

const setTitle = (site, title) => { document.title = title ? `${title} | ${site.short_name || site.name}` : site.name; };
const imgTag = (src, alt = "", cls = "") =>
  `<img src="${esc(asset(src))}" alt="${esc(alt)}" loading="lazy"${cls ? ` class="${cls}"` : ""}>`;

/* ---------- pages ---------- */

const pages = {
  async home(main, site) {
    const h = await load("home");
    setTitle(site, "");
    main.innerHTML = `
      <section class="hero"><img src="${esc(asset(site.logo))}" alt="${esc(site.name)}"></section>
      <section class="band">
        <p class="quote">${esc(h.quote)}</p>
        <p class="source">${esc(h.quote_source)}</p>
        <p class="tagline">${esc(h.tagline)}</p>
      </section>
      <section class="prose narrow center">${h.intro || ""}</section>
      <section class="gallery">${list(h.gallery).map(src => imgTag(src)).join("")}</section>`;
  },

  async larp(main, site) {
    const p = await load("what-is-larp");
    setTitle(site, "מה זה משחק תפקידים חי");
    main.innerHTML = `
      <header class="page-band"><h1>${esc(p.title)}</h1></header>
      <article class="prose narrow">
        ${p.image ? imgTag(p.image, p.title, "lead") : ""}
        ${p.body || ""}
      </article>`;
    return { kofi: p.show_kofi !== false };
  },

  async events(main, site, events) {
    setTitle(site, events.title);
    const shown = events.events.filter(e => e.show !== false);
    main.innerHTML = `
      <header class="page-band"><h1>${esc(events.title)}</h1>${events.intro ? `<p>${esc(events.intro)}</p>` : ""}</header>
      <section class="cards">
        ${shown.map(e => {
          const pic = e.background || list(e.images)[0];
          return `<a class="card" href="event.html?e=${encodeURIComponent(e.slug)}">
            <div class="card-img">${pic ? imgTag(pic, e.title) : ""}</div>
            <div class="card-body"><h2>${esc(e.title)}</h2>${e.subtitle ? `<p>${esc(e.subtitle)}</p>` : ""}</div>
          </a>`;
        }).join("") || `<p class="empty">אין כרגע אירועים פתוחים – עקבו אחרינו בפייסבוק.</p>`}
      </section>`;
  },

  async event(main, site, events) {
    const slug = new URLSearchParams(location.search).get("e");
    const e = events.events.find(x => x.slug === slug);
    if (!e) {
      setTitle(site, "האירוע לא נמצא");
      main.innerHTML = `<header class="page-band"><h1>האירוע לא נמצא</h1>
        <p><a href="events.html">לכל האירועים שלנו</a></p></header>`;
      return;
    }
    setTitle(site, e.title);
    document.body.classList.add("dark");
    // Absolute URL: a relative url() inside a CSS variable would resolve against css/, not the page.
    if (e.background) document.body.style.setProperty("--event-bg", `url("${new URL(asset(e.background), location.href).href}")`);
    else document.body.classList.add("no-bg");
    const imgs = list(e.images);
    main.innerHTML = `
      <article class="event">
        <h1 class="glow">${esc(e.title)}</h1>
        ${e.subtitle ? `<p class="subtitle">${esc(e.subtitle)}</p>` : ""}
        <div class="event-layout${imgs.length ? "" : " no-images"}">
          <div class="prose">${e.body || ""}</div>
          ${imgs.length ? `<div class="event-images">${imgs.map(src => imgTag(src, e.title)).join("")}</div>` : ""}
        </div>
      </article>`;
  },

  async past(main, site) {
    const p = await load("past-events");
    setTitle(site, p.title);
    document.body.classList.add("dark", "stars");
    main.innerHTML = `
      <header class="past-head"><h1>${esc(p.title)}</h1>${p.intro ? `<p>${esc(p.intro)}</p>` : ""}</header>
      ${list(p.events).map(ev => {
        const imgs = list(ev.images);
        return `<section class="past-item${imgs.length ? "" : " no-images"}">
          <div class="past-text"><h2>${esc(ev.title)}</h2><div class="prose">${ev.description || ""}</div></div>
          ${imgs.length ? `<div class="past-images n${Math.min(imgs.length, 2)}">${imgs.map(src => imgTag(src, ev.title)).join("")}</div>` : ""}
        </section>`;
      }).join("")}`;
  },
};

(async function init() {
  const main = document.getElementById("main");
  try {
    const [site, events] = await Promise.all([load("site"), load("events")]);
    renderHeader(site, events);
    const opts = (await pages[PAGE](main, site, events)) || {};
    fixPaths(main);
    renderFooter(site, opts);
  } catch (err) {
    console.error(err);
    main.innerHTML = `<p class="load-error">לא הצלחנו לטעון את התוכן של האתר.<br>
      <small>${location.protocol === "file:" ? "יש לפתוח את האתר דרך שרת (למשל GitHub Pages) ולא בלחיצה כפולה על הקובץ." : esc(err.message)}</small></p>`;
  }
})();
