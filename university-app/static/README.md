# Faculty of Sciences – UMBB · Frontend (HTML / CSS / vanilla JS)

No framework, no build step. Backend **not** included (not developed yet).

## Run locally
```
cd university-website
python3 -m http.server 5500
```
Open http://localhost:5500 (use a local server rather than double-clicking the files: `fetch()` needs http).
Without a backend, `/api/...` returns 404 and the site automatically shows **demonstration data** with a visible notice bar.

## Structure
```
index.html  about.html  education.html  departments.html  research.html
student-life.html  news.html  contact.html  admin.html
classic-system.html  professional-licence.html  organization.html (redirects to about.html#organisation)
css/style.css (palette in :root)   css/responsive.css (breakpoints 1200/1040/760/520)
js/config.js        ← verified contact details, social links, future contact endpoint (edit here)
js/translations.js  ← all EN / FR / AR text (language selector in the top bar, saved in localStorage; Arabic switches the whole page to RTL)
js/api.js           ← ALL backend calls (fetch) + API_BASE; DATA.* = API first, demo fallback
js/demo-data.js     ← DEMONSTRATION data (delete when the backend is connected)
js/main.js (nav, language, footer)  search.js  departments.js  news.js  contact.js  admin.js
images/ (originals: logo-umbb.jpg, logo-faculty.jpg, university-entrance.jpg, campus-view.jpg, departments/*.jpg)
```
The header and footer are repeated in each HTML file (static, works without JS for structure). If you change them, change all 9 files.

## Navigation
- Top bar: Faculté · Départements · Contact (left) — FR · EN · عربي (right).
- Main menu: Faculté (Présentation, Organisation → about.html#organisation, Mission académique) · Formation (Système LMD, Système classique, LP (Licence Professionnelle)) · Départements · Recherche · Vie étudiante (Services aux étudiants, Activités universitaires) · Actualités & Événements (Actualités et annonces) · Contact (independent link).
- New pages (classic-system, professional-licence) contain only generic, non-official text and a "to be provided by the faculty" note: send the official content to fill them.
- Menu labels are in `js/translations.js` (keys starting with `nv`); links are in each HTML file's `<nav id="menu">`.

## Images
- `faculty-building.png` (official Faculty building photograph, hero + Faculté page) and `dean.png` (dean portrait) are your supplied files, unmodified. The hero shows the photograph whole at its own ratio (no crop/distortion); its text sits on the lower part over a petroleum fade. The file is only 858×357 px: provide a higher-resolution version if you have one (same file name).
- `logo-umbb.jpg`, `logo-faculty.jpg`, `university-entrance.jpg` (no longer used in the hero) are the **byte-for-byte originals** extracted from your PDF (not modified). The hero uses `university-entrance.jpg` with `background-size: cover; background-position: center` and a petroleum-blue overlay.
- The entrance photo in the PDF is only 415×520 px, so it looks soft when stretched across a wide hero. **Provide the original high-resolution file** and replace `images/university-entrance.jpg` (same name).
- `campus-view.jpg` is the photo that was in your previous project as `university-background.jpg` (it was not the entrance photo). It is used in the welcome section.
- `images/departments/*.jpg` are **generated illustrations** (one distinct, theme-related image per department), NOT photographs. Replace them with real photos using the same file names (or return `image_url` from the API).

## Backend contract (to build later – JSON, cookie session, `credentials: "include"`)
- GET `/api/departments` → `[{id, slug, name_en, name_fr, description_en, description_fr, details_en, details_fr, image_url}]`
- GET `/api/announcements` → `[{id, title, description, category, department (slug), published_at (ISO), image_url, featured?}]`
- POST `/api/auth/login` `{username,password}` (sets HttpOnly session cookie; 401 if wrong) · POST `/api/auth/logout` · GET `/api/auth/me` (401 if not logged in)
- POST `/api/announcements`, PUT/DELETE `/api/announcements/:id` (multipart: title, description, category, department, published_at, optional image) – admin only, 401 otherwise
- Contact form: set `SITE_CONFIG.contactEndpoint` in `js/config.js` once a route exists (POST JSON `{name,email,subject,message}`).

Same origin (Docker/Render serving this folder): nothing to change. Separate origin: add `<script>window.API_BASE="https://your-api…"</script>` before `js/api.js` and enable CORS with credentials.

## Important notes
- **Admin security:** the admin page is an interface only. Real authentication/authorization must be enforced by the backend. The "Preview the interface" button shows the dashboard with demo data in memory (no authentication, nothing saved).
- **Contact form:** frontend validation only; it never claims a message was sent unless a real endpoint is configured.
- **Demonstration data** (`demo-data.js`) is labelled "Demo" and is not official. Department names come from your previous project: confirm them.

## Home page "Mot du Doyen" and Faculté "Organisation"
- The dean's message is the original French text supplied (not translated); the EN/AR versions show it as-is with a note. Name and title are in `js/translations.js` (`deanName`, `deanTitle`).
- The organisation chart is real HTML/CSS (`.org` in `css/style.css`, markup in `about.html`), labels in French as in the official chart. On narrow screens it stacks vertically (no horizontal scroll needed).

## Update (integration with the backend)
- `js/demo-data.js` and the demo fallback were removed: pages show an error if the API is down.
- One sign-in page `login.html` (sign in / create account). `admin.html` is only the dashboard (admins); other roles are refused.
- `GET /api/auth/me` always answers 200 with `authenticated` and, when signed in, `username` and `role`.
- Announcements carry `audience` (public | student | teacher); the server filters them by role.
