import { useEffect, useState } from "react";
import { api, toast } from "../api";
import { useStore } from "../store.jsx";
import { Empty } from "../components.jsx";

export function SupportPage() {
  const { user, meta } = useStore();
  const [contacts, setContacts] = useState(null);
  const [form, setForm] = useState({ name: "", role: "", phone: "", email: "", available: "" });
  const [busy, setBusy] = useState(false);

  const load = () => api("/api/support-contacts").then(setContacts).catch(() => setContacts([]));
  useEffect(load, []);

  const add = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/support-contacts", { method: "POST", body: JSON.stringify(form) });
      toast("Contact added");
      setForm({ name: "", role: "", phone: "", email: "", available: "" });
      load();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };
  const remove = async (id) => {
    try { await api(`/api/support-contacts/${id}`, { method: "DELETE" }); toast("Removed"); load(); }
    catch (e) { toast(e.message); }
  };

  return (
    <div className="wrap dash">
      <h1 className="page-title">☎️ Help &amp; Support</h1>
      <p className="muted" style={{ marginBottom: 20 }}>Save these — especially the ones marked 24/7.</p>

      {!contacts ? <div className="page-loading">Loading…</div> : contacts.length === 0 ? <Empty text="No contacts added yet." /> : (
        <div className="lf-grid">
          {contacts.map(c => (
            <div className="lf-card" key={c.id}>
              <div className="lf-body">
                <div className="lf-top"><b>{c.name}</b>{user.role === "admin" && <button className="icon-btn" onClick={() => remove(c.id)}>✕</button>}</div>
                <p className="muted">{c.role}</p>
                {c.phone && <p>📞 <a href={`tel:${c.phone}`}>{c.phone}</a></p>}
                {c.email && <p>✉️ <a href={`mailto:${c.email}`}>{c.email}</a></p>}
                {c.available && <small className="muted">🕐 {c.available}</small>}
              </div>
            </div>
          ))}
        </div>
      )}

      {meta.hostelRules?.length > 0 && (
        <>
          <h2 className="sec-title" style={{ marginTop: 40, textAlign: "left" }}>Hostel rules</h2>
          <ul style={{ paddingLeft: 20, color: "var(--gray)", lineHeight: 1.8 }}>
            {meta.hostelRules.map((r, i) => <li key={i}>{r}</li>)}
          </ul>
        </>
      )}

      {user.role === "admin" && (
        <>
          <h2 className="sec-title" style={{ marginTop: 40, textAlign: "left" }}>Add a contact</h2>
          <form className="complaint-form staff-add-form" onSubmit={add} style={{ maxWidth: 480 }}>
            <label>Name<input required value={form.name} onChange={e => setForm(f => ({ ...f, name: e.target.value }))} /></label>
            <label>Role / Department<input value={form.role} onChange={e => setForm(f => ({ ...f, role: e.target.value }))} /></label>
            <label>Phone<input value={form.phone} onChange={e => setForm(f => ({ ...f, phone: e.target.value }))} /></label>
            <label>Email<input type="email" value={form.email} onChange={e => setForm(f => ({ ...f, email: e.target.value }))} /></label>
            <label>Availability<input value={form.available} onChange={e => setForm(f => ({ ...f, available: e.target.value }))} placeholder="e.g. 24/7" /></label>
            <button className="btn brand wide" disabled={busy}>{busy ? "Adding…" : "Add contact"}</button>
          </form>
        </>
      )}
    </div>
  );
}
