/* ============================================================
   HostelSphere · db.js — PostgreSQL pool, schema, seed, AI heuristics
   Works with any Postgres: Neon, Supabase, Railway, local.
   Set DATABASE_URL, e.g.
   postgres://user:pass@host/dbname?sslmode=require
   ============================================================ */
const { Pool } = require("pg");
const bcrypt = require("bcryptjs");

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || "postgres://hostelsphere:hostelsphere@localhost:5432/hostelsphere",
  ssl: process.env.DATABASE_URL && !process.env.DATABASE_URL.includes("localhost")
    ? { rejectUnauthorized: false } : false,
});

const q = (text, params) => pool.query(text, params);

/* ============================================================
   Shared reference data (single source of truth — used by
   both the AI heuristics below and the API/frontend)
   ============================================================ */
const CATEGORIES = [
  { key: "electrical",   label: "Electrical",     emoji: "⚡", desc: "Wiring, switches, fans, lights, power cuts" },
  { key: "plumbing",     label: "Plumbing & Water", emoji: "🚰", desc: "Leakage, no water, blocked drains, taps, geysers" },
  { key: "furniture",    label: "Furniture",      emoji: "🪑", desc: "Broken beds, chairs, tables, cupboards, locks" },
  { key: "internet",     label: "Internet & WiFi", emoji: "📶", desc: "WiFi down, slow internet, LAN/router issues" },
  { key: "cleanliness",  label: "Cleanliness",    emoji: "🧹", desc: "Housekeeping, garbage, washrooms" },
  { key: "mess",         label: "Mess & Food",    emoji: "🍽️", desc: "Food quality, mess hygiene, timings" },
  { key: "security",     label: "Security",       emoji: "🛡️", desc: "Theft, unauthorized entry, safety concerns" },
  { key: "structural",   label: "Structural",     emoji: "🏚️", desc: "Cracks, ceilings, doors, windows" },
  { key: "pest",         label: "Pest Control",   emoji: "🐜", desc: "Insects, rodents, mosquitoes" },
  { key: "other",        label: "Other",          emoji: "📋", desc: "Anything else" },
];
const CATEGORY_KEYS = CATEGORIES.map(c => c.key);
const PRIORITIES = ["Low", "Medium", "High", "Critical"];
const STATUSES = ["Submitted", "Acknowledged", "In Progress", "Resolved", "Closed", "Reopened"];

/* Hostel blocks A through T, plus a PG block */
const BLOCK_LETTERS = "ABCDEFGHIJKLMNOPQRST".split("");
const HOSTEL_BLOCKS = [
  ...BLOCK_LETTERS.map((l, i) => `Block ${l} (${["Boys", "Girls", "Mixed"][i % 3]})`),
  "PG Block",
];

const MEAL_TYPES = ["Breakfast", "Lunch", "Snacks", "Dinner"];
const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const MESS_TIMINGS = { Breakfast: "7:30 – 9:30 AM", Lunch: "12:30 – 2:30 PM", Snacks: "5:00 – 6:00 PM", Dinner: "8:00 – 10:00 PM" };
const LAUNDRY_ANNUAL_QUOTA = 104; // ~2 washes/week
const LAUNDRY_INFO = "Pickup: Monday, Wednesday & Friday, 8–10 AM at the hostel laundry counter. Clothes are returned within 48 hours. Each student gets 104 washes/year (about 2/week).";
const LEAVE_PROCESS = "Submit a leave/outpass request to your hostel warden at least 24 hours in advance via the hostel office. Emergency leave can be approved directly by the warden on call, day or night.";
const HOSTEL_RULES = [
  "Hostel gates close at 10:30 PM on weekdays and 11:30 PM on weekends — students must be inside by then.",
  "Guests/visitors are allowed in common areas only, 10 AM – 6 PM, and must be signed in at the gate.",
  "Ragging of any kind is strictly prohibited and reported directly to the warden and college administration.",
  "Cooking appliances (induction, heaters, etc.) are not permitted in rooms due to fire safety.",
  "Quiet hours are 10 PM – 6 AM in all blocks.",
  "ID cards must be carried at all times and shown at the gate.",
];

