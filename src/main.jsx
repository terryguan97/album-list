import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import "./index.css";
import App from "./App.jsx";
import { loadLibrary } from "./lib/library";

const base = import.meta.env.BASE_URL; // "/album-list/"

// Old hash links (…/album-list/#/changelog) → clean paths (…/album-list/changelog)
if (window.location.hash.startsWith("#/")) {
  window.history.replaceState(null, "", base + window.location.hash.slice(2));
}

loadLibrary();

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <BrowserRouter basename={base.replace(/\/$/, "") || "/"}>
      <App />
    </BrowserRouter>
  </StrictMode>
);
