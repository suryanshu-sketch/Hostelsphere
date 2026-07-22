import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { api, toast, fmtDate } from "../api";
import { useStore } from "../store.jsx";
import { PriorityBadge, StatusBadge, CategoryTag, Empty } from "../components.jsx";

/* ============================================================
   Analytics
   ============================================================ */
export function AdminAnalytics() {
  const { categoryMeta } = useStore();
  const [data, setData] = useState(null);

  useEffect(() => { api("/api/admin/analytics").then(setData).catch(() => {}); }, []);
  if (!data) return <div className="page-loading">Crunching numbers…</div>;

  const t = data.totals;
  const maxCat = Math.max(1, ...data.byCategory.map(r => r.n));
  const maxBlock = Math.max(1, ...data.byBlock.map(r => r.n));
  const maxTrend = Math.max(1, ...data.trend.map(r => r.n));
  const priColor = { Low: "#2E9E4F", Medium: "#F2B705", High: "#F2790A", Critical: "#E4002B" };
  const statColor = { Submitted: "#6B7280", Acknowledged: "#3B82F6", "In Progress": "#8B5CF6", Resolved: "#16A34A", Closed: "#94A3B8", Reopened: "#DC2626" };

  const trendPoints = data.trend.map((r, i) => {
    const x = (i / Math.max(1, data.trend.length - 1)) * 100;
    const y = 100 - (r.n / maxTrend) * 92;
    return `${x},${y}`;
  }).join(" ");

  return (
    <div className="wrap dash">
      <div className="dash-head">
        <h1 className="page-title" style={{ marginBottom: 0 }}>Analytics Dashboard</h1>
        <Link to="/hub" className="btn ghost">🧩 Services</Link>
      </div>
      <div className="stat-cards">
        <div className="stat-card"><b>{t.total}</b><span>Total complaints</span></div>
        <div className="stat-card"><b>{t.open}</b><span>Open</span></div>
        <div className="stat-card"><b>{t.resolved}</b><span>Resolved</span></div>
        <div className={"stat-card" + (+t.critical_open ? " alert" : "")}><b>{t.critical_open}</b><span>Critical open</span></div>
        <div className="stat-card"><b>{data.avgResolutionHours ?? "—"}{data.avgResolutionHours ? "h" : ""}</b><span>Avg resolution time</span></div>
        <div className="stat-card"><b>{t.avg_rating ?? "—"}{t.avg_rating ? " ★" : ""}</b><span>Avg satisfaction</span></div>
      </div>

      <div className="chart-grid">
        <div className="chart-card">
          <h3>Complaints by category</h3>
          {data.byCategory.map(r => (
            <div className="bar-row" key={r.category}>
              <span className="bar-label">{categoryMeta(r.category).emoji} {categoryMeta(r.category).label}</span>
              <div className="bar-track"><div className="bar-fill brand" style={{ width: `${(r.n / maxCat) * 100}%` }} /></div>
              <span className="bar-n">{r.n}</span>
            </div>
          ))}
        </div>

        <div className="chart-card">
          <h3>By priority</h3>
          {["Critical", "High", "Medium", "Low"].map(p => {
            const row = data.byPriority.find(r => r.priority === p) || { n: 0 };
            return (
              <div className="bar-row" key={p}>
                <span className="bar-label">{p}</span>
                <div className="bar-track"><div className="bar-fill" style={{ width: `${(row.n / Math.max(1, t.total)) * 100}%`, background: priColor[p] }} /></div>
                <span className="bar-n">{row.n}</span>
              </div>
            );
          })}
        </div>

        <div className="chart-card">
          <h3>By status</h3>
          {data.byStatus.map(r => (
            <div className="bar-row" key={r.status}>
              <span className="bar-label">{r.status}</span>
              <div className="bar-track"><div className="bar-fill" style={{ width: `${(r.n / Math.max(1, t.total)) * 100}%`, background: statColor[r.status] || "#004D98" }} /></div>
              <span className="bar-n">{r.n}</span>
            </div>
          ))}
        </div>

        <div className="chart-card">
          <h3>By hostel block</h3>
          {data.byBlock.map(r => (
            <div className="bar-row" key={r.hostel_block}>
              <span className="bar-label">{r.hostel_block}</span>
              <div className="bar-track"><div className="bar-fill navy" style={{ width: `${(r.n / maxBlock) * 100}%` }} /></div>
              <span className="bar-n">{r.n}</span>
            </div>
          ))}
        </div>

        <div className="chart-card wide">
          <h3>Complaints — last 14 days</h3>
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="trend-svg">
            <polyline points={trendPoints} fill="none" stroke="#A50044" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
          </svg>
          <div className="trend-labels">
            <span>{data.trend[0]?.day}</span>
            <span>{data.trend[data.trend.length - 1]?.day}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ============================================================
   All complaints — filters, assignment, priority override
   ============================================================ */
export function AdminComplaints() {
  const { meta, categoryMeta } = useStore();
  const [searchParams] = useSearchParams();
  const [rows, setRows] = useState(null);
  const [staff, setStaff] = useState([]);
  const [filters, setFilters] = useState({ status: "", category: searchParams.get("category") || "", priority: "", block: "", q: "" });

  const load = () => {
    const params = new URLSearchParams(Object.fromEntries(Object.entries(filters).filter(([, v]) => v)));
    api(`/api/admin/complaints?${params}`).then(setRows).catch(() => setRows([]));
  };
  useEffect(load, [filters]);
  useEffect(() => { api("/api/admin/staff").then(setStaff).catch(() => {}); }, []);

  const assign = async (id, staffId) => {
    if (!staffId) return;
    try { await api(`/api/admin/complaints/${id}/assign`, { method: "PUT", body: JSON.stringify({ staffId: +staffId }) }); toast("Assigned"); load(); }
    catch (e) { toast(e.message); }
  };
  const setPriority = async (id, priority) => {
    try { await api(`/api/admin/complaints/${id}/priority`, { method: "PUT", body: JSON.stringify({ priority }) }); toast("Priority updated"); load(); }
    catch (e) { toast(e.message); }
  };

  return (
    <div className="wrap dash">
      <h1 className="page-title">All Complaints</h1>
      <div className="filter-bar">
        <input placeholder="Search…" value={filters.q} onChange={e => setFilters(f => ({ ...f, q: e.target.value }))} />
        <select value={filters.status} onChange={e => setFilters(f => ({ ...f, status: e.target.value }))}>
          <option value="">All statuses</option>
          {meta.statuses.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <select value={filters.category} onChange={e => setFilters(f => ({ ...f, category: e.target.value }))}>
          <option value="">All categories</option>
          {meta.categories.map(c => <option key={c.key} value={c.key}>{c.emoji} {c.label}</option>)}
        </select>
        <select value={filters.priority} onChange={e => setFilters(f => ({ ...f, priority: e.target.value }))}>
          <option value="">All priorities</option>
          {meta.priorities.map(p => <option key={p} value={p}>{p}</option>)}
        </select>
        <select value={filters.block} onChange={e => setFilters(f => ({ ...f, block: e.target.value }))}>
          <option value="">All blocks</option>
          {meta.hostelBlocks.map(b => <option key={b} value={b}>{b}</option>)}
        </select>
      </div>

      {!rows ? <div className="page-loading">Loading…</div> : rows.length === 0 ? <Empty text="No complaints match these filters." /> : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead>
              <tr><th>Title</th><th>Category</th><th>Priority</th><th>Status</th><th>Block/Room</th><th>Student</th><th>Assign</th><th></th></tr>
            </thead>
            <tbody>
              {rows.map(c => (
                <tr key={c.id}>
                  <td><Link to={`/complaint/${c.id}`}>{c.title}</Link></td>
                  <td><CategoryTag cat={c.category} /></td>
                  <td>
                    <select value={c.priority} onChange={e => setPriority(c.id, e.target.value)}>
                      {meta.priorities.map(p => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </td>
                  <td><StatusBadge status={c.status} /></td>
                  <td>{c.hostel_block}<br /><small>{c.room_number}</small></td>
                  <td>{c.student_name}</td>
                  <td>
                    <select value={c.assigned_staff_id || ""} onChange={e => assign(c.id, e.target.value)}>
                      <option value="">{c.staff_name || "Unassigned"}</option>
                      {staff.map(s => <option key={s.id} value={s.id}>{s.name} ({s.staff_category})</option>)}
                    </select>
                  </td>
                  <td><Link to={`/complaint/${c.id}`} className="btn ghost sm">View</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

/* ============================================================
   Staff management
   ============================================================ */
export function AdminStaff() {
  const { meta } = useStore();
  const [staff, setStaff] = useState(null);
  const [form, setForm] = useState({ name: "", email: "", password: "", staff_category: "", phone: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = () => api("/api/admin/staff").then(setStaff).catch(() => setStaff([]));
  useEffect(load, []);

  const addStaff = async (e) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      await api("/api/admin/staff", { method: "POST", body: JSON.stringify(form) });
      toast(`${form.name} added to staff`);
      setForm({ name: "", email: "", password: "", staff_category: "", phone: "" });
      load();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="wrap dash">
      <h1 className="page-title">Staff Management</h1>

      <div className="two-col">
        <div className="table-wrap">
          {!staff ? <div className="page-loading">Loading…</div> : (
            <table className="admin-table">
              <thead><tr><th>Name</th><th>Category</th><th>Active load</th><th>Resolved</th><th>Avg rating</th></tr></thead>
              <tbody>
                {staff.map(s => (
                  <tr key={s.id}>
                    <td>{s.name}<br /><small className="muted">{s.email}</small></td>
                    <td>{s.staff_category}</td>
                    <td>{s.active_load}</td>
                    <td>{s.resolved_count}</td>
                    <td>{s.avg_rating ? `${s.avg_rating} ★` : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <form className="complaint-form staff-add-form" onSubmit={addStaff}>
          <h3>Add staff member</h3>
          <label>Name<input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></label>
          <label>Email<input type="email" required value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></label>
          <label>Password<input type="password" required value={form.password} onChange={e => setForm(f => ({ ...f, password: e.target.value }))} placeholder="At least 6 characters" /></label>
          <label>Phone<input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></label>
          <label>Category
            <select required value={form.staff_category} onChange={e => setForm(f => ({ ...f, staff_category: e.target.value }))}>
              <option value="">Select category</option>
              {meta.categories.map(c => <option key={c.key} value={c.key}>{c.emoji} {c.label}</option>)}
              <option value="general">🧰 General / Warden</option>
            </select>
          </label>
          {err && <p className="form-err">{err}</p>}
          <button className="btn brand wide" disabled={busy}>{busy ? "Adding…" : "Add staff member"}</button>
        </form>
      </div>
    </div>
  );
}
