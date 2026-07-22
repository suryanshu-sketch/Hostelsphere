import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api, toast } from "../api";
import { useStore } from "../store.jsx";
import { Empty } from "../components.jsx";
import { ComplaintCard } from "./student.jsx";

export function StaffDashboard() {
  const { user, categoryMeta } = useStore();
  const [queue, setQueue] = useState(null);
  const [mine, setMine] = useState(null);
  const [tab, setTab] = useState("queue");

  const load = () => {
    api("/api/staff/queue").then(setQueue).catch(() => setQueue([]));
    api("/api/staff/mine").then(setMine).catch(() => setMine([]));
  };
  useEffect(load, []);

  const claim = async (id) => {
    try { await api(`/api/staff/complaints/${id}/claim`, { method: "POST" }); toast("Claimed!"); load(); }
    catch (e) { toast(e.message); }
  };

  if (!queue || !mine) return <div className="page-loading">Loading your queue…</div>;

  const active = mine.filter(c => !["Resolved", "Closed"].includes(c.status));
  const done = mine.filter(c => ["Resolved", "Closed"].includes(c.status));
  const cat = user.staff_category === "general" ? { label: "General / Warden", emoji: "🧰" } : categoryMeta(user.staff_category);

  return (
    <div className="wrap dash">
      <div className="dash-head">
        <div>
          <h1>Hi {user.name.split(" ")[0]} 🛠️</h1>
          <p className="muted">{cat.emoji} {cat.label} maintenance staff</p>
        </div>
        <Link to="/hub" className="btn ghost">🧩 Services</Link>
      </div>

      <div className="stat-cards">
        <div className="stat-card"><b>{queue.length}</b><span>Unassigned in your queue</span></div>
        <div className="stat-card"><b>{active.length}</b><span>Assigned to you (active)</span></div>
        <div className="stat-card"><b>{done.length}</b><span>Resolved by you</span></div>
      </div>

      <div className="tabbar">
        <button className={tab === "queue" ? "on" : ""} onClick={() => setTab("queue")}>Queue ({queue.length})</button>
        <button className={tab === "active" ? "on" : ""} onClick={() => setTab("active")}>My Active ({active.length})</button>
        <button className={tab === "done" ? "on" : ""} onClick={() => setTab("done")}>Resolved ({done.length})</button>
      </div>

      {tab === "queue" && (
        queue.length === 0
          ? <Empty icon="✅" text="No unassigned complaints right now — nice work staying on top of things!" />
          : <div className="complaint-list">
              {queue.map(c => (
                <div key={c.id} className="queue-row">
                  <ComplaintCard c={c} />
                  <button className="btn brand" onClick={() => claim(c.id)}>Claim</button>
                </div>
              ))}
            </div>
      )}
      {tab === "active" && (
        active.length === 0
          ? <Empty icon="🎉" text="Nothing active — claim something from the queue." />
          : <div className="complaint-list">{active.map(c => <ComplaintCard key={c.id} c={c} />)}</div>
      )}
      {tab === "done" && (
        done.length === 0
          ? <Empty icon="🕐" text="Resolved tickets will show up here." />
          : <div className="complaint-list">{done.map(c => <ComplaintCard key={c.id} c={c} />)}</div>
      )}
    </div>
  );
}
