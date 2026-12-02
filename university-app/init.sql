-- =====================================================================
-- Database for the university information and announcement system
-- DBMS : PostgreSQL 16 (compatible with 14+)
-- Idempotent: can be run on every start without errors or duplicates.
-- It is executed by init_db.py when the web container starts, both in
-- Docker (VM) and on Render, so the two environments get the same schema.
--
-- Contract with the frontend (static/js/api.js): the API returns
-- name_en/fr/ar, description_en/fr/ar, slug, image_url for departments and
-- title, description, category, department (slug), published_at, image_url
-- for announcements. Announcement text is stored in a single language.
-- =====================================================================

-- ---------- Tables ----------

CREATE TABLE IF NOT EXISTS departments (
    id             SERIAL       PRIMARY KEY,
    slug           VARCHAR(60)  NOT NULL,           -- used in URLs / #anchors / ?dept=
    name_en        VARCHAR(150) NOT NULL UNIQUE,
    name_fr        VARCHAR(150) NOT NULL,
    name_ar        VARCHAR(150) NOT NULL,
    description_en TEXT         NOT NULL,
    description_fr TEXT         NOT NULL,
    description_ar TEXT         NOT NULL,
    image_url      VARCHAR(255),                   -- NULL = images/departments/<slug>.jpg
    created_at     TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Normalize department identifiers and image paths from the earlier schema.
UPDATE departments AS d
SET slug = v.slug, image_url = v.image_url
FROM (VALUES
    ('Mathematics', 'mathematics', 'images/departments/mathematics.jpg'),
    ('Computer Science', 'computer-science', 'images/departments/computer-science.jpg'),
    ('Physics', 'physics', 'images/departments/physics.jpg'),
    ('Chemistry', 'chemistry', 'images/departments/chemistry.jpg'),
    ('Biology', 'biology', 'images/departments/biology.jpg'),
    ('Agronomy', 'agronomy', 'images/campus-view.jpg'),
    ('Physical Education and Sports Sciences (STAPS)', 'staps', 'images/campus-view.jpg')
) AS v(name_en, slug, image_url)
WHERE d.name_en = v.name_en
  AND (d.slug IS DISTINCT FROM v.slug OR d.image_url IS DISTINCT FROM v.image_url);

-- The original departments table had required legacy columns no longer used
-- by this application. Allow current seed rows to use the translated columns.
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'departments' AND column_name = 'name'
    ) THEN
        ALTER TABLE departments ALTER COLUMN name DROP NOT NULL;
    END IF;
    IF EXISTS (
        SELECT 1 FROM information_schema.columns
        WHERE table_schema = current_schema() AND table_name = 'departments' AND column_name = 'description'
    ) THEN
        ALTER TABLE departments ALTER COLUMN description DROP NOT NULL;
    END IF;
END $$;
CREATE UNIQUE INDEX IF NOT EXISTS idx_departments_slug ON departments (slug);

-- department_id is optional: an announcement can concern the whole university.
-- If a department is deleted, its announcements are kept (SET NULL).
-- The optional image is stored in the database (BYTEA) so that it survives
-- container recreation locally AND on Render, whose disk is ephemeral.
CREATE TABLE IF NOT EXISTS announcements (
    id            SERIAL       PRIMARY KEY,
    title         VARCHAR(200) NOT NULL,
    content       TEXT         NOT NULL,
    category      VARCHAR(80)  NOT NULL DEFAULT 'Announcements',
    department_id INTEGER      REFERENCES departments(id) ON DELETE SET NULL,
    published_at  DATE         NOT NULL DEFAULT CURRENT_DATE,
    image_data    BYTEA,
    image_mime    VARCHAR(30),
    -- who may read it: everybody, signed-in students only, or signed-in teachers only
    audience      VARCHAR(10)  NOT NULL DEFAULT 'public'
                  CHECK (audience IN ('public', 'student', 'teacher')),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);

-- Upgrade announcement tables created by the original schema.
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS category VARCHAR(80) NOT NULL DEFAULT 'Announcements';
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS published_at DATE;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS image_data BYTEA;
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS image_mime VARCHAR(30);
ALTER TABLE announcements ADD COLUMN IF NOT EXISTS audience VARCHAR(10) NOT NULL DEFAULT 'public'
    CHECK (audience IN ('public', 'student', 'teacher'));
UPDATE announcements SET published_at = created_at::date WHERE published_at IS NULL;
ALTER TABLE announcements ALTER COLUMN published_at SET DEFAULT CURRENT_DATE;
ALTER TABLE announcements ALTER COLUMN published_at SET NOT NULL;

