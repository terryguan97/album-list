/**
 * Control panel at /cp. Not linked anywhere in the UI.
 *
 * Access: Google sign-in through Firebase Auth. The real protection is the
 * Firestore security rules (firestore.rules), which only let the admin UID write.
 * On top of that, the page fails closed: any account other than VITE_ADMIN_UID
 * is signed out straight away, and a build without VITE_ADMIN_UID opens for nobody.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { onAuthStateChanged, signInWithPopup, signOut } from "firebase/auth";
import { auth, googleProvider } from "@/lib/firebase";
import { isFirebaseConfigured } from "@/lib/firebaseConfig";
import {
  subscribeLibrary, commit, republish, importLibrary, downloadBackup,
} from "@/lib/cpStore";
import {
  stageAdd, stageUpdate, stageRemove, buildCommit,
} from "@/lib/pendingChanges";
import {
  isSpotifyConfigured, isSpotifyConnected, completeSpotifyLogin, connectSpotify, disconnectSpotify,
} from "@/lib/spotify";
import { AlbumsTab } from "@/components/cp/AlbumsTab";
import { ChangelogTab } from "@/components/cp/ChangelogTab";
import { PendingPanel } from "@/components/cp/PendingPanel";
import { Btn, Section } from "@/components/cp/ui";

const ADMIN_UID = import.meta.env.VITE_ADMIN_UID;

function Screen({ children }) {
  return (
    <div className="h-screen overflow-y-auto bg-[#0c0c0c] text-[#e0e0e0]">
      <div className="max-w-[960px] mx-auto px-4 md:px-8 py-8">{children}</div>
    </div>
  );
}

function Centered({ children }) {
  return (
    <Screen>
      <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 text-center">{children}</div>
    </Screen>
  );
}

/** Tab title while in the panel (index.html already sets noindex for the whole site). */
function usePanelTitle() {
  useEffect(() => {
    const title = document.title;
    document.title = "Control Panel";
    return () => { document.title = title; };
  }, []);
}

export default function ControlPanel() {
  usePanelTitle();
  const [user, setUser] = useState(undefined); // undefined while Firebase restores the session
  const [authError, setAuthError] = useState(null);

  useEffect(() => {
    if (!isFirebaseConfigured || !ADMIN_UID) return undefined;
    return onAuthStateChanged(auth, (u) => {
      if (u && u.uid !== ADMIN_UID) {
        // Not the owner: end the session immediately.
        setAuthError("This account doesn't have access.");
        signOut(auth);
        return;
      }
      setUser(u);
    });
  }, []);

  if (!isFirebaseConfigured || !ADMIN_UID) {
    return <Centered><p className="text-sm text-[#888]">The control panel is not configured.</p></Centered>;
  }
  if (user === undefined) return <Screen />;

  if (!user) {
    return (
      <Centered>
        <p className="font-mono text-[11px] tracking-widest text-[#888]">CONTROL PANEL</p>
        <Btn variant="primary" onClick={() => signInWithPopup(auth, googleProvider).catch((e) => setAuthError(e.message))}>
          SIGN IN WITH GOOGLE
        </Btn>
        {authError && <p className="font-mono text-[10px] text-[#f87171]">{authError}</p>}
      </Centered>
    );
  }

  return <Panel user={user} />;
}

// ─── Signed-in panel ──────────────────────────────────────────────────────────

