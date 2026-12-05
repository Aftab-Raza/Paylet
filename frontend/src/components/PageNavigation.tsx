import { useContext } from "react";
import NotificationCenter from "./NotificationCenter";
import { WorkspaceInvitations } from "../hooks/useGroupInvitations";
import { openScreen } from "../lib/navigation";
import WorkspaceRail from "./WorkspaceRail";
import { ChevronLeft, ChevronRight } from "lucide-react";
import ThemeToggle from "./ThemeToggle";
import { usePageHistory } from "../lib/navigation";

export default function PageNavigation({ onBack, disabled = false, beforeNavigate }: { onBack: () => void; disabled?: boolean; beforeNavigate?: () => boolean }) {
  const invites = useContext(WorkspaceInvitations);
  const { canGoBack, canGoForward } = usePageHistory();
  function go(forward: boolean) {
    if (disabled || beforeNavigate && !beforeNavigate()) return;
    if (forward) { if (canGoForward) history.forward(); }
    else if (canGoBack) history.back();
    else onBack();
  }
  return <><WorkspaceRail disabled={disabled} beforeNavigate={beforeNavigate}/><nav className="page-navigation" aria-label="Page navigation">
    <button type="button" className="button button-outline icon-button" aria-label="Back" title="Back" disabled={disabled} onClick={() => go(false)}><ChevronLeft size={19} aria-hidden="true"/></button>
    <button type="button" className="button button-outline icon-button" aria-label="Forward" title="Forward" disabled={disabled || !canGoForward} onClick={() => go(true)}><ChevronRight size={19} aria-hidden="true"/></button>
    {invites && <NotificationCenter invites={invites} disabled={disabled} onOpen={(screen, id) => { if (!disabled && (!beforeNavigate || beforeNavigate())) openScreen(screen, id ? { group: id } : {}); }}/> }
    <ThemeToggle/>
  </nav></>;
}
