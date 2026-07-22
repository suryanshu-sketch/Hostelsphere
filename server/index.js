/* ============================================================
   HostelSphere · server/index.js
   Express + PostgreSQL + JWT + Cloudinary + Claude AI
   Roles: student · staff · admin
   Env vars:
     DATABASE_URL          Postgres connection string (Neon/Supabase)
     JWT_SECRET            any long random string
     CLOUDINARY_URL        cloudinary://key:secret@cloud   (optional)
     ANTHROPIC_API_KEY     enables real AI triage, vision, duplicate-detection & chatbot (optional → rule-based demo mode)
     PORT                  set by host (Render)
   ============================================================ */
    const path = require("path");
require("dotenv").config({
  path: path.join(__dirname, ".env"),
});
const express = require("express");
const cors = require("cors");
// const path = require("path");
const jwt = require("jsonwebtoken");
const bcrypt = require("bcryptjs");
const multer = require("multer");
const {
  q, init, CATEGORIES, CATEGORY_KEYS, PRIORITIES, STATUSES, HOSTEL_BLOCKS, SOLUTIONS,
  MEAL_TYPES, DAYS_OF_WEEK, MESS_TIMINGS, LAUNDRY_ANNUAL_QUOTA, LAUNDRY_INFO, LEAVE_PROCESS, HOSTEL_RULES,
  analyzeComplaint, analyzeImage, callClaude, suggestStaff, findDuplicate,
} = require("./db");

const JWT_SECRET = process.env.JWT_SECRET || "dev-secret-change-me";
const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));

/* ---------- Cloudinary (optional) ---------- */
let cloudinary = null;
if (process.env.CLOUDINARY_URL) {
  cloudinary = require("cloudinary").v2;
  console.log("[img] Cloudinary uploads enabled");
}
if (process.env.ANTHROPIC_API_KEY) console.log("[ai] Claude AI triage, vision, duplicate-detection & chatbot enabled");
else console.log("[ai] No ANTHROPIC_API_KEY — running rule-based AI demo mode");
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

/* ---------- Auth helpers ---------- */
const sign = (u) => jwt.sign({ id: u.id, role: u.role, name: u.name }, JWT_SECRET, { expiresIn: "7d" });
async function auth(req, res, next) {
  try {
    const token = (req.headers.authorization || "").replace("Bearer ", "");
    const payload = jwt.verify(token, JWT_SECRET);
    const { rows } = await q(
      "SELECT id,name,email,role,phone,hostel_block,room_number,staff_category FROM users WHERE id=$1", [payload.id]);
    if (!rows[0]) throw new Error();
    req.user = rows[0];
    next();
  } catch { res.status(401).json({ error: "Please log in first." }); }
}
const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: "Not allowed for your account type." });

function pushTimeline(timeline, status, note) {
  return [...(timeline || []), { status, at: new Date().toISOString(), note }];
}

/* ============================================================
   AUTH — JWT signup/login (role: student or staff; admin is seeded)
   ============================================================ */
