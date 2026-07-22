import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { api, toast, uploadImage, timeAgo, fmtDate } from "../api";
import { useStore } from "../store.jsx";
import { PriorityBadge, StatusBadge, CategoryTag, StarRating, Empty, Modal } from "../components.jsx";

/* ============================================================
   Student dashboard — stats + my complaints
   ============================================================ */
export function StudentDashboard() {
  const { user } = useStore();
  const [complaints, setComplaints] = useState(null);
  const [tab, setTab] = useState("all");

  useEffect(() => { api("/api/complaints/mine").then(setComplaints).catch(() => setComplaints([])); }, []);

  if (!complaints) return <div className="page-loading">Loading your complaints…</div>;

  const open = complaints.filter(c => !["Resolved", "Closed"].includes(c.status));
  const resolved = complaints.filter(c => ["Resolved", "Closed"].includes(c.status));
  const critical = open.filter(c => c.priority === "Critical");
  const shown = tab === "open" ? open : tab === "resolved" ? resolved : complaints;

  return (
    <div className="wrap dash">
      <div className="dash-head">
        <div>
          <h1>Hi {user.name.split(" ")[0]} 👋</h1>
          <p className="muted">{user.hostel_block} · Room {user.room_number}</p>
        </div>
        <div className="dash-head-ctas">
          <Link to="/hub" className="btn ghost">🧩 Services</Link>
          <Link to="/student/new" className="btn brand">＋ Report an Issue</Link>
        </div>
      </div>

      <div className="stat-cards">
        <div className="stat-card"><b>{complaints.length}</b><span>Total complaints</span></div>
        <div className="stat-card"><b>{open.length}</b><span>Open</span></div>
        <div className="stat-card"><b>{resolved.length}</b><span>Resolved</span></div>
        <div className={"stat-card" + (critical.length ? " alert" : "")}><b>{critical.length}</b><span>Critical open</span></div>
      </div>

      <div className="tabbar">
        <button className={tab === "all" ? "on" : ""} onClick={() => setTab("all")}>All ({complaints.length})</button>
        <button className={tab === "open" ? "on" : ""} onClick={() => setTab("open")}>Open ({open.length})</button>
        <button className={tab === "resolved" ? "on" : ""} onClick={() => setTab("resolved")}>Resolved ({resolved.length})</button>
      </div>

      {shown.length === 0
        ? <Empty icon="🎉" text="No complaints here — everything's running smoothly!" />
        : <div className="complaint-list">
            {shown.map(c => <ComplaintCard key={c.id} c={c} />)}
          </div>}
    </div>
  );
}

export function ComplaintCard({ c }) {
  return (
    <Link to={`/complaint/${c.id}`} className="complaint-card">
      <div className="cc-top">
        <CategoryTag cat={c.category} />
        <div className="cc-badges"><PriorityBadge priority={c.priority} /><StatusBadge status={c.status} /></div>
      </div>
      <h3>{c.title}</h3>
      <p className="cc-desc">{c.ai_summary || c.description}</p>
      <div className="cc-foot">
        <span>{c.hostel_block} · {c.room_number}</span>
        <span>{timeAgo(c.created_at)}</span>
        {c.staff_name && <span>👤 {c.staff_name}</span>}
      </div>
    </Link>
  );
}

/* ============================================================
   New complaint form
   ============================================================ */
export function NewComplaint() {
  const { user, categoryMeta } = useStore();
  const nav = useNavigate();
  const [searchParams] = useSearchParams();
  const presetCategory = searchParams.get("category");
  const fileRef = useRef(null);
  const [title, setTitle] = useState(presetCategory ? `${categoryMeta(presetCategory).label} issue: ` : "");
  const [description, setDescription] = useState("");
  const [roomNumber, setRoomNumber] = useState(user.room_number || "");
  const [imgFile, setImgFile] = useState(null);
  const [imgPreview, setImgPreview] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const wordCount = description.trim() ? description.trim().split(/\s+/).length : 0;

  const pickImage = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setImgFile(f);
    setImgPreview(URL.createObjectURL(f));
  };

  const submit = async (e) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try {
      let image_url = null;
      if (imgFile) {
        try { image_url = await uploadImage(imgFile); }
        catch (e) { toast("Image upload skipped: " + e.message); }
      }
      const c = await api("/api/complaints", {
        method: "POST",
        body: JSON.stringify({ title, description, room_number: roomNumber, image_url }),
      });
      toast(`Complaint submitted — AI categorized it as ${c.category} (${c.priority} priority)`);
      nav(`/complaint/${c.id}`);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="wrap narrow">
      <h1 className="page-title">Report an Issue</h1>
      <p className="muted">Describe what's wrong — our AI will categorize it, assess urgency, and route it to the right team.</p>
      <form onSubmit={submit} className="complaint-form">
        <label>Title<input required value={title} onChange={e => setTitle(e.target.value)} placeholder="e.g. Fan not working in room" maxLength={120} /></label>
        <label>
          Description
          <textarea required rows={6} value={description} onChange={e => setDescription(e.target.value)}
            placeholder="Describe the issue in detail — when it started, how severe it is, anything you've already tried…" />
          <small className="word-count">{wordCount} words</small>
        </label>
        <label>Room / location<input required value={roomNumber} onChange={e => setRoomNumber(e.target.value)} placeholder="Your room, or e.g. '2nd floor common washroom'" /></label>
        <label>Photo (optional)
          <input type="file" accept="image/*" ref={fileRef} onChange={pickImage} />
          <small>Our AI can analyze the photo to help identify the issue.</small>
        </label>
        {imgPreview && <img src={imgPreview} alt="preview" className="img-preview" />}
        {err && <p className="form-err">{err}</p>}
        <button className="btn brand wide" disabled={busy}>{busy ? "Submitting & running AI triage…" : "Submit complaint"}</button>
      </form>
    </div>
  );
}

