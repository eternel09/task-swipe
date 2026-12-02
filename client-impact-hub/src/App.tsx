import { CalendarDays, LayoutDashboard, List, ListChecks, LogOut, Settings as SettingsIcon } from "lucide-react";
import { isOpen } from "./domain/lifecycle";
import { fmtDate } from "./domain/util";
import { Presentation } from "./present/Presentation";
import { ActionsScreen } from "./screens/ActionsScreen";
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
  const { settings } = hub.data;
  const open = hub.items.filter(isOpen);
  const withAlerts = open.filter((i) => (hub.alerts.get(i.id) ?? []).length).length;
  const lateActions = hub.data.actions.filter((a) => a.status === "Open" && a.dueDate && a.dueDate < hub.today).length;
  const tab = route.name === "new" || route.name === "edit" ? "portfolio" : route.name;
  const link = (name: string, href: string, icon: React.ReactNode, label: string, extra?: React.ReactNode) => (
    <a href={href} className={tab === name ? "on" : ""} aria-current={tab === name ? "page" : undefined}>{icon}{label}{extra}</a>
  );

  if (!hub.ready) return <div className="grid h-screen place-items-center text-ink-3">Loading…</div>;

  return (
    <>
      <header className="topbar">
        <a href="#/" aria-label="Executive review" className="no-underline"><Logo logo={settings.logo} name={settings.bankName} /></a>
        <nav className="nav" aria-label="Main">
          {link("review", "#/", <LayoutDashboard {...ICON} />, "Executive review")}
          {link("portfolio", "#/portfolio", <List {...ICON} />, "Portfolio", <>
            <span className="count num" title={`${open.length} open items`}>{open.length}</span>
            {withAlerts > 0 && <span className="count warn num" title={`${withAlerts} open items with alerts`}>{withAlerts} alerts</span>}
          </>)}
          {link("actions", "#/actions", <ListChecks {...ICON} />, "Actions and follow-ups", lateActions > 0 && <span className="count warn num" title={`${lateActions} overdue actions`}>{lateActions} late</span>)}
          {link("reviews", "#/reviews", <CalendarDays {...ICON} />, "Reviews")}
          {link("settings", "#/settings", <SettingsIcon {...ICON} />, "Settings")}
        </nav>
        <div className="ml-auto flex items-center gap-2.5 text-[13px] leading-tight text-ink-2">
          <div className="grid h-[34px] w-[34px] flex-none place-items-center rounded-full bg-brand-soft font-medium text-brand">{initials(hub.user?.name ?? settings.roleLabel)}</div>
          <div className="max-[640px]:hidden"><b className="block font-medium text-ink">{hub.user?.name ?? settings.roleLabel}</b>{hub.user ? settings.roleLabel : settings.roleSubLabel}</div>
          {hub.signOut && <button className="btn sm ml-1" onClick={hub.signOut}><LogOut {...ICON} />Sign out</button>}
        </div>
      </header>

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
      {route.name === "settings" && <SettingsScreen />}
      {route.name === "new" && <ItemForm key="form-new" />}
      {route.name === "edit" && <ItemForm key={`form-${route.id}`} id={route.id} />}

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
