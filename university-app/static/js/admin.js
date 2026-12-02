/* Administrator dashboard. Real security is enforced by the backend: every write route answers
   401 (not signed in) or 403 (signed in but not an administrator). Sign-in itself is on login.html. */
const $ = id => document.getElementById(id);
let rows = [], editing = null;
async function init() {
  let me;
  try { me = await API.me(); } catch { $("dash").hidden = true; return toast(t("loginOffline"), true); }
  if (!me.authenticated) return location.replace("login.html?next=admin.html");
  if (me.role !== "admin") { $("denied").hidden = false; $("dash").hidden = true; return; }
  $("denied").hidden = true; $("dash").hidden = false;
  fillDepts(); await refresh();
}
async function refresh() {
  try { rows = await API.announcements(); } catch (e) { return e.status === 401 ? init() : toast(t("error"), true); }
  rows.sort((a, b) => new Date(b.published_at) - new Date(a.published_at));
  $("count").textContent = rows.length; $("ccount").textContent = new Set(rows.map(r => r.category)).size;
  $("last").textContent = rows.length ? fmtDate(rows[0].published_at) : "–";
  $("rows").innerHTML = rows.map(r => `<tr><td data-l="${esc(t("title"))}"><b>${esc(loc(r, "title"))}</b></td><td data-l="${esc(t("category"))}">${esc(loc(r, "category"))}</td><td data-l="${esc(t("acc_audience"))}">${esc(t("aud_" + (r.audience || "public")))}</td><td data-l="${esc(t("date"))}">${esc(fmtDate(r.published_at))}</td>
    <td class="acts"><button class="btn small ghost-dark" data-v="${esc(r.id)}">${esc(t("view"))}</button> <button class="btn small ghost-dark" data-e="${esc(r.id)}">${esc(t("edit"))}</button> <button class="btn small danger" data-d="${esc(r.id)}">${esc(t("del"))}</button></td></tr>`).join("") || `<tr><td colspan="5">${esc(t("empty"))}</td></tr>`;
  $("cat-list").innerHTML = [...new Set(rows.map(r => r.category))].map(c => `<option value="${esc(c)}">`).join("");
}
async function fillDepts() {
  const sel = $("dept-sel"); if (!sel) return; const cur = sel.value;
  const list = await DATA.departments().catch(() => []);
  sel.innerHTML = `<option value="">${esc(t("none"))}</option>` + list.map(d => `<option value="${esc(d.slug || d.id)}">${esc(loc(d, "name"))}</option>`).join(""); sel.value = cur;
}
$("logout").onclick = async () => { await API.logout().catch(() => {}); location.href = "login.html"; };
$("add").onclick = () => openForm(null);
function openForm(r) {
  editing = r; const f = $("ann-form"); f.reset(); $("form-title").textContent = t(r ? "editT" : "addT");
  if (r) { f.title.value = r.title; f.description.value = r.description; f.category.value = r.category; f.department.value = r.department || ""; f.audience.value = r.audience || "public"; f.published_at.value = String(r.published_at).slice(0, 10); }
  else f.published_at.value = new Date().toISOString().slice(0, 10);
  $("form-dlg").showModal();
}
function failed(er) { toast(er.status === 401 ? t("badLogin") : er.status === 403 ? t("acc_forbidden") : t("error"), true); }
$("ann-form").addEventListener("submit", async e => {
  e.preventDefault(); const fd = new FormData(e.target);
  if (!fd.get("image").size) fd.delete("image");
  try { editing ? await API.update(editing.id, fd) : await API.create(fd); $("form-dlg").close(); toast(t("saved")); refresh(); }
  catch (er) { failed(er); }
});
$("rows").addEventListener("click", async e => {
  const b = e.target.closest("button"); if (!b) return; const { v, e: eid, d: did } = b.dataset;
  if (v) { const r = rows.find(x => String(x.id) === v), dl = $("view-dlg"); dl.querySelector(".meta").textContent = `${loc(r, "category")} · ${fmtDate(r.published_at)} · ${t("aud_" + (r.audience || "public"))}`; dl.querySelector("h2").textContent = loc(r, "title"); dl.querySelector(".dd-text").textContent = loc(r, "description"); dl.showModal(); }
  if (eid) openForm(rows.find(r => String(r.id) === eid));
  if (did && confirm(t("confirmDel"))) { try { await API.remove(did); toast(t("deleted")); refresh(); } catch (er) { failed(er); } }
});
document.addEventListener("langchange", () => { fillDepts(); if (!$("dash").hidden) refresh(); });
document.addEventListener("DOMContentLoaded", init);
