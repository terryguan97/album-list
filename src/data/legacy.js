/**
 * Converts the hand-maintained data files (albums.js, changelog.js, covers.json)
 * into the database format. Used by the control panel's one-time import, and by
 * the public site as a fallback when the database can't be reached.
 */
import { ALBUMS } from "@/data/albums";
import { CHANGELOG } from "@/data/changelog";
import { slugify } from "@/lib/libraryModel";

const STANDARD = /^(Added|Moved|Changed) (.+?) (?:from ([SABCD]) )?to ([SABCD])$/;

export function legacyLibrary() {
  const albums = ALBUMS.map((a, i) => ({
    slug: a.slug,
    title: a.title,
    artist: a.artist,
    year: a.year,
    genre: a.genre,
    tier: a.tier,
    vinyl: !!a.vinyl,
    crowned: !!a.crowned,
    cover: a.cover ?? null,
    spotifyId: null,
    order: (i + 1) * 1024, // keeps the current hand-curated order
    addedAt: null,
    updatedAt: null,
  }));

  const byName = new Map(albums.map((a) => [`${a.artist} - ${a.title}`.toLowerCase(), a]));

  // Same flattening the Changelog page used: one row per item, else the description.
  const rows = CHANGELOG.flatMap((entry) =>
    entry.items.length > 0
      ? entry.items.map((text) => ({ date: entry.date, text }))
      : [{ date: entry.date, text: entry.description }]
  );

  const changelog = rows.map((row, i) => {
    const base = {
      id: `legacy-${String(rows.length - i).padStart(4, "0")}`,
      date: row.date,
      createdAt: rows.length - i, // preserves the original order within a date
      albumSlug: null, artist: null, title: null, fromTier: null, toTier: null, text: null,
    };
    const m = row.text.match(STANDARD);
    if (!m) return { ...base, type: "note", text: row.text };

    const [, verb, name, fromTier, toTier] = m;
    const known = byName.get(name.toLowerCase());
    const [artist, ...rest] = name.split(" - ");
    const title = rest.join(" - ");
    if (!known && !title) return { ...base, type: "note", text: row.text };

    return {
      ...base,
      type: verb === "Added" ? "add" : "move",
      albumSlug: known?.slug ?? slugify(artist, title),
      artist: known?.artist ?? artist,
      title: known?.title ?? title,
      fromTier: verb === "Added" ? null : fromTier ?? null,
      toTier,
    };
  });

  return { albums, changelog };
}