-- Administrator account(s): the password is stored hashed, never in clear text.
-- Created by init_db.py (ADMIN_USERNAME / ADMIN_PASSWORD) or create_admin.py.
-- role: 'admin' manages content; 'student' and 'teacher' are self-registered
-- accounts that can read the announcements reserved for their group.
CREATE TABLE IF NOT EXISTS users (
    id            SERIAL       PRIMARY KEY,
    username      VARCHAR(50)  NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role          VARCHAR(10)  NOT NULL DEFAULT 'student'
                  CHECK (role IN ('admin', 'student', 'teacher')),
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT now()
);
-- Upgrade of a database created before roles existed (no-op otherwise).
ALTER TABLE users ADD COLUMN IF NOT EXISTS role VARCHAR(10) NOT NULL DEFAULT 'student'
    CHECK (role IN ('admin', 'student', 'teacher'));

-- Remembers that the sample data was loaded once, so announcements deleted by
-- the administrator are never re-created at the next restart.
CREATE TABLE IF NOT EXISTS app_meta (
    key   VARCHAR(50) PRIMARY KEY,
    value TEXT        NOT NULL
);

-- Announcements are always displayed from newest to oldest.
CREATE INDEX IF NOT EXISTS idx_announcements_published
    ON announcements (published_at DESC, id DESC);

-- =====================================================================
-- Sample data (fictional)
-- =====================================================================

-- The seven departments of the Faculty of Sciences. The first five keep the
-- illustrations in static/images/departments/; the last two use a campus photo.
INSERT INTO departments (slug, name_en, name_fr, name_ar, description_en, description_fr, description_ar, image_url) VALUES
 ('mathematics', 'Mathematics', 'Mathématiques', 'الرياضيات',
  'Pure and applied mathematics: algebra, analysis, probability and statistics, with strong links to computer science and engineering.',
  'Mathématiques pures et appliquées : algèbre, analyse, probabilités et statistiques, avec des liens étroits avec l’informatique et l’ingénierie.',
  'رياضيات بحتة وتطبيقية: الجبر والتحليل والاحتمالات والإحصاء، مع روابط وثيقة بالإعلام الآلي والهندسة.',
  NULL),
 ('computer-science', 'Computer Science', 'Informatique', 'الإعلام الآلي',
  'Software development, databases, networks, artificial intelligence and data science, from bachelor''s to master''s level.',
  'Développement logiciel, bases de données, réseaux, intelligence artificielle et science des données, de la licence au master.',
  'تطوير البرمجيات وقواعد البيانات والشبكات والذكاء الاصطناعي وعلوم البيانات، من الليسانس إلى الماستر.',
  NULL),
 ('physics', 'Physics', 'Physique', 'الفيزياء',
  'Classical and modern physics: mechanics, electromagnetism, optics, solid-state physics and materials, with practical laboratory work.',
  'Physique classique et moderne : mécanique, électromagnétisme, optique, physique du solide et matériaux, avec des travaux pratiques en laboratoire.',
  'الفيزياء الكلاسيكية والحديثة: الميكانيك والكهرومغناطيسية والبصريات وفيزياء الجوامد والمواد، مع أعمال تطبيقية في المخبر.',
  NULL),
 ('chemistry', 'Chemistry', 'Chimie', 'الكيمياء',
  'General, organic and analytical chemistry, physical chemistry and materials, with laboratory training and links to industry.',
  'Chimie générale, organique et analytique, chimie physique et matériaux, avec formation en laboratoire et liens avec l’industrie.',
  'الكيمياء العامة والعضوية والتحليلية والفيزيائية والمواد، مع تكوين مخبري وروابط مع الصناعة.',
  NULL),
 ('biology', 'Biology', 'Biologie', 'علم الأحياء',
  'Cell biology, microbiology, biochemistry, genetics and ecology, with fieldwork and laboratory practice.',
  'Biologie cellulaire, microbiologie, biochimie, génétique et écologie, avec travaux de terrain et de laboratoire.',
  'بيولوجيا الخلية والأحياء الدقيقة والكيمياء الحيوية والوراثة والبيئة، مع أعمال ميدانية ومخبرية.',
  NULL),
 ('agronomy', 'Agronomy', 'Agronomie', 'العلوم الفلاحية',
  'Plant production, soil science, food science and sustainable agriculture, with practical training and field visits.',
  'Production végétale, science du sol, sciences alimentaires et agriculture durable, avec formation pratique et visites de terrain.',
  'الإنتاج النباتي وعلوم التربة وعلوم الأغذية والفلاحة المستدامة، مع تكوين تطبيقي وزيارات ميدانية.',
  'images/campus-view.jpg'),
 ('staps', 'Physical Education and Sports Sciences (STAPS)',
  'Sciences et techniques des activités physiques et sportives (STAPS)',
  'علوم وتقنيات النشاطات البدنية والرياضية',
  'Physical and sports education and sports training, combining science, teaching methods and practical sessions.',
  'Éducation physique et sportive et entraînement sportif, alliant science, méthodes d’enseignement et séances pratiques.',
  'التربية البدنية والرياضية والتدريب الرياضي، تجمع بين العلم وطرائق التدريس والحصص التطبيقية.',
  'images/campus-view.jpg')
