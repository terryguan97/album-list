import { Btn } from "./ui";

/** Sticky bar shown while there are unsaved album changes. */
export function PendingPanel({ count, busy, actions }) {
  return (
    <div className="sticky bottom-0 mt-10 -mx-4 md:-mx-8 border-t border-white/40 bg-[#0c0c0c]/95 backdrop-blur px-4 md:px-8 py-3 z-30 flex items-center justify-between gap-3">
      <span className="font-mono text-[11px] tracking-widest text-white">
        {count} UNSAVED CHANGE{count === 1 ? "" : "S"}
      </span>
      <div className="flex gap-2">
        <Btn disabled={busy} onClick={actions.undo}>UNDO</Btn>
        <Btn variant="primary" disabled={busy} onClick={actions.saveAll}>{busy ? "SAVING…" : "SAVE"}</Btn>
      </div>
    </div>
  );
}
