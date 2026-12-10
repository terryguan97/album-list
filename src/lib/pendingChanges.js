/**
 * Unsaved album changes in the control panel.
 *
 * Nothing is written while you edit: each album gets at most one pending change,
 * keyed by slug. Saving turns the whole list into one atomic commit, including
 * the changelog entries (same-day collapse rules still apply).
 *
 * Pending change:
 *   { kind: "add",    slug, album, date }
 *   { kind: "update", slug, album, prev }   prev = saved version
 *   { kind: "remove", slug, prev }
 */
import {
  orderForInsert, planAdd, planTierChange, planCrown, planRemove, slugify, today,
} from "./libraryModel";

export const EDITABLE_FIELDS = ["title", "artist", "year", "genre", "tier", "vinyl", "crowned", "cover"];

const same = (a, b) => EDITABLE_FIELDS.every((f) => (a[f] ?? null) === (b[f] ?? null));

/** Returns a new pending Map with an album added. Throws on duplicates. */
export function stageAdd(pending, savedAlbums, values, date = today()) {
  const slug = slugify(values.artist, values.title);
  if (savedAlbums.some((a) => a.slug === slug) || pending.has(slug)) {
    throw new Error("That album is already in the list.");
  }
  const next = new Map(pending);
  next.set(slug, { kind: "add", slug, album: { ...values, slug }, date });
  return next;
}

/** Stages new values for an album (saved or pending add). Reverting to saved values clears it. */
export function stageUpdate(pending, saved, values) {
  const slug = saved.slug;
  const next = new Map(pending);
  const current = pending.get(slug);
  if (current?.kind === "add") {
    next.set(slug, { ...current, album: { ...current.album, ...values, slug } });
    return next;
  }
  const album = { ...saved, ...values, slug };
  if (same(album, saved)) next.delete(slug);
  else next.set(slug, { kind: "update", slug, album, prev: saved });
  return next;
}

/** Stages a removal. Removing a pending add just drops it. */
export function stageRemove(pending, saved) {
  const next = new Map(pending);
  if (pending.get(saved.slug)?.kind === "add") next.delete(saved.slug);
  else next.set(saved.slug, { kind: "remove", slug: saved.slug, prev: saved });
  return next;
}

/**
 * Turns pending changes into one commit for cpStore.commit():
 *   { putAlbums, deleteAlbums, log }
 * Albums are placed and changelog ops planned in order, each seeing the
 * effect of the ones before it.
 */
export function buildCommit(saved, pending) {
  let albums = [...saved.albums];
  const putAlbums = [];
  const deleteAlbums = [];
  const log = [];
  const now = Date.now();

  for (const change of pending.values()) {
    if (change.kind === "add") {
      const album = {
        ...change.album,
        order: orderForInsert(albums, change.album.tier, change.album.artist),
        addedAt: now,
      };
      albums.push(album);
      putAlbums.push(album);
      log.push(...planAdd(saved.changelog, album, change.date));
    } else if (change.kind === "update") {
      const { prev } = change;
      const album = { ...change.album };
      if (prev.tier !== album.tier) {
        album.order = orderForInsert(albums, album.tier, album.artist, album.slug);
        log.push(...planTierChange(saved.changelog, album, prev.tier, album.tier));
      }
      if (!!prev.crowned !== !!album.crowned) {
        log.push(...planCrown(saved.changelog, album, !!album.crowned));
      }
      albums = albums.map((a) => (a.slug === album.slug ? album : a));
      putAlbums.push(album);
    } else if (change.kind === "remove") {
      albums = albums.filter((a) => a.slug !== change.slug);
      deleteAlbums.push(change.slug);
      log.push(...planRemove(saved.changelog, change.prev));
    }
  }
  return { putAlbums, deleteAlbums, log };
}