function Panel({ user }) {
  const [lib, setLib] = useState({ albums: [], changelog: [], ready: false });
  const [loadError, setLoadError] = useState(null);
  const [tab, setTab] = useState("albums");
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState(null);
  const [spotifyOn, setSpotifyOn] = useState(isSpotifyConnected);

  useEffect(() => subscribeLibrary(setLib, (e) => setLoadError(e.message)), []);

  const flash = useCallback((text, error = false) => {
    setToast({ text, error, at: Date.now() });
  }, []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), toast.error ? 8000 : 3000);
    return () => clearTimeout(t);
  }, [toast]);

  // Finish a Spotify login when we come back from Spotify with ?code=…
  useEffect(() => {
    completeSpotifyLogin()
      .then((done) => { if (done) { setSpotifyOn(true); flash("Spotify connected"); } })
      .catch((e) => flash(e.message, true));
  }, [flash]);

  const onSpotifyLost = useCallback(() => setSpotifyOn(false), []);

  /** Runs a write, shows the result, and returns true on success. */
  const run = useCallback(async (message, fn) => {
    setBusy(true);
    try {
      await fn();
      if (message) flash(message);
      return true;
    } catch (e) {
      console.error(e);
      flash(e.code === "permission-denied" ? "Permission denied: check firestore.rules and your admin UID." : e.message, true);
      return false;
    } finally {
      setBusy(false);
    }
  }, [flash]);

  // Album edits are staged here and only written when you press Save.
  // history holds earlier versions of `pending`, so UNDO steps back one change.
  const [edits, setEdits] = useState(() => ({ pending: new Map(), history: [] }));
  const pending = edits.pending;
  const stage = useCallback((fn) => setEdits(({ pending: p, history }) => {
    const next = fn(p);
    return next === p ? { pending: p, history } : { pending: next, history: [...history, p] };
  }), []);

  // Warn before leaving the page with unsaved changes.
  useEffect(() => {
    if (pending.size === 0) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [pending.size]);

  const actions = useMemo(() => ({
    // ── Staged (nothing is written until saveAll) ──
    // Adding saves immediately (no confirmation); only edits wait for SAVE.
    addAlbum: (values, date) => run(`Added ${values.artist} - ${values.title} to ${values.tier}`, () =>
      commit(lib, buildCommit(lib, stageAdd(new Map(), lib.albums, values, date)))),
    updateAlbum: (saved, values) => stage((p) => stageUpdate(p, saved, values)),
    removeAlbum: (saved) => stage((p) => stageRemove(p, saved)),
    undo: () => setEdits(({ history }) => ({ pending: history.at(-1) ?? new Map(), history: history.slice(0, -1) })),
    saveAll: async () => {
      const ok = await run("Saved", () => commit(lib, buildCommit(lib, pending)));
      if (ok) setEdits({ pending: new Map(), history: [] });
      return ok;
    },

    // ── Changelog edits (their forms have their own Save button) ──
    saveEntry: (id, entry) => run("Changelog saved", () =>
      commit(lib, { log: [id ? { op: "update", id, patch: entry } : { op: "create", entry }] })),

    deleteEntry: (entry) => {
      if (!window.confirm(`Delete changelog entry from ${entry.date}?`)) return Promise.resolve(false);
      return run("Entry deleted", () => commit(lib, { log: [{ op: "delete", id: entry.id }] }));
    },
  }), [lib, run, pending, stage]);

  const empty = lib.ready && lib.albums.length === 0;
  const activeTab = empty || loadError ? "data" : tab;
  const tabs = [["albums", "ALBUMS"], ["changelog", "CHANGELOG"], ["data", "DATA"]];

  return (
    <Screen>
      <header className="flex flex-wrap items-center justify-between gap-3 mb-8">
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <Link to="/" className="text-[#e8e8e8] font-bold tracking-widest hover:text-white">Terry's Album List</Link>
          <span className="text-[#444]">·</span>
          <span className="text-[#888] tracking-widest">CONTROL PANEL</span>
        </div>
        <div className="flex items-center gap-2">
          {isSpotifyConfigured && (spotifyOn
            ? <Btn onClick={() => { disconnectSpotify(); setSpotifyOn(false); }} title="Disconnect Spotify">SPOTIFY ✓</Btn>
            : <Btn onClick={connectSpotify}>CONNECT SPOTIFY</Btn>)}
          <Btn onClick={() => signOut(auth)} title={user.email}>SIGN OUT</Btn>
        </div>
      </header>

      <nav className="flex gap-2 mb-8">
        {tabs.map(([key, label]) => (
          <Btn key={key} variant={activeTab === key ? "active" : "default"} onClick={() => setTab(key)}>{label}</Btn>
        ))}
      </nav>

      {loadError && (
        <div className="font-mono text-[11px] mb-6 flex flex-col gap-1">
          <p className="text-[#f87171]">Couldn't load data: {loadError}</p>
          <p className="text-[#888]">
            If the database rules aren't published yet, that's expected. Your UID:{" "}
            <span className="text-white select-all break-all">{user.uid}</span>
          </p>
        </div>
      )}

      {activeTab === "data" && !lib.ready ? (
        <DataTab lib={lib} user={user} busy={busy} run={run} />
      ) : !lib.ready ? (
        <p className="font-mono text-[10px] text-[#555]">Loading…</p>
      ) : activeTab === "albums" ? (
        <AlbumsTab lib={lib} pending={pending} busy={busy} actions={actions} spotifyOn={spotifyOn} onSpotifyLost={onSpotifyLost} />
      ) : activeTab === "changelog" ? (
        <ChangelogTab lib={lib} busy={busy} actions={actions} />
      ) : (
        <DataTab lib={lib} user={user} busy={busy} run={run} />
      )}

      {pending.size > 0 && <PendingPanel count={pending.size} busy={busy} actions={actions} />}

      {toast && (
        <div
          key={toast.at}
          className={`fixed top-4 right-4 z-50 max-w-sm border px-3 py-2 font-mono text-[11px] bg-[#0c0c0c] mobile-card-open ${toast.error ? "border-[#f87171] text-[#f87171]" : "border-white/40 text-white"}`}
        >
          {toast.text}
        </div>
      )}
    </Screen>
  );
}