async function migrate() {
  await q(`
  CREATE TABLE IF NOT EXISTS users (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'student',        -- student | staff | admin
    phone TEXT,
    hostel_block TEXT,
    room_number TEXT,
    staff_category TEXT,                          -- for staff: one of CATEGORY_KEYS, or 'general'
    created_at TIMESTAMPTZ DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS complaints (
    id SERIAL PRIMARY KEY,
    student_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hostel_block TEXT NOT NULL,
    room_number TEXT NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'other',
    priority TEXT NOT NULL DEFAULT 'Medium',
    status TEXT NOT NULL DEFAULT 'Submitted',
    image_url TEXT,
    ai_summary TEXT,
    ai_solution TEXT,
    ai_image_tag TEXT,
    ai_source TEXT DEFAULT 'rules',               -- rules | claude
    assigned_staff_id INT REFERENCES users(id) ON DELETE SET NULL,
    rating INT,
    rating_feedback TEXT,
    timeline JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ DEFAULT now(),
    resolved_at TIMESTAMPTZ
  );
  CREATE TABLE IF NOT EXISTS complaint_comments (
    id SERIAL PRIMARY KEY,
    complaint_id INT NOT NULL REFERENCES complaints(id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
  );

  -- Mess menu, day+meal wise, with veg/non-veg/special items and caterer
  CREATE TABLE IF NOT EXISTS mess_menu (
    id SERIAL PRIMARY KEY,
    day_of_week TEXT NOT NULL,
    meal_type TEXT NOT NULL,
    veg_items TEXT,
    non_veg_items TEXT,
    special_items TEXT,
    caterer TEXT,
    updated_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(day_of_week, meal_type)
  );
  CREATE TABLE IF NOT EXISTS menu_suggestions (
    id SERIAL PRIMARY KEY,
    student_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    caterer TEXT,
    message TEXT NOT NULL,
    created_at TIMESTAMPTZ DEFAULT now()
  );

  -- Lost & Found
  CREATE TABLE IF NOT EXISTS lost_found_items (
    id SERIAL PRIMARY KEY,
    reporter_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title TEXT NOT NULL,
    description TEXT,
    image_url TEXT,
    location TEXT,
    status TEXT NOT NULL DEFAULT 'Unclaimed',     -- Unclaimed | Claim Pending | Claimed
    claim_otp TEXT,
    claim_requested_by INT REFERENCES users(id),
    claimed_by INT REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT now(),
    claimed_at TIMESTAMPTZ
  );

  -- Emergency healthcare requests (incl. ambulance booking)
  CREATE TABLE IF NOT EXISTS emergency_requests (
    id SERIAL PRIMARY KEY,
    student_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    type TEXT NOT NULL,                            -- Ambulance | Medical Assistance
    description TEXT,
    hostel_block TEXT,
    room_number TEXT,
    status TEXT NOT NULL DEFAULT 'Requested',       -- Requested | Dispatched | Completed | Cancelled
    created_at TIMESTAMPTZ DEFAULT now(),
    resolved_at TIMESTAMPTZ
  );

  -- Announcements / notices / events
  CREATE TABLE IF NOT EXISTS announcements (
    id SERIAL PRIMARY KEY,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'notice',        -- notice | event
    event_date TIMESTAMPTZ,
    created_by INT REFERENCES users(id),
    created_at TIMESTAMPTZ DEFAULT now()
  );

  -- Room cleaning bookings
  CREATE TABLE IF NOT EXISTS cleaning_bookings (
    id SERIAL PRIMARY KEY,
    student_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    hostel_block TEXT,
    room_number TEXT,
    requested_date DATE NOT NULL,
    status TEXT NOT NULL DEFAULT 'Requested',        -- Requested | Scheduled | Done | Cancelled
    assigned_staff_id INT REFERENCES users(id),
    rating INT,
    feedback TEXT,
    created_at TIMESTAMPTZ DEFAULT now()
  );

  -- Laundry service
  CREATE TABLE IF NOT EXISTS laundry_requests (
    id SERIAL PRIMARY KEY,
    student_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    token_number TEXT UNIQUE,
    clothes_count INT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Given',              -- Given | Washing | Ready | Returned
    given_at TIMESTAMPTZ DEFAULT now(),
    returned_at TIMESTAMPTZ,
    year INT NOT NULL
  );

  -- Polls & voting
  CREATE TABLE IF NOT EXISTS polls (
    id SERIAL PRIMARY KEY,
    question TEXT NOT NULL,
    options JSONB NOT NULL,
    category TEXT NOT NULL DEFAULT 'general',          -- menu | event | facility | general
    created_by INT REFERENCES users(id),
    closes_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT now()
  );
  CREATE TABLE IF NOT EXISTS poll_votes (
    id SERIAL PRIMARY KEY,
    poll_id INT NOT NULL REFERENCES polls(id) ON DELETE CASCADE,
    student_id INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    option_index INT NOT NULL,
    voted_at TIMESTAMPTZ DEFAULT now(),
    UNIQUE(poll_id, student_id)
  );

  -- Help & support contacts
  CREATE TABLE IF NOT EXISTS support_contacts (
    id SERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    role TEXT,
    phone TEXT,
    email TEXT,
    available TEXT
  );

  CREATE INDEX IF NOT EXISTS idx_complaints_student ON complaints(student_id);
  CREATE INDEX IF NOT EXISTS idx_complaints_staff ON complaints(assigned_staff_id);
  CREATE INDEX IF NOT EXISTS idx_complaints_status ON complaints(status);
  CREATE INDEX IF NOT EXISTS idx_comments_complaint ON complaint_comments(complaint_id);
  CREATE INDEX IF NOT EXISTS idx_lostfound_status ON lost_found_items(status);
  CREATE INDEX IF NOT EXISTS idx_laundry_student ON laundry_requests(student_id);
  `);

  // Safe additive migration for databases created before these columns existed.
  await q(`
    ALTER TABLE complaints ADD COLUMN IF NOT EXISTS suggested_staff_id INT REFERENCES users(id);
    ALTER TABLE complaints ADD COLUMN IF NOT EXISTS duplicate_of INT REFERENCES complaints(id);
    ALTER TABLE complaints ADD COLUMN IF NOT EXISTS duplicate_count INT NOT NULL DEFAULT 0;
    ALTER TABLE complaints ADD COLUMN IF NOT EXISTS emergency_flag BOOLEAN NOT NULL DEFAULT false;
  `);
}

