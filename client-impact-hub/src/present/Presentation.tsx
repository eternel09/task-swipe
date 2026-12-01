import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, FileDown, StickyNote, X } from "lucide-react";
import { TeamBars } from "../charts/charts";
import { clientsLabel, inDomain, kpis, openItems, ownerLabel, byPriority, suggestManagementActions, teamKeyMessage, teamLoad, trend, type Comparison } from "../domain/metrics";
import type { Item } from "../domain/types";
import { fmtDate, joinList, plural } from "../domain/util";
import { changeLabel } from "../screens/Reviews";
import { useHub } from "../state/store";
import { ICON, PriorityPill, TONE, type Tone } from "../ui/kit";

const W = 1600, H = 900;
/** Height available under the slide title, above the footer. */
const BODY_H = 552;
const BODY_W = W - 192;

interface SlideDef {
  key: string;
  cover?: boolean;
  title?: ReactNode;
  body: ReactNode;
  notes: string;
}

/** Greedy pagination from measured heights: content never overflows a slide, it continues on the next one. */
export function paginate(heights: number[], avail: number, gap: number, columns = 1): number[][] {
  const pages: number[][] = [];
  let page: number[] = [], used = 0;
  for (let i = 0; i < heights.length; i += columns) {
    const idx = Array.from({ length: Math.min(columns, heights.length - i) }, (_, k) => i + k);
    const h = Math.max(...idx.map((k) => heights[k]));
    const need = page.length ? used + gap + h : h;
    if (page.length && need > avail) {
      pages.push(page);
      page = [...idx];
      used = h;
    } else {
      page.push(...idx);
      used = need;
    }
  }
  if (page.length) pages.push(page);
  return pages;
}

function Roof() {
  return (
    <svg className="roof" viewBox="0 0 200 120" aria-hidden="true">
      <path d="M10 110 L100 20 L190 110 L160 110 L100 50 L40 110 Z" fill="var(--surface)" />
    </svg>
  );
}

function DeltaText({ d, goodWhenUp }: { d: number | undefined; goodWhenUp?: boolean }) {
  if (d === undefined) return <>Baseline review</>;
  if (d === 0) return <>No change since the last review</>;
  const good = goodWhenUp ? d > 0 : d < 0;
  return <><span style={{ color: good ? "rgb(var(--info-ink-rgb))" : "var(--crit)" }}>{d > 0 ? "▲" : "▼"} {Math.abs(d)}</span> since the last review</>;
}

