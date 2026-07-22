import { useEffect, useState } from "react";
import { api, toast } from "../api";
import { useStore } from "../store.jsx";
import { Empty } from "../components.jsx";

export function MessPage() {
  const { user, meta } = useStore();
  const [menu, setMenu] = useState(null);
  const [suggestions, setSuggestions] = useState(null);
  const [message, setMessage] = useState("");
  const [caterer, setCaterer] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null); // {day, meal}
  const [form, setForm] = useState({});

  const load = () => api("/api/mess/menu").then(setMenu).catch(() => setMenu([]));
  useEffect(load, []);
  useEffect(() => {
    if (user.role === "admin" || user.staff_category === "mess") {
      api("/api/mess/suggestions").then(setSuggestions).catch(() => setSuggestions([]));
    }
  }, [user]);

  const cell = (day, meal) => menu?.find(m => m.day_of_week === day && m.meal_type === meal);

  const submitSuggestion = async (e) => {
    e.preventDefault();
    if (!message.trim()) return;
    setBusy(true);
    try {
      await api("/api/mess/suggestions", { method: "POST", body: JSON.stringify({ message, caterer }) });
      toast("Thanks — your suggestion was sent to the mess committee!");
      setMessage(""); setCaterer("");
    } catch (e) { toast(e.message); } finally { setBusy(false); }
  };

  const startEdit = (day, meal) => {
    const c = cell(day, meal) || {};
    setEditing({ day, meal });
    setForm({ veg_items: c.veg_items || "", non_veg_items: c.non_veg_items || "", special_items: c.special_items || "", caterer: c.caterer || "" });
  };
  const saveEdit = async () => {
    try {
      await api("/api/mess/menu", { method: "PUT", body: JSON.stringify({ day_of_week: editing.day, meal_type: editing.meal, ...form }) });
      toast("Menu updated");
      setEditing(null); load();
    } catch (e) { toast(e.message); }
  };

  const isAdmin = user.role === "admin";

  return (
    <div className="wrap dash">
      <h1 className="page-title">🍽️ Mess Menu</h1>
      <p className="muted" style={{ marginBottom: 20 }}>Weekly menu — repeats every week. Timings: {Object.entries(meta.messTimings || {}).map(([k, v]) => `${k} ${v}`).join(" · ")}</p>

      {!menu ? <div className="page-loading">Loading menu…</div> : (
        <div className="mess-grid">
          {meta.daysOfWeek.map(day => (
            <div className="mess-day-card" key={day}>
              <h4>{day}</h4>
              {meta.mealTypes.map(meal => {
                const c = cell(day, meal);
                const isEditingThis = editing?.day === day && editing?.meal === meal;
                return (
                  <div className="mess-meal-row" key={meal}>
                    <b>{meal}</b>
                    {isEditingThis ? (
                      <div className="mess-edit-form">
                        <input placeholder="Veg items" value={form.veg_items} onChange={e => setForm(f => ({ ...f, veg_items: e.target.value }))} />
                        <input placeholder="Non-veg items" value={form.non_veg_items} onChange={e => setForm(f => ({ ...f, non_veg_items: e.target.value }))} />
                        <input placeholder="Special items" value={form.special_items} onChange={e => setForm(f => ({ ...f, special_items: e.target.value }))} />
                        <input placeholder="Caterer" value={form.caterer} onChange={e => setForm(f => ({ ...f, caterer: e.target.value }))} />
                        <div className="mess-edit-actions">
                          <button className="btn brand sm" onClick={saveEdit}>Save</button>
                          <button className="btn ghost sm" onClick={() => setEditing(null)}>Cancel</button>
                        </div>
                      </div>
                    ) : (
                      <>
                        {c?.special_items && <span className="mess-special">⭐ {c.special_items}</span>}
                        {c?.veg_items && <span>🟢 {c.veg_items}</span>}
                        {c?.non_veg_items && <span>🍗 {c.non_veg_items}</span>}
                        {c?.caterer && <small className="muted">Caterer: {c.caterer}</small>}
                        {isAdmin && <button className="btn ghost sm" onClick={() => startEdit(day, meal)}>Edit</button>}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      )}

      <h2 className="sec-title" style={{ marginTop: 40, textAlign: "left" }}>Suggestions &amp; feedback</h2>
      <form className="complaint-form" onSubmit={submitSuggestion} style={{ maxWidth: 520 }}>
        <label>Which caterer/meal is this about? (optional)
          <input value={caterer} onChange={e => setCaterer(e.target.value)} placeholder="e.g. Hostel Mess Committee" />
        </label>
        <label>Your suggestion or complaint
          <textarea rows={3} required value={message} onChange={e => setMessage(e.target.value)} placeholder="e.g. Could we get more variety in breakfast options?" />
        </label>
        <button className="btn brand" disabled={busy}>Send to mess committee</button>
      </form>

      {suggestions && (
        <>
          <h2 className="sec-title" style={{ marginTop: 40, textAlign: "left" }}>Recent suggestions ({suggestions.length})</h2>
          {suggestions.length === 0 ? <Empty text="No suggestions yet." /> : (
            <div className="comments">
              {suggestions.map(s => (
                <div className="comment" key={s.id}>
                  <b>{s.student_name}</b> <span className="muted">{s.caterer ? `· ${s.caterer}` : ""}</span>
                  <p>{s.message}</p>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
}
