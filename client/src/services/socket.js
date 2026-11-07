import { io } from "socket.io-client";

const devPerfEnabled = import.meta.env.DEV;
let previousDisconnectAt = null;

const socket = io(import.meta.env.VITE_SOCKET_URL || window.location.origin, {
  path: "/socket.io",
  autoConnect: true,
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  timeout: 20000
});

socket.on("connect", () => {
  if (devPerfEnabled) {
    console.info("[PERF][socket-connect]", {
      socketId: socket.id,
      transport: socket.io.engine?.transport?.name || "unknown",
      recovered: Boolean(socket.recovered),
      reconnectDurationMs: previousDisconnectAt === null
        ? null
        : Number((performance.now() - previousDisconnectAt).toFixed(2))
    });
  }
  previousDisconnectAt = null;
  socket.auth = {
    sessionToken: window.sessionStorage.getItem("ipl_session_token") || "",
    teamName: window.sessionStorage.getItem("ipl_user_team") || "",
    managerName: window.localStorage.getItem("ipl_manager_name") || ""
  };
});

socket.on("disconnect", (reason) => {
  previousDisconnectAt = performance.now();
  if (devPerfEnabled) {
    console.info("[PERF][socket-disconnect]", { reason, socketId: socket.id });
  }
});

if (devPerfEnabled) {
  socket.io.on("reconnect_attempt", (attempt) => {
    console.debug("[PERF][socket-reconnect-attempt]", { attempt });
  });
  socket.io.on("reconnect_error", (error) => {
    console.warn("[PERF][socket-reconnect-error]", { message: error?.message || "unknown error" });
  });
  socket.io.on("reconnect_failed", () => {
    console.error("[PERF][socket-reconnect-failed]");
  });
}

export default socket;
