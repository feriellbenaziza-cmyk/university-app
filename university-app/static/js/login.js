/* One sign-in page for everybody. The role (admin / student / teacher) comes from the server;
   it decides where you land and what you may see or do. */
const $ = id => document.getElementById(id);
const qp = new URLSearchParams(location.search);
function landing(role) {
  const next = qp.get("next");                       // only plain page names: no open redirect
  if (next && /^[a-z-]+\.html$/.test(next)) return next;
  return role === "admin" ? "admin.html" : "index.html";
}
function showTab(signup) {
  $("login-form").hidden = signup; $("reg-form").hidden = !signup;
  $("tab-in").setAttribute("aria-pressed", String(!signup)); $("tab-up").setAttribute("aria-pressed", String(signup));
}
$("tab-in").onclick = () => showTab(false);
$("tab-up").onclick = () => showTab(true);
if (qp.get("tab") === "register") showTab(true);

$("login-form").addEventListener("submit", async e => {
  e.preventDefault(); $("login-err").textContent = "";
  try { const r = await API.login(e.target.username.value, e.target.password.value); location.href = landing(r.role); }
  catch (er) { $("login-err").textContent = er.status === 401 ? t("badLogin") : er.status === 429 ? t("acc_tooMany") : t("loginOffline"); }
});
$("reg-form").addEventListener("submit", async e => {
  e.preventDefault(); $("reg-err").textContent = "";
  const f = e.target;
  try { const r = await API.register({ username: f.username.value.trim(), password: f.password.value, role: f.role.value }); location.href = landing(r.role); }
  catch (er) { $("reg-err").textContent = er.status === 400 ? t("acc_regInvalid") : er.status === 409 ? t("acc_taken") : er.status === 429 ? t("acc_tooMany") : t("loginOffline"); }
});
document.addEventListener("DOMContentLoaded", async () => {
  try { const me = await API.me(); if (me.authenticated) location.replace(landing(me.role)); } catch { /* server down: stay on the form */ }
});
