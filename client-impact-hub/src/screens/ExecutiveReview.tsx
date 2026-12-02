import { FileSpreadsheet, MonitorPlay, Sparkles } from "lucide-react";
import { CountUp, DeadlineTrack, Donut, Matrix, PriorityDots, Sparkline, TeamBars, TrendChart } from "../charts/charts";
import { buildDemo } from "../domain/demo";
import { clientsLabel, heroSentence, impactBreakdown, inDomain, kpis, lanes, openItems, matrix, mismatchNote, ownerLabel, productPressure, sortReviews, teamLoad, topPriorities, trend, type MetricKey, type Trend } from "../domain/metrics";
import { fmtDate, joinList, plural } from "../domain/util";
import { go } from "../state/router";
import { useHub } from "../state/store";
import { AttentionPill, attTone, EmptyState, ICON, PriorityPill, priTone, TONE, toneVars, type Tone } from "../ui/kit";

function Delta({ t, k, goodWhenUp }: { t: Trend; k: MetricKey; goodWhenUp?: boolean }) {
  if (!t.delta) return <div className="d">Baseline review</div>;
  const d = t.delta[k];
  const good = goodWhenUp ? d > 0 : d < 0;
  return (
    <div className="d flex items-center gap-1.5">
      {d === 0 ? (
        <span>No change</span>
      ) : (
        <span className="num font-medium" style={{ color: good ? "rgb(var(--info-ink-rgb))" : "var(--crit)" }}>
          {d > 0 ? "▲" : "▼"} {Math.abs(d)}
        </span>
      )}
      <span>vs previous review</span>
    </div>
  );
}

export function ReviewPicker() {
  const hub = useHub();
  const reviews = sortReviews(hub.data.reviews).reverse();
  if (!reviews.length) return null;
  return (
    <select className="inp !w-auto" aria-label="Review shown" value={hub.viewed?.id ?? ""} onChange={(e) => hub.setViewedId(e.target.value || null)}>
      <option value="">Live data</option>
      {reviews.map((r) => (
        <option key={r.id} value={r.id}>Review of {fmtDate(r.asOf, true)}</option>
      ))}
    </select>
  );
}

export function DomainFilter() {
  const hub = useHub();
  if (hub.domains.length < 2) return null;
  return (
    <div className="seg" role="group" aria-label="Domain filter">
      <button aria-pressed={!hub.domain} onClick={() => hub.setDomain(null)}>All domains</button>
      {hub.domains.map((d) => (
        <button key={d} aria-pressed={hub.domain === d} onClick={() => hub.setDomain(d)}>{d}</button>
      ))}
    </div>
  );
}

