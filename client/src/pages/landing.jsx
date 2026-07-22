import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { useStore } from "../store.jsx";
import { Accordion, PriorityBadge, Logo } from "../components.jsx";

const FEATURES = [
  { icon: "🤖", tone: "brand", title: "AI Auto-Categorization", text: "Every complaint is instantly sorted into the right category — electrical, plumbing, furniture, internet and more — no manual triage needed." },
  { icon: "🚨", tone: "red", title: "Smart Urgency Detection", text: "Our AI reads the description and flags Critical issues (sparking wires, flooding, safety concerns) so they jump the queue automatically." },
  { icon: "📝", tone: "blue", title: "Instant Summaries", text: "Long, rambling complaints get condensed into a one-line summary for busy staff, without losing the important detail." },
  { icon: "💡", tone: "amber", title: "AI-Suggested Solutions", text: "Staff get a first-response action suggested the moment a ticket lands — cutting down response time on day one." },
  { icon: "📷", tone: "purple", title: "Photo Issue Detection", text: "Upload a photo of the damage and AI vision analysis identifies exactly what's wrong before a technician even arrives." },
  { icon: "💬", tone: "green", title: "24/7 AI Chatbot", text: "HostelBot answers FAQs about submitting complaints, priority levels and status tracking any time of day." },
];

const STEPS = [
  { n: "1", tone: "brand", title: "Report the issue", text: "Students describe the problem in plain language and attach a photo if they have one." },
  { n: "2", tone: "blue", title: "AI triages instantly", text: "Category, priority and a suggested fix are generated in seconds, and the ticket is routed to the right staff." },
  { n: "3", tone: "green", title: "Track it live", text: "Follow every status change from Submitted to Resolved, message staff directly, and rate the fix." },
];

const FAQS = [
  { q: "How does the AI actually categorize a complaint?", a: "A built-in rule engine reads the title and description for keywords (like \"leak\", \"WiFi\", or \"broken chair\") to assign a category and urgency instantly. If an Anthropic API key is configured, Claude re-analyzes the same text for a more nuanced category, priority, summary and suggested fix." },
  { q: "What happens if no AI API key is configured?", a: "Nothing breaks. HostelSphere is designed so the deterministic rule-based engine handles categorization, priority, summaries and suggested actions on its own — Claude just makes it smarter when it's switched on." },
  { q: "Can I attach a photo to my complaint?", a: "Yes — photos upload via Cloudinary, and when Claude AI is enabled, the photo itself is analyzed to help identify exactly what's wrong (e.g. \"water leakage under sink\")." },
  { q: "How is priority level decided?", a: "Descriptions mentioning safety hazards — sparking wires, flooding, security threats — are automatically flagged Critical or High and jump to the top of the staff queue. Admins can always override the priority manually." },
  { q: "Can students message the staff handling their complaint?", a: "Yes — every complaint has a threaded discussion so students and the assigned staff member can go back and forth without leaving the ticket." },
  { q: "What if a resolved complaint isn't actually fixed?", a: "Students can reopen any Resolved or Closed complaint with a short note, which sends it straight back to the assigned staff member." },
];

const TEASERS = [
  { title: "Maintenance", text: "Electrical, plumbing, carpentry & more — fixed fast.", icon: "🔧", tone: "blue", img: "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?w=700&q=75" },
  { title: "Mess & Food", text: "Weekly menus, suggestions, and caterer feedback.", icon: "🍽️", tone: "orange", img: "https://images.unsplash.com/photo-1652862729869-2f4e80c1849d?w=700&q=75" },
  { title: "Cleaning", text: "Book a slot, rate the service afterwards.", icon: "🧹", tone: "green", img: "https://images.unsplash.com/photo-1664008760004-182420e58e7c?w=700&q=75" },
  { title: "Community", text: "Announcements, polls, and hostel life.", icon: "🎉", tone: "brand", img: "https://images.unsplash.com/photo-1768289269971-6171457bed13?w=700&q=75" },
];

/* ---------- Live AI-triage demo (mirrors the same rule-based logic server/db.js
   uses as its no-API-key fallback, so this is a real preview, not a fake mock —
   these regexes are kept identical to server/db.js's CATEGORY_RULES / CRITICAL_RE /
   HIGH_RE / MEDIUM_RE / EMERGENCY_RE) ---------- */