// ─── Data / maintenance ───────────────────────────────────────────────────────

function DataTab({ lib, user, busy, run }) {
  const [progress, setProgress] = useState(null);
  const empty = lib.albums.length === 0;

  async function runImport() {
    const { legacyLibrary } = await import("@/data/legacy");
    const data = legacyLibrary();
    if (!window.confirm(`Import ${data.albums.length} albums and ${data.changelog.length} changelog entries from the bundled data files?`)) return;
    await run("Import complete", () => importLibrary(data, (done, total) => setProgress(`${done} / ${total}`)));
    setProgress(null);
  }

  return (
    <div className="flex flex-col gap-10">
      {empty && (
        <Section title="Import">
          <p className="text-sm text-[#888]">
            The database is empty. Import the current list from albums.js, covers.json and changelog.js.
            This is a one-time step. After it, the control panel is the source of truth.
          </p>
          <div className="flex items-center gap-3">
            <Btn variant="primary" disabled={busy} onClick={runImport}>IMPORT BUNDLED DATA</Btn>
            {progress && <span className="font-mono text-[10px] text-[#888]">{progress}</span>}
          </div>
        </Section>
      )}

      <Section title="Status">
        <dl className="grid grid-cols-[max-content_1fr] gap-x-6 gap-y-1 font-mono text-[11px]">
          <dt className="text-[#666]">Albums</dt><dd>{lib.albums.length}</dd>
          <dt className="text-[#666]">Changelog entries</dt><dd>{lib.changelog.length}</dd>
          <dt className="text-[#666]">Signed in as</dt><dd className="truncate">{user.email}</dd>
          <dt className="text-[#666]">Your UID</dt><dd className="break-all select-all">{user.uid}</dd>
        </dl>
      </Section>

      {!empty && (
        <Section title="Maintenance">
          <div className="flex flex-wrap gap-2">
            <Btn disabled={busy} onClick={() => run("Public site republished", () => republish(lib))}>REPUBLISH PUBLIC SITE DATA</Btn>
            <Btn onClick={() => downloadBackup(lib)}>DOWNLOAD BACKUP (JSON)</Btn>
          </div>
          <p className="text-xs text-[#666]">
            Every change republishes automatically. Use republish only if the public site looks out of date.
          </p>
        </Section>
      )}
    </div>
  );
}