app.post("/api/auth/register", async (req, res) => {
  const { name, email, password, role, phone, hostel_block, room_number, staff_category } = req.body || {};
  if (!name || !email || !password) return res.status(400).json({ error: "Name, email and password are required." });
  if (password.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters." });
  const r = role === "staff" ? "staff" : "student";
  if (r === "student" && (!hostel_block || !room_number))
    return res.status(400).json({ error: "Hostel block and room number are required for students." });
  if (r === "staff" && !staff_category)
    return res.status(400).json({ error: "Please select your maintenance category." });
  try {
    const { rows } = await q(
      `INSERT INTO users (name,email,password,role,phone,hostel_block,room_number,staff_category)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id,name,email,role,phone,hostel_block,room_number,staff_category`,
      [name.trim(), email.toLowerCase().trim(), bcrypt.hashSync(password, 10), r,
       phone || "", r === "student" ? hostel_block : null, r === "student" ? room_number : null,
       r === "staff" ? staff_category : null]);
    res.json({ token: sign(rows[0]), user: rows[0] });
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
    throw e;
  }
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  const { rows } = await q("SELECT * FROM users WHERE email=$1", [(email || "").toLowerCase().trim()]);
  const u = rows[0];
  if (!u || !bcrypt.compareSync(password || "", u.password))
    return res.status(401).json({ error: "Invalid email or password." });
  delete u.password;
  res.json({ token: sign(u), user: u });
});

app.get("/api/auth/me", auth, (req, res) => res.json({ user: req.user }));

/* ============================================================
   META — shared reference data for frontend dropdowns
   ============================================================ */
app.get("/api/meta", (req, res) => {
  res.json({
    categories: CATEGORIES, priorities: PRIORITIES, statuses: STATUSES, hostelBlocks: HOSTEL_BLOCKS,
    mealTypes: MEAL_TYPES, daysOfWeek: DAYS_OF_WEEK, messTimings: MESS_TIMINGS,
    laundryQuota: LAUNDRY_ANNUAL_QUOTA, laundryInfo: LAUNDRY_INFO, leaveProcess: LEAVE_PROCESS, hostelRules: HOSTEL_RULES,
  });
});

/* ============================================================
   IMAGE UPLOAD — Cloudinary
   ============================================================ */
app.post("/api/upload", auth, upload.single("image"), async (req, res) => {
  if (!cloudinary) return res.status(503).json({ error: "Image upload not configured. Set CLOUDINARY_URL, or paste an image URL instead." });
  if (!req.file) return res.status(400).json({ error: "No image file received." });
  const b64 = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
  const result = await cloudinary.uploader.upload(b64, { folder: "hostelsphere" });
  res.json({ url: result.secure_url });
});

/* ============================================================
   COMPLAINTS — student submission + tracking
   ============================================================ */
app.post("/api/complaints", auth, requireRole("student"), async (req, res) => {
  const { title, description, room_number, image_url } = req.body || {};
  if (!title || !description) return res.status(400).json({ error: "Title and description are required." });
  if (description.trim().split(/\s+/).length < 4)
    return res.status(400).json({ error: "Please describe the issue in a bit more detail." });

  const analysis = await analyzeComplaint({ title, description });
  const imageTag = image_url ? await analyzeImage(image_url) : null;
  const roomForRecord = room_number || req.user.room_number;

  // AI duplicate detection — if this looks like the same issue as an existing
  // open ticket in the same block, merge into it instead of creating an
  // unrelated ticket that splits staff attention.
  const masterId = await findDuplicate({ category: analysis.category, hostel_block: req.user.hostel_block, title, description });

  let assignedStaffId = null, status = "Submitted", suggestedStaffId = null, duplicateOf = null;
  const suggestion = await suggestStaff(analysis.category);
  suggestedStaffId = suggestion?.id || null;

  if (masterId) {
    const master = await q("SELECT * FROM complaints WHERE id=$1", [masterId]);
    duplicateOf = masterId;
    assignedStaffId = master.rows[0].assigned_staff_id;
    status = master.rows[0].status;
    await q(
      `UPDATE complaints SET duplicate_count = duplicate_count + 1,
       timeline = timeline || $2::jsonb WHERE id=$1`,
      [masterId, JSON.stringify([{ status: master.rows[0].status, at: new Date().toISOString(),
        note: `Another student reported the same issue — now affecting ${master.rows[0].duplicate_count + 2} student(s) total.` }])]);
  }

  const timeline = duplicateOf
    ? pushTimeline([], "Submitted", "Complaint submitted — automatically merged with an existing matching report in your block.")
    : pushTimeline([], "Submitted", "Complaint submitted and routed to the matching maintenance queue.");

  const { rows } = await q(
    `INSERT INTO complaints
      (student_id,hostel_block,room_number,title,description,category,priority,status,
       image_url,ai_summary,ai_solution,ai_image_tag,ai_source,assigned_staff_id,suggested_staff_id,
       duplicate_of,timeline,emergency_flag)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18)
     RETURNING *`,
    [req.user.id, req.user.hostel_block, roomForRecord, title.trim(), description.trim(),
     analysis.category, analysis.priority, status, image_url || null, analysis.summary, analysis.solution,
     imageTag, analysis.source, assignedStaffId, suggestedStaffId, duplicateOf, JSON.stringify(timeline),
     analysis.emergency || false]);

  res.json(rows[0]);
});

app.get("/api/complaints/mine", auth, requireRole("student"), async (req, res) => {
  const { rows } = await q(
    `SELECT c.*, u.name AS staff_name FROM complaints c LEFT JOIN users u ON u.id = c.assigned_staff_id
     WHERE c.student_id = $1 ORDER BY c.created_at DESC`, [req.user.id]);
  res.json(rows);
});

async function loadComplaintOr404(req, res) {
  const { rows } = await q(
    `SELECT c.*, s.name AS student_name, s.phone AS student_phone, u.name AS staff_name,
            sug.name AS suggested_staff_name, m.title AS duplicate_master_title
     FROM complaints c
     JOIN users s ON s.id = c.student_id
     LEFT JOIN users u ON u.id = c.assigned_staff_id
     LEFT JOIN users sug ON sug.id = c.suggested_staff_id
     LEFT JOIN complaints m ON m.id = c.duplicate_of
     WHERE c.id = $1`, [+req.params.id]);
  if (!rows[0]) { res.status(404).json({ error: "Complaint not found." }); return null; }
  return rows[0];
}

app.get("/api/complaints/:id", auth, async (req, res) => {
  const c = await loadComplaintOr404(req, res);
  if (!c) return;
  const allowed = req.user.role === "admin" || c.student_id === req.user.id || c.assigned_staff_id === req.user.id;
  if (!allowed) return res.status(403).json({ error: "You don't have access to this complaint." });
  const comments = await q(
    `SELECT cc.*, u.name AS author_name, u.role AS author_role FROM complaint_comments cc
     JOIN users u ON u.id = cc.user_id WHERE cc.complaint_id = $1 ORDER BY cc.created_at ASC`, [c.id]);
  res.json({ ...c, comments: comments.rows });
});

app.post("/api/complaints/:id/comments", auth, async (req, res) => {
  const c = await loadComplaintOr404(req, res);
  if (!c) return;
  const allowed = req.user.role === "admin" || c.student_id === req.user.id || c.assigned_staff_id === req.user.id;
  if (!allowed) return res.status(403).json({ error: "You don't have access to this complaint." });
  const { message } = req.body || {};
  if (!message?.trim()) return res.status(400).json({ error: "Comment can't be empty." });
  const { rows } = await q(
    `INSERT INTO complaint_comments (complaint_id,user_id,message) VALUES ($1,$2,$3)
     RETURNING *`, [c.id, req.user.id, message.trim()]);
  const author = await q("SELECT name, role FROM users WHERE id=$1", [req.user.id]);
  res.json({ ...rows[0], author_name: author.rows[0].name, author_role: author.rows[0].role });
});

app.post("/api/complaints/:id/reopen", auth, requireRole("student"), async (req, res) => {
  const c = await loadComplaintOr404(req, res);
  if (!c) return;
  if (c.student_id !== req.user.id) return res.status(403).json({ error: "This isn't your complaint." });
  if (!["Resolved", "Closed"].includes(c.status)) return res.status(400).json({ error: "Only resolved or closed complaints can be reopened." });
  const timeline = pushTimeline(c.timeline, "Reopened", req.body?.reason || "Student reopened — issue not fully fixed.");
  const { rows } = await q(
    "UPDATE complaints SET status='Reopened', timeline=$2, resolved_at=NULL WHERE id=$1 RETURNING *",
    [c.id, JSON.stringify(timeline)]);
  res.json(rows[0]);
});

app.post("/api/complaints/:id/resolve", auth, requireRole("student"), async (req, res) => {
  const c = await loadComplaintOr404(req, res);
  if (!c) return;
  if (c.student_id !== req.user.id) return res.status(403).json({ error: "This isn't your complaint." });
  if (["Resolved", "Closed"].includes(c.status)) return res.status(400).json({ error: "This complaint is already resolved." });
  const timeline = pushTimeline(c.timeline, "Resolved", req.body?.note || "Marked as resolved by the student.");
  const { rows } = await q(
    "UPDATE complaints SET status='Resolved', timeline=$2, resolved_at=NOW() WHERE id=$1 RETURNING *",
    [c.id, JSON.stringify(timeline)]);
  res.json(rows[0]);
});

app.post("/api/complaints/:id/feedback", auth, requireRole("student"), async (req, res) => {
  const c = await loadComplaintOr404(req, res);
  if (!c) return;
  if (c.student_id !== req.user.id) return res.status(403).json({ error: "This isn't your complaint." });
  if (!["Resolved", "Closed"].includes(c.status)) return res.status(400).json({ error: "You can rate a complaint once it's resolved." });
  const rating = +req.body?.rating;
  if (!rating || rating < 1 || rating > 5) return res.status(400).json({ error: "Rating must be 1-5." });
  const { rows } = await q(
    "UPDATE complaints SET rating=$2, rating_feedback=$3 WHERE id=$1 RETURNING *",
    [c.id, rating, req.body?.feedback || null]);
  res.json(rows[0]);
});

/* ============================================================
   STAFF — queue, claim, status updates
   Complaints are NEVER silently pre-assigned: every new complaint lands
   unassigned in the matching category queue so all matching staff (and
   admin) can see it and claim it — this is what "queue" means below.
   ============================================================ */
app.get("/api/staff/queue", auth, requireRole("staff"), async (req, res) => {
  const cat = req.user.staff_category;
  const { rows } = await q(
    `SELECT c.*, s.name AS student_name FROM complaints c JOIN users s ON s.id = c.student_id
     WHERE c.assigned_staff_id IS NULL AND c.status NOT IN ('Resolved','Closed')
       AND ($1 = 'general' OR c.category = $1)
     ORDER BY (CASE c.priority WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END), c.created_at ASC`,
    [cat]);
  res.json(rows);
});

app.get("/api/staff/mine", auth, requireRole("staff"), async (req, res) => {
  const { rows } = await q(
    `SELECT c.*, s.name AS student_name FROM complaints c JOIN users s ON s.id = c.student_id
     WHERE c.assigned_staff_id = $1
     ORDER BY (CASE c.priority WHEN 'Critical' THEN 0 WHEN 'High' THEN 1 WHEN 'Medium' THEN 2 ELSE 3 END), c.created_at DESC`,
    [req.user.id]);
  res.json(rows);
});

app.post("/api/staff/complaints/:id/claim", auth, requireRole("staff"), async (req, res) => {
  const c = await loadComplaintOr404(req, res);
  if (!c) return;
  if (c.assigned_staff_id) return res.status(409).json({ error: "This complaint is already assigned." });
  const timeline = pushTimeline(c.timeline, "Acknowledged", `Claimed by ${req.user.name}.`);
  const { rows } = await q(
    "UPDATE complaints SET assigned_staff_id=$2, status='Acknowledged', timeline=$3 WHERE id=$1 RETURNING *",
    [c.id, req.user.id, JSON.stringify(timeline)]);
  res.json(rows[0]);
});

app.put("/api/staff/complaints/:id/status", auth, requireRole("staff", "admin"), async (req, res) => {
  const c = await loadComplaintOr404(req, res);
  if (!c) return;
  if (req.user.role === "staff" && c.assigned_staff_id !== req.user.id)
    return res.status(403).json({ error: "This complaint isn't assigned to you." });
  const { status, note } = req.body || {};
  if (!STATUSES.includes(status)) return res.status(400).json({ error: "Invalid status." });
  const timeline = pushTimeline(c.timeline, status, note || `Status updated to ${status}.`);
  const resolvedAt = ["Resolved", "Closed"].includes(status) ? new Date() : c.resolved_at;
  const { rows } = await q(
    "UPDATE complaints SET status=$2, timeline=$3, resolved_at=$4 WHERE id=$1 RETURNING *",
    [c.id, status, JSON.stringify(timeline), resolvedAt]);
  res.json(rows[0]);
});

/* ============================================================
   ADMIN — full visibility, assignment, priority override, analytics
   ============================================================ */
app.get("/api/admin/complaints", auth, requireRole("admin"), async (req, res) => {
  const { status, category, priority, block, q: search } = req.query;
  const clauses = [], params = [];
  if (status) { params.push(status); clauses.push(`c.status = $${params.length}`); }
  if (category) { params.push(category); clauses.push(`c.category = $${params.length}`); }
  if (priority) { params.push(priority); clauses.push(`c.priority = $${params.length}`); }
  if (block) { params.push(block); clauses.push(`c.hostel_block = $${params.length}`); }
  if (search) { params.push(`%${search}%`); clauses.push(`(c.title ILIKE $${params.length} OR c.description ILIKE $${params.length})`); }
  const where = clauses.length ? "WHERE " + clauses.join(" AND ") : "";
  const { rows } = await q(
    `SELECT c.*, s.name AS student_name, u.name AS staff_name, sug.name AS suggested_staff_name
     FROM complaints c
     JOIN users s ON s.id = c.student_id
     LEFT JOIN users u ON u.id = c.assigned_staff_id
     LEFT JOIN users sug ON sug.id = c.suggested_staff_id
     ${where} ORDER BY c.created_at DESC LIMIT 300`, params);
  res.json(rows);
});

app.put("/api/admin/complaints/:id/assign", auth, requireRole("admin"), async (req, res) => {
  const c = await loadComplaintOr404(req, res);
  if (!c) return;
  const staffId = +req.body?.staffId;
  const staff = await q("SELECT * FROM users WHERE id=$1 AND role='staff'", [staffId]);
  if (!staff.rows[0]) return res.status(400).json({ error: "Staff member not found." });
  const timeline = pushTimeline(c.timeline, c.status === "Submitted" ? "Acknowledged" : c.status,
    `Assigned to ${staff.rows[0].name} by admin.`);
  const { rows } = await q(
    `UPDATE complaints SET assigned_staff_id=$2, status = CASE WHEN status='Submitted' THEN 'Acknowledged' ELSE status END,
     timeline=$3 WHERE id=$1 RETURNING *`,
    [c.id, staffId, JSON.stringify(timeline)]);
  res.json(rows[0]);
});

app.put("/api/admin/complaints/:id/priority", auth, requireRole("admin"), async (req, res) => {
  const c = await loadComplaintOr404(req, res);
  if (!c) return;
  const { priority } = req.body || {};
  if (!PRIORITIES.includes(priority)) return res.status(400).json({ error: "Invalid priority." });
  const timeline = pushTimeline(c.timeline, c.status, `Priority set to ${priority} by admin.`);
  const { rows } = await q("UPDATE complaints SET priority=$2, timeline=$3 WHERE id=$1 RETURNING *",
    [c.id, priority, JSON.stringify(timeline)]);
  res.json(rows[0]);
});

app.get("/api/admin/staff", auth, requireRole("admin"), async (req, res) => {
  const { rows } = await q(
    `SELECT u.id,u.name,u.email,u.staff_category,u.phone,
            COUNT(c.id) FILTER (WHERE c.status NOT IN ('Resolved','Closed')) AS active_load,
            COUNT(c.id) FILTER (WHERE c.status IN ('Resolved','Closed')) AS resolved_count,
            ROUND(AVG(c.rating) FILTER (WHERE c.rating IS NOT NULL), 2) AS avg_rating
     FROM users u LEFT JOIN complaints c ON c.assigned_staff_id = u.id
     WHERE u.role='staff' GROUP BY u.id ORDER BY u.staff_category`);
  res.json(rows);
});

app.post("/api/admin/staff", auth, requireRole("admin"), async (req, res) => {
  const { name, email, password, staff_category, phone } = req.body || {};
  if (!name || !email || !password || !staff_category) return res.status(400).json({ error: "Name, email, password and category are required." });
  try {
    const { rows } = await q(
      `INSERT INTO users (name,email,password,role,staff_category,phone) VALUES ($1,$2,$3,'staff',$4,$5)
       RETURNING id,name,email,staff_category,phone`,
      [name.trim(), email.toLowerCase().trim(), bcrypt.hashSync(password, 10), staff_category, phone || ""]);
    res.json(rows[0]);
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "An account with this email already exists." });
    throw e;
  }
});