/* ============================================================
   Complaint detail — shared by student / staff / admin
   ============================================================ */
export function ComplaintDetail() {
  const { id } = useParams();
  const { user } = useStore();
  const [c, setC] = useState(null);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [noteModal, setNoteModal] = useState(null); // { type: 'status', status } | { type: 'reopen' } | null
  const [noteText, setNoteText] = useState("");

  const load = () => api(`/api/complaints/${id}`).then(setC).catch(e => setErr(e.message));
  useEffect(() => { load(); }, [id]);

  if (err) return <div className="wrap narrow"><p className="form-err">{err}</p></div>;
  if (!c) return <div className="page-loading">Loading…</div>;

  const isOwner = user.role === "student" && c.student_id === user.id;
  const isAssignedStaff = user.role === "staff" && c.assigned_staff_id === user.id;
  const isAdmin = user.role === "admin";
  const canUpdateStatus = isAssignedStaff || isAdmin;
  const canReopen = isOwner && ["Resolved", "Closed"].includes(c.status);
  const canRate = isOwner && ["Resolved", "Closed"].includes(c.status) && !c.rating;
  const canMarkResolved = isOwner && !["Resolved", "Closed"].includes(c.status);

  const postComment = async (e) => {
    e.preventDefault();
    if (!comment.trim()) return;
    setBusy(true);
    try {
      await api(`/api/complaints/${id}/comments`, { method: "POST", body: JSON.stringify({ message: comment }) });
      setComment(""); load();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  const closeNoteModal = () => { setNoteModal(null); setNoteText(""); };

  const confirmNoteModal = async () => {
    setBusy(true);
    try {
      if (noteModal.type === "status") {
        await api(`/api/staff/complaints/${id}/status`, { method: "PUT", body: JSON.stringify({ status: noteModal.status, note: noteText }) });
        toast(`Status updated to ${noteModal.status}`);
      } else if (noteModal.type === "reopen") {
        await api(`/api/complaints/${id}/reopen`, { method: "POST", body: JSON.stringify({ reason: noteText }) });
        toast("Complaint reopened");
      } else if (noteModal.type === "student_resolve") {
        await api(`/api/complaints/${id}/resolve`, { method: "POST", body: JSON.stringify({ note: noteText }) });
        toast("Marked as resolved — thanks for letting us know!");
      }
      closeNoteModal(); load();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  const claim = async () => {
    setBusy(true);
    try { await api(`/api/staff/complaints/${id}/claim`, { method: "POST" }); toast("Claimed — good luck!"); load(); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  const rate = async (rating) => {
    setBusy(true);
    try { await api(`/api/complaints/${id}/feedback`, { method: "POST", body: JSON.stringify({ rating }) }); toast("Thanks for the feedback!"); load(); }
    catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  const STATUS_FLOW = { "Submitted": "Acknowledged", "Acknowledged": "In Progress", "In Progress": "Resolved", "Reopened": "In Progress" };
  const nextStatus = STATUS_FLOW[c.status];

  return (
    <div className="wrap narrow complaint-detail">
      {c.emergency_flag && (
        <div className="emergency-banner">
          🚨 <b>This looks like it could be a genuine emergency.</b>
          <span>If someone is hurt or in immediate danger, don't wait for this ticket — use the <Link to="/emergency">Emergency page</Link> or call hostel security right now.</span>
        </div>
      )}
      <div className="cd-head">
        <div>
          <CategoryTag cat={c.category} />
          <h1>{c.title}</h1>
          <p className="muted">{c.hostel_block} · Room {c.room_number} · Reported by {c.student_name} · {fmtDate(c.created_at)}</p>
        </div>
        <div className="cc-badges"><PriorityBadge priority={c.priority} /><StatusBadge status={c.status} /></div>
      </div>

      {c.image_url && <img src={c.image_url} alt="Complaint" className="cd-image" />}

      <div className="ai-panel">
        <div className="ai-panel-head">🤖 AI Triage <span className="ai-source">{c.ai_source === "claude" ? "Claude AI" : "Rule-based"}</span></div>
        {c.ai_summary && <p><b>Summary:</b> {c.ai_summary}</p>}
        {c.ai_solution && <p><b>Suggested first action:</b> {c.ai_solution}</p>}
        {c.ai_image_tag && <p><b>Photo analysis:</b> {c.ai_image_tag}</p>}
      </div>

      <div className="cd-body">
        <p>{c.description}</p>
      </div>

      {c.assigned_staff_id
        ? <p className="muted">🛠️ Assigned to <b>{c.staff_name}</b></p>
        : c.suggested_staff_name
          ? <p className="muted">⏳ Waiting to be claimed — likely by <b>{c.suggested_staff_name}</b> or the hostel warden</p>
          : <p className="muted">⏳ Not yet assigned to a staff member</p>}

      {user.role === "staff" && !c.assigned_staff_id && (
        <button className="btn brand" disabled={busy} onClick={claim}>Claim this complaint</button>
      )}

      {canUpdateStatus && (
        <div className="status-actions">
          {nextStatus && <button className="btn brand" disabled={busy} onClick={() => setNoteModal({ type: "status", status: nextStatus })}>Mark as {nextStatus}</button>}
          {c.status !== "Closed" && c.status === "Resolved" && <button className="btn ghost" disabled={busy} onClick={() => setNoteModal({ type: "status", status: "Closed" })}>Close ticket</button>}
        </div>
      )}

      {canMarkResolved && (
        <button className="btn ghost" disabled={busy} onClick={() => setNoteModal({ type: "student_resolve" })}>✅ Mark as resolved myself</button>
      )}

      {canReopen && <button className="btn ghost" disabled={busy} onClick={() => setNoteModal({ type: "reopen" })}>🔁 Reopen — not actually fixed</button>}

      {canRate && (
        <div className="rate-box">
          <p>How was the fix?</p>
          <StarRating onChange={rate} />
        </div>
      )}
      {c.rating && (
        <div className="rate-box">
          <p>Your rating:</p>
          <StarRating value={c.rating} readOnly />
        </div>
      )}

      <h3 className="timeline-title">Timeline</h3>
      <ol className="timeline">
        {(c.timeline || []).map((t, i) => (
          <li key={i}>
            <span className="tl-dot" /><b>{t.status}</b><span className="tl-time">{fmtDate(t.at)}</span>
            {t.note && <p>{t.note}</p>}
          </li>
        ))}
      </ol>

      <h3 className="timeline-title">Discussion</h3>
      <div className="comments">
        {c.comments.length === 0 && <p className="muted">No messages yet.</p>}
        {c.comments.map(cm => (
          <div key={cm.id} className={"comment " + (cm.author_role === "student" ? "student" : "staff")}>
            <b>{cm.author_name}</b> <span className="muted">({cm.author_role}) · {timeAgo(cm.created_at)}</span>
            <p>{cm.message}</p>
          </div>
        ))}
      </div>
      <form className="comment-form" onSubmit={postComment}>
        <input value={comment} onChange={e => setComment(e.target.value)} placeholder="Write a message…" />
        <button disabled={busy}>Send</button>
      </form>

      {noteModal && (
        <Modal
          title={noteModal.type === "reopen" ? "Reopen complaint" : noteModal.type === "student_resolve" ? "Mark as resolved" : `Mark as ${noteModal.status}`}
          onClose={closeNoteModal}
        >
          <label className="note-modal-label">
            {noteModal.type === "reopen"
              ? "What's still wrong? This helps staff fix it properly."
              : noteModal.type === "student_resolve"
                ? "Anything worth noting for staff? (optional)"
                : "Add a short note (optional)"}
            <textarea rows={3} autoFocus value={noteText} onChange={e => setNoteText(e.target.value)}
              placeholder={
                noteModal.type === "reopen" ? "e.g. The fan still makes noise after being fixed"
                : noteModal.type === "student_resolve" ? "e.g. Fixed it myself, thanks for the quick suggestion"
                : "e.g. Checked the switchboard, replacing the part tomorrow"
              } />
          </label>
          <div className="modal-actions">
            <button className="btn brand" disabled={busy} onClick={confirmNoteModal}>
              {busy ? "Saving…" : noteModal.type === "reopen" ? "Reopen" : noteModal.type === "student_resolve" ? "Mark as resolved" : "Update status"}
            </button>
            <button className="btn ghost" disabled={busy} onClick={closeNoteModal}>Cancel</button>
          </div>
        </Modal>
      )}
    </div>
  );
}
