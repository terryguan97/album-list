/**
 * Public-site data store.
 *
 * The site reads one published Firestore document (public/library) over the REST
 * API: one read per visit, and no Firebase SDK in the public bundle. The last copy
 * is cached in localStorage, so repeat visits render instantly and then refresh.
 * If the database can't be reached and nothing is cached, it falls back to the
 * bundled data files.
 */
import { useSyncExternalStore } from "react";
import { normalizeAlbums, sortChangelog } from "./libraryModel";
import { firebaseConfig, isFirebaseConfigured, PUBLIC_DOC } from "./firebaseConfig";

const CACHE_KEY = "album-list:library:v1";

let state = { status: "loading", albums: [], changelog: [], source: null };
let lastRaw = null;
const listeners = new Set();

function apply(lib, source) {
  state = {
    status: "ready",
    albums: normalizeAlbums(lib.albums ?? [], lib.changelog ?? []),
    changelog: sortChangelog(lib.changelog ?? []),
    source,
  };
  listeners.forEach((l) => l());
}

// Render from cache straight away, before any network request.
try {
  const cached = localStorage.getItem(CACHE_KEY);
  if (cached) {
    apply(JSON.parse(cached), "cache");
    lastRaw = cached;
  }
} catch {
  /* corrupt or unavailable cache: ignore */
}

async function fetchPublished() {
  const { projectId, apiKey } = firebaseConfig;
  const path = PUBLIC_DOC.join("/");
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/(default)/documents/${path}?key=${apiKey}&mask.fieldPaths=data`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Firestore ${res.status}`);
  const raw = (await res.json())?.fields?.data?.stringValue;
  if (!raw) throw new Error("Published library is empty");
  return raw;
}

let loading = null;
export function loadLibrary() {
  loading ??= (async () => {
    try {
      if (!isFirebaseConfigured) throw new Error("Firebase is not configured");
      const raw = await fetchPublished();
      if (raw !== lastRaw) {
        apply(JSON.parse(raw), "remote");
        lastRaw = raw;
        try { localStorage.setItem(CACHE_KEY, raw); } catch { /* storage full: fine */ }
      }
    } catch (err) {
      console.warn("Using fallback album data:", err.message);
      if (state.status !== "ready") {
        const { legacyLibrary } = await import("@/data/legacy");
        apply(legacyLibrary(), "bundled");
      }
    }
  })();
  return loading;
}

const subscribe = (l) => { listeners.add(l); return () => listeners.delete(l); };
const getState = () => state;

/** { status: "loading" | "ready", albums, changelog, source } */
export function useLibrary() {
  return useSyncExternalStore(subscribe, getState);
}
