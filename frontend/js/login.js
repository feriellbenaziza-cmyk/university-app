/* Administrator sign-in. The session is created by the server (HttpOnly cookie). */
const $ = id => document.getElementById(id);
$("login-form").addEventListener("submit", async e => {
  e.preventDefault(); $("login-err").textContent = "";
  try { await API.login(e.target.username.value, e.target.password.value); location.href = "admin.html"; }
  catch (er) { $("login-err").textContent = er.status === 401 ? t("badLogin") : er.status === 429 ? t("acc_tooMany") : t("loginOffline"); }
});
document.addEventListener("DOMContentLoaded", async () => {
  try { const me = await API.me(); if (me.authenticated) location.replace("admin.html"); } catch { /* server down: stay on the form */ }
});
