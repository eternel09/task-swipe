// Hand-made SVG / CSS charts: full control over rendering, no chart library.
import { useEffect, useRef, useState } from "react";
import { STAGES } from "../domain/lifecycle";
import { byPriority } from "../domain/metrics";
import { ATTENTIONS, PRIORITIES, type Item, type ItemType } from "../domain/types";
import { addDays, daysBetween, fmtDate } from "../domain/util";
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
      <path className="reveal" d={d} fill="none" stroke={TONE[tone].c} strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" opacity="0.75" />
      <circle className="pop" style={{ animationDelay: "0.9s", transformOrigin: `${lx}px ${ly}px` }} cx={lx} cy={ly} r="2.4" fill={TONE[tone].c} />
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
                className="cell num pop"
                aria-label={`${p}, ${a}: ${v}`}
                style={{ background: `color-mix(in srgb, ${TONE[attTone(a)].c} ${mix}%, var(--surface))`, color: v >= 6 ? "var(--surface)" : "var(--ink)", animationDelay: `${(r * 3 + c) * 60}ms` }}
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
              key={p.label} className="ring" style={{ "--len": Math.max(0.1, len - (parts.length > 1 ? 3 : 0)), "--gap": C, animationDelay: `${(offset / C) * 700}ms` } as React.CSSProperties}
              cx="70" cy="70" r="52" fill="none" stroke={IMPACT_TONE[p.label]} strokeWidth="16"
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

/** Stage "track": every stage of the item type, with the current one highlighted. */
export function StageTrack({ type, stage, onPick, compact }: { type: ItemType; stage: string; onPick?: (stage: string) => void; compact?: boolean }) {
  const stages = STAGES[type];
  const at = Math.max(0, stages.indexOf(stage));
  if (compact) {
    return (
      <span className="mtrack" role="img" aria-label={`Stage ${at + 1} of ${stages.length}: ${stage}`} title={`${stage} (${at + 1} of ${stages.length})`}>
        {stages.map((s, i) => <i key={s} className={i < at ? "done" : i === at ? "now" : ""} />)}
      </span>
    );
  }
  return (
    <ol className="track" aria-label="Progress through stages">
      {stages.map((s, i) => {
        const state = i < at ? "done" : i === at ? "now" : "";
        const inner = (
          <>
            <span className="dot" aria-hidden="true">{i < at ? <svg viewBox="0 0 16 16" width="13" height="13"><path d="M3.5 8.5l3 3 6-7" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg> : i + 1}</span>
            <span className="tl">{s}</span>
          </>
        );
        return (
          <li key={s} className={state} style={{ animationDelay: `${i * 55}ms` }} aria-current={i === at ? "step" : undefined}>
            {onPick && i !== at ? <button type="button" onClick={() => onPick(s)} title={`Move to ${s}`}>{inner}</button> : <span className="st">{inner}</span>}
          </li>
        );
      })}
    </ol>
  );
}

