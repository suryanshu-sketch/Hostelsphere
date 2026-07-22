import { useState } from "react";
import { useNavigate, useSearchParams, Link } from "react-router-dom";
import { api, toast } from "../api";
import { useStore } from "../store.jsx";
import { Logo } from "../components.jsx";

export function Login() {
  const [params] = useSearchParams();
  const [tab, setTab] = useState(params.get("tab") === "register" ? "register" : "login");
  const { login, meta } = useStore();
  const nav = useNavigate();

  // login state
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  // register state
  const [role, setRole] = useState(params.get("role") === "staff" ? "staff" : "student");
  const [name, setName] = useState("");
  const [rEmail, setREmail] = useState("");
  const [rPassword, setRPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [hostelBlock, setHostelBlock] = useState("");
  const [roomNumber, setRoomNumber] = useState("");
  const [staffCategory, setStaffCategory] = useState("");

  const afterAuth = (u) => {
    nav(u.role === "student" ? "/student" : u.role === "staff" ? "/staff" : "/admin");
  };

  const doLogin = async (e) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const d = await api("/api/auth/login", { method: "POST", body: JSON.stringify({ email, password }) });
      login(d.token, d.user);
      toast(`Welcome back, ${d.user.name.split(" ")[0]}!`);
      afterAuth(d.user);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const doRegister = async (e) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      const body = { name, email: rEmail, password: rPassword, role, phone };
      if (role === "student") { body.hostel_block = hostelBlock; body.room_number = roomNumber; }
      if (role === "staff") body.staff_category = staffCategory;
      const d = await api("/api/auth/register", { method: "POST", body: JSON.stringify(body) });
      login(d.token, d.user);
      toast(`Welcome to HostelSphere, ${d.user.name.split(" ")[0]}!`);
      afterAuth(d.user);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="auth-wrap">
      <div className="auth-shell">
        <div className="auth-side">
          <Logo onDark size="logo-nav" />
          <h2>Everything hostel life needs, in one place.</h2>
          <ul className="auth-feature-list">
            <li><span>⚡</span> Maintenance requests, triaged by AI</li>
            <li><span>🍽️</span> Mess menus &amp; food feedback</li>
            <li><span>🧹</span> Room cleaning, booked in seconds</li>
            <li><span>📶</span> WiFi issues routed instantly</li>
            <li><span>🧺</span> Laundry tracked, token to token</li>
            <li><span>🚑</span> Emergency help, one tap away</li>
          </ul>
        </div>

        <div className="auth-card">
          <div className="auth-tabs">
            <button className={tab === "login" ? "on" : ""} onClick={() => { setTab("login"); setErr(""); }}>Log in</button>
            <button className={tab === "register" ? "on" : ""} onClick={() => { setTab("register"); setErr(""); }}>Create account</button>
          </div>

          {tab === "login" ? (
            <form onSubmit={doLogin} className="auth-form">
              <label>Email<input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="you@hostel.edu" /></label>
              <label>Password<input type="password" required value={password} onChange={e => setPassword(e.target.value)} placeholder="••••••••" /></label>
              {err && <p className="form-err">{err}</p>}
              <button className="btn brand wide" disabled={busy}>{busy ? "Logging in…" : "Log in"}</button>
            </form>
          ) : (
            <form onSubmit={doRegister} className="auth-form">
              <div className="role-switch">
                <button type="button" className={role === "student" ? "on" : ""} onClick={() => setRole("student")}>🎓 I'm a Student</button>
                <button type="button" className={role === "staff" ? "on" : ""} onClick={() => setRole("staff")}>🛠️ I'm Maintenance Staff</button>
              </div>
              <label>Full name<input required value={name} onChange={e => setName(e.target.value)} placeholder="Your name" /></label>
              <label>Email<input type="email" required value={rEmail} onChange={e => setREmail(e.target.value)} placeholder="you@hostel.edu" /></label>
              <label>Password<input type="password" required value={rPassword} onChange={e => setRPassword(e.target.value)} placeholder="At least 6 characters" /></label>
              <label>Phone<input value={phone} onChange={e => setPhone(e.target.value)} placeholder="Optional" /></label>

              {role === "student" && (
                <>
                  <label>Hostel block
                    <select required value={hostelBlock} onChange={e => setHostelBlock(e.target.value)}>
                      <option value="">Select block</option>
                      {meta.hostelBlocks.map(b => <option key={b} value={b}>{b}</option>)}
                    </select>
                  </label>
                  <label>Room number<input required value={roomNumber} onChange={e => setRoomNumber(e.target.value)} placeholder="e.g. A-204" /></label>
                </>
              )}
              {role === "staff" && (
                <label>Maintenance category
                  <select required value={staffCategory} onChange={e => setStaffCategory(e.target.value)}>
                    <option value="">Select category</option>
                    {meta.categories.map(c => <option key={c.key} value={c.key}>{c.emoji} {c.label}</option>)}
                    <option value="general">🧰 General / Warden</option>
                  </select>
                </label>
              )}
              {err && <p className="form-err">{err}</p>}
              <button className="btn brand wide" disabled={busy}>{busy ? "Creating account…" : "Create account"}</button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