export function Presentation() {
  const hub = useHub();
  const { settings } = hub.data;
  const items = useMemo(() => inDomain(hub.items, hub.domain), [hub.items, hub.domain]);
  const t = useMemo(() => trend(hub.data.reviews, hub.data.items, hub.viewed, hub.domain), [hub.data.reviews, hub.data.items, hub.viewed, hub.domain]);
  const open = useMemo(() => openItems(items), [items]);
  const k = kpis(items);
  const date = fmtDate(hub.today);
  const title = hub.viewed?.title || "Client impact review";
  const domainsLabel = joinList(hub.domain ? [hub.domain] : hub.domains) || "All domains";
  const escalations = useMemo(() => open.filter((i) => i.attention === "Immediate escalation").sort(byPriority), [open]);
  const decisions = useMemo(() => open.filter((i) => i.attention === "Decision needed").sort(byPriority), [open]);
  const load = useMemo(() => teamLoad(items).filter((x) => x.lead > 0), [items]);
  const mactions = useMemo(() => (hub.viewed ? hub.viewed.managementActions : t.previous?.managementActions.length ? t.previous.managementActions : suggestManagementActions(items)), [hub.viewed, t.previous, items]);

  // Blocks whose height depends on the text: measured off-screen, then paginated.
  const escRow = (i: Item) => (
    <div className="srow" key={i.id}>
      <span><PriorityPill p={i.priority} /></span>
      <div className="t">{i.title}<small>{clientsLabel(i)}, owner {ownerLabel(i) || "not set"}{i.accountable ? ` (${i.accountable})` : ""}</small></div>
      <div className="a">{i.executiveSummary || "No action written yet."}</div>
    </div>
  );
  const decCard = (i: Item) => (
    <div className="dcard" key={i.id}>
      <div className="flex items-center gap-2.5"><PriorityPill p={i.priority} /><span className="text-[16px] text-ink-3">#{i.ref}</span></div>
      <div className="t">{i.title}</div>
      <div className="ask">{i.excoAsk || i.executiveSummary || "No request written yet."}</div>
      <div className="o">{ownerLabel(i) || "Owner not set"}, {clientsLabel(i)}</div>
    </div>
  );
  const mactRow = (text: string, n: number) => (
    <div key={n}><b className="num">{n + 1}</b><span>{text}</span></div>
  );

  const measureRef = useRef<HTMLDivElement>(null);
  const [pages, setPages] = useState<{ esc: number[][]; dec: number[][]; mact: number[][] } | null>(null);
  useLayoutEffect(() => {
    let alive = true;
    const measure = () => {
      const root = measureRef.current;
      if (!alive || !root) return;
      const hs = (name: string) => [...root.querySelectorAll<HTMLElement>(`[data-m="${name}"] > *`)].map((el) => el.offsetHeight);
      const mh = hs("mact");
      setPages({
        esc: paginate(hs("esc"), BODY_H, 18),
        dec: paginate(hs("dec"), BODY_H, 16, 2),
        // Each point but the last of a page carries 30px of bottom padding: measured heights already include it.
        mact: paginate(mh, BODY_H - 20, 30),
      });
    };
    (document.fonts?.ready ?? Promise.resolve()).then(measure);
    return () => { alive = false; };
  }, [escalations, decisions, mactions]);

  const slides = useMemo<SlideDef[]>(() => {
    if (!pages) return [];
    const S: SlideDef[] = [];
    const cont = (n: number) => (n ? <small> (cont.)</small> : null);

    S.push({
      key: "cover", cover: true,
      notes: `Opening. ${k.open} open items across ${domainsLabel}. ${t.previous ? `Previous review: ${fmtDate(t.previous.asOf)}.` : "This is the baseline review."}`,
      body: (
        <>
          <Roof />
          <div className="plateb">{settings.logo ? <img src={settings.logo} alt={settings.bankName || "Bank logo"} /> : settings.bankName || "Client Impact Hub"}</div>
          <h1>{title}</h1>
          <p>{[settings.roleSubLabel, hub.viewed?.presenter || settings.roleLabel].filter(Boolean).join(", ")}</p>
          <div className="meta">
            <div><small>As of</small>{date}</div>
            <div><small>Open items</small><span className="num">{k.open}</span></div>
            <div><small>Domains</small>{domainsLabel}</div>
          </div>
        </>
      ),
    });

    const closed = t.delta?.closed;
    S.push({
      key: "glance", title: "At a glance",
      notes: `${k.open} open items: ${k.critical} critical, ${k.high} high, ${k.medium} medium. ${k.noTarget} have no target date (${k.noTargetPct}%).`,
      body: (
        <div className="glance">
          <div className="gbox main">
            <div className="n num">{k.open}</div>
            <div><div className="l">Open items</div><div className="d">{closed === undefined ? "Baseline review" : closed ? `${closed} closed since the last review` : "None closed since the last review"}</div></div>
          </div>
          <div className="gbox">
            <div className="n num text-crit">{k.escalations}</div>
            <div><div className="l">Immediate escalations</div><div className="d"><DeltaText d={t.delta?.escalations} /></div></div>
          </div>
          <div className="gbox">
            <div className="n num text-high">{k.decisions}</div>
            <div><div className="l">Decisions needed</div><div className="d"><DeltaText d={t.delta?.decisions} /></div></div>
          </div>
          <div className="gbox">
            <div className="n num text-gold">{k.noTarget}</div>
            <div><div className="l">Without target date</div><div className="d"><DeltaText d={t.delta?.noTarget} /></div></div>
          </div>
        </div>
      ),
    });

    if (t.comparison && t.previous) {
      const c: Comparison = t.comparison;
      const before = new Map(inDomain(t.previous.snapshot, hub.domain).map((i) => [i.id, i]));
      const groups: { key: keyof Comparison; label: string; tone: Tone }[] = [
        { key: "added", label: "New items", tone: "brand" },
        { key: "closed", label: "Closed", tone: "info" },
        { key: "worsened", label: "Worsened", tone: "crit" },
        { key: "improved", label: "Improved", tone: "info" },
      ];
      S.push({
        key: "changed", title: "What changed since last review",
        notes: `Compared with the review of ${fmtDate(t.previous.asOf)}: ${c.added.length} new, ${c.closed.length} closed, ${c.worsened.length} worsened, ${c.improved.length} improved, ${c.unchanged.length} unchanged.`,
        body: (
          <div className="chgrid">
            {groups.map((g) => {
              const list = c[g.key];
              const shown = list.slice(0, 5);
              return (
                <div className="chg" key={g.key}>
                  <div className="n num" style={{ color: TONE[g.tone].c }}>{list.length}</div>
                  <div className="l">{g.label}</div>
                  <ul>
                    {shown.map((i) => (
                      <li key={i.id}>{i.shortTitle}{(g.key === "worsened" || g.key === "improved") && <small>{changeLabel(before.get(i.id), i)}</small>}</li>
                    ))}
                    {list.length > shown.length && <li className="text-ink-3">and {list.length - shown.length} more</li>}
                    {!list.length && <li className="text-ink-3">None</li>}
                  </ul>
                </div>
              );
            })}
          </div>
        ),
      });
    }

    const escPages = pages.esc.length ? pages.esc : [[]];
    escPages.forEach((idx, n) =>
      S.push({
        key: `esc${n}`, title: <>Immediate escalations{cont(n)}</>,
        notes: idx.length ? idx.map((i) => `#${escalations[i].ref} ${escalations[i].shortTitle}: ${escalations[i].accountable ?? "no accountable"}, ${escalations[i].targetDate ? `target ${fmtDate(escalations[i].targetDate, true)}` : "no target date"}.`).join(" ") : "No escalation to present.",
        body: idx.length ? <div className="slist">{idx.map((i) => escRow(escalations[i]))}</div> : <p className="text-[28px] text-ink-2">No item needs immediate escalation in this review.</p>,
      }),
    );

    const decPages = pages.dec.length ? pages.dec : [[]];
    decPages.forEach((idx, n) =>
      S.push({
        key: `dec${n}`, title: <>Decisions requested from ExCo{cont(n)}</>,
        notes: idx.length ? `${plural(decisions.length, "decision")} requested in total. On this page: ${idx.map((i) => `#${decisions[i].ref}`).join(", ")}.` : "No decision requested.",
        body: idx.length ? <div className="decgrid">{idx.map((i) => decCard(decisions[i]))}</div> : <p className="text-[28px] text-ink-2">No decision is requested from the ExCo in this review.</p>,
      }),
    );

    const msg = teamKeyMessage(items);
    const barPages = load.length ? Array.from({ length: Math.ceil(load.length / 6) }, (_, n) => load.slice(n * 6, n * 6 + 6)) : [[]];
    const max = Math.max(1, ...load.map((x) => x.involved));
    barPages.forEach((chunk, n) =>
      S.push({
        key: `teams${n}`, title: <>Where items sit{cont(n)}</>,
        notes: msg ? `${msg.n} of ${msg.total} ${msg.text}` : "No open item.",
        body: (
          <div className="wgrid">
            {/* Bars share one scale across continuation slides. */}
            <TeamBars load={chunk} max={max} />
            {msg && (
              <div className="flex flex-col justify-center gap-[18px]">
                <div className="num text-[120px] font-light leading-[.9] text-brand">{msg.n}<span className="text-[48px] text-ink-3"> of {msg.total}</span></div>
                <div className="text-[28px] leading-[1.3]">{msg.text}</div>
              </div>
            )}
          </div>
        ),
      }),
    );

    const mPages = pages.mact.length ? pages.mact : [[]];
    mPages.forEach((idx, n) =>
      S.push({
        key: `mact${n}`, title: <>Management actions required{cont(n)}</>,
        notes: hub.viewed ? "Editorial points of this review. Edit them in Reviews." : "Draft points. Start a review to edit and freeze them.",
        body: idx.length ? <div className="mact">{idx.map((i) => mactRow(mactions[i], i))}</div> : <p className="text-[28px] text-ink-2">No management action written for this review. Add them in Reviews.</p>,
      }),
    );
    return S;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pages, items, t, settings, hub.viewed, hub.domain]);

  const [index, setIndex] = useState(0);
  const [scale, setScale] = useState(1);
  const [notes, setNotes] = useState(false);
  const total = slides.length;
  const goTo = useCallback((i: number) => setIndex(Math.max(0, Math.min(total - 1, i))), [total]);
  const exit = useCallback(() => hub.setPresenting(false), [hub]);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const fit = () => setScale(Math.min(innerWidth / W, innerHeight / H));
    fit();
    addEventListener("resize", fit);
    const opener = document.activeElement as HTMLElement | null;
    rootRef.current?.focus();
    document.body.style.overflow = "hidden";
    return () => {
      removeEventListener("resize", fit);
      document.body.style.overflow = "";
      opener?.focus?.();
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (["ArrowRight", "ArrowDown", "PageDown", " "].includes(e.key)) {
        if (e.key === " " && (e.target as HTMLElement).tagName === "BUTTON") return;
        e.preventDefault();
        goTo(index + 1);
      } else if (["ArrowLeft", "ArrowUp", "PageUp"].includes(e.key)) {
        e.preventDefault();
        goTo(index - 1);
      } else if (e.key === "Home") goTo(0);
      else if (e.key === "End") goTo(total - 1);
      else if (e.key === "Escape") exit();
      else if (e.key.toLowerCase() === "n") setNotes((v) => !v);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [index, total, goTo, exit]);

  const footLabel = [settings.bankName, hub.domain ?? (hub.domains.length === 1 ? hub.domains[0] : settings.roleSubLabel)].filter(Boolean).join(", ");
  const renderSlide = (s: SlideDef, i: number, cls: string) => (
    <div key={s.key} className={`slide${s.cover ? " cover" : ""} ${cls}`} aria-hidden={cls.includes("on") ? undefined : true}>
      {!s.cover && (
        <div className="sl-top">
          {settings.logo ? <img src={settings.logo} alt={settings.bankName || "Bank logo"} /> : <span className="wm">{settings.bankName || "Client Impact Hub"}</span>}
          <span>{title}, {date}</span>
        </div>
      )}
      {s.title && <h2>{s.title}</h2>}
      {s.cover ? s.body : <div className="body">{s.body}</div>}
      <div className="sl-foot">
        {!s.cover && footLabel}
        <span className="dots">{slides.map((_, j) => <i key={j} className={j === i ? "on" : ""} />)}</span>
      </div>
    </div>
  );

  return (
    <>
      <div ref={rootRef} className="present" tabIndex={-1} role="dialog" aria-modal="true" aria-label={`Presentation, slide ${index + 1} of ${total}`}>
        <div className="stage" style={{ transform: `scale(${scale})` }} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); goTo(index + (e.clientX > r.left + r.width / 3 ? 1 : -1)); }}>
          {slides.map((s, i) => renderSlide(s, i, i === index ? "on" : i < index ? "prev" : ""))}
          {/* Off-screen copies used only to measure block heights. */}
          <div className="measure" ref={measureRef} aria-hidden="true">
            <div data-m="esc" className="slist" style={{ width: BODY_W }}>{escalations.map(escRow)}</div>
            <div data-m="dec" style={{ width: (BODY_W - 16) / 2 }}>{decisions.map(decCard)}</div>
            <div data-m="mact" className="mact" style={{ width: Math.min(1200, BODY_W), gap: 0, margin: 0 }}>{mactions.map(mactRow)}</div>
          </div>
        </div>
        <div aria-live="polite" className="sr-only">Slide {index + 1} of {total}</div>
      </div>
      <div className="pctl" role="toolbar" aria-label="Presentation controls">
        <button onClick={() => goTo(index - 1)} disabled={index === 0} aria-label="Previous slide"><ChevronLeft {...ICON} size={16} />Prev</button>
        <span className="num">{total ? index + 1 : 0} / {total}</span>
        <button onClick={() => goTo(index + 1)} disabled={index >= total - 1} aria-label="Next slide">Next<ChevronRight {...ICON} size={16} /></button>
        <button onClick={() => setNotes((v) => !v)} aria-pressed={notes} title="Presenter notes (N)"><StickyNote {...ICON} size={16} />Notes</button>
        <button onClick={() => window.print()} title="Choose 'Save as PDF' in the print dialog"><FileDown {...ICON} size={16} />Export PDF</button>
        <button onClick={exit} title="Exit (Esc)"><X {...ICON} size={16} />Exit</button>
      </div>
      {notes && slides[index] && (
        <div className="pnotes" role="note">
          <div className="mb-1 text-[12px] text-white/60">Presenter notes, slide {index + 1}</div>
          {slides[index].notes}
        </div>
      )}
      {createPortal(
        <div className="print-deck" aria-hidden="true">
          {slides.map((s, i) => <div className="stage" key={s.key}>{renderSlide(s, i, "on")}</div>)}
        </div>,
        document.body,
      )}
    </>
  );
}
