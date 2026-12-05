import BrandMark from "./BrandMark";
import { BarChart3, LayoutDashboard, ReceiptText, Sparkles, UserRound, Users, Wallet } from "./SolidIcons";
import { openScreen, useHistoryParam } from "../lib/navigation";

const destinations = [
  ["dashboard", "Overview", LayoutDashboard], ["people", "People", UserRound],
  ["groups", "Groups", Users], ["ai", "AI Quick Add", Sparkles],
  ["logs", "Monthly logs", ReceiptText], ["reports", "Reports", BarChart3], ["profile", "My profile", Wallet],
] as const;
export default function WorkspaceRail({ disabled, beforeNavigate }: { disabled?: boolean; beforeNavigate?: () => boolean }) {
  const [screen] = useHistoryParam("screen");
  return <aside className="workspace-rail"><a href="/" className="brand"><BrandMark/>Paylet.</a>
    <nav aria-label="Workspace">{destinations.map(([id, label, Icon]) => <button key={id} type="button" aria-current={(screen ?? "dashboard") === id ? "page" : undefined} disabled={disabled} onClick={() => { if (!beforeNavigate || beforeNavigate()) openScreen(id); }}><Icon size={18}/>{label}</button>)}</nav>
    <a className="icon-credit" href="https://www.flaticon.com/uicons">Uicons by Flaticon</a></aside>;
}
