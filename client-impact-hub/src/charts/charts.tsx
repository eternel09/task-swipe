// Hand-made SVG / CSS charts: full control over rendering, no chart library.
import { useEffect, useRef, useState } from "react";
import { ATTENTIONS, PRIORITIES, type Item } from "../domain/types";
import type { TeamLoad } from "../domain/metrics";
import { ATT_SHORT, attTone, priTone, reducedMotion, TONE, type Tone } from "../ui/kit";

/** Counts up to `to` in 900 ms (ease-out cubic). `play` changes replay the animation. */
export function CountUp({ to, play }: { to: number; play: unknown }) {
  const [v, setV] = useState(reducedMotion() ? to : 0);
  const from = useRef(0);
  useEffect(() => {
    if (reducedMotion()) {
      setV(to);
      return;
    }
    let raf = 0;
    const t0 = performance.now();
    const start = from.current;
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / 900);
      const val = Math.round(start + (to - start) * (1 - Math.pow(1 - p, 3)));
      setV(val);
      from.current = val;
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, play]);
  return <>{v}</>;
}

export function Sparkline({ values, tone }: { values: number[]; tone: Tone }) {
  if (values.length < 2) return null;
  const w = 120, h = 22, pad = 3;
  const max = Math.max(...values), min = Math.min(...values);
  const span = max - min || 1;
  const pts = values.map((v, i) => [pad + (i * (w - 2 * pad)) / (values.length - 1), h - pad - ((v - min) / span) * (h - 2 * pad)] as const);
  const d = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const [lx, ly] = pts[pts.length - 1];
  return (
    <svg className="spark" viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" role="img" aria-label={`Last ${values.length} reviews: ${values.join(", ")}`}>
      <path d={d} fill="none" stroke={TONE[tone].c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" opacity="0.75" />
      <circle cx={lx} cy={ly} r="2.4" fill={TONE[tone].c} />
    </svg>
  );
}

export function Matrix({ cells }: { cells: number[][] }) {
  return (
    <div className="matrix" role="table" aria-label="Priority against attention">
      <div />
      {ATTENTIONS.map((a) => (
        <div className="h" key={a}>{ATT_SHORT[a]}</div>
      ))}
      {PRIORITIES.map((p, r) => (
        <div key={p} className="contents" role="row">
          <div className="r">{p}</div>
          {ATTENTIONS.map((a, c) => {
            const v = cells[r][c];
            if (!v) return <div key={a} className="cell z" aria-label={`${p}, ${a}: none`}>·</div>;
            const mix = Math.min(100, 12 + v * 9);
            return (
              <div
                key={a}
                className="cell num"
                aria-label={`${p}, ${a}: ${v}`}
                style={{ background: `color-mix(in srgb, ${TONE[attTone(a)].c} ${mix}%, var(--surface))`, color: v >= 6 ? "var(--surface)" : "var(--ink)" }}
              >
                {v}
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}

const IMPACT_TONE: Record<string, string> = {
  Productivity: "var(--brand)",
  "Client impact": "var(--high)",
  "Service quality": "var(--info)",
  "Reputational risk": "var(--crit)",
  "Not set": "var(--gold)",
};

export function Donut({ parts }: { parts: { label: string; count: number }[] }) {
  const n = parts.reduce((a, p) => a + p.count, 0);
  const C = 2 * Math.PI * 52;
  let offset = 0;
  return (
    <div className="donut">
      <svg viewBox="0 0 140 140" role="img" aria-label={`Nature of impact: ${parts.map((p) => `${p.label} ${p.count}`).join(", ")}`}>
        <circle cx="70" cy="70" r="52" fill="none" stroke="var(--surface-2)" strokeWidth="16" />
        {parts.map((p) => {
          const len = (C * p.count) / Math.max(1, n);
          const seg = (
            <circle
              key={p.label} cx="70" cy="70" r="52" fill="none" stroke={IMPACT_TONE[p.label]} strokeWidth="16"
              strokeLinecap={parts.length > 1 ? "round" : "butt"}
              strokeDasharray={`${Math.max(0.1, len - (parts.length > 1 ? 3 : 0))} ${C}`} strokeDashoffset={-offset} transform="rotate(-90 70 70)"
            />
          );
          offset += len;
          return seg;
        })}
        <text x="70" y="70" textAnchor="middle" fontSize="30" fontWeight="300" fill="var(--ink)" className="num">{n}</text>
        <text x="70" y="90" textAnchor="middle" fontSize="11" fill="var(--ink-3)">{n === 1 ? "item" : "items"}</text>
      </svg>
      <div className="dl">
        {parts.map((p) => (
          <div key={p.label}>
            <i style={{ background: IMPACT_TONE[p.label] }} />
            {p.label}
            <b className="num">{p.count}</b>
          </div>
        ))}
      </div>
    </div>
  );
}

export function TeamBars({ load, animate, play, max: fixedMax }: { load: TeamLoad[]; animate?: boolean; play?: unknown; max?: number }) {
  const max = fixedMax ?? Math.max(1, ...load.map((t) => t.involved));
  const [full, setFull] = useState(!animate || reducedMotion());
  useEffect(() => {
    if (!animate || reducedMotion()) return;
    setFull(false);
    const id = requestAnimationFrame(() => requestAnimationFrame(() => setFull(true)));
    return () => cancelAnimationFrame(id);
  }, [animate, play]);
  return (
    <div className="bars">
      {load.map((t) => (
        <div className="bar" key={t.team}>
          <div className="bl">
            {t.team}
            <span className="num">{t.lead} lead, {t.involved} involved</span>
          </div>
          <div className="track" role="img" aria-label={`${t.team}: leads ${t.lead}, involved in ${t.involved}`}>
            <div className="inv" style={{ width: `${full ? (100 * t.involved) / max : 0}%` }} />
            <div className="lead" style={{ width: `${full ? (100 * t.lead) / max : 0}%` }} />
          </div>
        </div>
      ))}
    </div>
  );
}

export function PriorityDots({ items }: { items: Item[] }) {
  return (
    <span className="dots">
      {items.map((i) => (
        <i key={i.id} style={{ "--c": TONE[priTone(i.priority)].c } as React.CSSProperties} title={`#${i.ref} ${i.shortTitle}`} />
      ))}
    </span>
  );
}
