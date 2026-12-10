/**
 * Pure data helpers shared by the public site and the control panel.
 * No Firebase imports here, so the public bundle stays small.
 *
 * Stored album:  { slug, title, artist, year, genre, tier, vinyl, crowned,
 *                  cover, spotifyId, order, addedAt, updatedAt }
 * `latest` (the NEW badge) is not stored: it is derived from the changelog.
 * Changelog entry: { id, date: "YYYY-MM-DD", type, albumSlug, artist, title,
 *                    fromTier, toTier, text, createdAt }
 *   type: "add" | "move" | "remove" | "crown" | "uncrown" | "note"
 *   text: optional override; when set it is shown instead of the generated sentence.
 */

export const TIERS = ["S", "A", "B", "C", "D"];
export const TIER_RANK = { S: 0, A: 1, B: 2, C: 3, D: 4 };
export const ENTRY_TYPES = ["add", "move", "remove", "crown", "uncrown", "note"];

export const slugify = (artist, title) =>
  `${artist}-${title}`.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");

/** Local date as YYYY-MM-DD. */
export function today() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const NEW_BADGE_COUNT = 5;

/**
 * Slugs of the most recently added albums still in the list, judged by the
 * changelog's "add" entries (so imported albums and corrected dates count).
 */
export function latestSlugs(albums, changelog, n = NEW_BADGE_COUNT) {
  const present = new Set(albums.map((a) => a.slug));
  const out = new Set();
  for (const e of sortChangelog(changelog)) {
    if (out.size >= n) break;
    if (e.type === "add" && present.has(e.albumSlug)) out.add(e.albumSlug);
  }
  return out;
}

/**
 * Sorts stored albums by tier then order, gives each a numeric UI id, and sets
 * `latest` (NEW badge) on the most recently added ones.
 */
export function normalizeAlbums(albums, changelog = []) {
  const latest = latestSlugs(albums, changelog);
  return [...albums]
    .sort((a, b) => TIER_RANK[a.tier] - TIER_RANK[b.tier] || (a.order ?? 0) - (b.order ?? 0))
    .map((a, i) => ({ ...a, id: i + 1, latest: latest.has(a.slug) }));
}

/** Newest first; ties broken by creation time (newest first). */
export function sortChangelog(entries) {
  return [...entries].sort((a, b) =>
    a.date === b.date ? (b.createdAt ?? 0) - (a.createdAt ?? 0) : a.date < b.date ? 1 : -1
  );
}

export function genresOf(albums) {
  return [...new Set(albums.map((a) => a.genre).filter(Boolean))].sort();
}

/**
 * Order value that places an album alphabetically by artist within its tier.
 * Orders are floats, so inserting between two neighbours never renumbers others.
 */
export function orderForInsert(albums, tier, artist, excludeSlug = null) {
  const group = albums
    .filter((a) => a.tier === tier && a.slug !== excludeSlug)
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
  const idx = group.findIndex((a) => artist.localeCompare(a.artist, undefined, { sensitivity: "base" }) < 0);
  if (group.length === 0) return (TIER_RANK[tier] + 1) * 1_000_000;
  if (idx === -1) return (group[group.length - 1].order ?? 0) + 1024;
  if (idx === 0) return (group[0].order ?? 0) - 1024;
  return ((group[idx - 1].order ?? 0) + (group[idx].order ?? 0)) / 2;
}

// ─── Changelog wording ────────────────────────────────────────────────────────

const VERBS = { add: "Added", move: "Moved", remove: "Removed", crown: "Named", uncrown: "Dropped" };
// Words after the album name ("crown" is the GOAT flag)
const SUFFIX = { crown: "GOAT", uncrown: "from GOAT" };

/**
 * Structured pieces of an entry's sentence, for coloured rendering.
 * Returns null for notes and for entries with a text override.
 */
export function entryParts(e) {
  if (e.text || e.type === "note" || !VERBS[e.type]) return null;
  return {
    verb: VERBS[e.type],
    album: `${e.artist} - ${e.title}`,
    fromTier: e.type === "move" || e.type === "remove" ? e.fromTier || null : null,
    toTier: e.type === "add" || e.type === "move" ? e.toTier || null : null,
    suffix: SUFFIX[e.type] ?? null,
    crown: e.type === "crown",
  };
}

/** Plain-text sentence for an entry. */
export function entryText(e) {
  const p = entryParts(e);
  if (!p) return e.text || "";
  let s = `${p.verb} ${p.album}`;
  if (p.fromTier) s += ` from ${p.fromTier}`;
  if (p.toTier) s += ` to ${p.toTier}`;
  if (p.suffix) s += ` ${p.suffix}`;
  if (p.crown) s += " ♛";
  return s;
}

// ─── Automatic logging with same-day collapse ─────────────────────────────────
//
// Each plan* function returns a list of changelog operations:
//   { op: "create", entry } | { op: "update", id, patch } | { op: "delete", id }
// "Same day" means same album slug and same date string.

const sameDay = (changelog, slug, date) =>
  sortChangelog(changelog.filter((e) => e.albumSlug === slug && e.date === date));

const albumRef = (album) => ({ albumSlug: album.slug, artist: album.artist, title: album.title });

export function planAdd(changelog, album, date = today()) {
  const same = sameDay(changelog, album.slug, date);
  const removed = same.find((e) => e.type === "remove");
  if (removed) {
    // Removed and re-added on the same day: cancel the removal, keep any tier change.
    const ops = [{ op: "delete", id: removed.id }];
    if (removed.fromTier && removed.fromTier !== album.tier) {
      ops.push({ op: "create", entry: { date, type: "move", ...albumRef(album), fromTier: removed.fromTier, toTier: album.tier } });
    }
    return ops;
  }
  return [{ op: "create", entry: { date, type: "add", ...albumRef(album), toTier: album.tier } }];
}

export function planTierChange(changelog, album, fromTier, toTier, date = today()) {
  if (fromTier === toTier) return [];
  const last = sameDay(changelog, album.slug, date).find((e) => e.type === "add" || e.type === "move");
  if (last?.type === "add") {
    return [{ op: "update", id: last.id, patch: { toTier, artist: album.artist, title: album.title } }];
  }
  if (last?.type === "move") {
    if (last.fromTier === toTier) return [{ op: "delete", id: last.id }]; // moved back: no net change
    return [{ op: "update", id: last.id, patch: { toTier, artist: album.artist, title: album.title } }];
  }
  return [{ op: "create", entry: { date, type: "move", ...albumRef(album), fromTier, toTier } }];
}

export function planCrown(changelog, album, crowned, date = today()) {
  const opposite = crowned ? "uncrown" : "crown";
  const undo = sameDay(changelog, album.slug, date).find((e) => e.type === opposite);
  if (undo) return [{ op: "delete", id: undo.id }];
  return [{ op: "create", entry: { date, type: crowned ? "crown" : "uncrown", ...albumRef(album) } }];
}

export function planRemove(changelog, album, date = today()) {
  const same = sameDay(changelog, album.slug, date);
  const ops = same.map((e) => ({ op: "delete", id: e.id }));
  // Added and removed on the same day: leave no trace.
  if (same.some((e) => e.type === "add")) return ops;
  const move = same.find((e) => e.type === "move");
  const fromTier = move?.fromTier || album.tier;
  ops.push({ op: "create", entry: { date, type: "remove", ...albumRef(album), fromTier } });
  return ops;
}
