/* Site search: pages (static index below) + departments + announcements (from the data layer; demo data if no backend). */
const SEARCH_PAGES = [
  ["index.html", "pgHome", "pgHomeD", "home accueil welcome bienvenue"],
  ["about.html", "sAbout", "aboutLead", "faculty faculte about presentation universite university"],
  ["about.html#mission", "sMission", "missionP", "mission objectives objectifs"],
  ["education.html", "nEdu", "eduLead", "education formation training cours courses academic academique"],
  ["about.html#organisation", "nvOrganization", "orgIntro", "organisation organization organigramme chart structure doyen conseil vice-doyens secretariat general bibliotheque"],
  ["classic-system.html", "nvClassic", "classicLead", "systeme classique classic system"],
  ["professional-licence.html", "nvLp", "lpLead", "lp licence professionnelle professional licence"],
  ["education.html#lmd", "sLmd", "lmdP", "lmd licence master doctorat degree diplome cycle"],
  ["education.html#programs", "sPrograms", "progsP", "programs programmes specialites specialities admission formations"],
  ["departments.html", "nDepts", "pageDeptsP", "departments departements"],
  ["research.html", "nResearch", "researchLead", "research recherche"],
  ["research.html#projects", "sProjects", "projectsP", "projects projets"],
  ["research.html#publications", "sPublications", "publicationsP", "publications articles theses"],
  ["research.html#labs", "sLabs", "labsP", "laboratories laboratoires labs"],
  ["research.html#funding", "sFunding", "fundingP", "funding financement"],
  ["student-life.html", "nStudent", "studentLead", "student etudiant life vie"],
  ["student-life.html#services", "sServices", "servicesP", "services inscription registration"],
  ["student-life.html#library", "sLibrary", "libraryP", "library bibliotheque livres books"],
  ["student-life.html#activities", "sActivities", "activitiesP", "activities activites clubs events evenements"],
  ["news.html", "nNews", "pageNewsP", "news actualites announcements annonces events evenements"],
  ["contact.html", "contact", "pgContactD", "contact address adresse email telephone message"],
  ["admin.html", "adminAccess", "loginP", "admin administrator administrateur login connexion"]
];
let searchIndex = null;
async function buildSearchIndex() {
  if (searchIndex) return searchIndex;
  const [d, n] = await Promise.all([DATA.departments().catch(() => []), DATA.announcements().catch(() => [])]);
  searchIndex = { d, n }; return searchIndex;
}
function runSearch(q) {
  const toks = norm(q).split(/\s+/).filter(Boolean); if (!toks.length || !searchIndex) return null;
  const score = (title, desc, kw) => { let s = 0; for (const k of toks) { const a = norm(title).includes(k) ? 3 : 0, b = norm(kw).includes(k) ? 2 : 0, c = norm(desc).includes(k) ? 1 : 0; if (!a && !b && !c) return 0; s += a + b + c; } return s; };
  const pages = SEARCH_PAGES.map(([u, tk, dk, kw]) => ({ u, title: T[lang][tk], desc: T[lang][dk], s: score(T[lang][tk], T[lang][dk], kw + " " + T.en[tk] + " " + T.fr[tk] + " " + T.ar[tk]) }));
  const depts = searchIndex.d.map(x => ({ u: "departments.html#" + (x.slug || x.id), title: loc(x, "name"), desc: loc(x, "description"), s: score(loc(x, "name") + " " + x.name_en + " " + x.name_fr + " " + (x.name_ar || ""), loc(x, "description") + " " + loc(x, "details"), "department departement") }));
  const news = searchIndex.n.map(x => ({ u: "news.html#n-" + x.id, title: loc(x, "title"), desc: loc(x, "description"), s: score(loc(x, "title"), loc(x, "description"), loc(x, "category") + " " + (x.category_fr || "") + " " + (x.category_ar || "") + " " + (x.category || "")) }));
  const top = a => a.filter(x => x.s).sort((x, y) => y.s - x.s).slice(0, 5);
  return [["searchDepts", top(depts)], ["searchPages", top(pages)], ["searchNews", top(news)]].filter(g => g[1].length);
}
document.addEventListener("DOMContentLoaded", () => {
  const form = document.getElementById("site-search"), input = document.getElementById("search-input"), box = document.getElementById("search-results");
  if (!form) return;
  const clip = s => s.length > 90 ? s.slice(0, 88) + "…" : s;
  async function show() {
    const q = input.value.trim(); if (!q) { box.hidden = true; return; }
    await buildSearchIndex(); const groups = runSearch(input.value);
    box.innerHTML = groups && groups.length
      ? groups.map(([k, items]) => `<p class="rg">${esc(t(k))}</p><ul>${items.map(i => `<li><a href="${esc(i.u)}"><b>${esc(i.title)}</b><span>${esc(clip(i.desc))}</span></a></li>`).join("")}</ul>`).join("")
      : `<p class="none" role="status">${esc(t("noResults"))}</p>`;
    box.hidden = false;
  }
  input.addEventListener("input", show); input.addEventListener("focus", () => input.value.trim() && show());
  form.addEventListener("submit", e => { e.preventDefault(); show(); });
  input.addEventListener("keydown", e => { if (e.key === "ArrowDown") { const a = box.querySelector("a"); if (a) { e.preventDefault(); a.focus(); } } if (e.key === "Escape") { box.hidden = true; } });
  box.addEventListener("keydown", e => {
    const links = [...box.querySelectorAll("a")], i = links.indexOf(document.activeElement);
    if (e.key === "ArrowDown" && i < links.length - 1) { e.preventDefault(); links[i + 1].focus(); }
    if (e.key === "ArrowUp") { e.preventDefault(); (i > 0 ? links[i - 1] : input).focus(); }
    if (e.key === "Escape") { box.hidden = true; input.focus(); }
  });
  document.addEventListener("click", e => { if (!e.target.closest("#site-search")) box.hidden = true; });
  box.addEventListener("click", e => { if (e.target.closest("a")) box.hidden = true; });
  document.addEventListener("langchange", () => !box.hidden && show());
});
