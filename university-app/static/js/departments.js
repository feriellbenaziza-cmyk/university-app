/* Departments: vertical list of horizontal rows + detail dialog. Data: API.departments() (demo fallback in api.js). */
const dlist = document.getElementById("dept-list"), dlimit = +(dlist?.dataset.limit || 0);
let depts = [];
const departmentImages = {
  biology: "biology.jpg",
  chemistry: "chemistry.jpg",
  computer_science: "computer-science.jpg",
  "computer-science": "computer-science.jpg",
  earth_sciences: "earth-sciences.jpg",
  "earth-sciences": "earth-sciences.jpg",
  mathematics: "mathematics.jpg",
  physics: "physics.jpg"
};

const dimg = d =>
  d.image_url ||
  `images/departments/${departmentImages[d.slug || d.id] || (d.slug || d.id) + ".jpg"}`;
async function loadDepts() {
  showStatus(dlist, "loading");
  try { depts = await DATA.departments(); demoNotice(); renderDepts(); openFromHash(); } catch { showStatus(dlist, "error", "err"); }
}
function renderDepts() {
  const list = dlimit ? depts.slice(0, dlimit) : depts;
  if (!list.length) return showStatus(dlist, "empty");
  dlist.innerHTML = list.map(d => `<article class="drow" id="${esc(d.slug || d.id)}">
    <div class="dimg"><img src="${esc(dimg(d))}" alt="${esc(loc(d, "name"))}" loading="lazy" width="800" height="500"></div>
    <div class="dtxt"><h3>${esc(loc(d, "name"))}</h3><p>${esc(loc(d, "description"))}</p></div>
    <button class="btn ghost-dark" data-id="${esc(d.id)}">${esc(t("viewDept"))}</button></article>`).join("");
}
function openDept(d) {
  const dlg = document.getElementById("ddlg"); if (!dlg || !d) return;
  dlg.querySelector("img").src = dimg(d); dlg.querySelector("img").alt = loc(d, "name");
  dlg.querySelector("h2").textContent = loc(d, "name");
  dlg.querySelector(".dd-text").textContent = loc(d, "details") || loc(d, "description");
  const a = dlg.querySelector(".dd-news"); a.href = "news.html?dept=" + encodeURIComponent(d.slug || d.id); a.textContent = t("deptNews");
  dlg.showModal(); history.replaceState(null, "", "#" + (d.slug || d.id));
}
function openFromHash() { const h = location.hash.slice(1); if (h && document.getElementById("ddlg")) openDept(depts.find(x => (x.slug || x.id) === h)); }
dlist?.addEventListener("click", e => { const b = e.target.closest("[data-id]"); if (b) openDept(depts.find(x => String(x.id) === b.dataset.id)); });
document.getElementById("ddlg")?.addEventListener("close", () => history.replaceState(null, "", location.pathname + location.search));
window.addEventListener("hashchange", () => { if (depts.length) openFromHash(); });
document.addEventListener("langchange", () => dlist && (depts.length ? renderDepts() : loadDepts()));