/* ============================================================
   AI HEURISTICS — deterministic fallback used whenever no
   ANTHROPIC_API_KEY is configured (or the API call fails), so
   the product always works out of the box.
   ============================================================ */
const CATEGORY_RULES = [
  [/wi[\s-]?fi|internet|\blan\b|router|network|ethernet|broadband|no signal|disconnect(ed|ing)?|buffering/i, "internet"],
  [/leak|leakage|\bwater\b|\btap\b|pipe|drain|flood|seepage|geyser|overflow(ing)?|burst pipe|damp(ness)?|clog(ged)?|sewage/i, "plumbing"],
  [/wir(e|ing)|switch|socket|\bfan\b|\blight\b|bulb|short circuit|spark|electric|power cut|mcb|voltage|no current|trip(ped|ping)?|outlet|extension board|\bfire\b|\bsmoke\b/i, "electrical"],
  [/\bbed\b|chair|\btable\b|cupboard|almirah|furniture|mattress|door lock|hinge|desk|wardrobe|drawer|shelf|wobbly|loose (leg|hinge|screw)/i, "furniture"],
  [/dirty|garbage|trash|\bclean|washroom|toilet|bathroom|\bsmell\b|housekeeping|litter|overflowing bin|stagnant|mold|mould|unclean/i, "cleanliness"],
  [/\bmess\b|\bfood\b|\bmeal\b|canteen|dining|stale|undercooked|overcooked|food poison(ing)?|expired|hair in (the )?food|raw food|cold food|insect in (the )?food/i, "mess"],
  [/crack|ceiling|\broof\b|ventilation|\bwall\b|window pane|glass broken|collapse|sagging|structural|plaster (falling|peeling)/i, "structural"],
  [/theft|stolen|\bsteal\b|intruder|unauthorized|security guard|harass|stalk|molest|ragging|trespass|stranger|unlocked (gate|door)|cctv|missing (item|valuables)/i, "security"],
  [/cockroach|\brats?\b|\bmice\b|mosquito|\binsect|\bpest\b|lizard|bed ?bug|termite|spider|wasp|\bbee\b|\bant(s)?\b|snake/i, "pest"],
];
function heuristicCategory(text) {
  for (const [re, key] of CATEGORY_RULES) if (re.test(text)) return key;
  return "other";
}

/* Deterministic, always-on safety layer: true life-threatening emergencies get
   flagged regardless of category/priority logic (rule-based OR Claude), and
   regardless of whether the AI classifier agrees — this must never depend on
   a probabilistic model alone. A flagged complaint still goes through the
   normal queue, but the student and staff both see an explicit prompt to
   also use the dedicated Emergency page for immediate help. */
const EMERGENCY_RE = /\bfire\b|\bsmoke\b|gas leak|electrocut(ed|ion)?|unconscious|not breathing|chest pain|seizure|severe bleeding|heavy bleeding|suicide|self[\s-]?harm|molest|assault(ed)?|rape|collapsed|choking|overdose|snake bite|drowning/i;

