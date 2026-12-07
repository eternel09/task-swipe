import { useState } from "react";
import { CalendarDays, FileSignature, LayoutDashboard, List, ListChecks, LogOut, PanelLeftClose, PanelLeftOpen, Settings as SettingsIcon, Users } from "lucide-react";
import { isOpen } from "./domain/lifecycle";
import { fmtDate } from "./domain/util";
import { Presentation } from "./present/Presentation";
import { ActionsScreen } from "./screens/ActionsScreen";
import { Contracts } from "./screens/Contracts";
import { Customers } from "./screens/Customers";
import { ExecutiveReview } from "./screens/ExecutiveReview";
import { ItemDrawer } from "./screens/ItemDrawer";
import { ItemForm } from "./screens/ItemForm";
import { Portfolio } from "./screens/Portfolio";
import { Reviews } from "./screens/Reviews";
import { SettingsScreen } from "./screens/Settings";
import { useRoute } from "./state/router";
import { useHub } from "./state/store";
import { ICON, Logo, Modal } from "./ui/kit";

const initials = (s: string) =>
  s.split(/\s+/).filter((w) => w.length > 3 || /^[A-Z]/.test(w)).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "PQ";

export function App() {
  const hub = useHub();
  const route = useRoute();
  const [collapsed, setCollapsed] = useState(() => { try { return localStorage.getItem("client-impact-hub:side") === "collapsed"; } catch { return false; } });
  const toggleSide = () => setCollapsed((c) => { try { localStorage.setItem("client-impact-hub:side", c ? "open" : "collapsed"); } catch { /* storage unavailable */ } return !c; });
  const { settings } = hub.data;
  const open = hub.items.filter(isOpen);
  const withAlerts = open.filter((i) => (hub.alerts.get(i.id) ?? []).length).length;
  const lateActions = hub.data.actions.filter((a) => a.status === "Open" && a.dueDate && a.dueDate < hub.today).length;
  const customerCount = new Set([...hub.data.refs.clients, ...hub.data.contracts.map((c) => c.client), ...hub.data.items.flatMap((i) => i.clients)].filter(Boolean).map((n) => n.toLowerCase())).size;
  const tab = route.name === "new" || route.name === "edit" ? "portfolio" : route.name;
  const link = (name: string, href: string, icon: React.ReactNode, label: string, extra?: React.ReactNode) => (
    <a href={href} className={tab === name ? "on" : ""} aria-current={tab === name ? "page" : undefined} title={label}>{icon}<span className="nl">{label}</span>{extra}</a>
  );

  if (!hub.ready) return <div className="grid h-screen place-items-center text-ink-3">Loading…</div>;

  return (
    <>
      <div className="shell" data-collapsed={collapsed || undefined}>
        <aside className="side">
          <div className="side-top">
            <a href="#/" aria-label="Executive review" className="side-logo no-underline"><Logo logo={settings.logo} name={settings.bankName} /></a>
            <button className="iconbtn side-toggle" onClick={toggleSide} aria-expanded={!collapsed} aria-label={collapsed ? "Expand the menu" : "Collapse the menu"} title={collapsed ? "Expand the menu" : "Collapse the menu"}>
              {collapsed ? <PanelLeftOpen {...ICON} /> : <PanelLeftClose {...ICON} />}
            </button>
          </div>
          <nav className="nav" aria-label="Main">
            {link("review", "#/", <LayoutDashboard {...ICON} />, "Executive review")}
            {link("portfolio", "#/portfolio", <List {...ICON} />, "Portfolio", <>
              <span className="count num" title={`${open.length} open items`}>{open.length}</span>
              {withAlerts > 0 && <span className="count warn num" title={`${withAlerts} open items with alerts`}>{withAlerts}</span>}
            </>)}
            {link("actions", "#/actions", <ListChecks {...ICON} />, "Actions and follow-ups", lateActions > 0 && <span className="count warn num" title={`${lateActions} overdue actions`}>{lateActions}</span>)}
            {link("reviews", "#/reviews", <CalendarDays {...ICON} />, "Reviews")}
            <div className="nav-group">Client onboarding</div>
            {link("customers", "#/customers", <Users {...ICON} />, "Customers", customerCount > 0 && <span className="count num" title={`${customerCount} customers`}>{customerCount}</span>)}
            {link("contracts", "#/contracts", <FileSignature {...ICON} />, "Contracts", hub.data.contracts.length > 0 && <span className="count num" title={`${hub.data.contracts.length} contracts`}>{hub.data.contracts.length}</span>)}
            <div className="nav-group">Administration</div>
            {link("settings", "#/settings", <SettingsIcon {...ICON} />, "Settings")}
          </nav>
          <div className="who">
            <div className="av" title={hub.user?.name ?? settings.roleLabel}>{initials(hub.user?.name ?? settings.roleLabel)}</div>
            <div className="who-text"><b>{hub.user?.name ?? settings.roleLabel}</b>{hub.user ? settings.roleLabel : settings.roleSubLabel}</div>
            {hub.signOut && <button className="iconbtn" onClick={hub.signOut} aria-label="Sign out" title="Sign out"><LogOut {...ICON} /></button>}
          </div>
        </aside>

        <div className="content">
          {hub.viewed && (
            <div className="flex flex-wrap items-center justify-center gap-3 bg-brand-soft px-6 py-2 text-[14px] text-brand" role="status">
              You are viewing the frozen review of {fmtDate(hub.viewed.asOf)}. It is read only.
              <button className="btn sm" onClick={() => hub.setViewedId(null)}>Back to live data</button>
            </div>
          )}

          {route.name === "review" && <ExecutiveReview />}
          {route.name === "portfolio" && <Portfolio />}
          {route.name === "actions" && <ActionsScreen />}
          {route.name === "reviews" && <Reviews />}
          {route.name === "customers" && <Customers />}
          {route.name === "contracts" && <Contracts />}
          {route.name === "settings" && <SettingsScreen />}
          {route.name === "new" && <ItemForm key="form-new" />}
          {route.name === "edit" && <ItemForm key={`form-${route.id}`} id={route.id} />}
        </div>
      </div>

      {hub.openItemId && <ItemDrawer key={`drawer-${hub.openItemId}`} />}
      {hub.presenting && <Presentation />}

      {hub.confirmReq && (
        <Modal title={hub.confirmReq.title} onClose={() => hub.answerConfirm(false)} width={460}
          footer={<>
            <button className="btn" onClick={() => hub.answerConfirm(false)} data-autofocus>Cancel</button>
            <button className={`btn primary`} onClick={() => hub.answerConfirm(true)}>{hub.confirmReq.action}</button>
          </>}>
          <p className="text-ink-2">{hub.confirmReq.body}</p>
        </Modal>
      )}

      <div className="pointer-events-none fixed bottom-5 left-1/2 z-[90] flex -translate-x-1/2 flex-col items-center gap-2" aria-live="polite">
        {hub.toasts.map((t) => (
          <div key={t.id} role={t.kind === "error" ? "alert" : "status"} className={`toast pointer-events-auto max-w-[560px] rounded-xl px-4 py-2.5 text-[14px] shadow-drawer ${t.kind === "error" ? "bg-crit text-white" : "bg-ink text-white"}`}>
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}
