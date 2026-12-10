import BrandMark from "./BrandMark";
import { BarChart3, LayoutDashboard, ReceiptText, Sparkles, UserRound, Users, Wallet } from "lucide-react";
import { openScreen, useHistoryParam } from "../lib/navigation";

const destinations = [
  ["dashboard", "Overview", LayoutDashboard], ["logs", "Transactions", ReceiptText],
  ["groups", "Groups", Users], ["people", "People", UserRound],
  ["reports", "Analytics", BarChart3], ["ai", "AI Quick Add", Sparkles], ["profile", "My profile", Wallet],
] as const;
export default function WorkspaceRail({ disabled, beforeNavigate }: { disabled?: boolean; beforeNavigate?: () => boolean }) {
  const [screen] = useHistoryParam("screen");
  return <aside className="workspace-rail"><a href="/" className="brand"><BrandMark/>Paylet.</a>
    <nav aria-label="Workspace">{destinations.map(([id, label, Icon]) => <button key={id} data-screen={id} type="button" aria-current={(screen ?? "dashboard") === id ? "page" : undefined} disabled={disabled} onClick={() => { if (!beforeNavigate || beforeNavigate()) openScreen(id); }}><Icon size={18}/>{label}</button>)}</nav>
    </aside>;
}