const CRITICAL_RE = /\bfire\b|spark(ing)?|(electric|wire|wiring|socket|switch|current)[^.]{0,15}\bshock|\bshock[^.]{0,15}(electric|wire|wiring|socket|switch|current)|smoke|gas leak|electrocut|(ceiling|roof|building|wall|floor|structure)[^.]{0,25}collaps(e|ing|ed)|collaps(e|ing|ed)[^.]{0,25}(ceiling|roof|building|wall|floor|structure)|ceiling (fall|falling|fell)|molest|assault|unconscious|injur(y|ed)|bleeding|life[\s-]?threat|seizure|choking|drowning|snake bite|suicide|self[\s-]?harm/i;
const HIGH_RE = /flood|no water supply|water[\s-]?logging|short circuit|no power|blocked drain|broken lock|door.*(not|won'?t) lock|intruder|harass|stalk|theft|stolen|exposed wir|ragging|trespass|food poison(ing)?|sewage|gas smell|sagging|plaster (falling|peeling)|structural|glass broken/i;
const MEDIUM_RE = /broken|not working|leak|slow internet|wifi down|stain|\bsmell\b|pest|cockroach|crack|wobbly|loose|damp|mold|mould|expired|stale/i;

function heuristicPriority(text, category) {
  if (CRITICAL_RE.test(text)) return "Critical";
  if (HIGH_RE.test(text)) return "High";
  if (category === "security") return "High";
  if (MEDIUM_RE.test(text)) return "Medium";
  return "Low";
}

function fallbackSummarize(description) {
  const words = description.trim().split(/\s+/);
  if (words.length <= 28) return null; // short enough, no summary needed
  const sentences = description.split(/(?<=[.!?])\s+/).filter(Boolean);
  if (sentences.length <= 1) return words.slice(0, 24).join(" ") + "…";
  return (sentences[0] + " " + sentences[sentences.length - 1]).trim();
}

const SOLUTIONS = {
  electrical: "Assigned to the electrical maintenance team. Please switch off the affected switchboard/appliance and avoid touching exposed wiring until it has been inspected.",
  plumbing: "Assigned to the plumbing team for inspection. If it's actively leaking, please shut the nearest water valve and place a container to contain the water.",
  furniture: "Assigned to the carpentry team for repair or replacement. Please avoid using the damaged item until it has been fixed.",
  internet: "Forwarded to the network admin. Try restarting your router first — if the issue affects the whole floor, it's likely a network-wide outage already being worked on.",
  cleanliness: "Forwarded to the housekeeping staff for cleaning, typically actioned within 24 hours.",
  mess: "Forwarded to the mess committee and caterer for review.",
  security: "Escalated to hostel security and the warden for urgent attention.",
  structural: "Forwarded to the maintenance/civil team for inspection. Please avoid the affected area if it looks unsafe.",
  pest: "Pest control has been notified and will schedule treatment for the affected room/area.",
  other: "Forwarded to the hostel administration for review.",
};

/* ---------- Claude API integration (optional — graceful fallback) ---------- */
async function callClaude({ system, content, messages, maxTokens = 300 }) {
  if (!process.env.ANTHROPIC_API_KEY) return null;
  try {
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": process.env.ANTHROPIC_API_KEY,
        "anthropic-version": "2023-06-01",
      },
      body: JSON.stringify({
        model: "claude-haiku-4-5",
        max_tokens: maxTokens,
        system,
        messages: messages || [{ role: "user", content }],
      }),
    });
    const d = await r.json();
    return d.content?.[0]?.text || null;
  } catch (e) {
    console.log("[ai] Claude call failed:", e.message);
    return null;
  }
}

/* Full triage pipeline for a new complaint: category, priority, summary, solution.
   Always returns a usable result — Claude is used opportunistically on top of
   a deterministic rule-based baseline that never fails. */
async function analyzeComplaint({ title, description }) {
  const text = `${title}. ${description}`;
  let category = heuristicCategory(text);
  let priority = heuristicPriority(text, category);
  let summary = fallbackSummarize(description);
  let solution = SOLUTIONS[category];
  let source = "rules";
  // Always computed independently of Claude/rules category-priority logic —
  // a genuine emergency must never depend solely on a probabilistic model.
  const emergency = EMERGENCY_RE.test(text);

  const aiText = await callClaude({
    system: `You are the AI triage assistant for a hostel complaint system called HostelSphere. Given a student's complaint, categorize it, assess urgency, write a short summary, and suggest a first-response action for maintenance staff. Respond with ONLY compact JSON, no other text: {"category": one of [${CATEGORY_KEYS.join(", ")}], "priority": "Low" | "Medium" | "High" | "Critical", "summary": "1-2 plain sentence summary of the issue", "solution": "1-2 sentence suggested first action for staff"}`,
    content: `Title: ${title}\nDescription: ${description}`,
    maxTokens: 300,
  });
  if (aiText) {
    try {
      const parsed = JSON.parse(aiText.replace(/```json|```/g, "").trim());
      if (CATEGORY_KEYS.includes(parsed.category)) category = parsed.category;
      if (PRIORITIES.includes(parsed.priority)) priority = parsed.priority;
      if (parsed.summary) summary = parsed.summary;
      if (parsed.solution) solution = parsed.solution;
      source = "claude";
    } catch (e) { console.log("[ai] JSON parse failed, using rule-based triage:", e.message); }
  }
  // An emergency always forces Critical, even if Claude (or the rules) judged otherwise.
  if (emergency) priority = "Critical";
  return { category, priority, summary, solution, source, emergency };
}

