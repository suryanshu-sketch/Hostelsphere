import { useEffect, useState } from "react";
import { api, toast, timeAgo } from "../api";
import { useStore } from "../store.jsx";
import { GenericBadge, Empty } from "../components.jsx";

const STATUS_TONE = { Requested: "red", Dispatched: "amber", Completed: "green", Cancelled: "gray" };

export function EmergencyPage() {
  const { user } = useStore();
  return user.role === "student" ? <StudentEmergency /> : <StaffEmergencyQueue />;
}

function StudentEmergency() {
  const [type, setType] = useState("Ambulance");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState(null);

  const load = () => api("/api/emergency/mine").then(setMine).catch(() => setMine([]));
  useEffect(load, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/emergency", { method: "POST", body: JSON.stringify({ type, description }) });
      toast("🚑 Request sent — hostel staff and the health center have been notified.");
      setDescription(""); load();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="wrap narrow">
      <h1 className="page-title">🚑 Emergency Healthcare</h1>
      <p className="muted">Use this for genuine emergencies — it goes straight to hostel staff and the college health center with your room location.</p>
      <form className="complaint-form emergency-form" onSubmit={submit}>
        <label>Type of emergency
          <div className="role-switch">
            <button type="button" className={type === "Ambulance" ? "on" : ""} onClick={() => setType("Ambulance")}>🚑 Ambulance</button>
            <button type="button" className={type === "Medical Assistance" ? "on" : ""} onClick={() => setType("Medical Assistance")}>🩺 Medical Assistance</button>
          </div>
        </label>
        <label>What's happening? (optional but helps responders)
          <textarea rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="e.g. Roommate has high fever and is vomiting" />
        </label>
        <button className="btn" style={{ background: "var(--red)", color: "#fff" }} disabled={busy}>{busy ? "Sending…" : "🚨 Send emergency request now"}</button>
      </form>

      <h2 className="sec-title" style={{ marginTop: 36, textAlign: "left" }}>Your requests</h2>
      {!mine ? <div className="page-loading">Loading…</div> : mine.length === 0 ? <Empty text="No emergency requests yet." /> : (
        <div className="complaint-list">
          {mine.map(r => (
            <div className="complaint-card" key={r.id} style={{ cursor: "default" }}>
              <div className="cc-top"><b>{r.type}</b><GenericBadge text={r.status} tone={STATUS_TONE[r.status]} /></div>
              {r.description && <p className="cc-desc">{r.description}</p>}
              <div className="cc-foot"><span>{timeAgo(r.created_at)}</span></div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StaffEmergencyQueue() {
  const [rows, setRows] = useState(null);
  const load = () => api("/api/emergency").then(setRows).catch(() => setRows([]));
  useEffect(load, []);

  const setStatus = async (id, status) => {
    try { await api(`/api/emergency/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) }); toast(`Marked ${status}`); load(); }
    catch (e) { toast(e.message); }
  };

  return (
    <div className="wrap dash">
      <h1 className="page-title">🚑 Emergency Requests</h1>
      {!rows ? <div className="page-loading">Loading…</div> : rows.length === 0 ? <Empty icon="✅" text="No emergency requests." /> : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>Type</th><th>Student</th><th>Location</th><th>Description</th><th>Status</th><th>When</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td>{r.type}</td>
                  <td>{r.student_name}<br /><small className="muted">{r.student_phone}</small></td>
                  <td>{r.hostel_block}<br /><small>{r.room_number}</small></td>
                  <td>{r.description || "—"}</td>
                  <td>
                    <select value={r.status} onChange={e => setStatus(r.id, e.target.value)}>
                      {["Requested", "Dispatched", "Completed", "Cancelled"].map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </td>
                  <td>{timeAgo(r.created_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
