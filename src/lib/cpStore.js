/**
 * Control panel data layer (Firestore).
 *
 * Source of truth: albums/{slug} and changelog/{id}.
 * Every write also republishes public/library, a single document with the whole
 * list that the public site reads. Album writes, changelog writes and the publish
 * go out in one batch, so they always stay consistent.
 */
import {
  collection, doc, onSnapshot, writeBatch, serverTimestamp,
} from "firebase/firestore";
import { db } from "./firebase";
import { PUBLIC_DOC } from "./firebaseConfig";
import { sortChangelog } from "./libraryModel";

const ALBUM_FIELDS = [
  "title", "artist", "year", "genre", "tier", "vinyl", "crowned",
  "cover", "spotifyId", "order", "addedAt", "updatedAt",
];
const ENTRY_FIELDS = [
  "date", "type", "albumSlug", "artist", "title", "fromTier", "toTier", "text", "createdAt",
];

// Firestore rejects undefined, so missing fields become null.
const pick = (obj, fields) => Object.fromEntries(fields.map((f) => [f, obj[f] ?? null]));

/** Live view of both collections. Calls back with { albums, changelog, ready }. */
export function subscribeLibrary(callback, onError) {
  let albums = null;
  let changelog = null;
  const emit = () => callback({ albums: albums ?? [], changelog: changelog ?? [], ready: albums !== null && changelog !== null });

  const unsubAlbums = onSnapshot(collection(db, "albums"), (snap) => {
    albums = snap.docs.map((d) => ({ slug: d.id, ...d.data() }));
    emit();
  }, onError);
  const unsubLog = onSnapshot(collection(db, "changelog"), (snap) => {
    changelog = sortChangelog(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    emit();
  }, onError);
  return () => { unsubAlbums(); unsubLog(); };
}

function publishedJson(albums, changelog) {
  return JSON.stringify({
    albums: albums.map((a) => ({ slug: a.slug, ...pick(a, ALBUM_FIELDS) })),
    changelog: sortChangelog(changelog).map((e) => ({ id: e.id, ...pick(e, ENTRY_FIELDS) })),
  });
}

const publish = (batch, albums, changelog) =>
  batch.set(doc(db, ...PUBLIC_DOC), { data: publishedJson(albums, changelog), updatedAt: serverTimestamp() });

/**
 * Applies a change atomically.
 * @param {{albums: object[], changelog: object[]}} current  state from subscribeLibrary
 * @param {{ putAlbums?: object[], deleteAlbums?: string[], log?: object[] }} change
 *   log: ops from the plan* helpers ({op:"create"|"update"|"delete", ...})
 */
export async function commit(current, { putAlbums = [], deleteAlbums = [], log = [] }) {
  const batch = writeBatch(db);
  const albums = new Map(current.albums.map((a) => [a.slug, a]));
  const entries = new Map(current.changelog.map((e) => [e.id, e]));
  const now = Date.now();
  let created = 0; // distinct createdAt keeps entries from one save in order

  for (const album of putAlbums) {
    const data = pick({ ...album, updatedAt: now }, ALBUM_FIELDS);
    batch.set(doc(db, "albums", album.slug), data);
    albums.set(album.slug, { slug: album.slug, ...data });
  }
  for (const slug of deleteAlbums) {
    batch.delete(doc(db, "albums", slug));
    albums.delete(slug);
  }
  for (const op of log) {
    if (op.op === "create") {
      const ref = doc(collection(db, "changelog"));
      const data = pick({ createdAt: now + created++, ...op.entry }, ENTRY_FIELDS);
      batch.set(ref, data);
      entries.set(ref.id, { id: ref.id, ...data });
    } else if (op.op === "update") {
      const prev = entries.get(op.id);
      if (!prev) continue;
      const data = pick({ ...prev, ...op.patch }, ENTRY_FIELDS);
      batch.set(doc(db, "changelog", op.id), data);
      entries.set(op.id, { id: op.id, ...data });
    } else if (op.op === "delete") {
      batch.delete(doc(db, "changelog", op.id));
      entries.delete(op.id);
    }
  }

  publish(batch, [...albums.values()], [...entries.values()]);
  await batch.commit();
}

/** Re-publishes public/library from the current state (repair button). */
export async function republish(current) {
  const batch = writeBatch(db);
  publish(batch, current.albums, current.changelog);
  await batch.commit();
}

/**
 * One-time import of the bundled data. Firestore batches hold at most 500
 * writes, so this goes in chunks, with the publish in the final batch.
 */
export async function importLibrary({ albums, changelog }, onProgress) {
  const writes = [
    ...albums.map((a) => [doc(db, "albums", a.slug), pick(a, ALBUM_FIELDS)]),
    ...changelog.map((e) => [doc(db, "changelog", e.id), pick(e, ENTRY_FIELDS)]),
  ];
  const CHUNK = 400;
  for (let i = 0; i < writes.length; i += CHUNK) {
    const batch = writeBatch(db);
    writes.slice(i, i + CHUNK).forEach(([ref, data]) => batch.set(ref, data));
    if (i + CHUNK >= writes.length) publish(batch, albums, changelog);
    await batch.commit();
    onProgress?.(Math.min(i + CHUNK, writes.length), writes.length);
  }
}

/** Downloads the full library as JSON (manual backup). */
export function downloadBackup(current) {
  const blob = new Blob([publishedJson(current.albums, current.changelog)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement("a"), {
    href: url,
    download: `album-list-backup-${new Date().toISOString().slice(0, 10)}.json`,
  });
  a.click();
  URL.revokeObjectURL(url);
}
