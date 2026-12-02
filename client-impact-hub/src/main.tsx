import { StrictMode, useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { ApiRepository, detectServer, isSignedIn, signOut } from "./data/apiRepository";
import { DexieRepository } from "./data/dexieRepository";
import "./index.css";
import { Login } from "./screens/Login";
import { HubProvider } from "./state/store";

// The only place that knows which storage is used:
// served by the hub server → shared database behind a password; opened as a local file → this browser only.
function Root() {
  const [mode, setMode] = useState<"detecting" | "local" | "server">("detecting");
  const [signedIn, setSignedIn] = useState(false);
  const [expired, setExpired] = useState(false);

  useEffect(() => {
    (async () => {
      if (await detectServer()) {
        setSignedIn(await isSignedIn());
        setMode("server");
      } else setMode("local");
    })();
  }, []);

  const onUnauthorized = useCallback(() => {
    setExpired(true);
    setSignedIn(false);
  }, []);
  const repo = useMemo(() => (mode === "server" ? new ApiRepository(onUnauthorized) : mode === "local" ? new DexieRepository() : null), [mode, onUnauthorized]);

  if (!repo) return <div className="grid h-screen place-items-center text-ink-3">Loading…</div>;
  if (mode === "server" && !signedIn) return <Login expired={expired} onSignedIn={() => { setExpired(false); setSignedIn(true); }} />;
  return (
    <HubProvider repo={repo} shared={mode === "server"} onSignOut={mode === "server" ? async () => { await signOut(); setSignedIn(false); } : undefined}>
      <App />
    </HubProvider>
  );
}

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Root />
  </StrictMode>,
);
