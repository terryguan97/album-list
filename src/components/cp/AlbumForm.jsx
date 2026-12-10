import { useState } from "react";
import { slugify, today } from "@/lib/libraryModel";
import { Btn, Check, Cover, Field, TierPicker, inputCls } from "./ui";

const NEW_GENRE = "__new__";

/**
 * Add / edit form for one album.
 * mode "add":  shows the changelog date; checks for duplicates.
 * mode "edit": the slug never changes on edit, so changelog history stays attached.
 * Either way the result is only staged; nothing is written until Save.
 */
export function AlbumForm({ mode, initial, albums, genres, busy, onSubmit, onCancel }) {
  const [v, setV] = useState(() => ({
    title: "", artist: "", year: "", genre: "", tier: "", cover: "",
    vinyl: false, crowned: false, spotifyId: null,
    ...initial,
  }));
  const [customGenre, setCustomGenre] = useState(false);
  const [date, setDate] = useState(today());
  const set = (k) => (val) => setV((prev) => ({ ...prev, [k]: val }));

  const slug = mode === "add" ? slugify(v.artist, v.title) : initial.slug;
  const duplicate = mode === "add" && v.title && v.artist && albums.find(
    (a) => a.slug === slug || (v.spotifyId && a.spotifyId === v.spotifyId)
  );
  const yearNum = Number(v.year);
  const missing = [
    !v.title.trim() && "title",
    !v.artist.trim() && "artist",
    !(Number.isInteger(yearNum) && yearNum > 1900 && yearNum < 2100) && "year",
    !v.genre.trim() && "genre",
    !v.tier && "tier",
  ].filter(Boolean);

  function submit(e) {
    e.preventDefault();
    if (missing.length || duplicate) return;
    onSubmit(
      { ...v, title: v.title.trim(), artist: v.artist.trim(), genre: v.genre.trim(), year: yearNum, cover: (v.cover ?? "").trim() || null },
      { date }
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4 border border-[#2a2a2a] bg-[#0f0f0f] p-4">
      <div className="flex gap-4">
        <Cover src={v.cover} size={96} />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 flex-1 min-w-0">
          <Field label="Title"><input className={inputCls} value={v.title} onChange={(e) => set("title")(e.target.value)} /></Field>
          <Field label="Artist"><input className={inputCls} value={v.artist} onChange={(e) => set("artist")(e.target.value)} /></Field>
          <Field label="Year"><input className={inputCls} inputMode="numeric" value={v.year ?? ""} onChange={(e) => set("year")(e.target.value)} /></Field>
          <Field label="Genre">
            {customGenre ? (
              <div className="flex gap-1">
                <input className={inputCls} autoFocus value={v.genre} placeholder="New genre" onChange={(e) => set("genre")(e.target.value)} />
                <Btn onClick={() => { setCustomGenre(false); set("genre")(""); }}>✕</Btn>
              </div>
            ) : (
              <select
                className={inputCls}
                value={genres.includes(v.genre) ? v.genre : ""}
                onChange={(e) => e.target.value === NEW_GENRE ? (setCustomGenre(true), set("genre")("")) : set("genre")(e.target.value)}
              >
                <option value="" disabled>Choose…</option>
                {genres.map((g) => <option key={g} value={g}>{g}</option>)}
                <option value={NEW_GENRE}>+ New genre…</option>
              </select>
            )}
          </Field>
          <Field label="Cover URL" className="sm:col-span-2">
            <input className={inputCls} value={v.cover ?? ""} placeholder="https://i.scdn.co/image/…" onChange={(e) => set("cover")(e.target.value)} />
          </Field>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-x-6 gap-y-3">
        <Field label="Tier"><TierPicker value={v.tier} onChange={set("tier")} /></Field>
        <div className="flex flex-wrap gap-4 pb-2">
          <Check label="VINYL" checked={v.vinyl} onChange={set("vinyl")} />
          <Check label="GOAT ♛" checked={v.crowned} onChange={set("crowned")} />
        </div>
        {mode === "add" && (
          <Field label="Changelog date">
            <input type="date" className={inputCls} value={date} onChange={(e) => setDate(e.target.value || today())} />
          </Field>
        )}
      </div>

      {mode === "add" && slug && (
        <p className="font-mono text-[10px] text-[#555]">slug: {slug}</p>
      )}
      {duplicate && (
        <p className="font-mono text-[10px] text-[#f87171]">Already in the list: {duplicate.artist} - {duplicate.title} ({duplicate.tier})</p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="font-mono text-[10px] text-[#555]">{mode === "edit" ? "Staged until you press SAVE at the bottom." : ""}</p>
        <div className="flex gap-2">
          {onCancel && <Btn onClick={onCancel}>CANCEL</Btn>}
          <Btn type="submit" variant="primary" disabled={busy || missing.length > 0 || !!duplicate}
               title={missing.length ? `Missing: ${missing.join(", ")}` : undefined}>
            {mode === "add" ? (busy ? "ADDING…" : "ADD ALBUM") : "APPLY"}
          </Btn>
        </div>
      </div>
    </form>
  );
}