/* Vision pass on an uploaded photo — optional extra signal, never blocks submission. */
async function analyzeImage(imageUrl) {
  if (!imageUrl || !process.env.ANTHROPIC_API_KEY) return null;
  try {
    const imgRes = await fetch(imageUrl);
    if (!imgRes.ok) return null;
    const buf = Buffer.from(await imgRes.arrayBuffer());
    const mediaType = imgRes.headers.get("content-type") || "image/jpeg";
    const b64 = buf.toString("base64");
    const tag = await callClaude({
      system: "You inspect hostel maintenance photos. In under 12 words, name what's visibly wrong (e.g. 'water leakage under sink', 'broken chair leg', 'exposed wiring near switchboard'). If nothing is visibly wrong, say 'no visible issue'.",
      content: [
        { type: "image", source: { type: "base64", media_type: mediaType, data: b64 } },
        { type: "text", text: "What maintenance issue does this photo show?" },
      ],
      maxTokens: 60,
    });
    return tag ? tag.trim() : null;
  } catch (e) {
    console.log("[ai] image analysis failed:", e.message);
    return null;
  }
}

/* ---------- Smart staff suggestion (informational — does NOT auto-assign) ----------
   Complaints always land unassigned in the matching category queue so every
   staff member in that category (and admin) can see and claim them. This
   function only computes who the *least loaded* matching staff member is,
   so admins get a one-click suggestion instead of the system silently
   grabbing the ticket for one person before anyone else ever sees it. */
async function suggestStaff(category) {
  const { rows } = await q(
    `SELECT u.id, u.name, u.staff_category,
            COUNT(c.id) FILTER (WHERE c.status NOT IN ('Resolved','Closed'))::int AS load
     FROM users u LEFT JOIN complaints c ON c.assigned_staff_id = u.id
     WHERE u.role = 'staff' AND (u.staff_category = $1 OR u.staff_category = 'general')
     GROUP BY u.id
     ORDER BY (u.staff_category = $1) DESC, load ASC
     LIMIT 1`, [category]);
  return rows[0] || null;
}

/* ---------- AI Duplicate Complaint Detection ----------
   If several students report the same underlying issue (e.g. "water
   leakage" or "lift not working") in the same block within a few days,
   merge the new report into the existing ticket instead of spawning an
   unrelated duplicate that splits staff attention. A lightweight keyword
   heuristic always runs; Claude is consulted only for borderline cases
   when configured, to reduce both false merges and missed merges. */
const STOP_WORDS = new Set(["the", "a", "an", "is", "are", "was", "were", "in", "on", "at", "to", "of", "and",
  "or", "but", "it", "this", "that", "i", "we", "our", "my", "have", "has", "had", "been", "be", "with", "for",
  "from", "not", "no", "so", "very", "please", "room", "hostel", "since", "there", "also", "us", "me"]);
