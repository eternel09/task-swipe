import { useEffect, useRef, type CSSProperties, type ReactNode, type RefObject } from "react";
import { X } from "lucide-react";
import type { Attention, Item, Priority, Status } from "../domain/types";

export const ICON = { strokeWidth: 1.7 } as const;

export type Tone = "crit" | "high" | "gold" | "info" | "brand" | "neutral";

/** Colour always carries meaning: red = critical / escalation, orange = high / decision, gold = medium / missing, teal = monitoring. */
export const TONE: Record<Tone, { c: string; t: string }> = {
  crit: { c: "var(--crit)", t: "var(--crit)" },
  high: { c: "var(--high)", t: "rgb(var(--high-ink-rgb))" },
  gold: { c: "var(--gold)", t: "rgb(var(--gold-ink-rgb))" },
  info: { c: "var(--info)", t: "rgb(var(--info-ink-rgb))" },
  brand: { c: "var(--brand)", t: "var(--brand)" },
  neutral: { c: "var(--ink-3)", t: "var(--ink-2)" },
};

export const priTone = (p?: Priority): Tone => (p === "Critical" ? "crit" : p === "High" ? "high" : "gold");
export const attTone = (a?: Attention): Tone => (a === "Immediate escalation" ? "crit" : a === "Decision needed" ? "high" : a === "Monitoring" ? "info" : "gold");
export const ATT_SHORT: Record<Attention, string> = { "Immediate escalation": "Escalation", "Decision needed": "Decision", Monitoring: "Monitoring" };

export const toneVars = (tone: Tone): CSSProperties => ({ "--c": TONE[tone].c, "--t": TONE[tone].t }) as CSSProperties;

export function Pill({ tone, solid, plain, children, title }: { tone: Tone; solid?: boolean; plain?: boolean; children: ReactNode; title?: string }) {
  return (
    <span className={`pill${solid ? " solid" : ""}${plain ? " plain" : ""}`} style={toneVars(tone)} title={title}>
      {children}
    </span>
  );
}

export const PriorityPill = ({ p, solid = true }: { p?: Priority; solid?: boolean }) =>
  p ? <Pill tone={priTone(p)} solid={solid}>{p}</Pill> : <Pill tone="gold">Priority not set</Pill>;

export const AttentionPill = ({ a, short }: { a?: Attention; short?: boolean }) =>
  a ? <Pill tone={attTone(a)}>{short ? ATT_SHORT[a] : a}</Pill> : <Pill tone="gold">Attention not set</Pill>;

export const StatusPill = ({ s }: { s: Status }) => <Pill tone="neutral">{s}</Pill>;

export const itemTone = (i: Item): Tone => attTone(i.attention);

export function NotSet({ label = "Not set" }: { label?: string }) {
  return <span className="warn">{label}</span>;
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Traps focus inside `ref` while mounted, closes on Escape, and gives focus back to the opener. */
export function useDialog(ref: RefObject<HTMLElement>, onClose: () => void, enabled = true) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!enabled) return;
    const opener = document.activeElement as HTMLElement | null;
    const el = ref.current;
    const first = el?.querySelector<HTMLElement>("[data-autofocus]") ?? el?.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (!el) return;
      // Only the top-most dialog reacts.
      const dialogs = document.querySelectorAll("[data-dialog]");
      if (dialogs[dialogs.length - 1] !== el) return;
      if (e.key === "Escape") {
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== "Tab") return;
      const nodes = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((n) => n.offsetParent !== null);
      if (!nodes.length) return;
      const a = nodes[0], z = nodes[nodes.length - 1];
      if (e.shiftKey && (document.activeElement === a || !el.contains(document.activeElement))) {
        e.preventDefault();
        z.focus();
      } else if (!e.shiftKey && (document.activeElement === z || !el.contains(document.activeElement))) {
        e.preventDefault();
        a.focus();
      }
    };
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("keydown", onKey, true);
      if (opener && document.contains(opener)) opener.focus();
    };
  }, [ref, enabled]);
}

export function Modal({ title, onClose, children, footer, width = 560 }: { title: string; onClose: () => void; children: ReactNode; footer?: ReactNode; width?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  useDialog(ref, onClose);
  return (
    <>
      <div className="modal-scrim" onClick={onClose} />
      <div ref={ref} className="modal" style={{ "--w": `${width}px` } as CSSProperties} role="dialog" aria-modal="true" aria-label={title} data-dialog>
        <div className="flex items-center gap-3 border-b border-line px-6 py-4">
          <h2 className="text-[18px] font-medium">{title}</h2>
          <button className="iconbtn ml-auto" onClick={onClose} aria-label="Close">
            <X {...ICON} />
          </button>
        </div>
        <div className="flex-1 overflow-auto px-6 py-5">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2.5 border-t border-line px-6 py-4">{footer}</div>}
      </div>
    </>
  );
}

export function Field({ label, error, hint, children, className = "" }: { label: string; error?: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="lbl">{label}</span>
      {children}
      {error ? <span className="mt-1 block text-[12.5px] text-crit">{error}</span> : hint ? <span className="mt-1 block text-[12.5px] text-ink-3">{hint}</span> : null}
    </label>
  );
}

export function Select({ value, onChange, options, placeholder, className = "", bad, ...rest }: {
  value: string; onChange: (v: string) => void; options: readonly (string | { value: string; label: string })[]; placeholder?: string; className?: string; bad?: boolean; "aria-label"?: string; disabled?: boolean;
}) {
  const opts = options.map((o) => (typeof o === "string" ? { value: o, label: o } : o));
  // A stored value that is no longer in the referential stays visible instead of silently disappearing.
  const orphan = value && !opts.some((o) => o.value === value);
  return (
    <select className={`inp ${bad ? "bad" : ""} ${className}`} value={value} onChange={(e) => onChange(e.target.value)} {...rest}>
      {placeholder !== undefined && <option value="">{placeholder}</option>}
      {orphan && <option value={value}>{value}</option>}
      {opts.map((o) => (
        <option key={o.value} value={o.value}>{o.label}</option>
      ))}
    </select>
  );
}

export function EmptyState({ icon, title, body, children }: { icon: ReactNode; title: string; body: string; children?: ReactNode }) {
  return (
    <div className="card flex flex-col items-center px-6 py-14 text-center">
      <div className="mb-4 grid h-14 w-14 place-items-center rounded-full bg-brand-soft text-brand [&_svg]:h-6 [&_svg]:w-6">{icon}</div>
      <h2 className="!text-[19px]">{title}</h2>
      <p className="mt-1.5 max-w-[460px] text-ink-2">{body}</p>
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2.5">{children}</div>}
    </div>
  );
}

export function Logo({ logo, name, height = 36 }: { logo?: string; name: string; height?: number }) {
  if (logo) return <img src={logo} alt={name || "Bank logo"} style={{ height, display: "block" }} />;
  return (
    <span className="flex items-center gap-2.5 whitespace-nowrap font-medium text-brand" style={{ height }}>
      <svg viewBox="0 0 28 28" width="26" height="26" aria-hidden="true">
        <rect width="28" height="28" rx="8" fill="var(--brand)" />
        <path d="M6 19 14 9l8 10h-3.6L14 13.6 9.6 19Z" fill="var(--surface)" />
      </svg>
      <span className="text-[16px] leading-tight">{name || "Client Impact Hub"}</span>
    </span>
  );
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function downloadFile(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

export const reducedMotion = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
