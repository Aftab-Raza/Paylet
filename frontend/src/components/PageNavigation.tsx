import { useContext } from "react";
import NotificationCenter from "./NotificationCenter";
import { WorkspaceInvitations } from "../hooks/useGroupInvitations";
import { expandFrom, openScreen } from "../lib/navigation";
import { ChevronLeft, ChevronRight, Layers, Plus } from "lucide-react";
import { Workspace } from "../lib/workspace";
import { usePageHistory, useHistoryParam } from "../lib/navigation";

export default function PageNavigation({ onBack, disabled = false, onPendingPayments, beforeNavigate }: { onBack: () => void; disabled?: boolean; onPendingPayments?: (count: number) => void; beforeNavigate?: () => boolean }) {
  const invites = useContext(WorkspaceInvitations);
  const { canGoBack, canGoForward } = usePageHistory();
  function go(forward: boolean) {
    if (disabled || beforeNavigate && !beforeNavigate()) return;
    if (forward) { if (canGoForward) history.forward(); }
    else if (canGoBack) history.back();
    else onBack();
  }
  const { quick, initials } = useContext(Workspace);
  const [screen] = useHistoryParam("screen");
  const title = ({logs:"Activity", profile:"My profile", reports:"Reports", people:"People", groups:"Groups"} as Record<string,string>)[screen ?? ""] ?? "Overview";
  return <nav className="top page-navigation" aria-label="Page navigation">
    <span className="crumb"><Layers size={19}/> Workspace <ChevronRight size={15}/>{title}</span>
    <div className="headright">
      {(screen || canGoBack) && <button className="round history-control" aria-label="Back" disabled={disabled} onClick={() => go(false)}><ChevronLeft size={18}/></button>}
      {canGoForward && <button className="round history-control" aria-label="Forward" disabled={disabled} onClick={() => go(true)}><ChevronRight size={18}/></button>}
      <button className="btn desktoponly" disabled={disabled} aria-keyshortcuts="Control+k Meta+k" title="Quick Add (Ctrl/⌘ + K)" onClick={event=>expandFrom(event.currentTarget,"quick-panel",quick)}><Plus size={18}/>Quick Add</button>
      {invites && <NotificationCenter invites={invites} onPendingPayments={onPendingPayments} disabled={disabled} onOpen={(screen, id) => { if (!disabled && (!beforeNavigate || beforeNavigate())) openScreen(screen, id ? { group: id } : {}); }}/>}
      <button className="round" aria-label="My profile" disabled={disabled} onClick={() => openScreen("profile")}><span className="avatar">{initials}</span></button>
    </div>
  </nav>;
}
