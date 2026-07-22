import { useEffect, useState } from "react";
import { api, toast, fmtDate } from "../api";
import { useStore } from "../store.jsx";
import { GenericBadge, Empty, StarRating } from "../components.jsx";

const STATUS_TONE = { Requested: "amber", Scheduled: "blue", Done: "green", Cancelled: "gray" };

export function CleaningPage() {
  const { user } = useStore();
  return user.role === "student" ? <StudentCleaning /> : <StaffCleaningQueue />;
}

function StudentCleaning() {
  const [date, setDate] = useState("");
  const [busy, setBusy] = useState(false);
  const [mine, setMine] = useState(null);

  const load = () => api("/api/cleaning/mine").then(setMine).catch(() => setMine([]));
  useEffect(load, []);

  const submit = async (e) => {
    e.preventDefault();
    if (!date) return;
    setBusy(true);
    try {
      await api("/api/cleaning", { method: "POST", body: JSON.stringify({ requested_date: date }) });
      toast("Cleaning booked!");
      setDate(""); load();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  const rate = async (id, rating) => {
    try { await api(`/api/cleaning/${id}/rate`, { method: "POST", body: JSON.stringify({ rating }) }); toast("Thanks for rating!"); load(); }
    catch (e) { toast(e.message); }
  };

  return (
    <div className="wrap narrow">
      <h1 className="page-title">🧹 Room Cleaning</h1>
      <form className="complaint-form" onSubmit={submit}>
        <label>Preferred date<input type="date" required min={new Date().toISOString().slice(0, 10)} value={date} onChange={e => setDate(e.target.value)} /></label>
        <button className="btn brand wide" disabled={busy}>{busy ? "Booking…" : "Book cleaning"}</button>
      </form>

      <h2 className="sec-title" style={{ marginTop: 36, textAlign: "left" }}>Your bookings</h2>
      {!mine ? <div className="page-loading">Loading…</div> : mine.length === 0 ? <Empty text="No bookings yet." /> : (
        <div className="complaint-list">
          {mine.map(b => (
            <div className="complaint-card" key={b.id} style={{ cursor: "default" }}>
              <div className="cc-top"><b>{fmtDate(b.requested_date)}</b><GenericBadge text={b.status} tone={STATUS_TONE[b.status]} /></div>
              {b.status === "Done" && !b.rating && (
                <div className="rate-box"><p>How was the cleaning?</p><StarRating onChange={n => rate(b.id, n)} /></div>
              )}
              {b.rating && <div className="rate-box"><p>Your rating:</p><StarRating value={b.rating} readOnly /></div>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function StaffCleaningQueue() {
  const [rows, setRows] = useState(null);
  const load = () => api("/api/cleaning").then(setRows).catch(() => setRows([]));
  useEffect(load, []);

  const setStatus = async (id, status) => {
    try { await api(`/api/cleaning/${id}/status`, { method: "PUT", body: JSON.stringify({ status }) }); toast(`Marked ${status}`); load(); }
    catch (e) { toast(e.message); }
  };

  return (
    <div className="wrap dash">
      <h1 className="page-title">🧹 Cleaning Bookings</h1>
      {!rows ? <div className="page-loading">Loading…</div> : rows.length === 0 ? <Empty icon="✅" text="No bookings." /> : (
        <div className="table-wrap">
          <table className="admin-table">
            <thead><tr><th>Student</th><th>Room</th><th>Date</th><th>Status</th><th>Rating</th></tr></thead>
            <tbody>
              {rows.map(b => (
                <tr key={b.id}>
                  <td>{b.student_name}</td>
                  <td>{b.hostel_block}<br /><small>{b.room_number}</small></td>
                  <td>{fmtDate(b.requested_date)}</td>
                  <td>
                    <select value={b.status} onChange={e => setStatus(b.id, e.target.value)}>
                      {["Requested", "Scheduled", "Done", "Cancelled"].map(s => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </td>
                  <td>{b.rating ? `${b.rating} ★` : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
