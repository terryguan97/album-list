import { lazy, Suspense } from "react";
import { Routes, Route, Navigate } from "react-router-dom";
import Home from "./pages/Home";
import About from "./pages/About";
import Changelog from "./pages/Changelog";
import { useLibrary } from "./lib/library";

// Loaded only when /cp is opened, so the public site never downloads Firebase.
const ControlPanel = lazy(() => import("./pages/ControlPanel"));

/** Holds public pages until album data is available (instant when cached). */
function WhenLoaded({ children }) {
  const { status } = useLibrary();
  return status === "ready" ? children : <div className="h-screen bg-[#0c0c0c]" />;
}

export default function App() {
  return (
    <Routes>
      <Route path="/"          element={<WhenLoaded><Home /></WhenLoaded>} />
      <Route path="/about"     element={<WhenLoaded><About /></WhenLoaded>} />
      <Route path="/changelog" element={<WhenLoaded><Changelog /></WhenLoaded>} />
      <Route path="/cp"        element={<Suspense fallback={null}><ControlPanel /></Suspense>} />
      <Route path="*"          element={<Navigate to="/" replace />} />
    </Routes>
  );
}