const DEMO_CATEGORY_RULES = [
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
const DEMO_EMERGENCY_RE = /\bfire\b|\bsmoke\b|gas leak|electrocut(ed|ion)?|unconscious|not breathing|chest pain|seizure|severe bleeding|heavy bleeding|suicide|self[\s-]?harm|molest|assault(ed)?|rape|collapsed|choking|overdose|snake bite|drowning/i;
const DEMO_CRITICAL_RE = /\bfire\b|spark(ing)?|(electric|wire|wiring|socket|switch|current)[^.]{0,15}\bshock|\bshock[^.]{0,15}(electric|wire|wiring|socket|switch|current)|smoke|gas leak|electrocut|(ceiling|roof|building|wall|floor|structure)[^.]{0,25}collaps(e|ing|ed)|collaps(e|ing|ed)[^.]{0,25}(ceiling|roof|building|wall|floor|structure)|molest|assault|unconscious|injur(y|ed)|bleeding|seizure|choking|drowning|snake bite|suicide|self[\s-]?harm/i;
const DEMO_HIGH_RE = /flood|no water supply|water[\s-]?logging|short circuit|no power|blocked drain|broken lock|intruder|harass|stalk|theft|stolen|exposed wir|ragging|trespass|food poison(ing)?|sewage|gas smell|sagging|plaster (falling|peeling)|structural|glass broken/i;
const DEMO_MEDIUM_RE = /broken|not working|leak|slow internet|wifi down|stain|\bsmell\b|pest|cockroach|crack|wobbly|loose|damp|mold|mould|expired|stale/i;

function demoTriage(text) {
  let category = "other";
  for (const [re, key] of DEMO_CATEGORY_RULES) if (re.test(text)) { category = key; break; }
  let priority = "Low";
  if (DEMO_CRITICAL_RE.test(text)) priority = "Critical";
  else if (DEMO_HIGH_RE.test(text)) priority = "High";
  else if (category === "security") priority = "High";
  else if (DEMO_MEDIUM_RE.test(text)) priority = "Medium";
  const emergency = DEMO_EMERGENCY_RE.test(text);
  if (emergency) priority = "Critical";
  return { category, priority, emergency };
}

const CATEGORY_TONES = ["brand", "blue", "orange", "green", "purple", "amber", "red", "navy"];
const CATEGORY_PHOTOS = {
  electrical: "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?w=300&q=70",
  plumbing: "https://images.unsplash.com/photo-1503789146722-cf137a3c0fea?w=300&q=70",
  furniture: "https://images.unsplash.com/photo-1555854877-bab0e564b8d5?w=300&q=70",
  internet: "https://images.unsplash.com/photo-1516044734145-07ca8eef8731?w=300&q=70",
  cleanliness: "https://images.unsplash.com/photo-1664008760004-182420e58e7c?w=300&q=70",
  mess: "https://images.unsplash.com/photo-1652862729869-2f4e80c1849d?w=300&q=70",
  security: "https://images.unsplash.com/photo-1643804926339-e94f0a655185?w=300&q=70",
  structural: "https://images.unsplash.com/photo-1694415847950-973e7dcca94d?w=300&q=70",
  other: "https://images.unsplash.com/photo-1552858725-a019f14f0cec?w=300&q=70",
};

function categoryHref(user, key) {
  if (!user) return "/login?tab=register&role=student";
  if (user.role === "admin") return `/admin/complaints?category=${key}`;
  if (user.role === "student") return `/student/new?category=${key}`;
  return "/staff"; // staff already see their own category's queue
}

function collectionHref(user, page) {
  if (!user) return "/login?tab=register&role=student";
  if (page === "/student/new") {
    if (user.role === "admin") return "/admin/complaints";
    if (user.role === "staff") return "/staff";
  }
  return page;
}

const COLLECTIONS = [
  { title: "24/7 Emergency Support", sub: "Instant response", tag: "Health & safety", page: "/emergency", img: "https://images.unsplash.com/photo-1599700403969-f77b3aa74837?w=700&q=75" },
  { title: "Fix It Fast", sub: "10+ issue categories", tag: "Maintenance", page: "/student/new", img: "https://images.unsplash.com/photo-1621905251189-08b45d6a269e?w=700&q=75" },
  { title: "Fresh Weekly Menus", sub: "7-day rotation", tag: "Mess & Food", page: "/mess", img: "https://images.unsplash.com/photo-1652862729869-2f4e80c1849d?w=700&q=75" },
  { title: "Real Hostel Community", sub: "Events & polls", tag: "Community", page: "/announcements", img: "https://images.unsplash.com/photo-1768289269971-6171457bed13?w=700&q=75" },
];

function TriageDemo() {
  const { categoryMeta } = useStore();
  const [text, setText] = useState("");
  const examples = ["WiFi not working on my floor", "Water leaking under the sink", "Broken chair in my room", "Sparking wires near switchboard"];
  const result = text.trim().length > 3 ? demoTriage(text) : null;
  return (
    <div className="triage-demo">
      <div className="triage-demo-head">🤖 Try the AI triage yourself</div>
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Type a hostel issue… e.g. “fan not working”" />
      <div className="triage-chips">
        {examples.map(ex => <button key={ex} type="button" onClick={() => setText(ex)}>{ex}</button>)}
      </div>
      <div className={"triage-result" + (result ? " show" : "")}>
        {result ? (
          <>
            <div className="cc-badges">
              <span className="cat-tag">{categoryMeta(result.category).emoji} {categoryMeta(result.category).label}</span>
              <PriorityBadge priority={result.priority} />
            </div>
            {result.emergency && (
              <p className="triage-emergency">🚨 This reads like a genuine emergency — real submissions like this also get flagged to use the Emergency page directly.</p>
            )}
            <p className="triage-hint">This happens the instant a complaint is submitted — so by the time staff open their queue, it's already sorted by category and urgency, ready to act on.</p>
          </>
        ) : (
          <p className="triage-placeholder">Start typing above, or tap an example, to see instant AI categorization →</p>
        )}
      </div>
    </div>
  );
}

export function Landing() {
  const { user, meta } = useStore();
  const location = useLocation();
  const dashboardPath = user ? (user.role === "student" ? "/student" : user.role === "staff" ? "/staff" : "/admin") : "/login";

  useEffect(() => {
    if (location.hash) {
      const el = document.getElementById(location.hash.slice(1));
      if (el) setTimeout(() => el.scrollIntoView({ behavior: "smooth" }), 50);
    }
  }, [location.hash]);

  return (
    <div className="view">
      {/* ---------- HERO ---------- */}
      <section className="hero3">
        <div className="hero3-overlay" />
        <div className="hero3-inner">
          <Logo onDark size="logo-hero3" />
          <p className="hero3-tag">Complaints, sorted, prioritized and solved — automatically.</p>
          <p className="hero-sub">
            HostelSphere replaces messy WhatsApp groups and lost paper slips with an AI system that categorizes
            every complaint, flags emergencies, and keeps students, staff and wardens on the same page.
          </p>
          <div className="hero-ctas">
            {user
              ? <Link to={dashboardPath} className="btn brand lg">Go to my dashboard</Link>
              : <>
                  <Link to="/login?tab=register&role=student" className="btn brand lg">Report an issue</Link>
                  <Link to="/login" className="btn ghost lg">Staff / Admin login</Link>
                </>}
          </div>
          <div className="hero-stats">
            <div><b>10+</b><span>Issue categories</span></div>
            <div><b>4</b><span>Status stages tracked</span></div>
            <div><b>&lt;30s</b><span>AI triage time</span></div>
          </div>
        </div>
      </section>

      {/* ---------- SERVICES TEASER STRIP ---------- */}
      <section className="wrap teaser-sec">
        <div className="teaser-grid">
          {TEASERS.map(t => (
            <div className={`teaser-card tone-${t.tone}`} key={t.title}>
              <span className="teaser-icon">{t.icon}</span>
              <img className="teaser-photo" src={t.img} alt={t.title} loading="lazy"
                onError={(e) => { e.target.style.display = "none"; }} />
              <div className="teaser-overlay">
                <h4>{t.title}</h4>
                <p>{t.text}</p>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- COLLECTIONS — big photo showcase, incl. Medical Emergency ---------- */}
      <section className="wrap collections-sec">
        <h2 className="sec-title">Explore HostelSphere</h2>
        <p className="sec-sub">The moments that matter most — from a broken fan to a real emergency.</p>
        <div className="collections-grid">
          {COLLECTIONS.map(c => (
            <Link to={collectionHref(user, c.page)} className="collection-card" key={c.title}>
              <img src={c.img} alt={c.title} loading="lazy" onError={(e) => { e.target.style.display = "none"; }} />
              <div className="collection-overlay">
                <span className="collection-tag">{c.tag}</span>
                <h3>{c.title}</h3>
                <p>{c.sub} ›</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* ---------- CATEGORY CIRCLES ---------- */}
      <section className="wrap chip-sec">
        <p className="chip-label">Handles every kind of hostel issue — tap one to report it</p>
        <div className="cat-circle-row">
          {meta.categories.map((c, i) => (
            <Link to={categoryHref(user, c.key)} className="cat-circle-item" key={c.key}>
              <div className="cat-circle-stack">
                <span className="cat-emoji-badge">{c.emoji}</span>
                <div className={`cat-circle tone-${CATEGORY_TONES[i % CATEGORY_TONES.length]}`}>
                  {CATEGORY_PHOTOS[c.key] && (
                    <img src={CATEGORY_PHOTOS[c.key]} alt="" onError={(e) => { e.target.style.display = "none"; }} />
                  )}
                </div>
              </div>
              <span className="cat-label">{c.label}</span>
            </Link>
          ))}
        </div>
      </section>

      {/* ---------- LIVE AI TRIAGE DEMO ---------- */}
      <section className="wrap triage-sec">
        <h2 className="sec-title">See the AI triage in action</h2>
        <p className="sec-sub">Type any hostel issue below and watch it get categorized instantly — the exact same engine every real complaint runs through.</p>
        <div className="triage-sec-inner">
          <TriageDemo />
        </div>
      </section>

      {/* ---------- FEATURES ---------- */}
      <section className="wrap" id="features">
        <h2 className="sec-title">Built around real AI, not just a form</h2>
        <p className="sec-sub">Every complaint gets the same intelligent treatment, from a dripping tap to a safety hazard.</p>
        <div className="feature-grid">
          {FEATURES.map(f => (
            <div className={`feature-card tone-${f.tone}`} key={f.title}>
              <span className="feature-icon">{f.icon}</span>
              <h3>{f.title}</h3>
              <p>{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- HOW IT WORKS ---------- */}
      <section className="wrap" id="how-it-works">
        <h2 className="sec-title">How it works</h2>
        <div className="steps">
          {STEPS.map(s => (
            <div className={`step tone-${s.tone}`} key={s.n}>
              <span className="step-n">{s.n}</span>
              <h3>{s.title}</h3>
              <p>{s.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ---------- ROLES ---------- */}
      <section className="wrap roles-sec">
        <h2 className="sec-title">One platform, three roles</h2>
        <div className="roles-grid">
          <div className="role-card tone-brand">
            <span>🎓</span>
            <h3>Students</h3>
            <p>Submit complaints with photos, track status in real time, chat with staff, and rate resolutions.</p>
          </div>
          <div className="role-card tone-blue">
            <span>🛠️</span>
            <h3>Maintenance Staff</h3>
            <p>See a prioritized queue for your specialty, claim tickets, update status, and get AI-suggested fixes.</p>
          </div>
          <div className="role-card tone-green">
            <span>📊</span>
            <h3>Admins &amp; Wardens</h3>
            <p>Full visibility with analytics, staff performance, manual assignment and priority overrides.</p>
          </div>
        </div>
      </section>

      {/* ---------- FAQ ---------- */}
      <section className="wrap faq-sec" id="faq">
        <h2 className="sec-title">Frequently asked questions</h2>
        <Accordion items={FAQS} />
      </section>

      {/* ---------- DUAL CTA ---------- */}
      <section className="wrap">
        <div className="dual-cta">
          <div className="dual-cta-card tone-brand">
            <span className="dual-cta-icon">🎓</span>
            <h3>I'm a student</h3>
            <p>Report a hostel issue in under a minute and let AI take it from there.</p>
            <Link to="/login?tab=register&role=student" className="btn brand">Report an issue</Link>
          </div>
          <div className="dual-cta-card tone-blue">
            <span className="dual-cta-icon">🛠️</span>
            <h3>I'm staff or an admin</h3>
            <p>Join the maintenance team or manage the hostel from the admin dashboard.</p>
            <Link to="/login?tab=register&role=staff" className="btn ghost">Get started</Link>
          </div>
        </div>
      </section>
    </div>
  );
}
