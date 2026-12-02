/* ALL backend communication lives here. Change API_BASE only (same origin by default).
   Contract: see README.md ("Backend contract"). */
const API_BASE = window.API_BASE || "";
async function api(path, opts = {}) {
  const isForm = opts.body instanceof FormData;
  const res = await fetch(API_BASE + path, {
    credentials: "include",
    ...opts,
    headers: { ...(opts.body && !isForm ? { "Content-Type": "application/json" } : {}), ...opts.headers },
    body: opts.body && !isForm ? JSON.stringify(opts.body) : opts.body,
  }).catch(() => { throw new Error("network"); });
  if (!res.ok) { const e = new Error("http"); e.status = res.status; throw e; }
  const ct = res.headers.get("content-type") || "";
  if (res.status === 204) return null;
  if (!ct.includes("json")) { const e = new Error("not-json"); e.status = 0; throw e; } // e.g. a static server answering HTML
  return res.json();
}
const API = {
  departments: () => api("/api/departments"),
  announcements: () => api("/api/announcements"),
  login: (username, password) => api("/api/auth/login", { method: "POST", body: { username, password } }),
  logout: () => api("/api/auth/logout", { method: "POST" }),
  me: () => api("/api/auth/me"),   // always 200: {authenticated:false} or {authenticated:true, username, role}
  register: body => api("/api/auth/register", { method: "POST", body }),
  create: fd => api("/api/announcements", { method: "POST", body: fd }),
  update: (id, fd) => api(`/api/announcements/${id}`, { method: "PUT", body: fd }),
  remove: id => api(`/api/announcements/${id}`, { method: "DELETE" }),
  contact: payload => api(SITE_CONFIG.contactEndpoint, { method: "POST", body: payload }),
};
/* Public read data comes ONLY from the backend (PostgreSQL). There is deliberately no demo fallback:
   if the API or the database is down, pages show an error instead of fake content. */
const DATA = {
  demo: false,
  departments: () => API.departments(),
  announcements: () => API.announcements(),
};