app.get("/api/admin/analytics", auth, requireRole("admin"), async (req, res) => {
  const byCategory = await q(`SELECT category, COUNT(*)::int n FROM complaints GROUP BY category ORDER BY n DESC`);
  const byStatus = await q(`SELECT status, COUNT(*)::int n FROM complaints GROUP BY status`);
  const byPriority = await q(`SELECT priority, COUNT(*)::int n FROM complaints GROUP BY priority`);
  const byBlock = await q(`SELECT hostel_block, COUNT(*)::int n FROM complaints GROUP BY hostel_block ORDER BY n DESC`);
  const trend = await q(
    `SELECT to_char(d::date,'Mon DD') AS day, COALESCE(cnt,0)::int n FROM
       generate_series(CURRENT_DATE - interval '13 days', CURRENT_DATE, interval '1 day') d
       LEFT JOIN (SELECT created_at::date AS dd, COUNT(*) cnt FROM complaints GROUP BY 1) t ON t.dd = d::date
     ORDER BY d`);
  const avgRes = await q(
    `SELECT ROUND(AVG(EXTRACT(EPOCH FROM (resolved_at - created_at)) / 3600)::numeric, 1) AS hrs
     FROM complaints WHERE resolved_at IS NOT NULL`);
  const totals = await q(
    `SELECT COUNT(*)::int total,
            COUNT(*) FILTER (WHERE status NOT IN ('Resolved','Closed'))::int open,
            COUNT(*) FILTER (WHERE status IN ('Resolved','Closed'))::int resolved,
            COUNT(*) FILTER (WHERE priority = 'Critical' AND status NOT IN ('Resolved','Closed'))::int critical_open,
            COUNT(*) FILTER (WHERE duplicate_of IS NOT NULL)::int merged_duplicates,
            ROUND(AVG(rating) FILTER (WHERE rating IS NOT NULL), 2) AS avg_rating
     FROM complaints`);
  res.json({
    totals: totals.rows[0],
    avgResolutionHours: avgRes.rows[0].hrs,
    byCategory: byCategory.rows, byStatus: byStatus.rows, byPriority: byPriority.rows, byBlock: byBlock.rows,
    trend: trend.rows,
  });
});