export function ExecutiveReview() {
  const hub = useHub();
  const items = inDomain(hub.items, hub.domain);
  const t = trend(hub.data.reviews, hub.data.items, hub.viewed, hub.domain);
  const play = `${hub.domain ?? "all"}|${hub.viewed?.id ?? "live"}`;

  if (!hub.data.items.length && !hub.viewed) {
    return (
      <main className="page">
        <header className="top">
          <div>
            <h1>Client impact review</h1>
            <p>One place for every client-impacting issue, ready for the ExCo.</p>
          </div>
          <div className="acts"><ReviewPicker /></div>
        </header>
        <EmptyState icon={<FileSpreadsheet {...ICON} />} title="Import your tracker or load demo data" body="Drop your Excel tracker to bring in every item with its comments, or explore the hub with a fictional portfolio first.">
          <button className="btn primary" onClick={() => go("settings")}><FileSpreadsheet {...ICON} />Import Excel tracker</button>
          <button className="btn" onClick={() => hub.run((r) => r.replaceAll(buildDemo()), "Demo data loaded")}><Sparkles {...ICON} />Load demo data</button>
          <button className="btn" onClick={() => go("portfolio")}>Create the first item</button>
        </EmptyState>
      </main>
    );
  }

  const k = kpis(items);
  const wall = lanes(items);
  const top = topPriorities(items);
  const load = teamLoad(items);
  const products = productPressure(items);
  const impact = impactBreakdown(items);
  const closed = t.delta ? t.delta.closed : 0;
  const cards: { label: string; tone: Tone; value: number; sub: string; key: MetricKey; alert?: boolean; goodWhenUp?: boolean }[] = [
    { label: "Critical", tone: "crit", value: k.critical, sub: "Immediate attention", key: "critical" },
    { label: "High", tone: "high", value: k.high, sub: `Of which ${k.highEscalated} escalated`, key: "high" },
    { label: "Medium", tone: "gold", value: k.medium, sub: "Monitored", key: "medium" },
    { label: "No target date", tone: "gold", value: k.noTarget, sub: `${k.noTargetPct}% of open items`, key: "noTarget", alert: true },
    { label: "Closed since last review", tone: "info", value: closed, sub: t.previous ? `Since ${fmtDate(t.previous.asOf, true)}` : "No earlier review yet", key: "closed", goodWhenUp: true },
  ];
  let n = 0;

  return (
    <main className="page">
      <header className="top">
        <div>
          <h1>Client impact review</h1>
          <p>Review of {fmtDate(hub.today)}{hub.domains.length ? `, ${joinList(hub.domain ? [hub.domain] : hub.domains)}` : ""}</p>
        </div>
        <div className="acts">
          <ReviewPicker />
          <DomainFilter />
          <button className="btn primary" onClick={() => hub.setPresenting(true)}><MonitorPlay {...ICON} />Present</button>
        </div>
      </header>

      <section className="card hero" aria-label="Open items by management attention">
        <div className="big">
          <div className="n num"><CountUp to={k.open} play={play} /></div>
          <div className="l">{k.open === 1 ? "open item" : "open items"}</div>
          <div className="s">{heroSentence(items)}</div>
        </div>
        <div className="wall" key={play}>
          {wall.length === 0 && <p className="text-ink-3">No open item in this view.</p>}
          {wall.map((lane) => (
            <div className="lane" key={lane.attention ?? "unset"}>
              <div className="lh">
                <b>{lane.attention ?? "To classify"}</b>
                <span>{plural(lane.items.length, "item")}</span>
              </div>
              <div className="tiles">
                {lane.items.map((i) => (
                  <button key={i.id} className="tile in" style={{ ...toneVars(attTone(i.attention)), "--p": TONE[priTone(i.priority)].t, animationDelay: `${n++ * 45}ms` } as React.CSSProperties} onClick={() => hub.openItem(i.id)}>
                    <span className="id">#{i.ref} <i>{i.priority ?? "No priority"}</i></span>
                    {i.shortTitle}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="kpis" aria-label="Indicators">
        {cards.map((c) => (
          <div className={`card kpi rise${c.alert ? " alert" : ""}`} key={c.label + play} style={{ animationDelay: `${cards.indexOf(c) * 70}ms` }}>
            <div className="k"><i style={toneVars(c.tone)} />{c.label}</div>
            <div className="v num"><CountUp to={c.value} play={play} /></div>
            <div className="d">{c.sub}</div>
            <Delta t={t} k={c.key} goodWhenUp={c.goodWhenUp} />
            {t.delta && <Sparkline values={t.series[c.key]} tone={c.tone} />}
          </div>
        ))}
      </section>

      <section className="g2">
        <div className="card">
          <div className="chead">
            <h2>Top management priorities</h2>
            <p className="sub">{plural(top.length, "critical and high item")}, generated from the portfolio</p>
          </div>
          <div className="scroll-x">
            <table className="pri">
              <thead>
                <tr><th>Priority</th><th>Issue</th><th>Owner</th><th>Attention</th><th>Next action</th></tr>
              </thead>
              <tbody>
                {top.map((i) => (
                  <tr key={i.id} className="click" tabIndex={0} onClick={() => hub.openItem(i.id)} onKeyDown={(e) => e.key === "Enter" && hub.openItem(i.id)}>
                    <td><PriorityPill p={i.priority} /></td>
                    <td className="t"><b>{i.title}</b><span>{clientsLabel(i)}</span></td>
                    <td className="text-[13px] text-ink-2">{ownerLabel(i) || <span className="warn">Not set</span>}</td>
                    <td><AttentionPill a={i.attention} short /></td>
                    <td className="na">{i.executiveSummary || <span className="warn">No executive summary</span>}</td>
                  </tr>
                ))}
                {!top.length && (
                  <tr><td colSpan={5} className="text-ink-3">No critical or high item in this view.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
        <div className="stack">
          <div className="card">
            <div className="chead"><h2>Priority against attention</h2></div>
            <Matrix key={play} cells={matrix(items)} />
            <p className="mnote">{mismatchNote(items)}</p>
          </div>
          <div className="card">
            <div className="chead"><h2>Nature of impact</h2></div>
            {impact.length ? <Donut key={play} parts={impact} /> : <p className="text-ink-3">No open item.</p>}
          </div>
        </div>
      </section>

      <section className="g2b">
        <div className="card">
          <div className="chead"><h2>Trend across reviews</h2><p className="sub">Open items by priority</p></div>
          {t.labels.length > 1 ? (
            <TrendChart key={play} labels={t.labels} critical={t.series.critical} high={t.series.high} medium={t.series.medium} />
          ) : (
            <p className="py-10 text-center text-ink-3">The trend appears once a first review is saved. Start one in Reviews.</p>
          )}
        </div>
        <div className="card">
          <div className="chead"><h2>Target date track</h2><p className="sub">Two weeks back, six weeks ahead</p></div>
          <DeadlineTrack key={play} items={openItems(items)} today={hub.today} onOpen={hub.openItem} />
        </div>
      </section>

      <section className="g2b">
        <div className="card">
          <div className="chead"><h2>Where items sit</h2></div>
          {load.length ? <TeamBars load={load} animate play={play} /> : <p className="text-ink-3">No open item.</p>}
          <div className="legend">
            <span><i className="bg-brand" />Leads the item</span>
            <span><i className="bg-brand/[.22]" />Involved</span>
          </div>
        </div>
        <div className="card">
          <div className="chead"><h2>Products under pressure</h2><p className="sub">Products with two items or more</p></div>
          <div className="plist">
            {products.top.map((p) => (
              <div key={p.product}>{p.product}<small>{p.items.length} items</small><PriorityDots items={p.items} /></div>
            ))}
            {products.rest.length > 0 && (
              <div className="text-ink-2">{plural(products.rest.length, "other product")}<small>1 item each</small><PriorityDots items={products.rest.map((p) => p.items[0])} /></div>
            )}
            {products.unset > 0 && <div className="warn !font-normal">{plural(products.unset, "item")} without product</div>}
            {!products.top.length && !products.rest.length && !products.unset && <p className="text-ink-3">No open item.</p>}
          </div>
        </div>
      </section>

      <p className="foot">
        {hub.viewed ? `Frozen snapshot of the review of ${fmtDate(hub.viewed.asOf)}.` : `Live data from the portfolio as of ${fmtDate(hub.today)}.`}{" "}
        {t.previous ? `Changes are measured against the review of ${fmtDate(t.previous.asOf)}.` : "Changes against the previous review appear from the second saved review."}
      </p>
    </main>
  );
}
