# 🏠 HostelSphere — AI Hostel Complaint Management System

Production-grade build: **React (Vite) + Node/Express + PostgreSQL + JWT + Cloudinary + Claude AI**.

## 🔧 Bug fix: staff weren't seeing new complaints
Earlier builds **auto-assigned** every new complaint straight to one staff member the instant it was submitted. That meant it vanished from everyone else's "Queue" tab immediately — if you were looking at any other staff account, you'd never see it. Fixed: **complaints now always land unassigned in the matching category queue**, visible to every staff member in that category (and admin), until someone claims it. The system still computes a smart "suggested" staff member (least-loaded match) for admins to one-click assign, it just no longer silently grabs the ticket before anyone sees it.

## Features
- 🔐 JWT authentication — **student**, **staff** and **admin** roles, self-registration for student/staff
- 🐘 PostgreSQL — auto-migrates and seeds demo data on first boot (safe to re-run on existing databases too)
- 📝 **Complaint submission** with photo, AI categorization/priority/summary/suggested-fix, photo analysis, and **smart staff suggestion** (no more silent auto-assignment — see bug fix above)
- 🧩 **AI Duplicate Complaint Detection** — if several students report the same underlying issue (e.g. "water leakage" or "lift not working") in the same block within a few days, the new report is automatically merged into the existing ticket instead of splitting staff attention. Uses a keyword-overlap heuristic, with Claude as a tie-breaker on borderline cases when configured.
- 🧭 Full status tracking (Submitted → Acknowledged → In Progress → Resolved → Closed), reopen, and star ratings
- 💬 **HostelBot** — now genuinely conversational: carries recent chat history for context, answers are grounded in live data (today's actual mess menu, open complaint counts, upcoming events) rather than static rulebook text, and covers hostel rules, mess timings, laundry, leave/outpass, WiFi troubleshooting, lost & found, cleaning bookings, polls and emergencies — not just complaints FAQs
- 🍽️ **Mess Menu** — full week grid, veg/non-veg/special items, caterer per day, admin-editable, plus a student suggestion/complaint box (caterer-specific)
- 🔎 **Lost & Found** — report a found item with photo, search/browse, and a real **claim-with-OTP** flow: claimant gets a one-time code, staff verifies it in person before marking an item returned
- 🚑 **Emergency Healthcare** — one-tap ambulance/medical assistance requests (pulsing nav button for students), routed to hostel staff with room location; staff/admin get a live queue
- 📢 **Announcements** — events (match screenings, etc.) and notices from the hostel office/warden, admin-managed
- 🧹 **Room Cleaning bookings** — students pick a date, rate the clean afterwards; housekeeping staff manage the queue
- 🧺 **Laundry service** — token-numbered pickups, clothes count, and annual wash-quota tracking (104/year default)
- 🗳️ **Polls & Voting** — vote on weekend menu, hostel events, new facilities; one vote per student per poll, live results
- ☎️ **Help & Support** — phone/email directory (warden, security, health center, category staff, anti-ragging helpline) plus a hostel rules reference
- 📶 Quick WiFi/Internet issue shortcut from the Services hub
- 🏢 **21 hostel blocks** (A through T, plus a PG block)
- 📊 Admin analytics dashboard, staff performance, manual re-assignment, priority override
- 🎨 Hostinger-inspired design system — purple brand accent, animated hover cards throughout (Services hub, features, mess menu, lost & found), two-column hero with a live mockup card, FAQ accordion, structured footer

## Project structure
```
hostelsphere-fullstack/
├── server/          Express API (index.js) + Postgres layer & AI logic (db.js)
└── client/          React app (Vite) → builds to client/dist, served by Express
    └── src/pages/    landing, auth, student, staff, admin, hub, mess, lostfound,
                       emergency, announcements, cleaning, laundry, polls, support
```

## Run locally
Needs Node 18+ and a Postgres database.

```bash
npm run build     # installs client+server deps and builds the React app
DATABASE_URL=postgres://user:pass@localhost:5432/hostelsphere npm start
# → http://localhost:3000
```
For frontend development with hot reload: `cd client && npm run dev` (proxies `/api` to :3000).

**Demo accounts (seeded automatically):**
| Role | Email | Password |
|---|---|---|
| Admin | admin@hostelsphere.app | admin123 |
| Student | student@hostelsphere.app | student123 |
| Staff — Electrical | electrician@hostelsphere.app | staff123 |
| Staff — Plumbing | plumber@hostelsphere.app | staff123 |
| Staff — Furniture | carpenter@hostelsphere.app | staff123 |
| Staff — Internet | netadmin@hostelsphere.app | staff123 |
| Staff — Cleanliness | housekeeping@hostelsphere.app | staff123 |
| Staff — Security | security@hostelsphere.app | staff123 |
| Staff — Mess | mess@hostelsphere.app | staff123 |
| Staff — General/Warden | warden@hostelsphere.app | staff123 |

New students and staff can also self-register from the login page.

## Environment variables
| Var | Required | What it does |
|---|---|---|
| `DATABASE_URL` | ✅ | Postgres connection string |
| `JWT_SECRET` | ✅ in production | Signs auth tokens — any long random string |
| `ANTHROPIC_API_KEY` | optional | Enables real Claude AI triage, photo analysis, duplicate-detection tie-breaking and chatbot; without it, a deterministic rule-based engine handles everything |
| `CLOUDINARY_URL` | optional | Enables photo uploads; without it, the photo field is simply skipped |
| `PORT` | set by host | Server port (default 3000) |

## Going live (all free tiers)

**1. Database — Neon (neon.tech)**
Sign up → Create project → copy the connection string (starts `postgres://...neon.tech/...?sslmode=require`). That's your `DATABASE_URL`.

**2. AI — Anthropic (console.anthropic.com)**
Create an API key and set `ANTHROPIC_API_KEY`. Without it, HostelSphere still fully works using its built-in rule-based triage engine.

**3. Images — Cloudinary (cloudinary.com)**
Sign up free → Dashboard shows your `CLOUDINARY_URL` (format `cloudinary://key:secret@cloudname`).

**4. Hosting — Render (render.com)**
Push this folder to GitHub, then: New → Web Service → select repo →
- Build command: `npm run build`
- Start command: `npm start`
- Add the environment variables above
- Instance: Free

## How the AI triage works
1. A deterministic keyword-rule engine (in `server/db.js`) always runs first and guarantees a category, priority, and suggested action — the app never depends on an external API to function.
2. If `ANTHROPIC_API_KEY` is set, the same complaint is sent to Claude with a structured-JSON prompt; a valid response upgrades the category/priority/summary/solution with a more nuanced read of the text.
3. If a photo was attached and Claude is configured, the image is sent to Claude's vision endpoint to describe the visible issue in a few words — shown to staff as an extra signal alongside the text-based triage.
4. A keyword-overlap check searches for existing open complaints in the same category and block from the last 5 days. A strong match merges the new report into the existing ticket (AI duplicate detection); a borderline match is confirmed with a quick Claude yes/no call when configured.
5. A "suggested" staff member (least-loaded match) is computed and shown to admins — but complaints are **never** silently pre-assigned; every matching staff member sees new tickets in their queue until one claims it.

## API overview
```
POST /api/auth/register · /api/auth/login · GET /api/auth/me
GET  /api/meta

POST /api/upload                                        (any logged-in role, Cloudinary)

POST /api/complaints                                    (student — runs AI triage + duplicate detection)
GET  /api/complaints/mine                                (student)
GET  /api/complaints/:id                                 (owner / assigned staff / admin)
POST /api/complaints/:id/comments
POST /api/complaints/:id/reopen                          (student)
POST /api/complaints/:id/feedback                        (student — star rating)

GET  /api/staff/queue · /api/staff/mine                  (staff)
POST /api/staff/complaints/:id/claim                     (staff)
PUT  /api/staff/complaints/:id/status                     (staff/admin)

GET  /api/admin/complaints                                (admin — filterable)
PUT  /api/admin/complaints/:id/assign · /priority          (admin)
GET  /api/admin/analytics                                  (admin)
GET  /api/admin/staff · POST /api/admin/staff               (admin)

GET  /api/mess/menu · PUT /api/mess/menu (admin)          POST/GET /api/mess/suggestions
GET/POST /api/lostfound · GET /api/lostfound/:id
POST /api/lostfound/:id/claim · POST /api/lostfound/:id/verify (staff/admin, OTP)
POST /api/emergency · GET /api/emergency/mine (student)    GET /api/emergency · PUT /api/emergency/:id/status (staff/admin)
GET/POST/DELETE /api/announcements (admin manages)
POST /api/cleaning · GET /api/cleaning/mine · POST /api/cleaning/:id/rate (student)
GET /api/cleaning · PUT /api/cleaning/:id/status (staff/admin)
POST /api/laundry · GET /api/laundry/mine (student)        GET /api/laundry · PUT /api/laundry/:id/status (staff/admin)
GET/POST /api/polls · POST /api/polls/:id/vote (student)
GET/POST/DELETE /api/support-contacts (admin manages)

POST /api/chat                                            (HostelBot — conversational, data-grounded)
```


## Run locally
Needs Node 18+ and a Postgres database.

```bash
npm run build     # installs client+server deps and builds the React app
DATABASE_URL=postgres://user:pass@localhost:5432/hostelsphere npm start
# → http://localhost:3000
```
For frontend development with hot reload: `cd client && npm run dev` (proxies `/api` to :3000).

**Demo accounts (seeded automatically):**
| Role | Email | Password |
|---|---|---|
| Admin | admin@hostelsphere.app | admin123 |
| Student | student@hostelsphere.app | student123 |
| Staff — Electrical | electrician@hostelsphere.app | staff123 |
| Staff — Plumbing | plumber@hostelsphere.app | staff123 |
| Staff — Furniture | carpenter@hostelsphere.app | staff123 |
| Staff — Internet | netadmin@hostelsphere.app | staff123 |
| Staff — Cleanliness | housekeeping@hostelsphere.app | staff123 |
| Staff — Security | security@hostelsphere.app | staff123 |
| Staff — Mess | mess@hostelsphere.app | staff123 |
| Staff — General/Warden | warden@hostelsphere.app | staff123 |

New students and staff can also self-register from the login page.

## Environment variables
| Var | Required | What it does |
|---|---|---|
| `DATABASE_URL` | ✅ | Postgres connection string |
| `JWT_SECRET` | ✅ in production | Signs auth tokens — any long random string |
| `ANTHROPIC_API_KEY` | optional | Enables real Claude AI triage, photo analysis and chatbot; without it, a deterministic rule-based engine handles everything |
| `CLOUDINARY_URL` | optional | Enables photo uploads; without it, the photo field is simply skipped |
| `PORT` | set by host | Server port (default 3000) |

## Going live (all free tiers)

**1. Database — Neon (neon.tech)**
Sign up → Create project → copy the connection string (starts `postgres://...neon.tech/...?sslmode=require`). That's your `DATABASE_URL`.

**2. AI — Anthropic (console.anthropic.com)**
Create an API key and set `ANTHROPIC_API_KEY`. Without it, HostelSphere still fully works using its built-in rule-based triage engine.

**3. Images — Cloudinary (cloudinary.com)**
Sign up free → Dashboard shows your `CLOUDINARY_URL` (format `cloudinary://key:secret@cloudname`).

**4. Hosting — Render (render.com)**
Push this folder to GitHub, then: New → Web Service → select repo →
- Build command: `npm run build`
- Start command: `npm start`
- Add the environment variables above
- Instance: Free

## How the AI triage works
1. A deterministic keyword-rule engine (in `server/db.js`) always runs first and guarantees a category, priority, and suggested action — the app never depends on an external API to function.
2. If `ANTHROPIC_API_KEY` is set, the same complaint is sent to Claude with a structured-JSON prompt; a valid response upgrades the category/priority/summary/solution with a more nuanced read of the text.
3. If a photo was attached and Claude is configured, the image is sent to Claude's vision endpoint to describe the visible issue in a few words — shown to staff as an extra signal alongside the text-based triage.
4. New complaints are auto-assigned to the least-loaded staff member matching the detected category (falling back to General/Warden staff).

## API overview
```
POST /api/auth/register · /api/auth/login · GET /api/auth/me
GET  /api/meta

POST /api/upload                                        (any logged-in role, Cloudinary)

POST /api/complaints                                    (student — runs AI triage)
GET  /api/complaints/mine                                (student)
GET  /api/complaints/:id                                 (owner / assigned staff / admin)
POST /api/complaints/:id/comments
POST /api/complaints/:id/reopen                          (student)
POST /api/complaints/:id/feedback                        (student — star rating)

GET  /api/staff/queue · /api/staff/mine                  (staff)
POST /api/staff/complaints/:id/claim                     (staff)
PUT  /api/staff/complaints/:id/status                     (staff/admin)

GET  /api/admin/complaints                                (admin — filterable)
PUT  /api/admin/complaints/:id/assign · /priority          (admin)
GET  /api/admin/analytics                                  (admin)
GET  /api/admin/staff · POST /api/admin/staff               (admin)

POST /api/chat                                            (HostelBot FAQ assistant)
```
