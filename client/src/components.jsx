import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { api, toast } from "./api";
import { useStore } from "./store.jsx";

/* ---------------- Brand logo ---------------- */
export function Logo({ dark = false, onDark = false, size = "" }) {
  return (
    <span className={"logo " + (dark ? "dark " : "") + (onDark ? "on-dark " : "") + size}>
      <svg viewBox="0 0 64 64" aria-hidden="true">
        <path d="M32 6 L58 24 V56 H6 V24 Z" fill="none" stroke="#A50044" strokeWidth="4" strokeLinejoin="round" />
        <path d="M32 6 L58 24 H6 Z" fill="#A50044" />
        <rect x="26" y="34" width="12" height="22" rx="1.5" fill="#A50044" />
        <circle cx="32" cy="45" r="1.6" fill="#0F2545" />
      </svg>
      <b>Hostel</b><i>Sphere</i>
    </span>
  );
}

/* ---------------- Toast ---------------- */
export function Toast() {
  const [msg, setMsg] = useState("");
  const [show, setShow] = useState(false);
  useEffect(() => {
    let t;
    const h = (e) => { setMsg(e.detail); setShow(true); clearTimeout(t); t = setTimeout(() => setShow(false), 2600); };
    window.addEventListener("hs-toast", h);
    return () => window.removeEventListener("hs-toast", h);
  }, []);
  return <div className={"toast" + (show ? " show" : "")}>{msg}</div>;
}

/* ---------------- Badges ---------------- */
export function PriorityBadge({ priority }) {
  const cls = { Low: "low", Medium: "medium", High: "high", Critical: "critical" }[priority] || "low";
  return <span className={`badge pri-${cls}`}>{priority}</span>;
}
export function StatusBadge({ status }) {
  const cls = (status || "").toLowerCase().replace(/\s+/g, "-");
  return <span className={`badge stat-${cls}`}>{status}</span>;
}
/* Generic status badge for the newer modules (laundry, cleaning, emergency, lost & found) */
const TONE_MAP = {
  gray: "#6B7280", blue: "#3B82F6", purple: "#8B5CF6", green: "#16A34A", red: "#DC2626", amber: "#B45309",
};
export function GenericBadge({ text, tone = "gray" }) {
  const color = TONE_MAP[tone] || TONE_MAP.gray;
  return <span className="badge" style={{ background: `${color}22`, color }}>{text}</span>;
}
export function CategoryTag({ cat }) {
  const { categoryMeta } = useStore();
  const c = categoryMeta(cat);
  return <span className="cat-tag">{c.emoji} {c.label}</span>;
}
export function StarRating({ value = 0, onChange, readOnly = false }) {
  const [hover, setHover] = useState(0);
  return (
    <span className="stars">
      {[1, 2, 3, 4, 5].map(n => (
        <span
          key={n}
          className={n <= (hover || value) ? "star on" : "star"}
          onMouseEnter={() => !readOnly && setHover(n)}
          onMouseLeave={() => !readOnly && setHover(0)}
          onClick={() => !readOnly && onChange && onChange(n)}
          style={{ cursor: readOnly ? "default" : "pointer" }}
        >★</span>
      ))}
    </span>
  );
}

/* ---------------- Nav anchor (scrolls to landing-page section, navigating home first if needed) ---------------- */
function NavAnchor({ to, onNavigate, children }) {
  const nav = useNavigate();
  const go = (e) => {
    e.preventDefault();
    onNavigate?.();
    if (window.location.pathname !== "/") { nav(`/#${to}`); return; }
    document.getElementById(to)?.scrollIntoView({ behavior: "smooth" });
  };
  return <a href={`/#${to}`} onClick={go}>{children}</a>;
}

/* ---------------- Nav ---------------- */
export function Nav() {
  const { user, logout } = useStore();
  const nav = useNavigate();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const home = user ? (user.role === "student" ? "/student" : user.role === "staff" ? "/staff" : "/admin") : "/";

  useEffect(() => { setMenuOpen(false); }, [location.pathname]);

  const close = () => setMenuOpen(false);

  return (
    <nav className="topnav">
      <Link className="tn-brand" to={home} onClick={close}><Logo onDark size="logo-nav" /></Link>
      <button
        className={"tn-burger" + (menuOpen ? " open" : "")}
        onClick={() => setMenuOpen(o => !o)}
        aria-label={menuOpen ? "Close menu" : "Open menu"}
        aria-expanded={menuOpen}
      >
        <span /><span /><span />
      </button>
      <div className={"tn-links" + (menuOpen ? " open" : "")}>
        {!user && <NavAnchor to="features" onNavigate={close}>Features</NavAnchor>}
        {!user && <NavAnchor to="how-it-works" onNavigate={close}>How it works</NavAnchor>}
        {!user && <NavAnchor to="faq" onNavigate={close}>FAQ</NavAnchor>}
        {user && user.role === "student" && <Link to="/student" onClick={close}>Dashboard</Link>}
        {user && user.role === "student" && <Link to="/student/new" onClick={close}>Report Issue</Link>}
        {user && <Link to="/hub" onClick={close}>Services</Link>}
        {user && user.role === "staff" && <Link to="/staff" onClick={close}>My Queue</Link>}
        {user && user.role === "admin" && <Link to="/admin" onClick={close}>Analytics</Link>}
        {user && user.role === "admin" && <Link to="/admin/complaints" onClick={close}>Complaints</Link>}
        {user && user.role === "admin" && <Link to="/admin/staff" onClick={close}>Staff</Link>}
        {user && user.role === "student" && <Link to="/emergency" className="btn-emergency" onClick={close}>🚑 Emergency</Link>}
        {user
          ? <a href="#" onClick={(e) => { e.preventDefault(); close(); logout(); nav("/"); }}>Log out ({user.name.split(" ")[0]})</a>
          : <Link to="/login" className="btn-nav-login" onClick={close}>Log in</Link>}
      </div>
    </nav>
  );
}

