/* Contact form: frontend validation only. No success message unless a real backend endpoint is configured (SITE_CONFIG.contactEndpoint). */
document.addEventListener("DOMContentLoaded", () => {
  const f = document.getElementById("cf"), out = document.getElementById("cm"); if (!f) return;
  const rules = { name: v => v.trim().length >= 2, email: v => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(v.trim()), subject: v => v.trim().length >= 3, message: v => v.trim().length >= 10 };
  const keys = { name: "vName", email: "vEmail", subject: "vSubject", message: "vMsg" };
  function check(el) {
    const ok = rules[el.name](el.value), err = document.getElementById("err-" + el.name);
    el.setAttribute("aria-invalid", String(!ok)); err.textContent = ok ? "" : t(keys[el.name]); return ok;
  }
  f.querySelectorAll("input,textarea").forEach(el => { el.addEventListener("blur", () => check(el)); el.addEventListener("input", () => el.getAttribute("aria-invalid") === "true" && check(el)); });
  document.addEventListener("langchange", () => f.querySelectorAll("[aria-invalid=true]").forEach(check));
  f.addEventListener("submit", async e => {
    e.preventDefault(); out.className = "form-msg"; out.textContent = "";
    const bad = [...f.querySelectorAll("input,textarea")].filter(el => !check(el)); if (bad.length) return bad[0].focus();
    const payload = Object.fromEntries(new FormData(f));
    if (SITE_CONFIG.contactEndpoint) {
      try { await API.contact(payload); out.className = "form-msg ok"; out.textContent = t("sentOk"); f.reset(); }
      catch { out.className = "form-msg bad"; out.textContent = t("sentFail"); }
      return;
    }
    out.className = "form-msg info"; out.textContent = t("notConnected");
    const mail = SITE_CONFIG.contact.email;
    if (mail) { const a = document.createElement("a"); a.href = `mailto:${mail}?subject=${encodeURIComponent(payload.subject)}&body=${encodeURIComponent(payload.message + "\n\n" + payload.name + " <" + payload.email + ">")}`; a.textContent = " " + t("viaMail"); out.append(a); }
  });
});
