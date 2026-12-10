import { useMemo, useState } from "react";
import { ChangelogLine } from "@/components/ChangelogLine";
import { ENTRY_TYPES, TIERS, entryText, slugify, today } from "@/lib/libraryModel";
import { Btn, Field, Section, inputCls } from "./ui";
import { cn } from "@/lib/utils";

const NEEDS = {
  add:     { album: true, from: false, to: true },
  move:    { album: true, from: true,  to: true },
  remove:  { album: true, from: true,  to: false },
  crown:   { album: true, from: false, to: false },
  uncrown: { album: true, from: false, to: false },
  note:    { album: false, from: false, to: false },
};

function TierSelect({ value, onChange }) {
  return (
    <select className={inputCls} value={value ?? ""} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">—</option>
      {TIERS.map((t) => <option key={t} value={t}>{t}</option>)}
    </select>
  );
}

function EntryForm({ initial, albums, busy, onSubmit, onCancel }) {
  const [v, setV] = useState(() => ({
    date: today(), type: "add", albumSlug: null, artist: "", title: "",
    fromTier: null, toTier: null, text: "",
    ...initial,
  }));
  const set = (k) => (val) => setV((prev) => ({ ...prev, [k]: val }));
  const needs = NEEDS[v.type];

  const labels = useMemo(() => new Map(albums.map((a) => [`${a.artist} - ${a.title}`, a])), [albums]);
  const linkLabel = v.artist || v.title ? `${v.artist ?? ""} - ${v.title ?? ""}` : "";
  const [link, setLink] = useState(linkLabel);

  function pickAlbum(text) {
    setLink(text);
    const a = labels.get(text);
    if (a) setV((prev) => ({ ...prev, albumSlug: a.slug, artist: a.artist, title: a.title }));
  }

  // Only keep the fields that matter for this type.
  const artist = needs.album ? (v.artist ?? "").trim() || null : null;
  const title = needs.album ? (v.title ?? "").trim() || null : null;
  const cleaned = {
    date: v.date,
    type: v.type,
    albumSlug: artist && title ? v.albumSlug ?? slugify(artist, title) : null,
    artist,
    title,
    fromTier: needs.from ? v.fromTier : null,
    toTier: needs.to ? v.toTier : null,
    text: (v.text ?? "").trim() || null,
  };
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(cleaned.date) &&
    (v.type === "note" ? !!cleaned.text : !!(cleaned.artist && cleaned.title) && (!needs.to || cleaned.toTier));

  return (
    <form
      onSubmit={(e) => { e.preventDefault(); if (valid) onSubmit(cleaned); }}
      className="flex flex-col gap-3 border border-[#2a2a2a] bg-[#0f0f0f] p-4"
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Field label="Date"><input type="date" className={inputCls} value={v.date} onChange={(e) => set("date")(e.target.value)} /></Field>
        <Field label="Type">
          <select className={inputCls} value={v.type} onChange={(e) => set("type")(e.target.value)}>
            {ENTRY_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </Field>
        {needs.from && <Field label="From tier"><TierSelect value={v.fromTier} onChange={set("fromTier")} /></Field>}
        {needs.to && <Field label="To tier"><TierSelect value={v.toTier} onChange={set("toTier")} /></Field>}
      </div>

      {needs.album && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <Field label="Pick album (optional)">
            <input className={inputCls} list="cp-album-names" value={link} onChange={(e) => pickAlbum(e.target.value)} placeholder="Type to search…" />
            <datalist id="cp-album-names">
              {[...labels.keys()].map((l) => <option key={l} value={l} />)}
            </datalist>
          </Field>
          <Field label="Artist"><input className={inputCls} value={v.artist ?? ""} onChange={(e) => set("artist")(e.target.value)} /></Field>
          <Field label="Title"><input className={inputCls} value={v.title ?? ""} onChange={(e) => set("title")(e.target.value)} /></Field>
        </div>
      )}

      <Field label={v.type === "note" ? "Text" : "Custom text (optional, replaces the generated sentence)"}>
        <input className={inputCls} value={v.text ?? ""} onChange={(e) => set("text")(e.target.value)}
               placeholder={v.type === "note" ? "e.g. Site redesign" : entryText({ ...cleaned, text: null })} />
      </Field>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs md:text-sm min-w-0">
          <span className="font-mono text-[10px] text-[#555] mr-3">PREVIEW</span>
          <ChangelogLine entry={cleaned} />
        </p>
        <div className="flex gap-2">
          <Btn onClick={onCancel}>CANCEL</Btn>
          <Btn type="submit" variant="primary" disabled={busy || !valid}>SAVE</Btn>
        </div>
      </div>
    </form>
  );
}

export function ChangelogTab({ lib, busy, actions }) {
  const [editingId, setEditingId] = useState(null); // entry id, "new", or null
  const [filter, setFilter] = useState("");

  const shown = useMemo(() => {
    const q = filter.trim().toLowerCase();
    if (!q) return lib.changelog;
    return lib.changelog.filter((e) => `${e.date} ${entryText(e)}`.toLowerCase().includes(q));
  }, [lib.changelog, filter]);

  async function save(id, entry) {
    if (await actions.saveEntry(id, entry)) setEditingId(null);
  }

  return (
    <Section
      title={`Changelog · ${lib.changelog.length}`}
      right={<Btn variant="primary" onClick={() => setEditingId("new")}>+ NEW ENTRY</Btn>}
    >
      <p className="text-xs text-[#666]">
        Entries are logged automatically when you add or remove albums, change tiers, or crown an album.
        Same-day changes to one album collapse into a single entry. Edit or delete anything here.
      </p>

      {editingId === "new" && (
        <EntryForm albums={lib.albums} busy={busy} onCancel={() => setEditingId(null)} onSubmit={(e) => save(null, e)} />
      )}

      <input className={inputCls} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by date or text" />

      <ul className="flex flex-col">
        {shown.map((entry) =>
          editingId === entry.id ? (
            <li key={entry.id} className="py-2">
              <EntryForm initial={entry} albums={lib.albums} busy={busy}
                         onCancel={() => setEditingId(null)} onSubmit={(e) => save(entry.id, e)} />
            </li>
          ) : (
            <li key={entry.id} className="group flex items-center gap-3 py-1.5 border-b border-[#151515]">
              <time className="font-mono text-[10px] text-white shrink-0 w-20">{entry.date}</time>
              <span className={cn("font-mono text-[9px] tracking-widest text-[#444] shrink-0 w-14 uppercase")}>{entry.type}</span>
              <span className="text-xs md:text-sm flex-1 min-w-0"><ChangelogLine entry={entry} /></span>
              <div className="flex gap-1 opacity-100 md:opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
                <Btn onClick={() => setEditingId(entry.id)}>EDIT</Btn>
                <Btn variant="danger" disabled={busy} onClick={() => actions.deleteEntry(entry)}>DELETE</Btn>
              </div>
            </li>
          )
        )}
      </ul>
    </Section>
  );
}