ON CONFLICT (slug) DO NOTHING;

-- Sample announcements (fictional, written in the tone of official university
-- notices). Loaded once only (see app_meta).
INSERT INTO announcements (title, content, category, department_id, audience, published_at, created_at, updated_at)
SELECT v.title, v.content, v.category,
       (SELECT id FROM departments WHERE slug = v.dept), v.audience,
       current_date - v.days, now() - v.days * interval '1 day', now() - v.days * interval '1 day'
FROM (VALUES
 ('Call for applications: short-term mobility programme abroad 2027',
  'The University informs teacher-researchers and doctoral students that the call for applications for the short-term mobility programme abroad is now open. Application files (form, acceptance letter from the host institution and evaluation grid) must be submitted to the Vice-Rectorate for External Relations before 20 December 2026.',
  'Announcements', NULL::varchar, 3, 'teacher'),
 ('PhD thesis defence (third cycle): Mathematics',
  'The Department of Mathematics announces the PhD thesis defence of Mr. Yacine Merabet, entitled "Numerical Methods for Partial Differential Equations: Convergence and Applications". The defence is open to the public and will take place on 9 December 2026 at 10:00 in the Faculty of Sciences conference hall.',
  'Events', 'mathematics', 6, 'public'),
 ('Notice of consultation No. 14/UMBB/2026: purchase of IT equipment',
  'The University is launching a consultation for the purchase of IT equipment for post-graduate training. The specifications are available from the general resources department. Bids must be submitted in a sealed envelope before 14 December 2026 at 12:00.',
  'Announcements', NULL, 10, 'public'),
 ('Scientific day: artificial intelligence and data processing',
  'The Computer Science department is organising a scientific day on artificial intelligence and data processing. The programme includes keynote talks, presentations of doctoral research and hands-on workshops. Free entry for students and teachers, subject to available seats.',
  'Events', 'computer-science', 15, 'public'),
 ('Workshop: laboratory safety and good practice',
  'The Department of Chemistry is organising a workshop on laboratory safety and good practice for bachelor''s and master''s students. Attendance is compulsory for students starting practical work this semester. Registration is handled by the department secretariat.',
  'Academic', 'chemistry', 20, 'student'),
 ('Commemoration of 1 November 1954: cultural programme',
  'To mark the anniversary of the start of the Revolution on 1 November 1954, the University is organising an exhibition, a conference-debate and a ceremony of remembrance. The detailed programme is posted in the faculties and at the central library.',
  'Events', NULL, 26, 'public')
) AS v(title, content, category, dept, days, audience)
WHERE NOT EXISTS (SELECT 1 FROM app_meta WHERE key = 'sample_data_loaded');

INSERT INTO app_meta (key, value) VALUES ('sample_data_loaded', now()::text)
ON CONFLICT (key) DO NOTHING;

-- =====================================================================
-- Demonstration queries (for the report and the oral defence)
-- Commented out so that nothing is printed when the script runs.
-- Run them with:  docker compose exec db psql -U $POSTGRES_USER -d $POSTGRES_DB
-- =====================================================================

-- 1. Departments
--   SELECT id, slug, name_en FROM departments ORDER BY name_en;

-- 2. Announcements, newest first (with their department, if any)
--   SELECT a.id, a.published_at, a.category, a.title, d.name_en AS department
--   FROM announcements a
--   LEFT JOIN departments d ON d.id = a.department_id
--   ORDER BY a.published_at DESC, a.id DESC;

-- 3. Evidence of persistence: row counts before / after a container restart
--   SELECT (SELECT count(*) FROM departments)   AS departments,
--          (SELECT count(*) FROM announcements) AS announcements;

-- 4. Accounts and roles (hashes only, never passwords)
--   SELECT id, username, role, left(password_hash, 20) || '...' AS password_hash FROM users;

-- 5. Announcements by audience
--   SELECT audience, count(*) FROM announcements GROUP BY audience;
