import axios from "axios";
import { applyRoomSession, sessionForRequest } from './roomSession';

// Same-origin by default. Vite proxies API calls during development and Express
// serves the built app in production, so no external backend URL is baked in.
const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "/api",
  timeout: 30000
});

api.interceptors.request.use((config) => {
  if (typeof window !== "undefined") {
    const persisted = sessionForRequest(config);
    if (persisted) applyRoomSession(persisted);
    const token = persisted?.sessionToken || window.sessionStorage.getItem("ipl_session_token");
    const team = persisted?.teamCode || window.sessionStorage.getItem("ipl_user_team");
    const manager = persisted?.managerName || window.sessionStorage.getItem("ipl_manager_name");
    if (token) config.headers["x-session-token"] = token;
    if (team) config.headers["x-team-name"] = team;
    if (manager) config.headers["x-manager-name"] = manager;
  }
  return config;
});

export default api;