/* ============================================================
   HELP & SUPPORT CONTACTS
   ============================================================ */
app.get("/api/support-contacts", auth, async (req, res) => {
  const { rows } = await q("SELECT * FROM support_contacts ORDER BY id ASC");
  res.json(rows);
});
app.post("/api/support-contacts", auth, requireRole("admin"), async (req, res) => {
  const { name, role, phone, email, available } = req.body || {};
  if (!name) return res.status(400).json({ error: "Name is required." });
  const { rows } = await q(
    "INSERT INTO support_contacts (name,role,phone,email,available) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [name, role || "", phone || "", email || "", available || ""]);
  res.json(rows[0]);
});
app.delete("/api/support-contacts/:id", auth, requireRole("admin"), async (req, res) => {
  await q("DELETE FROM support_contacts WHERE id=$1", [+req.params.id]);
  res.json({ ok: true });
});

/* ============================================================
   MESS MENU — day/meal grid, veg/non-veg/special, caterer + suggestions
   ============================================================ */
app.get("/api/mess/menu", auth, async (req, res) => {
  const { rows } = await q("SELECT * FROM mess_menu ORDER BY array_position(ARRAY['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'], day_of_week), array_position(ARRAY['Breakfast','Lunch','Snacks','Dinner'], meal_type)");
  res.json(rows);
});
app.put("/api/mess/menu", auth, requireRole("admin"), async (req, res) => {
  const { day_of_week, meal_type, veg_items, non_veg_items, special_items, caterer } = req.body || {};
  if (!DAYS_OF_WEEK.includes(day_of_week) || !MEAL_TYPES.includes(meal_type))
    return res.status(400).json({ error: "Invalid day or meal type." });
  const { rows } = await q(
    `INSERT INTO mess_menu (day_of_week,meal_type,veg_items,non_veg_items,special_items,caterer,updated_at)
     VALUES ($1,$2,$3,$4,$5,$6,now())
     ON CONFLICT (day_of_week,meal_type) DO UPDATE SET
       veg_items=$3, non_veg_items=$4, special_items=$5, caterer=$6, updated_at=now()
     RETURNING *`,
    [day_of_week, meal_type, veg_items || null, non_veg_items || null, special_items || null, caterer || null]);
  res.json(rows[0]);
});
app.post("/api/mess/suggestions", auth, async (req, res) => {
  const { message, caterer } = req.body || {};
  if (!message?.trim()) return res.status(400).json({ error: "Please write your suggestion or feedback." });
  const { rows } = await q(
    "INSERT INTO menu_suggestions (student_id,caterer,message) VALUES ($1,$2,$3) RETURNING *",
    [req.user.id, caterer || null, message.trim()]);
  res.json(rows[0]);
});
app.get("/api/mess/suggestions", auth, requireRole("admin", "staff"), async (req, res) => {
  const { rows } = await q(
    `SELECT ms.*, u.name AS student_name FROM menu_suggestions ms JOIN users u ON u.id = ms.student_id
     ORDER BY ms.created_at DESC LIMIT 200`);
  res.json(rows);
});

/* ============================================================
   LOST & FOUND — upload, search, claim with OTP verification
   ============================================================ */
app.get("/api/lostfound", auth, async (req, res) => {
  const { status, q: search } = req.query;
  const clauses = [], params = [];
  if (status) { params.push(status); clauses.push(`status = $${params.length}`); }
  if (search) { params.push(`%${search}%`); clauses.push(`(title ILIKE $${params.length} OR description ILIKE $${params.length} OR location ILIKE $${params.length})`); }
  const where = clauses.length ? "WHERE " + clauses.join(" AND ") : "";
  const { rows } = await q(`SELECT * FROM lost_found_items ${where} ORDER BY created_at DESC LIMIT 200`, params);
  res.json(rows);
});
app.post("/api/lostfound", auth, async (req, res) => {
  const { title, description, image_url, location } = req.body || {};
  if (!title?.trim()) return res.status(400).json({ error: "Please give the item a short title." });
  const { rows } = await q(
    "INSERT INTO lost_found_items (reporter_id,title,description,image_url,location) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [req.user.id, title.trim(), description || null, image_url || null, location || null]);
  res.json(rows[0]);
});
app.get("/api/lostfound/:id", auth, async (req, res) => {
  const { rows } = await q("SELECT * FROM lost_found_items WHERE id=$1", [+req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: "Item not found." });
  res.json(rows[0]);
});
app.post("/api/lostfound/:id/claim", auth, async (req, res) => {
  const { rows } = await q("SELECT * FROM lost_found_items WHERE id=$1", [+req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: "Item not found." });
  if (rows[0].status !== "Unclaimed") return res.status(409).json({ error: "This item already has a claim in progress or has been claimed." });
  const otp = String(Math.floor(100000 + Math.random() * 900000));
  const upd = await q(
    "UPDATE lost_found_items SET status='Claim Pending', claim_otp=$2, claim_requested_by=$3 WHERE id=$1 RETURNING *",
    [req.params.id, otp, req.user.id]);
  res.json({ ...upd.rows[0], otp }); // OTP only ever returned to the claimant, in this one response
});
app.post("/api/lostfound/:id/verify", auth, requireRole("staff", "admin"), async (req, res) => {
  const { rows } = await q("SELECT * FROM lost_found_items WHERE id=$1", [+req.params.id]);
  if (!rows[0]) return res.status(404).json({ error: "Item not found." });
  if (rows[0].status !== "Claim Pending") return res.status(400).json({ error: "No pending claim on this item." });
  if (String(req.body?.otp) !== rows[0].claim_otp) return res.status(400).json({ error: "OTP doesn't match." });
  const upd = await q(
    "UPDATE lost_found_items SET status='Claimed', claimed_by=claim_requested_by, claimed_at=now(), claim_otp=NULL WHERE id=$1 RETURNING *",
    [req.params.id]);
  res.json(upd.rows[0]);
});

/* ============================================================
   EMERGENCY HEALTHCARE — incl. ambulance booking
   ============================================================ */
app.post("/api/emergency", auth, requireRole("student"), async (req, res) => {
  const { type, description } = req.body || {};
  if (!["Ambulance", "Medical Assistance"].includes(type)) return res.status(400).json({ error: "Invalid emergency type." });
  const { rows } = await q(
    `INSERT INTO emergency_requests (student_id,type,description,hostel_block,room_number)
     VALUES ($1,$2,$3,$4,$5) RETURNING *`,
    [req.user.id, type, description || null, req.user.hostel_block, req.user.room_number]);
  res.json(rows[0]);
});
app.get("/api/emergency/mine", auth, requireRole("student"), async (req, res) => {
  const { rows } = await q("SELECT * FROM emergency_requests WHERE student_id=$1 ORDER BY created_at DESC", [req.user.id]);
  res.json(rows);
});
app.get("/api/emergency", auth, requireRole("staff", "admin"), async (req, res) => {
  const { rows } = await q(
    `SELECT e.*, s.name AS student_name, s.phone AS student_phone FROM emergency_requests e
     JOIN users s ON s.id = e.student_id ORDER BY (status='Requested') DESC, e.created_at DESC LIMIT 200`);
  res.json(rows);
});
app.put("/api/emergency/:id/status", auth, requireRole("staff", "admin"), async (req, res) => {
  const { status } = req.body || {};
  if (!["Requested", "Dispatched", "Completed", "Cancelled"].includes(status)) return res.status(400).json({ error: "Invalid status." });
  const resolvedAt = ["Completed", "Cancelled"].includes(status) ? new Date() : null;
  const { rows } = await q("UPDATE emergency_requests SET status=$2, resolved_at=COALESCE($3,resolved_at) WHERE id=$1 RETURNING *",
    [req.params.id, status, resolvedAt]);
  res.json(rows[0]);
});

/* ============================================================
   ANNOUNCEMENTS — events & notices from hostel office/warden
   ============================================================ */
app.get("/api/announcements", auth, async (req, res) => {
  const { rows } = await q("SELECT a.*, u.name AS created_by_name FROM announcements a LEFT JOIN users u ON u.id=a.created_by ORDER BY created_at DESC LIMIT 100");
  res.json(rows);
});
app.post("/api/announcements", auth, requireRole("admin"), async (req, res) => {
  const { title, body, category, event_date } = req.body || {};
  if (!title?.trim() || !body?.trim()) return res.status(400).json({ error: "Title and body are required." });
  const { rows } = await q(
    "INSERT INTO announcements (title,body,category,event_date,created_by) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [title.trim(), body.trim(), category === "event" ? "event" : "notice", event_date || null, req.user.id]);
  res.json(rows[0]);
});
app.delete("/api/announcements/:id", auth, requireRole("admin"), async (req, res) => {
  await q("DELETE FROM announcements WHERE id=$1", [+req.params.id]);
  res.json({ ok: true });
});

/* ============================================================
   ROOM CLEANING BOOKINGS — with post-clean rating
   ============================================================ */
app.post("/api/cleaning", auth, requireRole("student"), async (req, res) => {
  const { requested_date } = req.body || {};
  if (!requested_date) return res.status(400).json({ error: "Please choose a date." });
  const { rows } = await q(
    "INSERT INTO cleaning_bookings (student_id,hostel_block,room_number,requested_date) VALUES ($1,$2,$3,$4) RETURNING *",
    [req.user.id, req.user.hostel_block, req.user.room_number, requested_date]);
  res.json(rows[0]);
});
app.get("/api/cleaning/mine", auth, requireRole("student"), async (req, res) => {
  const { rows } = await q("SELECT * FROM cleaning_bookings WHERE student_id=$1 ORDER BY created_at DESC", [req.user.id]);
  res.json(rows);
});
app.post("/api/cleaning/:id/rate", auth, requireRole("student"), async (req, res) => {
  const { rating, feedback } = req.body || {};
  const r = +rating;
  if (!r || r < 1 || r > 5) return res.status(400).json({ error: "Rating must be 1-5." });
  const { rows } = await q(
    "UPDATE cleaning_bookings SET rating=$2, feedback=$3 WHERE id=$1 AND student_id=$4 RETURNING *",
    [req.params.id, r, feedback || null, req.user.id]);
  if (!rows[0]) return res.status(404).json({ error: "Booking not found." });
  res.json(rows[0]);
});
app.get("/api/cleaning", auth, requireRole("staff", "admin"), async (req, res) => {
  const { rows } = await q(
    `SELECT cb.*, s.name AS student_name FROM cleaning_bookings cb JOIN users s ON s.id=cb.student_id
     ORDER BY (status='Requested') DESC, requested_date ASC LIMIT 200`);
  res.json(rows);
});
app.put("/api/cleaning/:id/status", auth, requireRole("staff", "admin"), async (req, res) => {
  const { status } = req.body || {};
  if (!["Requested", "Scheduled", "Done", "Cancelled"].includes(status)) return res.status(400).json({ error: "Invalid status." });
  const { rows } = await q(
    "UPDATE cleaning_bookings SET status=$2, assigned_staff_id=COALESCE(assigned_staff_id,$3) WHERE id=$1 RETURNING *",
    [req.params.id, status, req.user.role === "staff" ? req.user.id : null]);
  res.json(rows[0]);
});

/* ============================================================
   LAUNDRY — token-based pickup, annual wash quota tracking
   ============================================================ */
app.post("/api/laundry", auth, requireRole("student"), async (req, res) => {
  const clothesCount = +req.body?.clothes_count;
  if (!clothesCount || clothesCount < 1) return res.status(400).json({ error: "Please enter how many clothes you're giving." });
  const year = new Date().getFullYear();
  const used = await q("SELECT COUNT(*)::int n FROM laundry_requests WHERE student_id=$1 AND year=$2", [req.user.id, year]);
  if (used.rows[0].n >= LAUNDRY_ANNUAL_QUOTA) return res.status(400).json({ error: `You've used all ${LAUNDRY_ANNUAL_QUOTA} washes for this year.` });
  const ins = await q("INSERT INTO laundry_requests (student_id,clothes_count,year) VALUES ($1,$2,$3) RETURNING id", [req.user.id, clothesCount, year]);
  const token = `LDY${year}-${String(ins.rows[0].id).padStart(5, "0")}`;
  const upd = await q("UPDATE laundry_requests SET token_number=$2 WHERE id=$1 RETURNING *", [ins.rows[0].id, token]);
  res.json(upd.rows[0]);
});
app.get("/api/laundry/mine", auth, requireRole("student"), async (req, res) => {
  const year = new Date().getFullYear();
  const { rows } = await q("SELECT * FROM laundry_requests WHERE student_id=$1 ORDER BY given_at DESC", [req.user.id]);
  const usedThisYear = rows.filter(r => r.year === year).length;
  res.json({ requests: rows, quota: LAUNDRY_ANNUAL_QUOTA, used: usedThisYear, remaining: LAUNDRY_ANNUAL_QUOTA - usedThisYear, year });
});
app.get("/api/laundry", auth, requireRole("staff", "admin"), async (req, res) => {
  const { rows } = await q(
    `SELECT lr.*, u.name AS student_name FROM laundry_requests lr JOIN users u ON u.id=lr.student_id
     ORDER BY (status IN ('Given','Washing')) DESC, given_at DESC LIMIT 300`);
  res.json(rows);
});
app.put("/api/laundry/:id/status", auth, requireRole("staff", "admin"), async (req, res) => {
  const { status } = req.body || {};
  if (!["Given", "Washing", "Ready", "Returned"].includes(status)) return res.status(400).json({ error: "Invalid status." });
  const returnedAt = status === "Returned" ? new Date() : null;
  const { rows } = await q("UPDATE laundry_requests SET status=$2, returned_at=COALESCE($3,returned_at) WHERE id=$1 RETURNING *",
    [req.params.id, status, returnedAt]);
  res.json(rows[0]);
});

/* ============================================================
   POLLS & VOTING
   ============================================================ */
app.get("/api/polls", auth, async (req, res) => {
  const polls = await q("SELECT * FROM polls ORDER BY created_at DESC");
  const out = [];
  for (const p of polls.rows) {
    const votes = await q("SELECT option_index, COUNT(*)::int n FROM poll_votes WHERE poll_id=$1 GROUP BY option_index", [p.id]);
    const counts = p.options.map((_, i) => votes.rows.find(v => v.option_index === i)?.n || 0);
    const mine = req.user.role === "student"
      ? await q("SELECT option_index FROM poll_votes WHERE poll_id=$1 AND student_id=$2", [p.id, req.user.id])
      : { rows: [] };
    out.push({ ...p, counts, totalVotes: counts.reduce((a, b) => a + b, 0), myVote: mine.rows[0]?.option_index ?? null });
  }
  res.json(out);
});
app.post("/api/polls", auth, requireRole("admin"), async (req, res) => {
  const { question, options, category, closes_at } = req.body || {};
  if (!question?.trim() || !Array.isArray(options) || options.length < 2)
    return res.status(400).json({ error: "A poll needs a question and at least 2 options." });
  const { rows } = await q(
    "INSERT INTO polls (question,options,category,created_by,closes_at) VALUES ($1,$2,$3,$4,$5) RETURNING *",
    [question.trim(), JSON.stringify(options), category || "general", req.user.id, closes_at || null]);
  res.json(rows[0]);
});
app.post("/api/polls/:id/vote", auth, requireRole("student"), async (req, res) => {
  const optionIndex = +req.body?.optionIndex;
  const poll = await q("SELECT * FROM polls WHERE id=$1", [req.params.id]);
  if (!poll.rows[0]) return res.status(404).json({ error: "Poll not found." });
  if (poll.rows[0].closes_at && new Date(poll.rows[0].closes_at) < new Date())
    return res.status(400).json({ error: "This poll has closed." });
  if (optionIndex < 0 || optionIndex >= poll.rows[0].options.length) return res.status(400).json({ error: "Invalid option." });
  try {
    await q("INSERT INTO poll_votes (poll_id,student_id,option_index) VALUES ($1,$2,$3)", [req.params.id, req.user.id, optionIndex]);
  } catch (e) {
    if (e.code === "23505") return res.status(409).json({ error: "You've already voted on this poll." });
    throw e;
  }
  res.json({ ok: true });
});

/* ============================================================
   AI CHATBOT — HostelBot. Conversational, data-grounded, and helpful
   across the whole app (rules, mess, laundry, leave, WiFi, complaints),
   not just a canned FAQ script. Claude API if key set, else rule-based.
   ============================================================ */
app.post("/api/chat", async (req, res) => {
  const { message, history } = req.body || {};
  if (!message?.trim()) return res.status(400).json({ error: "Message is required." });
  const qn = message.toLowerCase();

  const totals = await q(
    `SELECT COUNT(*) FILTER (WHERE status NOT IN ('Resolved','Closed'))::int open,
            COUNT(*) FILTER (WHERE priority='Critical' AND status NOT IN ('Resolved','Closed'))::int critical
     FROM complaints`);
  const today = DAYS_OF_WEEK[(new Date().getDay() + 6) % 7]; // getDay() 0=Sun; align to Monday-first
  const todaysMenu = await q("SELECT meal_type, veg_items, non_veg_items, special_items FROM mess_menu WHERE day_of_week=$1 ORDER BY array_position(ARRAY['Breakfast','Lunch','Snacks','Dinner'], meal_type)", [today]);
  const upcoming = await q("SELECT title, category, event_date FROM announcements WHERE category='event' AND (event_date IS NULL OR event_date > now()) ORDER BY created_at DESC LIMIT 2");
  const menuText = todaysMenu.rows.map(m => `${m.meal_type}: ${[m.special_items, m.veg_items, m.non_veg_items].filter(Boolean).join(" / ")}`).join("; ");

  if (process.env.ANTHROPIC_API_KEY) {
    const messages = (Array.isArray(history) ? history.slice(-6) : [])
      .map(h => ({ role: h.role === "user" ? "user" : "assistant", content: h.text }))
      .concat([{ role: "user", content: message }]);
    const answer = await callClaude({
      system: `You are HostelBot, the helpful assistant built into HostelSphere, an AI hostel management system. Be warm, concise (2-5 sentences unless more detail is truly needed), and conversational — never just recite a rulebook. Answer using the LIVE context below when relevant, and otherwise use general good judgment about hostel life. You can help with: filing/tracking complaints, mess menu & timings (${JSON.stringify(MESS_TIMINGS)}), laundry service (${LAUNDRY_INFO}), leave/outpass process (${LEAVE_PROCESS}), hostel rules (${HOSTEL_RULES.join(" ")}), WiFi troubleshooting, lost & found, room cleaning bookings, polls, and emergency/ambulance requests.
Live context right now: ${totals.rows[0].open} complaints open hostel-wide (${totals.rows[0].critical} Critical). Today (${today})'s mess menu: ${menuText || "not set yet"}. Upcoming events: ${upcoming.rows.map(u => u.title).join(", ") || "none scheduled"}.
If asked something you can't verify (e.g. a specific personal request status), say so honestly rather than guessing, and point them to the relevant section of the app. If asked something unrelated to hostel life, gently redirect.`,
      messages,
      maxTokens: 300,
    });
    if (answer) return res.json({ answer, source: "claude" });
  }

  // ---------- rule-based fallback (still conversational, still data-grounded) ----------
  const say = (answer) => res.json({ answer, source: "rules" });

  if (/how.*(submit|file|raise|report|log).*complaint|how do i complain/.test(qn))
    return say("Log in as a student, go to 'Report an Issue', describe the problem (a photo helps), and submit. AI instantly categorizes it, sets a priority, and routes it to the right maintenance queue — you'll see it under 'My Complaints' right away.");
  if (/duplicate|merge|already reported|same issue/.test(qn))
    return say("If several students report the same underlying problem in the same block within a few days, our AI automatically merges the reports into one ticket instead of splitting staff attention — you'll still see your own ticket, just linked to the shared one.");
  if (/status|track|where.*complaint/.test(qn))
    return say(`Open 'My Complaints' to see status for everything you've raised (Submitted → Acknowledged → In Progress → Resolved). Right now there ${totals.rows[0].open === 1 ? "is" : "are"} ${totals.rows[0].open} open complaint${totals.rows[0].open === 1 ? "" : "s"} hostel-wide.`);
  if (/priorit(y|ies)|urgent|critical|severity/.test(qn))
    return say("Complaints are auto-rated Low, Medium, High or Critical from the description — things like sparking wires or flooding jump straight to Critical. Admins can also adjust priority manually.");
  if (/categor(y|ies)|type of complaint/.test(qn))
    return say(`We handle ${CATEGORIES.map(c => c.label).join(", ")}. If nothing fits, pick "Other" — AI will still route it sensibly.`);
  if (/wi[\s-]?fi|internet|network|router/.test(qn))
    return say("First, restart your router and check if it's affecting just you or the whole floor. If it's still down, use the WiFi complaint shortcut with your room number — it's pre-tagged so the network admin sees it immediately.");
  if (/mess|food|menu|breakfast|lunch|dinner|snacks|canteen/.test(qn))
    return say(`Mess timings are Breakfast ${MESS_TIMINGS.Breakfast}, Lunch ${MESS_TIMINGS.Lunch}, Snacks ${MESS_TIMINGS.Snacks}, Dinner ${MESS_TIMINGS.Dinner}. Today's (${today}) menu: ${menuText || "not set yet — check the Mess Menu page"}. You can also leave a suggestion or complaint about the food from the Mess Menu page.`);
  if (/laundry|wash(es)?|clothes/.test(qn))
    return say(LAUNDRY_INFO + " You can check your remaining washes and token numbers on the Laundry page.");
  if (/leave|outpass|permission to leave|go home/.test(qn))
    return say(LEAVE_PROCESS);
  if (/rule|curfew|gate|timing|allowed|ragging/.test(qn))
    return say("Key rules: " + HOSTEL_RULES.slice(0, 3).join(" ") + " Full list is on the Help & Support page.");
  if (/lost|found|missing item/.test(qn))
    return say("Check the Lost & Found page to search reported items or post one you found. To claim something, you'll get a one-time OTP to show hostel staff in person for verification.");
  if (/clean|housekeeping.*book|book.*clean/.test(qn))
    return say("You can book a room cleaning slot from the Room Cleaning page, and rate the service afterwards — that feedback goes straight to the housekeeping team's performance record.");
  if (/emergency|ambulance|health|medical|doctor/.test(qn))
    return say("For a genuine emergency, use the 🚨 Emergency button to request an ambulance or medical assistance instantly — it goes straight to hostel staff and the college health center with your room location. For anything life-threatening, also call the health center directly from the Help & Support page.");
  if (/poll|vote/.test(qn))
    return say("Check the Polls page — you can vote on things like weekend menu choices and upcoming hostel events. One vote per poll per student.");
  if (/reopen/.test(qn))
    return say("If a complaint is marked Resolved or Closed but isn't actually fixed, open it from 'My Complaints' and tap 'Reopen' with a short note — it goes straight back to the team.");
  if (/rat(e|ing)|feedback|review/.test(qn))
    return say("Once a complaint is Resolved, you can rate the fix 1-5 stars — same for room cleaning bookings. It feeds into staff performance tracking.");
  if (/contact|warden|helpline|phone|number/.test(qn))
    return say("The Help & Support page has phone numbers and emails for the warden's office, security, the health center, and category-specific staff — worth bookmarking.");
  return say(`I can help with complaints, mess menu & timings, laundry, leave/outpass, hostel rules, WiFi issues, lost & found, room cleaning, polls, or emergencies. What's up?`);
});

/* ---------- serve built React app ---------- */
const dist = path.join(__dirname, "..", "client", "dist");
app.use(express.static(dist));
app.get(/^(?!\/api).*/, (req, res) => res.sendFile(path.join(dist, "index.html")));

const PORT = process.env.PORT || 3000;
init().then(() => app.listen(PORT, () => console.log(`HostelSphere API + app → http://localhost:${PORT}`)))
  .catch(e => { console.error("[db] failed to init:", e.message); process.exit(1); });
