import { tierGlowStyle } from "@/constants/theme";
import { entryParts } from "@/lib/libraryModel";

// Parses a change text string into colored segments.
// Handles: "Verb Artist - Album [from TIER] to TIER"
function ColoredText({ text }) {
  const grey = { color: "#555" };
  const white = { color: "white" };

  // Pattern: Verb Artist - Album [from TIER] to TIER
  const m = text.match(/^(\w+)\s+(.+?)\s+(?:(from)\s+([SABCD])\s+)?(to)\s+([SABCD])\s*$/);
  if (m) {
    const [, verb, album, fromWord, fromTier, toWord, toTier] = m;
    return (
      <span>
        <span style={grey}>{verb} </span>
        <span style={white}>{album}</span>
        {fromWord && (
          <>
            <span style={grey}> {fromWord} </span>
            <span style={tierGlowStyle(fromTier)}>{fromTier}</span>
          </>
        )}
        <span style={grey}> {toWord} </span>
        <span style={tierGlowStyle(toTier)}>{toTier}</span>
      </span>
    );
  }

  // Scan for any "to/from TIER" references before trying simpler patterns.
  // Tier letter must be followed by comma, period, whitespace, or end-of-string.
  const segments = [];
  let last = 0;
  let tm;
  const tierRe = /\b(to|from)\s+([SABCD])(?=[,.\s]|$)/g;
  while ((tm = tierRe.exec(text)) !== null) {
    if (tm.index > last) segments.push({ t: text.slice(last, tm.index), type: "grey" });
    segments.push({ t: tm[1] + " ", type: "grey" });
    segments.push({ t: tm[2], type: "tier" });
    last = tm.index + tm[0].length;
  }
  if (segments.length > 0) {
    if (last < text.length) segments.push({ t: text.slice(last), type: "grey" });
    return (
      <span>
        {segments.map((seg, i) =>
          seg.type === "tier"
            ? <span key={i} style={tierGlowStyle(seg.t)}>{seg.t}</span>
            : <span key={i} style={grey}>{seg.t}</span>
        )}
      </span>
    );
  }

  // No tier reference — if it's "Verb Artist - Album", make the album white.
  const n = text.match(/^(\w+)\s+(.+)$/);
  if (n && n[2].includes(" - ")) {
    const [, verb, album] = n;
    return (
      <span>
        <span style={grey}>{verb} </span>
        <span style={white}>{album}</span>
      </span>
    );
  }

  // Plain grey
  return <span style={grey}>{text}</span>;
}

/** Renders one changelog entry: structured entries are built from their fields,
 *  notes and text overrides go through the text parser. */
export function ChangelogLine({ entry }) {
  const p = entryParts(entry);
  if (!p) return <ColoredText text={entry.text || ""} />;
  const grey = { color: "#555" };
  return (
    <span>
      <span style={grey}>{p.verb} </span>
      <span style={{ color: "white" }}>{p.album}</span>
      {p.fromTier && (
        <>
          <span style={grey}> from </span>
          <span style={tierGlowStyle(p.fromTier)}>{p.fromTier}</span>
        </>
      )}
      {p.toTier && (
        <>
          <span style={grey}> to </span>
          <span style={tierGlowStyle(p.toTier)}>{p.toTier}</span>
        </>
      )}
      {p.suffix && <span style={grey}> {p.suffix}</span>}
      {p.crown && <span style={{ color: "white" }}> ♛</span>}
    </span>
  );
}
