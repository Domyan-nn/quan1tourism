import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Visitor } from "./app/Visitor";
import "@fontsource/be-vietnam-pro/400.css";
import "@fontsource/be-vietnam-pro/500.css";
import "@fontsource/be-vietnam-pro/600.css";
import "./styles/styles.css";

declare const __SERVICE_WORKER__: boolean;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Visitor />
  </StrictMode>,
);

// Offline tours still work in this session without it; registration failures are silent.
if (__SERVICE_WORKER__ && "serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    void navigator.serviceWorker.register("/sw.js").catch(() => {});
  });
}
