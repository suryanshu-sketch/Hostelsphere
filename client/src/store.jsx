import { createContext, useContext, useEffect, useState } from "react";
import { api, toast } from "./api";

const Ctx = createContext(null);
export const useStore = () => useContext(Ctx);

export function StoreProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authReady, setAuthReady] = useState(false);
  const [meta, setMeta] = useState({ categories: [], priorities: [], statuses: [], hostelBlocks: [] });

  useEffect(() => {
    api("/api/meta").then(setMeta).catch(() => {});
    if (localStorage.getItem("hs_token")) {
      api("/api/auth/me").then(d => setUser(d.user)).catch(() => localStorage.removeItem("hs_token")).finally(() => setAuthReady(true));
    } else setAuthReady(true);
  }, []);

  const login = (token, u) => { localStorage.setItem("hs_token", token); setUser(u); };
  const logout = () => { localStorage.removeItem("hs_token"); setUser(null); toast("Logged out — see you soon 👋"); };

  const categoryMeta = (key) => meta.categories.find(c => c.key === key) || { key, label: key, emoji: "📋" };

  return <Ctx.Provider value={{ user, setUser, login, logout, authReady, meta, categoryMeta }}>{children}</Ctx.Provider>;
}
