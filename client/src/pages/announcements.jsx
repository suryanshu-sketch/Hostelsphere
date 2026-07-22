import { useEffect, useState } from "react";
import { api, toast, fmtDate } from "../api";
import { useStore } from "../store.jsx";
import { Empty, GenericBadge } from "../components.jsx";

export function AnnouncementsPage() {
  const { user } = useStore();
  const [items, setItems] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ title: "", body: "", category: "notice", event_date: "" });
  const [busy, setBusy] = useState(false);

  const load = () => api("/api/announcements").then(setItems).catch(() => setItems([]));
  useEffect(load, []);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/announcements", { method: "POST", body: JSON.stringify(form) });
      toast("Announcement posted");
      setForm({ title: "", body: "", category: "notice", event_date: "" });
      setShowForm(false); load();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  const del = async (id) => {
    try { await api(`/api/announcements/${id}`, { method: "DELETE" }); toast("Removed"); load(); }
    catch (e) { toast(e.message); }
  };

  return (
    <div className="wrap dash">
      <div className="dash-head">
        <h1 className="page-title">📢 Announcements</h1>
        {user.role === "admin" && <button className="btn brand" onClick={() => setShowForm(s => !s)}>{showForm ? "Cancel" : "+ New announcement"}</button>}
      </div>

      {showForm && (
        <form className="complaint-form" onSubmit={submit} style={{ maxWidth: 560, marginBottom: 30 }}>
          <div className="role-switch">
            <button type="button" className={form.category === "notice" ? "on" : ""} onClick={() => setForm(f => ({ ...f, category: "notice" }))}>📋 Notice</button>
            <button type="button" className={form.category === "event" ? "on" : ""} onClick={() => setForm(f => ({ ...f, category: "event" }))}>🎉 Event</button>
          </div>
          <label>Title<input required value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} /></label>
          <label>Details<textarea required rows={3} value={form.body} onChange={e => setForm(f => ({ ...f, body: e.target.value }))} /></label>
          {form.category === "event" && (
            <label>Event date<input type="datetime-local" value={form.event_date} onChange={e => setForm(f => ({ ...f, event_date: e.target.value }))} /></label>
          )}
          <button className="btn brand wide" disabled={busy}>{busy ? "Posting…" : "Post"}</button>
        </form>
      )}

      {!items ? <div className="page-loading">Loading…</div> : items.length === 0 ? <Empty text="No announcements yet." /> : (
        <div className="complaint-list">
          {items.map(a => (
            <div className="complaint-card" key={a.id} style={{ cursor: "default" }}>
              <div className="cc-top">
                <GenericBadge text={a.category === "event" ? "🎉 Event" : "📋 Notice"} tone={a.category === "event" ? "purple" : "blue"} />
                {user.role === "admin" && <button className="icon-btn" onClick={() => del(a.id)}>✕</button>}
              </div>
              <h3>{a.title}</h3>
              <p className="cc-desc" style={{ WebkitLineClamp: "unset" }}>{a.body}</p>
              <div className="cc-foot">
                {a.event_date && <span>📅 {fmtDate(a.event_date)}</span>}
                <span>Posted {fmtDate(a.created_at)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
