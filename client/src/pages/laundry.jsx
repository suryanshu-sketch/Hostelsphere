import { useEffect, useState } from "react";
import { api, toast, fmtDate } from "../api";
import { useStore } from "../store.jsx";
import { GenericBadge, Empty } from "../components.jsx";

const STATUS_TONE = { Given: "blue", Washing: "amber", Ready: "green", Returned: "gray" };

export function LaundryPage() {
  const { user } = useStore();
  return user.role === "student" ? <StudentLaundry /> : <StaffLaundryQueue />;
}

function StudentLaundry() {
  const [clothes, setClothes] = useState("");
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState(null);

  const load = () => api("/api/laundry/mine").then(setData).catch(() => setData(null));
  useEffect(load, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!clothes) return;
    setBusy(true);
    try {
      const r = await api("/api/laundry", { method: "POST", body: JSON.stringify({ clothes_count: +clothes }) });
      toast(`Pickup logged — token ${r.token_number}`);
      setClothes(""); load();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  if (!data) return <div className="page-loading">Loading…</div>;
  const pct = Math.min(100, Math.round((data.used / data.quota) * 100));

  return (
    <div className="wrap narrow">
      <h1 className="page-title">🧺 Laundry Service</h1>
      <div className="stat-cards">
        <div className="stat-card"><b>{data.used}</b><span>Washes used ({data.year})</span></div>
        <div className="stat-card"><b>{data.remaining}</b><span>Washes remaining</span></div>
        <div className="stat-card"><b>{data.quota}</b><span>Annual quota</span></div>
      </div>
      <div className="bar-track" style={{ height: 14, marginBottom: 30 }}>
        <div className="bar-fill brand" style={{ width: `${pct}%` }} />
      </div>

      <form className="complaint-form" onSubmit={submit}>
        <label>Number of clothes to give<input type="number" min="1" required value={clothes} onChange={e => setClothes(e.target.value)} placeholder="e.g. 10" /></label>
        <button className="btn brand wide" disabled={busy}>{busy ? "Logging…" : "Give clothes for wash"}</button>
      </form>

      <h2 className="sec-title" style={{ marginTop: 36, textAlign: "left" }}>Your history</h2>
      {data.requests.length === 0 ? <Empty text="No laundry pickups yet." /> : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>Token</th><th>Clothes</th><th>Status</th><th>Given</th></tr></thead>
            <tbody>
              {data.requests.map(r => (
                <tr key={r.id}>
                  <td>{r.token_number}</td>
                  <td>{r.clothes_count}</td>
                  <td><GenericBadge text={r.status} tone={STATUS_TONE[r.status]} /></td>
                  <td>{fmtDate(r.given_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function StaffLaundryQueue() {
  const [rows, setRows] = useState(null);
  const load = () => api("/api/laundry").then(setRows).catch(() => setRows([]));
  useEffect(load, []);

  const setStatus = async (id, status) => {
    try { await api(`/api/laundry/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) }); toast(`Marked ${status}`); load(); }
    catch (e) { toast(e.message); }
  };

  return (
    <div className="wrap dash">
      <h1 className="page-title">🧺 Laundry Requests</h1>
      {!rows ? <div className="page-loading">Loading…</div> : rows.length === 0 ? <Empty icon="✅" text="No laundry requests." /> : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>Token</th><th>Student</th><th>Clothes</th><th>Status</th><th>Given</th></tr></thead>
            <tbody>
              {rows.map(r => (
                <tr key={r.id}>
                  <td>{r.token_number}</td>
                  <td>{r.student_name}</td>
                  <td>{r.clothes_count}</td>
                  <td>
                    <select value={r.status} onChange={e => setStatus(r.id, e.target.value)}>
                      {["Given", "Washing", "Ready", "Returned"].map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </td>
                  <td>{fmtDate(r.given_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
