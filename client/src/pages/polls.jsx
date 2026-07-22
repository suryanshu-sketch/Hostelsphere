import { useEffect, useState } from "react";
import { api, toast, fmtDate } from "../api";
import { useStore } from "../store.jsx";
import { Empty } from "../components.jsx";

export function PollsPage() {
  const { user } = useStore();
  const [polls, setPolls] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState({ question: "", options: ["", ""], category: "general", closes_at: "" });
  const [busy, setBusy] = useState(false);

  const load = () => api("/api/polls").then(setPolls).catch(() => setPolls([]));
  useEffect(load, []);

  const vote = async (pollId, optionIndex) => {
    try { await api(`/api/polls/${pollId}/vote`, { method: "POST", body: JSON.stringify({ optionIndex }) }); toast("Vote counted!"); load(); }
    catch (e) { toast(e.message); }
  };

  const addOption = () => setForm(f => ({ ...f, options: [...f.options, ""] }));
  const setOption = (i, v) => setForm(f => ({ ...f, options: f.options.map((o, idx) => idx === i ? v : o) }));
  const removeOption = (i) => setForm(f => ({ ...f, options: f.options.filter((_, idx) => idx !== i) }));

  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api("/api/polls", { method: "POST", body: JSON.stringify({ ...form, options: form.options.filter(o => o.trim()) }) });
      toast("Poll created");
      setForm({ question: "", options: ["", ""], category: "general", closes_at: "" });
      setShowForm(false); load();
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  return (
    <div className="wrap dash">
      <div className="dash-head">
        <h1 className="page-title">🗳️ Polls &amp; Voting</h1>
        {user.role === "admin" && <button className="btn brand" onClick={() => setShowForm(s => !s)}>{showForm ? "Cancel" : "+ New poll"}</button>}
      </div>

      {showForm && (
        <form className="complaint-form" onSubmit={submit} style={{ maxWidth: 560, marginBottom: 30 }}>
          <label>Question<input required value={form.question} onChange={e => setForm(f => ({ ...f, question: e.target.value }))} /></label>
          {form.options.map((o, i) => (
            <label key={i}>Option {i + 1}
              <div style={{ display: "flex", gap: 8 }}>
                <input required value={o} onChange={e => setOption(i, e.target.value)} />
                {form.options.length > 2 && <button type="button" className="icon-btn" onClick={() => removeOption(i)}>✕</button>}
              </div>
            </label>
          ))}
          <button type="button" className="btn ghost sm" onClick={addOption} style={{ alignSelf: "flex-start" }}>+ Add option</button>
          <label>Category
            <select value={form.category} onChange={e => setForm(f => ({ ...f, category: e.target.value }))}>
              <option value="menu">Menu</option><option value="event">Event</option><option value="facility">Facility</option><option value="general">General</option>
            </select>
          </label>
          <label>Closes at (optional)<input type="datetime-local" value={form.closes_at} onChange={e => setForm(f => ({ ...f, closes_at: e.target.value }))} /></label>
          <button className="btn brand wide" disabled={busy}>{busy ? "Creating…" : "Create poll"}</button>
        </form>
      )}

      {!polls ? <div className="page-loading">Loading…</div> : polls.length === 0 ? <Empty text="No polls yet." /> : (
        <div className="complaint-list">
          {polls.map(p => {
            const closed = p.closes_at && new Date(p.closes_at) < new Date();
            const max = Math.max(1, ...p.counts);
            return (
              <div className="complaint-card" key={p.id} style={{ cursor: "default" }}>
                <div className="cc-top"><b>{p.question}</b>
                  <span className="muted">{p.totalVotes} vote{p.totalVotes === 1 ? "" : "s"}{closed ? " · Closed" : ""}</span>
                </div>
                {p.options.map((opt, i) => (
                  <div className="bar-row" key={i}>
                    <span className="bar-label">{opt}{p.myVote === i && " ✓"}</span>
                    <div className="bar-track"><div className="bar-fill brand" style={{ width: `${(p.counts[i] / max) * 100}%` }} /></div>
                    <span className="bar-n">{p.counts[i]}</span>
                  </div>
                ))}
                {user.role === "student" && p.myVote === null && !closed && (
                  <div className="poll-vote-row">
                    {p.options.map((opt, i) => (
                      <button key={i} className="btn ghost sm" onClick={() => vote(p.id, i)}>{opt}</button>
                    ))}
                  </div>
                )}
                {p.closes_at && <small className="muted">Closes {fmtDate(p.closes_at)}</small>}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
