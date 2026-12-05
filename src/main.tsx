import "./i18n";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

// Spotify only accepts redirects to 127.0.0.1, not localhost.
if (window.location.hostname === "localhost") {
  window.location.replace(window.location.href.replace("//localhost", "//127.0.0.1"));
} else {
  createRoot(document.getElementById("root")!).render(<App />);
}
