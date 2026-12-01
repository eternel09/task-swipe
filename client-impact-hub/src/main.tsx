import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { DexieRepository } from "./data/dexieRepository";
import "./index.css";
import { HubProvider } from "./state/store";

// The only place that knows which storage is used. Swap for an API-backed Repository in V2.
const repo = new DexieRepository();

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <HubProvider repo={repo}>
      <App />
    </HubProvider>
  </StrictMode>,
);
