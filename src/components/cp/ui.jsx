/** Small building blocks for the control panel, styled to match the site. */
import { cn } from "@/lib/utils";
import { tierGlowStyle } from "@/constants/theme";
import { TIERS } from "@/lib/libraryModel";

export const inputCls =
  "w-full bg-[#111] border border-[#2a2a2a] focus:border-[#777] outline-none px-2 py-1.5 text-sm text-[#e0e0e0] placeholder:text-[#555] transition-colors";

const BTN = {
  default: "text-[#888] border-[#2a2a2a] hover:text-white hover:border-white",
  primary: "text-white border-white/60 hover:bg-white hover:text-black",
  danger:  "text-[#888] border-[#2a2a2a] hover:text-[#f87171] hover:border-[#f87171]",
  active:  "text-white border-white/40",
};

export function Btn({ variant = "default", className, ...props }) {
  return (
    <button
      type="button"
      className={cn(
        "font-mono text-[10px] tracking-widest border px-2 py-1 transition-colors duration-150 disabled:opacity-40 disabled:pointer-events-none whitespace-nowrap",
        BTN[variant],
        className
      )}
      {...props}
    />
  );
}

export function Field({ label, children, className }) {
  return (
    <label className={cn("flex flex-col gap-1 min-w-0", className)}>
      <span className="font-mono text-[9px] tracking-widest text-[#666] uppercase">{label}</span>
      {children}
    </label>
  );
}

export function Check({ checked, onChange, label }) {
  return (
    <label className="flex items-center gap-2 font-mono text-[10px] tracking-widest text-[#888] cursor-pointer select-none">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-white" />
      {label}
    </label>
  );
}

/** Row of S–D buttons. */
export function TierPicker({ value, onChange, size = "md", disabled }) {
  return (
    <div className="flex">
      {TIERS.map((t) => {
        const on = value === t;
        return (
          <button
            key={t}
            type="button"
            disabled={disabled}
            onClick={() => !on && onChange(t)}
            style={on ? tierGlowStyle(t) : undefined}
            className={cn(
              "font-mono border border-[#2a2a2a] -ml-px first:ml-0 transition-colors duration-150",
              size === "sm" ? "w-6 h-6 text-[10px]" : "w-8 h-8 text-xs",
              on ? "border-current bg-white/5 relative z-10" : "text-[#555] hover:text-white"
            )}
          >
            {t}
          </button>
        );
      })}
    </div>
  );
}

export function Section({ title, right, children }) {
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-4 border-b border-[#1e1e1e] pb-2">
        <h2 className="font-mono text-[11px] tracking-widest text-[#c8c8c8] uppercase">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Cover({ src, size = 40 }) {
  return src ? (
    <img src={src} alt="" width={size} height={size} loading="lazy" className="shrink-0 object-cover bg-[#1a1a1a]" style={{ width: size, height: size }} />
  ) : (
    <div className="shrink-0 bg-[#1a1a1a]" style={{ width: size, height: size }} />
  );
}