/* ---------------- Footer ---------------- */
export function Footer() {
  return (
    <footer className="footer">
      <div className="wrap footer-grid">
        <div className="footer-col footer-brand">
          <Logo onDark size="logo-foot" />
          <p>AI-powered hostel complaint management — built for faster, fairer, more transparent hostel maintenance.</p>
        </div>
        <div className="footer-col">
          <h4>Product</h4>
          <Link to="/#features">Features</Link>
          <Link to="/#how-it-works">How it works</Link>
          <Link to="/#faq">FAQs</Link>
        </div>
        <div className="footer-col">
          <h4>For Students</h4>
          <Link to="/student/new">Report an issue</Link>
          <Link to="/student">My complaints</Link>
          <Link to="/login?tab=register&role=student">Create student account</Link>
        </div>
        <div className="footer-col">
          <h4>For Staff &amp; Admins</h4>
          <Link to="/staff">Staff queue</Link>
          <Link to="/admin">Admin analytics</Link>
          <Link to="/login?tab=register&role=staff">Create staff account</Link>
        </div>
        <div className="footer-col">
          <h4>Company</h4>
          <a href="#">About</a>
          <a href="#">Contact</a>
          <a href="#">Privacy policy</a>
        </div>
      </div>
      <div className="wrap footer-bottom">
        <small>© {new Date().getFullYear()} HostelSphere. All rights reserved.</small>
        <div className="footer-social">
          <a href="#" aria-label="Twitter">𝕏</a>
          <a href="#" aria-label="LinkedIn">in</a>
          <a href="#" aria-label="Instagram">◎</a>
        </div>
      </div>
    </footer>
  );
}

/* ---------------- FAQ accordion ---------------- */
export function Accordion({ items }) {
  const [open, setOpen] = useState(0);
  return (
    <div className="accordion">
      {items.map((it, i) => (
        <div className={"acc-item" + (open === i ? " open" : "")} key={i}>
          <button className="acc-q" onClick={() => setOpen(open === i ? -1 : i)}>
            {it.q}<span className="acc-icon">{open === i ? "−" : "+"}</span>
          </button>
          {open === i && <div className="acc-a">{it.a}</div>}
        </div>
      ))}
    </div>
  );
}

/* ---------------- AI Chatbot widget ---------------- */
export function Chatbot() {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState([{ role: "bot", text: "Hi! I'm HostelBot 🤖 — ask me how to raise a complaint, check status, or anything about HostelSphere." }]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const bottomRef = useRef(null);

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: "smooth" }); }, [msgs, open]);

  const send = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    const history = msgs.slice(-6);
    setMsgs(m => [...m, { role: "user", text }]);
    setInput(""); setBusy(true);
    try {
      const d = await api("/api/chat", { method: "POST", body: JSON.stringify({ message: text, history }) });
      setMsgs(m => [...m, { role: "bot", text: d.answer }]);
    } catch {
      setMsgs(m => [...m, { role: "bot", text: "Sorry, I couldn't reach the assistant just now — please try again." }]);
    } finally { setBusy(false); }
  };

  return (
    <>
      <button className="chat-fab" onClick={() => setOpen(o => !o)} aria-label="Open HostelBot chat">
        {open ? "✕" : "💬"}
      </button>
      {open && (
        <div className="chat-panel">
          <div className="chat-head"><b>HostelBot</b><span>AI FAQ assistant</span></div>
          <div className="chat-body">
            {msgs.map((m, i) => <div key={i} className={"chat-msg " + m.role}>{m.text}</div>)}
            {busy && <div className="chat-msg bot typing">…</div>}
            <div ref={bottomRef} />
          </div>
          <form className="chat-foot" onSubmit={send}>
            <input value={input} onChange={e => setInput(e.target.value)} placeholder="Ask a question…" />
            <button type="submit" disabled={busy}>➤</button>
          </form>
        </div>
      )}
    </>
  );
}

/* ---------------- Modal wrapper ---------------- */
export function Modal({ title, onClose, children, wide = false }) {
  return (
    <div className="modal-scrim" onClick={onClose}>
      <div className={"modal-card" + (wide ? " wide" : "")} onClick={e => e.stopPropagation()}>
        <div className="modal-head"><h3>{title}</h3><button className="icon-btn" onClick={onClose}>✕</button></div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

/* ---------------- Empty state ---------------- */
export function Empty({ icon = "📋", text }) {
  return <div className="empty-state"><span>{icon}</span><p>{text}</p></div>;
}

/* ---------------- Service hub card (animated) ---------------- */
export function ServiceCard({ to, icon, title, text, tone = "brand" }) {
  return (
    <Link to={to} className={`service-card tone-${tone}`}>
      <span className="service-icon">{icon}</span>
      <h3>{title}</h3>
      <p>{text}</p>
      <span className="service-arrow">→</span>
    </Link>
  );
}
