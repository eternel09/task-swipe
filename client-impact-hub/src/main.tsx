import { StrictMode, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ApiRepository, currentUser, detectServer, signOut, type SessionUser } from "./data/apiRepository";
import { DexieRepository } from "./data/dexieRepository";
import "./index.css";
import { Login } from "./screens/Login";
import { HubProvider } from "./state/store";

// The only place that knows which storage is used:
// served by the Laravel back end → shared PostgreSQL database, behind user accounts; opened as a local file → this browser only.
function Root() {
  const [mode, setMode] = useState<"detecting" | "local" | "server">("detecting");
  const [user, setUser] = useState<SessionUser | null>(null);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    (async () => {
      if (await detectServer()) {
        setUser(await currentUser());
        setMode("server");
      } else setMode("local");
    })();
  }, []);

  const onUnauthorized = useCallback(() => {
    setExpired(true);
    setUser(null);
  }, []);
  const repo = useMemo(() => (mode === "server" ? new ApiRepository(onUnauthorized) : mode === "local" ? new DexieRepository() : null), [mode, onUnauthorized]);

  if (!repo) return <div className="grid h-screen place-items-center text-ink-3">Loading…</div>;
  if (mode === "server" && !user) return <Login expired={expired} onSignedIn={(u) => { setExpired(false); setUser(u); }} />;
  return (
    <HubProvider repo={repo} shared={mode === "server"} user={user ?? undefined} onSignOut={mode === "server" ? async () => { await signOut(); setUser(null); } : undefined}>
      <App />
    </HubProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
