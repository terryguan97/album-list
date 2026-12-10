import { useEffect, useMemo, useState } from "react";
import { tierGlowStyle } from "@/constants/theme";
import { TIERS, TIER_RANK, genresOf, latestSlugs } from "@/lib/libraryModel";
import {
  isSpotifyConfigured, connectSpotify, searchAlbums, getAlbum, parseSpotifyAlbumId, SpotifyAuthError,
} from "@/lib/spotify";
import { AlbumForm } from "./AlbumForm";
import { Btn, Cover, Section, TierPicker, inputCls } from "./ui";
import { cn } from "@/lib/utils";

// ─── Add album ────────────────────────────────────────────────────────────────

function AddAlbum({ albums, genres, busy, actions, spotifyOn, onSpotifyLost }) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState(null);
  const [draft, setDraft] = useState(null);
  const [formKey, setFormKey] = useState(0);

  // Debounced search; a pasted album link is looked up directly.
  const q = query.trim();
  const active = spotifyOn && q.length >= 2;
  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError(null);
      try {
        const id = parseSpotifyAlbumId(q);
        if (id) {
          const album = await getAlbum(id);
          if (!cancelled) setResults([album]);
        } else {
          const found = await searchAlbums(q);
          if (!cancelled) setResults(found);
        }
      } catch (err) {
        if (cancelled) return;
        setResults([]);
        setSearchError(err.message);
        if (err instanceof SpotifyAuthError) onSpotifyLost();
      } finally {
        if (!cancelled) setSearching(false);
      }
    }, 400);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [q, active, onSpotifyLost]);

  const existing = useMemo(() => new Set(albums.map((a) => a.spotifyId).filter(Boolean)), [albums]);

  function startDraft(d) {
    setDraft(d);
    setFormKey((k) => k + 1); // fresh form state for each pick
  }

  async function submit(values, { date }) {
    if (await actions.addAlbum(values, date)) { setDraft(null); setQuery(""); }
  }

  return (
    <Section
      title="Add album"
      right={<Btn onClick={() => startDraft({})}>ENTER MANUALLY</Btn>}
    >
      {isSpotifyConfigured && !spotifyOn ? (
        <div className="flex items-center gap-3 border border-dashed border-[#2a2a2a] p-3">
          <p className="text-xs text-[#888] flex-1">Connect Spotify to search albums and fill in details automatically.</p>
          <Btn variant="primary" onClick={connectSpotify}>CONNECT SPOTIFY</Btn>
        </div>
      ) : isSpotifyConfigured ? (
        <div className="flex flex-col gap-2">
          <input
            className={inputCls}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search Spotify (e.g. graduation kanye) or paste an album link"
          />
          {active && searching && <p className="font-mono text-[10px] text-[#555]">Searching…</p>}
          {active && searchError && <p className="font-mono text-[10px] text-[#f87171]">{searchError}</p>}
          {active && results.length > 0 && (
            <ul className="flex flex-col border border-[#1e1e1e]">
              {results.map((r) => {
                const have = existing.has(r.spotifyId);
                return (
                  <li key={r.spotifyId}>
                    <button
                      type="button"
                      onClick={() => startDraft(r)}
                      className="w-full flex items-center gap-3 p-2 text-left hover:bg-white/5 transition-colors"
                    >
                      <Cover src={r.cover} size={40} />
                      <span className="flex-1 min-w-0">
                        <span className="block text-sm text-white truncate">{r.title}</span>
                        <span className="block text-xs text-[#888] truncate">{r.artist} · {r.year}{r.albumType && r.albumType !== "album" ? ` · ${r.albumType}` : ""}</span>
                      </span>
                      {have && <span className="font-mono text-[9px] tracking-widest text-[#4ade80]">IN LIST</span>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <p className="text-xs text-[#666]">Spotify search is off (VITE_SPOTIFY_CLIENT_ID not set). Use manual entry.</p>
      )}

      {draft && (
        <AlbumForm
          key={formKey}
          mode="add"
          initial={draft}
          albums={albums}
          genres={genres}
          busy={busy}
          onSubmit={submit}
          onCancel={() => setDraft(null)}
        />
      )}
    </Section>
  );
}

// ─── Album list ───────────────────────────────────────────────────────────────

const FLAG = (on) => cn("font-mono text-[9px] tracking-widest border px-1.5 py-0.5 transition-colors",
  on ? "text-white border-white/40" : "text-[#444] border-[#1e1e1e] hover:text-[#888]");

/**
 * One album. `saved` is the stored version (or the staged add), `change` its
 * pending change if any. All edits are staged; nothing is written here.
 */
function AlbumRow({ saved, change, isNew, genres, albums, actions }) {
  const [editing, setEditing] = useState(false);
  const removed = change?.kind === "remove";
  const album = change?.album ?? saved; // what it will look like after Save
  const stage = (values) => actions.updateAlbum(saved, { ...album, ...values });
  const toggle = (field) => stage({ [field]: !album[field] });

  if (editing) {
    return (
      <li className="py-2">
        <AlbumForm
          mode="edit"
          initial={album}
          albums={albums}
          genres={genres}
          onCancel={() => setEditing(false)}
          onSubmit={(values) => { stage(values); setEditing(false); }}
        />
      </li>
    );
  }

  return (
    <li className={cn(
      "flex flex-wrap md:flex-nowrap items-center gap-3 py-2 pl-2 border-b border-[#151515] border-l-2",
      !change ? "border-l-transparent" : removed ? "border-l-[#f87171]" : "border-l-white"
    )}>
      <Cover src={album.cover} size={36} />
      <div className={cn("flex-1 min-w-[160px]", removed && "opacity-40 line-through")}>
        <p className="text-sm text-white truncate">
          {album.crowned && "♛ "}{album.title}
          {isNew && (
            <span className="inline-block align-middle font-mono text-[8px] tracking-widest text-black bg-white px-1 py-px ml-2 no-underline">NEW</span>
          )}
          {change?.kind === "add" && <span className="font-mono text-[9px] tracking-widest text-[#4ade80] ml-2 no-underline">NEW · UNSAVED</span>}
        </p>
        <p className="text-xs text-[#888] truncate">{album.artist} · {album.year} · {album.genre}</p>
      </div>
      {removed ? (
        <span className="font-mono text-[9px] tracking-widest text-[#f87171]">REMOVED · UNSAVED</span>
      ) : (
        <>
          <TierPicker size="sm" value={album.tier} onChange={(tier) => stage({ tier })} />
          <div className="flex gap-1">
            <button type="button" className={FLAG(album.vinyl)} onClick={() => toggle("vinyl")} title="Own on vinyl">VINYL</button>
          </div>
          <div className="flex gap-1">
            <Btn onClick={() => setEditing(true)}>EDIT</Btn>
            <Btn variant="danger" onClick={() => actions.removeAlbum(saved)}>REMOVE</Btn>
          </div>
        </>
      )}
    </li>
  );
}

function AlbumList({ lib, pending, genres, actions }) {
  const [filter, setFilter] = useState("");
  const [tier, setTier] = useState("All");

  // Saved albums keep their saved position while you edit; staged adds go at the
  // end of their tier. Everything re-sorts only after Save.
  const rows = useMemo(() => {
    const added = [...pending.values()].filter((c) => c.kind === "add").map((c) => ({ ...c.album, order: Infinity }));
    return [...lib.albums, ...added]
      .sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || (a.order ?? 0) - (b.order ?? 0));
  }, [lib.albums, pending]);

  // NEW badge: the latest albums added, worked out from the changelog (not editable).
  const latest = useMemo(() => latestSlugs(lib.albums, lib.changelog), [lib.albums, lib.changelog]);

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    return rows.filter((saved) => {
      const a = pending.get(saved.slug)?.album ?? saved;
      return (tier === "All" || a.tier === tier || saved.tier === tier) &&
        (!q || `${a.artist} ${a.title} ${a.genre} ${a.year}`.toLowerCase().includes(q));
    });
  }, [rows, pending, filter, tier]);

  return (
    <Section title={`Albums · ${shown.length}${shown.length !== rows.length ? ` of ${rows.length}` : ""}`}>
      <div className="flex flex-wrap gap-2 items-center">
        <input className={cn(inputCls, "flex-1 min-w-[200px]")} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by title, artist, genre, year" />
        <div className="flex gap-1">
          {["All", ...TIERS].map((t) => (
            <Btn key={t} variant={tier === t ? "active" : "default"} style={tier === t && t !== "All" ? tierGlowStyle(t) : undefined} onClick={() => setTier(t)}>
              {t.toUpperCase()}
            </Btn>
          ))}
        </div>
      </div>
      <ul className="flex flex-col">
        {shown.map((saved) => (
          <AlbumRow key={saved.slug} saved={saved} change={pending.get(saved.slug)} isNew={latest.has(saved.slug)} albums={rows} genres={genres} actions={actions} />
        ))}
      </ul>
    </Section>
  );
}

export function AlbumsTab({ lib, pending, busy, actions, spotifyOn, onSpotifyLost }) {
  const genres = useMemo(() => {
    const staged = [...pending.values()].filter((c) => c.album).map((c) => c.album);
    return genresOf([...lib.albums, ...staged]);
  }, [lib.albums, pending]);
  const known = useMemo(
    () => [...lib.albums, ...[...pending.values()].filter((c) => c.kind === "add").map((c) => c.album)],
    [lib.albums, pending]
  );
  return (
    <div className="flex flex-col gap-10">
      <AddAlbum albums={known} genres={genres} busy={busy} actions={actions} spotifyOn={spotifyOn} onSpotifyLost={onSpotifyLost} />
      <AlbumList lib={lib} pending={pending} genres={genres} actions={actions} />
    </div>
  );
}
