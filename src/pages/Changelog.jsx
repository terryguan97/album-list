import { useState } from "react";
import SubPageLayout from "@/components/SubPageLayout";
import { ChangelogLine } from "@/components/ChangelogLine";
import { useLibrary } from "@/lib/library";

export default function Changelog() {
  const [asc, setAsc] = useState(false);
  const { changelog } = useLibrary(); // already sorted newest first

  const rows = asc ? [...changelog].reverse() : changelog;

  return (
    <SubPageLayout>
      <div className="flex flex-col gap-6">
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-white tracking-tight">Changelog</h2>
          <button
            onClick={() => setAsc(v => !v)}
            className="font-mono text-[10px] text-[#888] hover:text-white border border-[#2a2a2a] hover:border-white px-2 py-1 tracking-widest transition-colors duration-150"
          >
            {asc ? "OLDEST  ▲" : "NEWEST ▼"}
          </button>
        </div>

        <div className="flex flex-col">
          {rows.map((entry, i) => (
            <div key={entry.id} className="flex gap-4">
              {/* Timeline */}
              <div className="flex flex-col items-center pt-1.5">
                <div className="w-1 h-1 bg-[#444] shrink-0" />
                {i < rows.length - 1 && <div className="w-px flex-1 bg-[#1e1e1e] mt-1" />}
              </div>
              {/* Row content */}
              <div className="flex flex-col md:flex-row md:gap-3 pb-2">
                <time className="font-mono text-[10px] text-white shrink-0 md:w-24 pt-px mb-0.5 md:mb-0">{entry.date}</time>
                <span className="text-xs md:text-sm"><ChangelogLine entry={entry} /></span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </SubPageLayout>
  );
}
