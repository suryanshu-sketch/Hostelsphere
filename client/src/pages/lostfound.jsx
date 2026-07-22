import { useEffect, useRef, useState } from "react";
import { api, toast, uploadImage, timeAgo } from "../api";
import { useStore } from "../store.jsx";
import { GenericBadge, Empty, Modal } from "../components.jsx";

const STATUS_TONE = { Unclaimed: "green", "Claim Pending": "amber", Claimed: "gray" };

export function LostFoundPage() {
  const { user } = useStore();
  const [items, setItems] = useState(null);
  const [q, setQ] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [otpModal, setOtpModal] = useState(null); // {item, otp}
  const [verifyingId, setVerifyingId] = useState(null);
  const [otpInput, setOtpInput] = useState("");

  const load = (query = "") => api(`/api/lostfound${query ? `?q=${encodeURIComponent(query)}` : ""}`).then(setItems).catch(() => setItems([]));
  useEffect(() => { load(); }, []);

  const search = (e) => { e.preventDefault(); load(q); };

  const claim = async (id) => {
    try {
      const d = await api(`/api/lostfound/${id}/claim`, { method: "POST" });
      setOtpModal({ item: d, otp: d.otp });
      load(q);
    } catch (e) { toast(e.message); }
  };

  const verify = async (id) => {
    try {
      await api(`/api/lostfound/${id}/verify`, { method: "POST", body: JSON.stringify({ otp: otpInput }) });
      toast("Verified — item marked as returned!");
      setVerifyingId(null); setOtpInput(""); load(q);
    } catch (e) { toast(e.message); }
  };

  const isStaffOrAdmin = user.role === "staff" || user.role === "admin";

  return (
    <div className="wrap dash">
      <div className="dash-head">
        <h1 className="page-title">🔎 Lost &amp; Found</h1>
        <button className="btn brand" onClick={() => setShowForm(true)}>+ Report an item</button>
      </div>

      <form className="filter-bar" onSubmit={search}>
        <input placeholder="Search items or location…" value={q} onChange={e => setQ(e.target.value)} />
        <button className="btn ghost sm">Search</button>
      </form>

      {!items ? <div className="page-loading">Loading…</div> : items.length === 0 ? <Empty icon="🔎" text="No items found." /> : (
        <div className="lf-grid">
          {items.map(it => (
            <div className="lf-card" key={it.id}>
              {it.image_url && <img src={it.image_url} alt={it.title} className="lf-img" />}
              <div className="lf-body">
                <div className="lf-top"><b>{it.title}</b><GenericBadge text={it.status} tone={STATUS_TONE[it.status]} /></div>
                {it.description && <p className="muted">{it.description}</p>}
                <small className="muted">📍 {it.location || "Not specified"} · {timeAgo(it.created_at)}</small>
                {it.status === "Unclaimed" && <button className="btn brand sm" style={{ marginTop: 10 }} onClick={() => claim(it.id)}>This is mine — Claim</button>}
                {it.status === "Claim Pending" && isStaffOrAdmin && (
                  verifyingId === it.id ? (
                    <div className="otp-verify">
                      <input placeholder="Enter OTP" value={otpInput} onChange={e => setOtpInput(e.target.value)} maxLength={6} />
                      <button className="btn brand sm" onClick={() => verify(it.id)}>Verify</button>
                    </div>
                  ) : <button className="btn ghost sm" style={{ marginTop: 10 }} onClick={() => setVerifyingId(it.id)}>Verify claim OTP</button>
                )}
                {it.status === "Claim Pending" && !isStaffOrAdmin && <small className="muted">⏳ Claim pending verification at hostel office</small>}
              </div>
            </div>
          ))}
        </div>
      )}

      {showForm && <ReportItemModal onClose={() => setShowForm(false)} onDone={() => { setShowForm(false); load(q); }} />}
      {otpModal && (
        <Modal title="Claim requested!" onClose={() => setOtpModal(null)}>
          <p>Show this OTP to hostel office staff in person to collect <b>{otpModal.item.title}</b>:</p>
          <div className="otp-display">{otpModal.otp}</div>
          <p className="muted" style={{ marginTop: 10 }}>This code is only shown once — note it down.</p>
        </Modal>
      )}
    </div>
  );
}

function ReportItemModal({ onClose, onDone }) {
  const fileRef = useRef(null);
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [imgFile, setImgFile] = useState(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      let image_url = null;
      if (imgFile) { try { image_url = await uploadImage(imgFile); } catch (e) { toast("Image upload skipped: " + e.message); } }
      await api("/api/lostfound", { method: "POST", body: JSON.stringify({ title, description, location, image_url }) });
      toast("Item reported — thanks for helping out!");
      onDone();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  return (
    <Modal title="Report a found item" onClose={onClose}>
      <form className="complaint-form" onSubmit={submit}>
        <label>Item title<input required value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Black wallet" /></label>
        <label>Description<textarea rows={3} value={description} onChange={e => setDescription(e.target.value)} placeholder="Any identifying details" /></label>
        <label>Where was it found?<input value={location} onChange={e => setLocation(e.target.value)} placeholder="e.g. Library entrance" /></label>
        <label>Photo (optional)<input type="file" accept="image/*" ref={fileRef} onChange={e => setImgFile(e.target.files?.[0] || null)} /></label>
        <button className="btn brand wide" disabled={busy}>{busy ? "Submitting…" : "Report item"}</button>
      </form>
    </Modal>
  );
}
