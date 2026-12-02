/* Shared behaviour: language, navigation, footer, helpers. */
const LANGS = ["en", "fr", "ar"];
let lang = LANGS.includes(localStorage.getItem("lang")) ? localStorage.getItem("lang") : "en";
const t = k => (T[lang] && T[lang][k]) || (T.en[k]) || k;
const loc = (o, k) => (o && (o[k + "_" + lang] || (lang === "ar" && (o[k + "_fr"] || o[k + "_en"])) || o[k])) || "";
function esc(s) { const d = document.createElement("div"); d.textContent = s ?? ""; return d.innerHTML; }
function fmtDate(d) { return new Date(d).toLocaleDateString({ fr: "fr-FR", ar: "ar-DZ-u-nu-latn", en: "en-GB" }[lang], { day: "numeric", month: "long", year: "numeric" }); }
function showStatus(el, key, kind) { if (el) el.innerHTML = `<p class="status ${kind || ""}" role="status">${esc(t(key))}</p>`; }
function norm(s) { return String(s || "").normalize("NFD").replace(/[\u0300-\u036f\u064B-\u065F\u0640]/g, "").toLowerCase(); }

function renderFooterContact() {
  const c = SITE_CONFIG.contact, tbc = `<span class="tbc">${esc(t("tbc"))}</span>`;
  const html = `<li><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 22s7-6.2 7-12a7 7 0 1 0-14 0c0 5.8 7 12 7 12Z"/><circle cx="12" cy="10" r="2.5"/></svg><span>${c.address ? esc(c.address) : tbc}</span></li>
  <li><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/></svg>${c.email ? `<a dir="ltr" href="mailto:${esc(c.email)}">${esc(c.email)}</a>` : tbc}</li>
  <li><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2Z"/></svg>${c.phone ? `<a dir="ltr" href="tel:${esc(c.phone.replace(/[^+\d]/g, ""))}">${esc(c.phone)}</a>` : tbc}</li>
  <li><svg class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12h16M14 6l6 6-6 6"/></svg><a href="contact.html">${esc(t("contactLink"))}</a></li>`;
  document.querySelectorAll("#footer-contact,#footer-contact-page").forEach(el => el.innerHTML = html);
}
function renderSocial() {
  const s = SITE_CONFIG.social, box = document.getElementById("footer-social"); if (!box) return;
  const icons = { facebook: "M14 8h3V4h-3a4 4 0 0 0-4 4v2H7v4h3v6h4v-6h3l1-4h-4V8.5c0-.3.2-.5.5-.5Z", youtube: "M3 8a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Zm7 1.5v5l5-2.5Z", linkedin: "M4 9h4v11H4zM6 4a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm5 5h4v1.6c.6-1 1.8-1.9 3.6-1.9 3 0 3.4 2 3.4 4.4V20h-4v-5.8c0-1.3 0-2.4-1.5-2.4S15 12.9 15 14.2V20h-4z" };
  const links = Object.keys(icons).filter(k => s[k]);
  box.innerHTML = links.map(k => `<a href="${esc(s[k])}" target="_blank" rel="noopener" aria-label="${k}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${icons[k]}"/></svg></a>`).join("");
  box.hidden = !links.length;
}
function applyLang() {
  document.documentElement.lang = lang; document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  document.querySelectorAll("[data-i18n]").forEach(e => e.textContent = t(e.dataset.i18n));
  document.querySelectorAll("[data-i18n-ph]").forEach(e => e.placeholder = t(e.dataset.i18nPh));
  document.querySelectorAll("[data-i18n-aria]").forEach(e => e.setAttribute("aria-label", t(e.dataset.i18nAria)));
  document.querySelectorAll("[data-lang]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.lang === lang)));
  const tk = document.body.dataset.title; document.title = (tk ? t(tk) + " – " : "") + t("fac") + ", UMBB";
  renderFooterContact(); renderSocial();
  document.dispatchEvent(new CustomEvent("langchange"));
}
function demoNotice() {
  let n = document.getElementById("demo-notice");
  if (!DATA.demo) return n && n.remove();
  if (!n) { n = document.createElement("p"); n.id = "demo-notice"; n.className = "demo-notice"; n.setAttribute("role", "note"); n.dataset.i18n = "demoNotice"; document.querySelector("header.site").after(n); }
  n.textContent = t("demoNotice");
}
let ME = null; // {username, role} when signed in, otherwise null
async function loadMe() {
  try { const r = await API.me(); ME = r.authenticated ? r : null; } catch { ME = null; }
  renderAccount();
}
function renderAccount() {
  const a = document.getElementById("acct-link"); if (!a) return;
  const label = a.querySelector("span"); let out = document.getElementById("acct-out");
  if (!ME) {
    a.href = "login.html"; label.dataset.i18n = "signin"; label.textContent = t("signin"); a.removeAttribute("title");
    if (out) out.remove(); return;
  }
  label.removeAttribute("data-i18n");
  if (ME.role === "admin") { a.href = "admin.html"; label.textContent = t("acc_dashboard"); }
  else { a.removeAttribute("href"); label.textContent = ME.username; }   // students/teachers have no dashboard
  a.title = ME.username;
  if (!out) {
    out = document.createElement("button"); out.id = "acct-out"; out.type = "button"; out.className = "btn small ghost-dark acct-out";
    out.onclick = async () => { await API.logout().catch(() => {}); location.href = "index.html"; };
    a.after(out);
  }
  out.textContent = t("signout");
}
document.addEventListener("langchange", renderAccount);
function toast(m, err) { const n = document.getElementById("toast"); if (!n) return; n.textContent = m; n.className = "toast show" + (err ? " err" : ""); clearTimeout(toast.h); toast.h = setTimeout(() => n.className = "toast", 3500); }

document.addEventListener("DOMContentLoaded", () => {
  const menu = document.getElementById("menu"), burger = document.getElementById("burger");
  const closeSubs = except => menu.querySelectorAll(".has-sub.open").forEach(li => { if (li !== except) { li.classList.remove("open"); li.querySelector(".sub-toggle").setAttribute("aria-expanded", "false"); } });
  burger.addEventListener("click", () => { const o = menu.classList.toggle("open"); burger.setAttribute("aria-expanded", String(o)); });
  menu.querySelectorAll(".sub-toggle").forEach(b => b.addEventListener("click", e => {
    e.stopPropagation(); const li = b.parentElement, o = !li.classList.contains("open"); closeSubs(li);
    li.classList.toggle("open", o); b.setAttribute("aria-expanded", String(o));
  }));
  document.addEventListener("click", e => { if (!e.target.closest("#menu")) closeSubs(); });
  document.addEventListener("keydown", e => { if (e.key === "Escape") { closeSubs(); } });
  menu.querySelectorAll(".sub a").forEach(a => a.addEventListener("click", () => { closeSubs(); menu.classList.remove("open"); burger.setAttribute("aria-expanded", "false"); }));
  // current section highlight
  const cur = location.pathname.split("/").pop() || "index.html";
  menu.querySelectorAll("a").forEach(a => { const h = (a.getAttribute("href") || "").split("#")[0]; if (h === cur) { a.setAttribute("aria-current", "page"); const li = a.closest(".has-sub"); li && li.querySelector(".sub-toggle").classList.add("current"); } });
  document.querySelectorAll("[data-lang]").forEach(b => b.addEventListener("click", () => { lang = b.dataset.lang; localStorage.setItem("lang", lang); applyLang(); }));
  document.querySelectorAll("[data-close]").forEach(b => b.addEventListener("click", () => b.closest("dialog").close()));
  document.querySelectorAll("dialog").forEach(d => d.addEventListener("click", e => { if (e.target === d) d.close(); }));
  const dm = document.getElementById("dean-msg"), db = document.getElementById("dean-more");
  if (dm && db) { dm.classList.add("collapsed"); db.addEventListener("click", () => { const open = dm.classList.toggle("collapsed") === false; db.setAttribute("aria-expanded", String(open)); db.dataset.i18n = open ? "deanLess" : "readMore"; db.textContent = t(db.dataset.i18n); }); }
  const y = document.getElementById("year"); if (y) y.textContent = new Date().getFullYear();
  applyLang();
  loadMe();
});