/** Stacked columns per review (critical, high, medium), with the number of open items on top. */
export function TrendChart({ labels, critical, high, medium }: { labels: string[]; critical: number[]; high: number[]; medium: number[] }) {
  const n = labels.length;
  const totals = labels.map((_, i) => critical[i] + high[i] + medium[i]);
  const max = Math.max(1, ...totals);
  const W = 560, H = 210, top = 26, bottom = 28, plot = H - top - bottom;
  const slot = W / n, bw = Math.min(56, slot * 0.5);
  const y = (v: number) => (v / max) * plot;
  const short = (l: string) => (l === "Live" ? "Live" : fmtDate(l, true).replace(/ \d{4}$/, ""));
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="trend" role="img" aria-label={`Open items per review: ${labels.map((l, i) => `${short(l)} ${totals[i]}`).join(", ")}`}>
      {[0.5, 1].map((f) => <line key={f} x1="0" x2={W} y1={H - bottom - plot * f} y2={H - bottom - plot * f} stroke="var(--line)" strokeDasharray="3 5" />)}
      <line x1="0" x2={W} y1={H - bottom} y2={H - bottom} stroke="var(--line)" />
      {labels.map((l, i) => {
        const x = slot * i + (slot - bw) / 2;
        const parts = [[medium[i], "var(--gold)"], [high[i], "var(--high)"], [critical[i], "var(--crit)"]] as const;
        let base = H - bottom;
        return (
          <g key={l + i} className="col" style={{ animationDelay: `${i * 90}ms`, transformOrigin: `0 ${H - bottom}px` }}>
            {parts.map(([v, c], k) => {
              if (!v) return null;
              const h = y(v);
              base -= h;
              return <rect key={k} x={x} y={base + 1} width={bw} height={Math.max(0, h - 2)} rx="5" fill={c} opacity={i === n - 1 ? 1 : 0.55} />;
            })}
            <text x={x + bw / 2} y={base - 8} textAnchor="middle" fontSize="15" fill="var(--ink)" className="num" fontWeight={i === n - 1 ? 500 : 400}>{totals[i]}</text>
            <text x={x + bw / 2} y={H - 8} textAnchor="middle" fontSize="12" fill={i === n - 1 ? "var(--ink)" : "var(--ink-3)"}>{short(l)}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Deadline "track": open items placed on a time axis by target date, one lane per attention level. */
export function DeadlineTrack({ items, today, onOpen }: { items: Item[]; today: string; onOpen: (id: string) => void }) {
  const dated = items.filter((i) => i.targetDate).sort(byPriority);
  const undated = items.length - dated.length;
  const from = -14, to = 42, span = to - from;
  const pos = (d: number) => ((Math.max(from, Math.min(to, d)) - from) / span) * 100;
  const weeks = [-14, -7, 0, 7, 14, 21, 28, 35, 42];
  return (
    <div className="dtrack">
      <div className="axis" aria-hidden="true">
        {weeks.map((w) => (
          <span key={w} style={{ left: `${pos(w)}%` }} className={w === 0 ? "today" : ""}>{w === 0 ? "Today" : fmtDate(addDays(today, w), true).replace(/ \d{4}$/, "")}</span>
        ))}
      </div>
      <div className="lanes">
        <div className="late" style={{ width: `${pos(0)}%` }} aria-hidden="true" />
        <div className="nowline" style={{ left: `${pos(0)}%` }} aria-hidden="true" />
        {ATTENTIONS.map((a) => {
          const row = dated.filter((i) => i.attention === a);
          return (
            <div className="dlane" key={a}>
              <span className="dl-label">{ATT_SHORT[a]}</span>
              <div className="dl-row">
                {row.map((i, k) => {
                  const d = daysBetween(today, i.targetDate!);
                  const sameDay = row.slice(0, k).filter((o) => Math.abs(daysBetween(today, o.targetDate!) - d) < 2).length;
                  return (
                    <button key={i.id} className={`ddot${d < 0 ? " over" : ""}`} onClick={() => onOpen(i.id)}
                      style={{ left: `${pos(d)}%`, "--c": TONE[priTone(i.priority)].c, marginTop: sameDay * 7 - 3, animationDelay: `${k * 70 + 200}ms` } as React.CSSProperties}
                      aria-label={`#${i.ref} ${i.shortTitle}, ${d < 0 ? `overdue by ${-d} days` : d === 0 ? "due today" : `due in ${d} days`}`}
                      title={`#${i.ref} ${i.shortTitle}\n${d < 0 ? `Overdue by ${-d} days` : d === 0 ? "Due today" : `Due in ${d} days`} (${fmtDate(i.targetDate, true)})`} />
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
      <div className="legend !mt-3">
        <span><i style={{ background: "var(--crit)", borderRadius: "50%" }} />Critical</span>
        <span><i style={{ background: "var(--high)", borderRadius: "50%" }} />High</span>
        <span><i style={{ background: "var(--gold)", borderRadius: "50%" }} />Medium</span>
        {undated > 0 && <span className="warn ml-auto !font-normal">{undated} open {undated === 1 ? "item has" : "items have"} no target date</span>}
      </div>
    </div>
  );
}
