/* News & announcements: featured item, filters (text + category + ?dept=), "Read more" dialog. Data: API.announcements() (demo fallback). */
const nbox = document.getElementById("news-list"), nfeat = document.getElementById("news-featured"), nlimit = +(nbox?.dataset.limit || 0);
const nq = document.getElementById("q"), ncat = document.getElementById("cat");
let items = [];
const qp = new URLSearchParams(location.search), deptParam = qp.get("dept");
async function loadNews() {
  showStatus(nbox, "loading");
  try { items = await DATA.announcements(); items.sort((a, b) => new Date(b.published_at) - new Date(a.published_at)); demoNotice(); fillCats(); if (qp.get("cat") && ncat) ncat.value = qp.get("cat"); renderNews(); openFromHash(); }
  catch { showStatus(nbox, "error", "err"); }
}
function fillCats() {
  if (!ncat) return; const cur = ncat.value, seen = new Map(items.map(i => [i.category, loc(i, "category")]));
  ncat.innerHTML = `<option value="">${esc(t("allCats"))}</option>` + [...seen].map(([k, v]) => `<option value="${esc(k)}">${esc(v)}</option>`).join("");
  ncat.value = cur;
}
function card(i, big) {
  const img = i.image_url ? `<div class="nimg"><img src="${esc(i.image_url)}" alt="" loading="lazy"></div>` : "";
  return `<article class="ncard${big ? " big" : ""}${img ? "" : " noimg"}">${img}<div class="nbody">
    <p class="meta"><span class="tag">${esc(big ? t("featured") + " · " : "")}${esc(loc(i, "category"))}</span><time datetime="${esc(i.published_at)}">${esc(fmtDate(i.published_at))}</time>${i.audience && i.audience !== "public" ? `<span class="tag demo">${esc(t("only_" + i.audience))}</span>` : ""}</p>
    <h3>${esc(loc(i, "title"))}</h3><p class="clip">${esc(loc(i, "description"))}</p>
    <button class="link-btn" data-id="${esc(i.id)}">${esc(t("readMore"))}</button></div></article>`;
}
function renderNews() {
  const note = document.getElementById("dept-note");
  if (note) { note.hidden = !deptParam; if (deptParam) note.innerHTML = `${esc(t("newsOf"))} <b>${esc(t("dept_" + deptParam.replace(/-/g, "_")))}</b> · <a href="news.html">${esc(t("allNews"))}</a>`; }
  let l = deptParam ? items.filter(i => i.department === deptParam) : items;
  if (nq?.value) { const k = norm(nq.value); l = l.filter(i => norm(loc(i, "title") + " " + loc(i, "description") + " " + loc(i, "category")).includes(k)); }
  if (ncat?.value) l = l.filter(i => i.category === ncat.value);
  if (nlimit) l = l.slice(0, nlimit);
  if (nfeat) nfeat.innerHTML = "";
  if (!l.length) return showStatus(nbox, items.length ? "newsNone" : "empty");
  if (nfeat) { const f = l.find(i => i.featured) || l[0]; nfeat.innerHTML = card(f, true); l = l.filter(i => i !== f); }
  nbox.innerHTML = l.map(i => card(i)).join("");
}
function openNews(i) {
  const dlg = document.getElementById("dlg"); if (!dlg || !i) return;
  dlg.querySelector(".meta").textContent = `${loc(i, "category")} · ${fmtDate(i.published_at)}`;
  dlg.querySelector("h2").textContent = loc(i, "title"); dlg.querySelector(".dd-text").textContent = loc(i, "description");
  const im = dlg.querySelector("img"); im.hidden = !i.image_url; if (i.image_url) im.src = i.image_url;
  dlg.showModal();
}
function openFromHash() { const m = location.hash.match(/^#n-(.+)$/); if (m && document.getElementById("dlg")) openNews(items.find(x => String(x.id) === m[1])); }
document.addEventListener("click", e => { const b = e.target.closest("[data-id]"); if (!b || !b.classList.contains("link-btn")) return; const i = items.find(x => String(x.id) === b.dataset.id); document.getElementById("dlg") ? openNews(i) : (location.href = "news.html#n-" + b.dataset.id); });
[nq, ncat].forEach(e => e?.addEventListener("input", renderNews));
window.addEventListener("hashchange", () => items.length && openFromHash());
document.addEventListener("langchange", () => nbox && (items.length ? (fillCats(), renderNews()) : loadNews()));