function significantWords(text) {
  return new Set((text || "").toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/)
    .filter(w => w.length > 2 && !STOP_WORDS.has(w)));
}
function jaccardSimilarity(a, b) {
  const A = significantWords(a), B = significantWords(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / new Set([...A, ...B]).size;
}

async function findDuplicate({ category, hostel_block, title, description }) {
  const { rows } = await q(
    `SELECT id, title, description FROM complaints
     WHERE category = $1 AND hostel_block = $2 AND status NOT IN ('Resolved','Closed')
       AND created_at > now() - interval '5 days' AND duplicate_of IS NULL
     ORDER BY created_at DESC LIMIT 6`, [category, hostel_block]);
  if (!rows.length) return null;

  const newText = `${title} ${description}`;
  let best = null, bestScore = 0;
  for (const r of rows) {
    const score = jaccardSimilarity(newText, `${r.title} ${r.description}`);
    if (score > bestScore) { bestScore = score; best = r; }
  }
  if (!best) return null;
  if (bestScore >= 0.4) return best.id; // confident keyword-overlap match

  if (bestScore >= 0.15 && process.env.ANTHROPIC_API_KEY) {
    const verdict = await callClaude({
      system: `You determine whether two hostel maintenance complaints describe the SAME underlying physical issue (not just the same category or room type). Respond with ONLY the single word "yes" or "no".`,
      content: `Complaint A: ${best.title} — ${best.description}\nComplaint B: ${title} — ${description}\nSame underlying issue?`,
      maxTokens: 5,
    });
    if (verdict && /yes/i.test(verdict)) return best.id;
  }
  return null;
}

/* ============================================================
   SEED DATA
   ============================================================ */
const DEMO_TITLES = [
  ["Fan not working in room", "The ceiling fan in our room has stopped working completely since yesterday night. It's very hot and we can't sleep properly. Please send someone to check the wiring or replace the fan.", "electrical"],
  ["Water leakage under the wash basin", "There is continuous water leakage under the wash basin in our room's attached bathroom. The floor stays wet all the time and it's starting to smell. This has been going on for 3 days now.", "plumbing"],
  ["Broken chair leg", "One of the study chairs in our room has a broken leg and wobbles dangerously. Someone could fall and get hurt. Requesting a replacement.", "furniture"],
  ["WiFi not working on 2nd floor", "The WiFi has been completely down on the entire 2nd floor since this morning. We have online classes and assignments due today. Please look into it urgently.", "internet"],
  ["Washroom not cleaned for days", "The common washroom on our floor has not been cleaned for the past 4-5 days. It's extremely unhygienic and smells bad. Several students have complained already.", "cleanliness"],
  ["Food quality in mess is poor", "The food served in the mess for the last week has been undercooked and cold by the time it reaches the dining hall. Many students have had stomach issues.", "mess"],
  ["Cockroaches in the room", "There are cockroaches coming out of the kitchen drain area near our room every night. It's a serious hygiene issue and we need pest control as soon as possible.", "pest"],
  ["Ceiling crack getting bigger", "There is a crack on the ceiling of our room that seems to be getting bigger over the past two weeks. We are worried it might collapse. Please send someone to inspect it urgently.", "structural"],
  ["Main door lock is broken", "The main door lock of our room is broken and doesn't lock properly anymore. We are concerned about the safety of our belongings.", "security"],
  ["Geyser not heating water", "The geyser in our bathroom is not heating water at all. It has been cold water only for the past two days, which is a problem in this weather.", "plumbing"],
  ["Exposed wiring near switchboard sparking", "There is exposed wiring near the switchboard in our room and it sparked twice yesterday evening. We are scared to use it and worried about a fire hazard.", "electrical"],
  ["Slow internet during exam week", "Internet speed has been extremely slow across the hostel for the past three days, right during our exam preparation week. We need this fixed quickly.", "internet"],
];

const MESS_MENU_DEFAULTS = {
  Breakfast: { veg: "Idli, Sambar, Coconut Chutney, Tea/Coffee", nonveg: "Boiled Eggs", weekendSpecial: "Masala Dosa + Filter Coffee" },
  Lunch: { veg: "Rice, Dal Fry, Mixed Veg Curry, Curd, Papad", nonveg: "Chicken Curry", weekendSpecial: "Veg Biryani + Raita" },
  Snacks: { veg: "Samosa, Tea/Coffee", nonveg: null, weekendSpecial: "Pav Bhaji" },
  Dinner: { veg: "Chapati, Paneer Butter Masala, Rice, Dal", nonveg: "Egg Curry", weekendSpecial: "Chole Bhature" },
};

async function seed() {
  const { rows } = await q("SELECT COUNT(*)::int AS n FROM users");
  if (rows[0].n > 0) return;
  console.log("[db] Seeding demo data…");
  const hash = (p) => bcrypt.hashSync(p, 10);

  const adminRow = await q(
    "INSERT INTO users (name,email,password,role,phone) VALUES ('Admin','admin@hostelsphere.app',$1,'admin','9999999999') RETURNING id",
    [hash("admin123")]);
  const adminId = adminRow.rows[0].id;

  const staffSeed = [
    ["Ravi Kumar", "electrician@hostelsphere.app", "electrical"],
    ["Suresh Babu", "plumber@hostelsphere.app", "plumbing"],
    ["Manoj Nair", "carpenter@hostelsphere.app", "furniture"],
    ["Priya Sharma", "netadmin@hostelsphere.app", "internet"],
    ["Lakshmi Devi", "housekeeping@hostelsphere.app", "cleanliness"],
    ["Arjun Singh", "security@hostelsphere.app", "security"],
    ["Fatima Begum", "mess@hostelsphere.app", "mess"],
    ["General Warden", "warden@hostelsphere.app", "general"],
  ];
  const staffIds = {};
  for (const [name, email, cat] of staffSeed) {
    const r = await q(
      "INSERT INTO users (name,email,password,role,staff_category,phone) VALUES ($1,$2,$3,'staff',$4,$5) RETURNING id",
      [name, email, hash("staff123"), cat, "90000000" + Object.keys(staffIds).length]);
    staffIds[cat] = r.rows[0].id;
  }

  const studentSeed = [
    ["Aarav Mehta", "student@hostelsphere.app", HOSTEL_BLOCKS[0], "A-204"],
    ["Diya Patel", "diya@hostelsphere.app", HOSTEL_BLOCKS[2], "C-112"],
    ["Karthik Raja", "karthik@hostelsphere.app", HOSTEL_BLOCKS[1], "B-305"],
    ["Sneha Reddy", "sneha@hostelsphere.app", HOSTEL_BLOCKS[3], "D-108"],
  ];
  const studentIds = [];
  for (const [name, email, block, room] of studentSeed) {
    const r = await q(
      "INSERT INTO users (name,email,password,role,hostel_block,room_number,phone) VALUES ($1,$2,$3,'student',$4,$5,$6) RETURNING id",
      [name, email, hash("student123"), block, room, "80000000" + studentIds.length]);
    studentIds.push({ id: r.rows[0].id, block, room });
  }

  // ---- complaints (unassigned — matching category staff can see & claim them) ----
  const STATUS_CYCLE = ["Resolved", "Resolved", "In Progress", "Acknowledged", "Submitted", "Resolved", "Closed", "In Progress"];
  for (let i = 0; i < DEMO_TITLES.length; i++) {
    const [title, description, category] = DEMO_TITLES[i];
    const student = studentIds[i % studentIds.length];
    const priority = heuristicPriority(`${title}. ${description}`, category);
    const status = STATUS_CYCLE[i % STATUS_CYCLE.length];
    const daysAgo = 1 + Math.floor(Math.random() * 20);
    const staffId = status === "Submitted" ? null : (staffIds[category] || staffIds.general);
    const suggestedId = staffIds[category] || staffIds.general;
    const timeline = [{ status: "Submitted", at: new Date(Date.now() - daysAgo * 86400000).toISOString(), note: "Complaint submitted." }];
    if (status !== "Submitted") timeline.push({ status: "Acknowledged", at: new Date(Date.now() - (daysAgo - 1) * 86400000).toISOString(), note: "Claimed by staff." });
    if (["In Progress", "Resolved", "Closed"].includes(status)) timeline.push({ status: "In Progress", at: new Date(Date.now() - Math.max(0, daysAgo - 2) * 86400000).toISOString(), note: "Work started." });
    if (["Resolved", "Closed"].includes(status)) timeline.push({ status: "Resolved", at: new Date(Date.now() - Math.max(0, daysAgo - 3) * 86400000).toISOString(), note: "Issue resolved." });
    if (status === "Closed") timeline.push({ status: "Closed", at: new Date(Date.now() - Math.max(0, daysAgo - 4) * 86400000).toISOString(), note: "Closed after confirmation." });

    const resolvedAt = ["Resolved", "Closed"].includes(status) ? new Date(Date.now() - Math.max(0, daysAgo - 3) * 86400000) : null;
    const r = await q(
      `INSERT INTO complaints (student_id,hostel_block,room_number,title,description,category,priority,status,
         ai_summary,ai_solution,ai_source,assigned_staff_id,suggested_staff_id,timeline,created_at,resolved_at,rating)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'rules',$11,$12,$13,$14,$15,$16) RETURNING id`,
      [student.id, student.block, student.room, title, description, category, priority, status,
       fallbackSummarize(description), SOLUTIONS[category], staffId, suggestedId, JSON.stringify(timeline),
       new Date(Date.now() - daysAgo * 86400000), resolvedAt, ["Resolved", "Closed"].includes(status) ? 4 + (i % 2) : null]);

    if (status !== "Submitted") {
      await q("INSERT INTO complaint_comments (complaint_id,user_id,message) VALUES ($1,$2,$3)",
        [r.rows[0].id, staffId, "We've received your complaint and are looking into it."]);
    }
  }

  // ---- mess menu (full week) ----
  for (const day of DAYS_OF_WEEK) {
    const isWeekend = day === "Saturday" || day === "Sunday";
    for (const meal of MEAL_TYPES) {
      const d = MESS_MENU_DEFAULTS[meal];
      await q(
        `INSERT INTO mess_menu (day_of_week,meal_type,veg_items,non_veg_items,special_items,caterer)
         VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (day_of_week,meal_type) DO NOTHING`,
        [day, meal, d.veg, d.nonveg, isWeekend ? d.weekendSpecial : null,
         isWeekend ? "Spice Route Caterers" : "Hostel Mess Committee"]);
    }
  }
  await q("INSERT INTO menu_suggestions (student_id,caterer,message) VALUES ($1,$2,$3)",
    [studentIds[0].id, "Hostel Mess Committee", "Could we get more variety in breakfast options? Idli every day gets repetitive — maybe rotate with poha or upma."]);

  // ---- lost & found ----
  await q(`INSERT INTO lost_found_items (reporter_id,title,description,location,status) VALUES
    ($1,'Black wallet found near library','Contains a student ID and some cash. Found on the ground near the library entrance.','Library entrance','Unclaimed'),
    ($1,'Blue water bottle','Steel water bottle with a cartoon sticker, left behind in the mess hall.','Mess hall','Unclaimed')`,
    [adminId]);
  await q(`INSERT INTO lost_found_items (reporter_id,title,description,location,status,claimed_by,claimed_at) VALUES
    ($1,'Silver wristwatch','Found near the basketball court.','Basketball court','Claimed',$2,now() - interval '2 days')`,
    [adminId, studentIds[1].id]);

  // ---- announcements ----
  await q(`INSERT INTO announcements (title,body,category,event_date,created_by) VALUES
    ('Cricket World Cup Final — Live Screening','Join us in the common hall for a live screening of the final on the big screen. Snacks will be provided!','event', now() + interval '5 days', $1),
    ('Hostel gates close at 10:30 PM','Reminder: all students must be inside the hostel by 10:30 PM on weekdays and 11:30 PM on weekends. Late entries will need warden approval.','notice', NULL, $1),
    ('Annual fire safety drill this Saturday','A mandatory fire safety drill will be conducted this Saturday at 11 AM. Please cooperate with hostel staff during the drill.','notice', now() + interval '3 days', $1)`,
    [adminId]);

  // ---- support contacts ----
  await q(`INSERT INTO support_contacts (name,role,phone,email,available) VALUES
    ('Hostel Warden Office','Warden','+91-9800000001','warden@hostelsphere.app','9 AM – 9 PM'),
    ('Security / Night Guard','Security','+91-9800000002','security@hostelsphere.app','24/7'),
    ('College Health Center','Medical / Ambulance','+91-9800000003','health@hostelsphere.app','24/7'),
    ('Electrician On-Call','Electrical','+91-9800000004','electrician@hostelsphere.app','8 AM – 8 PM'),
    ('Plumbing On-Call','Plumbing','+91-9800000005','plumber@hostelsphere.app','8 AM – 8 PM'),
    ('Anti-Ragging Helpline','Student Safety','1800-180-5522','helpline@ugc.gov.in','24/7')`);

  // ---- polls ----
  await q(`INSERT INTO polls (question,options,category,created_by,closes_at) VALUES
    ('What should be next Sunday''s special lunch?','["Biryani","Pav Bhaji","Chole Bhature","Fried Rice + Manchurian"]','menu',$1, now() + interval '7 days'),
    ('Which event should we host next month?','["Cultural Night","Sports Tournament","Movie Marathon","Talent Show"]','event',$1, now() + interval '10 days')`,
    [adminId]);

  console.log(`[db] Seeded ${staffSeed.length} staff, ${studentSeed.length} students, ${DEMO_TITLES.length} complaints, mess menu, lost & found, announcements, support contacts, polls.`);
  console.log("[db] Admin: admin@hostelsphere.app/admin123 · Student: student@hostelsphere.app/student123 · Staff e.g. electrician@hostelsphere.app/staff123");
}

async function init() { await migrate(); await seed(); }

module.exports = {
  q, pool, init,
  CATEGORIES, CATEGORY_KEYS, PRIORITIES, STATUSES, HOSTEL_BLOCKS, SOLUTIONS,
  MEAL_TYPES, DAYS_OF_WEEK, MESS_TIMINGS, LAUNDRY_ANNUAL_QUOTA, LAUNDRY_INFO, LEAVE_PROCESS, HOSTEL_RULES,
  heuristicCategory, heuristicPriority, fallbackSummarize,
  analyzeComplaint, analyzeImage, callClaude, suggestStaff, findDuplicate,
};
